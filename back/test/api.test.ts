import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

// Drivers simulados: se verifica que cada sesión cree su propio pool
const mssqlPools: any[] = [];
vi.mock('mssql', () => {
  class ConnectionPool {
    closed = false;
    constructor(public config: any) { mssqlPools.push(this); }
    async connect() { return this; }
    request() {
      return {
        input() { return this; },
        query: async () => ({ recordset: [{ server_name: 'SRV', database_name: this.config.database, version: '16' }] }),
      };
    }
    async close() { this.closed = true; }
  }
  const sql = { ConnectionPool, Int: 'Int' };
  return { default: sql, ...sql };
});
vi.mock('oracledb', () => ({ default: { OUT_FORMAT_OBJECT: 4002, createPool: vi.fn(), getConnection: vi.fn() } }));

const { app } = await import('../src/app');

const body = (database: string) => ({
  dbType: 'sqlserver', host: 'localhost', port: 1433, database, username: 'sa', password: 'x',
});

describe('API de conexión', () => {
  beforeEach(() => { mssqlPools.length = 0; });

  it('responde 400 con datos inválidos', async () => {
    const res = await request(app).post('/api/connection/connect').send({ dbType: 'sqlserver' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('cada sesión tiene su pool y "probar conexión" no cierra las sesiones abiertas', async () => {
    const a = await request(app).post('/api/connection/connect').send(body('ventas'));
    const b = await request(app).post('/api/connection/connect').send(body('rrhh'));
    expect(a.body.token).not.toBe(b.body.token);
    expect(mssqlPools).toHaveLength(2);

    const test = await request(app).post('/api/connection/test-connection').send(body('otra'));
    expect(test.body.data.database_name).toBe('otra');
    expect(mssqlPools).toHaveLength(3);
    expect(mssqlPools[2].closed).toBe(true);   // el pool de prueba se cierra
    expect(mssqlPools[0].closed).toBe(false);  // las sesiones siguen abiertas
    expect(mssqlPools[1].closed).toBe(false);

    await request(app).post('/api/connection/disconnect').send({ token: a.body.token });
    expect(mssqlPools[0].closed).toBe(true);
    expect(mssqlPools[1].closed).toBe(false);
  });

  it('las rutas de monitoreo exigen un token válido', async () => {
    const none = await request(app).get('/api/monitoring/resources');
    expect(none.status).toBe(401);
    const bad = await request(app).get('/api/monitoring/resources').set('x-db-token', 'no-existe');
    expect(bad.status).toBe(401);
  });

  it('acota el límite del Top N', async () => {
    const s = await request(app).post('/api/connection/connect').send(body('ventas'));
    const res = await request(app).get('/api/monitoring/queries/top?limit=100000').set('x-db-token', s.body.token);
    expect(res.status).toBe(200);
  });
});

describe('API de mantenimiento', () => {
  it('si la actualización de estadísticas falla, responde 500 con el motivo', async () => {
    const s = await request(app).post('/api/connection/connect').send(body('ventas'));
    const { SQLServerService } = await import('../src/services/SQLServerService');
    const spy = vi.spyOn(SQLServerService.prototype, 'updateStatistics')
      .mockResolvedValue({ success: false, message: 'User does not have permission to perform this action.' });
    const res = await request(app).post('/api/maintenance/statistics/update').set('x-db-token', s.body.token);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: 'User does not have permission to perform this action.' });
    spy.mockRestore();
  });
});
