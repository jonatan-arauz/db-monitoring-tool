// back/src/app.ts
// Aplicación Express sin levantar el servidor, para poder probarla.
import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import connectionRoutes from './routes/connection.routes';
import monitoringRoutes from './routes/monitoring.routes';
import maintenanceRoutes from './routes/maintenance.routes';

export const app = express();

// En desarrollo el frontend llama a /api a través del proxy de Vite, así que
// CORS solo importa si el frontend se sirve desde otro origen (CORS_ORIGIN).
app.use(cors({
  origin: env.corsOrigins,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-db-token'],
}));
app.use(express.json({ limit: '100kb' }));

app.use((req, _res, next) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/connection', connectionRoutes);
app.use('/api/monitoring', monitoringRoutes);
app.use('/api/maintenance', maintenanceRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Ruta no encontrada' });
});
