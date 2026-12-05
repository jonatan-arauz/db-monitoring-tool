// back/src/types/connection.types.ts
import type { ConnectionPool } from 'mssql';
import type { Pool as OraclePool } from 'oracledb';

export type DatabaseType = 'sqlserver' | 'oracle';
export type SessionType = DatabaseType | 'demo';

// Datos que envía el frontend para abrir una conexión
export interface ConnectionInfo {
  dbType: DatabaseType;
  host: string;
  port: number;
  database: string; // Nombre de la BD (SQL Server) o Service Name (Oracle)
  username: string;
  password: string;
}

// Sesión activa. Cada sesión tiene su propio pool de conexiones; la contraseña
// no se guarda aquí, solo la conoce el driver dentro del pool.
interface BaseSession {
  host: string;
  database: string;
  createdAt: Date;
  lastActivity: Date;
}

export interface SQLServerSession extends BaseSession {
  dbType: 'sqlserver';
  pool: ConnectionPool;
}

export interface OracleSession extends BaseSession {
  dbType: 'oracle';
  pool: OraclePool;
}

// Modo demo: datos simulados, sin base de datos real
export interface DemoSession extends BaseSession {
  dbType: 'demo';
}

export type SessionData = SQLServerSession | OracleSession | DemoSession;
