import { describe, it, expect, vi } from 'vitest';
import { OracleService } from '../src/services/OracleService';

// Pool falso: responde según el texto de la consulta. Si el manejador lanza,
// simula un error de Oracle (por ejemplo, falta de permisos).
type Handler = (sql: string, binds: any) => any[];
function fakePool(handler: Handler) {
  const close = vi.fn();
  const execute = vi.fn(async (sql: string, binds: any) => ({ rows: handler(sql, binds) }));
  const pool = { getConnection: vi.fn(async () => ({ execute, close })) };
  return { pool: pool as any, execute, close };
}

const noPermission = () => { throw new Error('ORA-00942: table or view does not exist'); };

describe('OracleService.getResourceMetrics', () => {
  it('lee el CPU de V$SYSMETRIC y la RAM de V$OSSTAT', async () => {
    const { pool, close } = fakePool((sql) => {
      if (sql.includes('v$sysmetric')) return [{ CPU_USAGE: 37.5 }];
      if (sql.includes('PHYSICAL_MEMORY_BYTES')) return [{ MEMORY_USAGE: 61.2 }];
      if (sql.includes('dba_data_files')) {
        return [{ NAME: 'USERS', TOTAL_MB: 100, USED_MB: 100, FREE_MB: 0, PERCENT_USED: 100 }];
      }
      return [];
    });

    const data = await new OracleService(pool).getResourceMetrics();
    expect(data.cpu_usage).toBe(37.5);
    expect(data.memory_usage).toBe(61.2);
    expect(data.disk_usage).toEqual([
      { name: 'USERS', total_mb: 100, used_mb: 100, free_mb: 0, percent_used: 100 },
    ]);
    expect(close).toHaveBeenCalledTimes(1); // la conexión vuelve al pool
  });

  it('ya no usa la división de parse time cpu', async () => {
    const { pool, execute } = fakePool(() => []);
    await new OracleService(pool).getResourceMetrics();
    const sqls = execute.mock.calls.map((c) => String(c[0]));
    expect(sqls.some((s) => s.includes('parse time cpu'))).toBe(false);
  });

  it('cae a V$OSSTAT si no hay permiso sobre V$SYSMETRIC', async () => {
    const { pool } = fakePool((sql) => {
      if (sql.includes('v$sysmetric')) noPermission();
      if (sql.includes('BUSY_TIME')) return [{ CPU_USAGE: 12 }];
      return [];
    });
    const data = await new OracleService(pool).getResourceMetrics();
    expect(data.cpu_usage).toBe(12);
  });

  it('devuelve null (no 0) si no puede leer el CPU ni la RAM', async () => {
    const { pool } = fakePool(noPermission);
    const data = await new OracleService(pool).getResourceMetrics();
    expect(data.cpu_usage).toBeNull();
    expect(data.memory_usage).toBeNull();
    expect(data.disk_usage).toEqual([]);
  });

  it('usa LEFT JOIN para no perder tablespaces llenos', async () => {
    const { pool, execute } = fakePool(() => []);
    await new OracleService(pool).getResourceMetrics();
    const sql = execute.mock.calls.map((c) => String(c[0])).find((s) => s.includes('dba_data_files'))!;
    expect(sql).toMatch(/LEFT JOIN/);
  });
});

describe('OracleService.getInvalidObjects', () => {
  it('usa DBA_OBJECTS e incluye el primer error de compilación', async () => {
    const { pool } = fakePool((sql) => sql.includes('dba_objects')
      ? [{ OWNER: 'APP', OBJECT_NAME: 'P_PAGO', OBJECT_TYPE: 'PROCEDURE', STATUS: 'INVALID',
           ERROR_MESSAGE: 'PL/SQL: ORA-00942: table or view does not exist\n' }]
      : []);
    const data = await new OracleService(pool).getInvalidObjects();
    expect(data).toEqual([{
      object_name: 'P_PAGO', object_type: 'PROCEDURE', owner: 'APP', status: 'INVALID',
      error_message: 'PL/SQL: ORA-00942: table or view does not exist',
    }]);
  });

  it('cae a ALL_OBJECTS si el usuario no puede leer DBA_OBJECTS', async () => {
    const { pool, execute } = fakePool((sql) => {
      if (sql.includes('dba_objects')) noPermission();
      return [{ OWNER: 'APP', OBJECT_NAME: 'V_X', OBJECT_TYPE: 'VIEW', STATUS: 'INVALID', ERROR_MESSAGE: null }];
    });
    const data = await new OracleService(pool).getInvalidObjects();
    expect(data[0].object_name).toBe('V_X');
    expect(String(execute.mock.calls[1][0])).toMatch(/all_objects/);
  });
});

