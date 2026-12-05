import { describe, it, expect, vi } from 'vitest';
import { SQLServerService } from '../src/services/SQLServerService';

// Pool falso de mssql: request().input().query()
function fakePool(handler: (sql: string, inputs: Record<string, unknown>) => any[]) {
  const queries: string[] = [];
  const pool = {
    request() {
      const inputs: Record<string, unknown> = {};
      const req = {
        input: (name: string, _type: unknown, value: unknown) => { inputs[name] = value; return req; },
        query: vi.fn(async (sql: string) => {
          queries.push(sql);
          return { recordset: handler(sql, inputs) };
        }),
      };
      return req;
    },
  };
  return { pool: pool as any, queries };
}

describe('SQLServerService.getResourceMetrics', () => {
  it('calcula el espacio por filegroup de la base actual', async () => {
    const { pool, queries } = fakePool((sql) => {
      if (sql.includes('dm_os_ring_buffers')) return [{ cpu_usage: 8 }];
      if (sql.includes('dm_os_sys_memory')) return [{ memory_usage: 72.5 }];
      if (sql.includes('database_files')) {
        return [
          { name: 'LOG', total_mb: 8, used_mb: 2 },
          { name: 'PRIMARY', total_mb: 64, used_mb: 48 },
        ];
      }
      return [];
    });

    const data = await new SQLServerService(pool).getResourceMetrics();
    expect(data.cpu_usage).toBe(8);
    expect(data.memory_usage).toBe(72.5);
    expect(data.disk_usage).toEqual([
      { name: 'LOG', total_mb: 8, used_mb: 2, free_mb: 6, percent_used: 25 },
      { name: 'PRIMARY', total_mb: 64, used_mb: 48, free_mb: 16, percent_used: 75 },
    ]);
    // Ya no usa sys.master_files (FILEPROPERTY daba NULL en las otras bases)
    expect(queries.some((q) => q.includes('master_files'))).toBe(false);
  });

  it('devuelve null si no hay muestra de CPU', async () => {
    const { pool } = fakePool(() => []);
    const data = await new SQLServerService(pool).getResourceMetrics();
    expect(data.cpu_usage).toBeNull();
    expect(data.memory_usage).toBeNull();
  });
});

describe('SQLServerService.getResourceMetrics con fallas parciales', () => {
  it('si el espacio falla, el CPU y la RAM se muestran igual', async () => {
    const { pool } = fakePool((sql) => {
      if (sql.includes('database_files')) throw new Error('Cannot resolve collation conflict');
      if (sql.includes('dm_os_ring_buffers')) return [{ cpu_usage: 12 }];
      if (sql.includes('dm_os_sys_memory')) return [{ memory_usage: 55 }];
      return [];
    });
    const data = await new SQLServerService(pool).getResourceMetrics();
    expect(data).toEqual({ cpu_usage: 12, memory_usage: 55, disk_usage: [] });
  });

  it('fija la intercalación de los nombres de filegroup', async () => {
    const { pool, queries } = fakePool(() => []);
    await new SQLServerService(pool).getResourceMetrics();
    const disk = queries.find((q) => q.includes('database_files'))!;
    expect(disk).toMatch(/COLLATE DATABASE_DEFAULT/);
  });
});

describe('SQLServerService fechas', () => {
  it('envía las fechas con la zona horaria del servidor', async () => {
    const { pool, queries } = fakePool(() => []);
    const svc = new SQLServerService(pool);
    await svc.getLastBackup();
    await svc.getActiveConnections();
    expect(queries[0]).toMatch(/TODATETIMEOFFSET\(backup_finish_date/);
    expect(queries[1]).toMatch(/TODATETIMEOFFSET\(login_time/);
  });
});

describe('SQLServerService.getTopQueries', () => {
  it('solo cuenta consultas de la base conectada y excluye las del monitor', async () => {
    const { pool, queries } = fakePool(() => []);
    await new SQLServerService(pool).getTopQueries(5);
    expect(queries[0]).toMatch(/pa\.attribute = 'dbid'/);
    expect(queries[0]).toMatch(/= DB_ID\(\)/);
    expect(queries[0]).toMatch(/NOT LIKE '%\/\* db-monitor \*\/%'/);
  });

  it('pasa el límite como parámetro, no concatenado', async () => {
    let received: Record<string, unknown> = {};
    const { pool, queries } = fakePool((_sql, inputs) => { received = inputs; return []; });
    await new SQLServerService(pool).getTopQueries(5);
    expect(received).toEqual({ limit: 5 });
    expect(queries[0]).toMatch(/TOP \(@limit\)/);
  });
});

describe('SQLServerService.getInvalidObjects', () => {
  it('describe la referencia rota', async () => {
    const { pool, queries } = fakePool(() => [
      { owner: 'dbo', object_name: 'dbo.sp_reporte', object_type: 'SQL_STORED_PROCEDURE', missing_object: 'dbo.Ventas2024' },
    ]);
    const [obj] = await new SQLServerService(pool).getInvalidObjects();
    expect(obj).toEqual({
      object_name: 'dbo.sp_reporte', object_type: 'SQL_STORED_PROCEDURE', owner: 'dbo', status: 'INVALID',
      missing_object: 'dbo.Ventas2024', error_message: 'Referencia a dbo.Ventas2024, que no existe',
    });
    // Resuelve referencias sin esquema con OBJECT_ID para evitar falsos positivos
    expect(queries[0]).toMatch(/OBJECT_ID\(/);
    expect(queries[0]).toMatch(/referenced_database_name IS NULL/);
  });
});

describe('SQLServerService.updateStatistics', () => {
  it('usa sp_updatestats cuando hay permiso', async () => {
    const { pool, queries } = fakePool(() => []);
    const res = await new SQLServerService(pool).updateStatistics();
    expect(res.success).toBe(true);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(/sp_updatestats/);
  });

  it('sin permiso para sp_updatestats, actualiza tabla por tabla', async () => {
    const { pool, queries } = fakePool((sql) => {
      if (sql.includes('sp_updatestats')) throw new Error('User does not have permission to perform this action.');
      return [{ tables: 2 }];
    });
    const res = await new SQLServerService(pool).updateStatistics();
    expect(res).toEqual({ success: true, message: 'Estadísticas actualizadas en 2 tablas' });
    expect(queries[1]).toMatch(/UPDATE STATISTICS/);
  });

  it('otros errores se informan tal cual', async () => {
    const { pool } = fakePool(() => { throw new Error('Database is read-only'); });
    const res = await new SQLServerService(pool).updateStatistics();
    expect(res).toEqual({ success: false, message: 'Database is read-only' });
  });
});
