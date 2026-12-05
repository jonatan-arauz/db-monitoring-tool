// back/src/config/env.ts
// Configuración leída de variables de entorno (archivo .env en desarrollo).
import 'dotenv/config';

const list = (value: string | undefined, fallback: string[]) =>
  value ? value.split(',').map((v) => v.trim()).filter(Boolean) : fallback;

export const env = {
  port: Number(process.env.PORT) || 3000,
  corsOrigins: list(process.env.CORS_ORIGIN, ['http://localhost:5174']),
  // Minutos de inactividad antes de cerrar una sesión
  sessionTimeoutMin: Number(process.env.SESSION_TIMEOUT_MIN) || 30,
  // SQL Server: cifrar la conexión (true en Azure SQL o servidores con TLS)
  mssqlEncrypt: process.env.MSSQL_ENCRYPT === 'true',
  // true en una instancia pública: solo se permite el modo demo y se rechazan
  // conexiones a servidores reales (evita usar la API como puente a otras bases)
  demoOnly: process.env.DEMO_ONLY === 'true',
};