describe('OracleService marcador y fechas', () => {
  it('todas las consultas llevan el marcador y las fechas la zona del servidor', async () => {
    const { pool, execute } = fakePool(() => []);
    const svc = new OracleService(pool);
    await svc.getResourceMetrics();
    await svc.getActiveConnections();
    const sqls = execute.mock.calls.map((c) => String(c[0]));
    expect(sqls.every((q) => q.startsWith('/* db-monitor */'))).toBe(true);
    expect(sqls.at(-1)).toMatch(/FROM_TZ\(CAST\(logon_time AS TIMESTAMP\)/);
  });
});

describe('OracleService.getTopQueries', () => {
  it('pasa el límite como bind y convierte los números', async () => {
    const { pool, execute } = fakePool(() => [
      { QUERY_TEXT: 'SELECT 1', EXECUTION_COUNT: '3', TOTAL_CPU_TIME: '900', AVG_CPU_TIME: '300', TOTAL_ELAPSED_TIME: '1000' },
    ]);
    const data = await new OracleService(pool).getTopQueries(7);
    expect(execute.mock.calls[0][1]).toEqual({ limit: 7 });
    expect(data[0]).toEqual({
      query_text: 'SELECT 1', execution_count: 3, total_cpu_time: 900, avg_cpu_time: 300, total_elapsed_time: 1000,
    });
  });
});

describe('OracleService Top N sin DBA_OBJECTS', () => {
  it('cae a ALL_OBJECTS si no hay permiso sobre DBA_OBJECTS', async () => {
    const { pool, execute } = fakePool((sql) => {
      if (sql.includes('dba_objects')) throw new Error('ORA-00942: table or view does not exist');
      return [];
    });
    await new OracleService(pool).getTopQueries(5);
    expect(String(execute.mock.calls[1][0])).toMatch(/all_objects/);
  });
});

describe('OracleService detalles', () => {
  it('mide los tablespaces contra el tamaño máximo con AUTOEXTEND', async () => {
    const { pool, execute } = fakePool(() => []);
    await new OracleService(pool).getResourceMetrics();
    const sql = execute.mock.calls.map((c) => String(c[0])).find((s) => s.includes('dba_data_files'))!;
    expect(sql).toMatch(/autoextensible = 'YES' AND maxbytes > bytes THEN maxbytes/);
  });

  it('el Top N descarta consultas de una sola vez e internas del diccionario', async () => {
    const { pool, execute } = fakePool(() => []);
    await new OracleService(pool).getTopQueries(5);
    const sql = String(execute.mock.calls[0][0]);
    expect(sql).toMatch(/executions > 1/);
    expect(sql).toMatch(/NOT LIKE '%SYS\.%'/);
    expect(sql).toMatch(/program_id = 0 OR s\.program_id NOT IN/);
    expect(sql).toMatch(/dbms_stats/);
  });

  it('muestra solo el nombre del programa, no la ruta', async () => {
    const { pool } = fakePool(() => [
      { SESSION_ID: 375, USERNAME: 'MONITOR', HOST_NAME: 'ArauzJ', PROGRAM_NAME: 'C:\\Program Files\\nodejs\\node.exe', STATUS: 'ACTIVE', LOGIN_TIME: new Date() },
    ]);
    const [s] = await new OracleService(pool).getActiveConnections();
    expect(s.program_name).toBe('node.exe');
  });
});
