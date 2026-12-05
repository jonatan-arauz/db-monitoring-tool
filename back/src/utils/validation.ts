// back/src/utils/validation.ts
import type { ConnectionInfo, DatabaseType } from '../types/connection.types';

// Error de datos de entrada: las rutas lo responden con 400 en lugar de 500
export class ValidationError extends Error {}

const DB_TYPES: DatabaseType[] = ['sqlserver', 'oracle'];

// Valida y normaliza el cuerpo de /connect y /test-connection
export function parseConnectionInfo(body: any): ConnectionInfo {
  const { dbType, host, port, database, username, password } = body ?? {};

  if (!DB_TYPES.includes(dbType)) {
    throw new ValidationError('dbType debe ser "sqlserver" u "oracle"');
  }
  for (const [field, value] of Object.entries({ host, database, username, password })) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new ValidationError(`El campo "${field}" es obligatorio`);
    }
  }
  const portNumber = Number(port);
  if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    throw new ValidationError('El puerto debe ser un número entre 1 y 65535');
  }

  return {
    dbType,
    host: host.trim(),
    port: portNumber,
    database: database.trim(),
    username: username.trim(),
    password,
  };
}

// Límite del Top N de consultas: entero entre 1 y 50 (5 por defecto)
export function parseLimit(value: unknown, fallback = 5, max = 50): number {
  const n = Number.parseInt(String(value), 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, 1), max);
}
