import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { DemoService } from '../src/services/DemoService';

describe('DemoService', () => {
  const start = new Date('2026-12-04T12:00:00Z');

  it('genera métricas dentro de rango', async () => {
    for (let i = 0; i < 200; i++) {
      const t = start.getTime() + i * 5000;
      const data = await new DemoService(start, () => t).getResourceMetrics();
      expect(data.cpu_usage).toBeGreaterThanOrEqual(2);
      expect(data.cpu_usage).toBeLessThanOrEqual(99);
      expect(data.memory_usage).toBeGreaterThan(5);
      for (const d of data.disk_usage) {
        expect(d.used_mb + d.free_mb).toBeCloseTo(d.total_mb, 1);
      }
    }
  });

  it('la curva de CPU es continua entre muestras de 5 s', async () => {
    let prev: number | null = null;
    for (let i = 0; i < 100; i++) {
      const t = start.getTime() + i * 5000;
      const { cpu_usage } = await new DemoService(start, () => t).getResourceMetrics();
      if (prev != null) expect(Math.abs(cpu_usage! - prev)).toBeLessThan(25);
      prev = cpu_usage;
    }
  });

  it('ordena el Top N por CPU total y respeta el límite', async () => {
    const top = await new DemoService(start, () => start.getTime()).getTopQueries(3);
    expect(top).toHaveLength(3);
    expect(top[0].total_cpu_time).toBeGreaterThanOrEqual(top[1].total_cpu_time);
  });

  it('el último respaldo nunca está en el futuro', async () => {
    const now = new Date('2026-12-04T01:00:00').getTime();
    const backup = await new DemoService(start, () => now).getLastBackup();
    expect(new Date(backup!.end_time).getTime()).toBeLessThan(now);
  });
});

describe('API en modo demo', () => {
  it('abre una sesión demo y responde métricas', async () => {
    vi.resetModules();
    const { app } = await import('../src/app');
    const s = await request(app).post('/api/connection/demo');
    expect(s.body.dbType).toBe('demo');
    const res = await request(app).get('/api/monitoring/resources').set('x-db-token', s.body.token);
    expect(res.status).toBe(200);
    expect(res.body.data.disk_usage.length).toBeGreaterThan(0);
    const status = await request(app).get(`/api/connection/status/${s.body.token}`);
    expect(status.body).toMatchObject({ connected: true, dbType: 'demo', database: 'TiendaCR' });
  });

  it('con DEMO_ONLY=true rechaza conexiones reales', async () => {
    vi.resetModules();
    process.env.DEMO_ONLY = 'true';
    try {
      const { app } = await import('../src/app');
      const cfg = await request(app).get('/api/connection/config');
      expect(cfg.body).toEqual({ demoOnly: true });
      const body = { dbType: 'sqlserver', host: '10.0.0.5', port: 1433, database: 'x', username: 'sa', password: 'x' };
      expect((await request(app).post('/api/connection/connect').send(body)).status).toBe(403);
      expect((await request(app).post('/api/connection/test-connection').send(body)).status).toBe(403);
      expect((await request(app).post('/api/connection/demo')).status).toBe(200);
    } finally {
      delete process.env.DEMO_ONLY;
    }
  });
});
