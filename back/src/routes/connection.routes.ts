// back/src/routes/connection.routes.ts
import { Router, Response } from 'express';
import ConnectionManager from '../services/ConnectionManager';
import { parseConnectionInfo, ValidationError } from '../utils/validation';
import { env } from '../config/env';

const router = Router();

const sendError = (res: Response, error: unknown) => {
  const status = error instanceof ValidationError ? 400 : 500;
  res.status(status).json({ success: false, error: (error as Error).message });
};

const DEMO_ONLY_ERROR = 'Esta instancia solo permite el modo demo';

// Indica al frontend qué modos están disponibles
router.get('/config', (_req, res) => {
  res.json({ demoOnly: env.demoOnly });
});

// Abre una sesión con datos simulados
router.post('/demo', (_req, res) => {
  const token = ConnectionManager.createDemoSession();
  res.json({ success: true, token, dbType: 'demo', host: 'demo', database: 'TiendaCR' });
});

// Abre una sesión (pool propio) y devuelve el token que la identifica
router.post('/connect', async (req, res) => {
  if (env.demoOnly) return res.status(403).json({ success: false, error: DEMO_ONLY_ERROR });
  try {
    const info = parseConnectionInfo(req.body);
    const token = await ConnectionManager.createSession(info);
    res.json({
      success: true, token, message: 'Conexión exitosa',
      dbType: info.dbType, host: info.host, database: info.database,
    });
  } catch (error) {
    sendError(res, error);
  }
});

// Indica si una sesión sigue activa
router.get('/status/:token', (req, res) => {
  const session = ConnectionManager.getSession(req.params.token);
  if (session) {
    res.json({
      connected: true,
      dbType: session.dbType,
      host: session.host,
      database: session.database,
      createdAt: session.createdAt,
      lastActivity: session.lastActivity,
    });
  } else {
    res.json({ connected: false });
  }
});

// Cierra la sesión y su pool
router.post('/disconnect', async (req, res) => {
  try {
    const token = req.body?.token ?? req.headers['x-db-token'];
    if (typeof token === 'string') await ConnectionManager.closeSession(token);
    res.json({ success: true, message: 'Desconectado correctamente' });
  } catch (error) {
    sendError(res, error);
  }
});

// Prueba la conexión y devuelve datos básicos del servidor, sin abrir sesión
router.post('/test-connection', async (req, res) => {
  if (env.demoOnly) return res.status(403).json({ success: false, error: DEMO_ONLY_ERROR });
  try {
    const info = parseConnectionInfo(req.body);
    const data = await ConnectionManager.testConnection(info);
    res.json({ success: true, dbType: info.dbType, data });
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
