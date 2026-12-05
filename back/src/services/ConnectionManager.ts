// back/src/services/ConnectionManager.ts
import { randomUUID } from 'crypto';
import sql from 'mssql';
import oracledb from 'oracledb';
import { env } from '../config/env';
import type { ConnectionInfo, SessionData } from '../types/connection.types';

// Mismo marcador que en los servicios: el Top N no muestra las consultas del monitor
const TAG = '/* db-monitor */';

// Configuración del driver de SQL Server a partir de los datos del formulario
function mssqlConfig(info: ConnectionInfo): sql.config {
  return {
    user: info.username,
    password: info.password,
    server: info.host,
    port: info.port,
    database: info.database,
    options: {
      appName: 'DB Monitor', // así aparecen sus sesiones en sys.dm_exec_sessions
      encrypt: env.mssqlEncrypt,
      trustServerCertificate: !env.mssqlEncrypt,
    },
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
  };
}

function oracleConfig(info: ConnectionInfo): oracledb.PoolAttributes {
  return {
    user: info.username,
    password: info.password,
    connectString: `${info.host}:${info.port}/${info.database}`,
    poolMin: 0,
    poolMax: 4,
    poolIncrement: 1,
  };
}

export interface ServerInfo {
  server_name: string;
  database_name: string;
  version: string;
}

class ConnectionManager {
  private sessions = new Map<string, SessionData>();
  private readonly timeoutMs = env.sessionTimeoutMin * 60 * 1000;

  constructor() {
    // Revisa cada 5 minutos si hay sesiones inactivas. unref() evita que este
    // temporizador mantenga vivo el proceso (por ejemplo, en las pruebas).
    setInterval(() => this.closeExpired(), 5 * 60 * 1000).unref();
  }

  // Abre un pool propio para la sesión y devuelve el token que la identifica.
  // Antes se usaba sql.connect(), que comparte un único pool global en todo el
  // proceso: dos sesiones (o "probar conexión") se pisaban entre sí.
  async createSession(info: ConnectionInfo): Promise<string> {
    const token = randomUUID();
    const now = new Date();

    try {
      if (info.dbType === 'sqlserver') {
        const pool = await new sql.ConnectionPool(mssqlConfig(info)).connect();
        try {
          await pool.request().query(`${TAG} SELECT 1 AS ok`);
        } catch (error) {
          await pool.close();
          throw error;
        }
        this.sessions.set(token, {
          dbType: 'sqlserver', pool, host: info.host, database: info.database, createdAt: now, lastActivity: now,
        });
      } else {
        const pool = await oracledb.createPool(oracleConfig(info));
        try {
          const conn = await pool.getConnection();
          try {
            // DUAL es la tabla de una fila que Oracle usa para consultas de prueba
            await conn.execute(`${TAG} SELECT 1 FROM DUAL`);
          } finally {
            await conn.close();
          }
        } catch (error) {
          await pool.close(0);
          throw error;
        }
        this.sessions.set(token, {
          dbType: 'oracle', pool, host: info.host, database: info.database, createdAt: now, lastActivity: now,
        });
      }
    } catch (error) {
      throw new Error(`Error al conectar a ${info.dbType}: ${(error as Error).message}`);
    }

    console.log(`Sesión ${info.dbType} creada (${this.sessions.size} activas)`);
    return token;
  }

  // Sesión de demostración: no abre conexiones, usa DemoService
  createDemoSession(): string {
    const token = randomUUID();
    const now = new Date();
    this.sessions.set(token, {
      dbType: 'demo', host: 'demo', database: 'TiendaCR', createdAt: now, lastActivity: now,
    });
    return token;
  }

  // Prueba la conexión con un pool temporal que se cierra al terminar,
  // sin tocar las sesiones abiertas.
  async testConnection(info: ConnectionInfo): Promise<ServerInfo> {
    if (info.dbType === 'sqlserver') {
      const pool = await new sql.ConnectionPool(mssqlConfig(info)).connect();
      try {
        const result = await pool.request().query(`${TAG}
          SELECT @@SERVERNAME AS server_name, DB_NAME() AS database_name, @@VERSION AS version
        `);
        return result.recordset[0];
      } finally {
        await pool.close();
      }
    }

    const { poolMin, poolMax, poolIncrement, ...connAttrs } = oracleConfig(info);
    const conn = await oracledb.getConnection(connAttrs);
    try {
      const result = await conn.execute<{ SERVER_NAME: string; DATABASE_NAME: string; VERSION: string }>(
        `${TAG} SELECT instance_name AS server_name, SYS_CONTEXT('USERENV', 'DB_NAME') AS database_name, version
           FROM v$instance`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT },
      );
      const row = result.rows?.[0];
      return { server_name: row?.SERVER_NAME ?? '', database_name: row?.DATABASE_NAME ?? '', version: row?.VERSION ?? '' };
    } finally {
      await conn.close();
    }
  }

  getSession(token: string): SessionData | undefined {
    const session = this.sessions.get(token);
    if (session) session.lastActivity = new Date();
    return session;
  }

  async closeSession(token: string): Promise<void> {
    const session = this.sessions.get(token);
    if (!session) return;
    this.sessions.delete(token);
    try {
      if (session.dbType === 'sqlserver') {
        await session.pool.close();
      } else if (session.dbType === 'oracle') {
        // Espera hasta 10 s a que terminen las consultas en curso
        await session.pool.close(10);
      }
    } catch (error) {
      console.error('Error al cerrar el pool:', (error as Error).message);
    }
    console.log(`Sesión cerrada (${this.sessions.size} activas)`);
  }

  private async closeExpired(): Promise<void> {
    const now = Date.now();
    for (const [token, session] of this.sessions) {
      if (now - session.lastActivity.getTime() > this.timeoutMs) {
        console.log('Sesión cerrada por inactividad');
        await this.closeSession(token);
      }
    }
  }

  getActiveSessions(): number {
    return this.sessions.size;
  }
}

export default new ConnectionManager();
