// back/src/services/OracleService.ts
import oracledb from 'oracledb';
import type { Pool, Connection } from 'oracledb';
import {
  IDatabaseService,
  ResourceMetrics,
  DiskUsage,
  TopQuery,
  BackupInfo,
  InvalidObject,
  ConnectionInfo,
  MaintenanceResult,
} from './interfaces/IDatabaseService';

// Filas como objetos { COLUMNA: valor }. Oracle devuelve los alias en mayúscula.
const OBJ = { outFormat: oracledb.OUT_FORMAT_OBJECT };
type Row = Record<string, any>;

const isMissingView = (error: unknown) => /ORA-00942/.test((error as Error)?.message ?? '');

// Todas las consultas del monitor llevan este comentario; el Top N las excluye.
const TAG = '/* db-monitor */';

// Las columnas DATE de Oracle no tienen zona horaria: se les agrega la del
// servidor (la de SYSTIMESTAMP) para que el navegador las muestre bien.
const withServerTz = (column: string) =>
  `FROM_TZ(CAST(${column} AS TIMESTAMP), TO_CHAR(SYSTIMESTAMP, 'TZH:TZM'))`;

export class OracleService implements IDatabaseService {
  constructor(private pool: Pool) {}

  // Toma una conexión del pool de la sesión y la devuelve al terminar.
  // Antes se abría y cerraba una conexión nueva en cada petición.
  private async withConnection<T>(fn: (conn: Connection) => Promise<T>): Promise<T> {
    const conn = await this.pool.getConnection();
    try {
      return await fn(conn);
    } finally {
      await conn.close();
    }
  }

  private async rows(conn: Connection, sqlText: string, binds: Row = {}): Promise<Row[]> {
    const result = await conn.execute<Row>(`${TAG} ${sqlText}`, binds, OBJ);
    return result.rows ?? [];
  }

  async getResourceMetrics(): Promise<ResourceMetrics> {
    return this.withConnection(async (conn) => ({
      cpu_usage: await this.cpuUsage(conn),
      memory_usage: await this.memoryUsage(conn),
      disk_usage: await this.tablespaceUsage(conn),
    }));
  }

  // CPU del servidor en %.
  // La versión anterior dividía 'parse time cpu' entre 'CPU used by this
  // session' (V$SYSSTAT), que es la fracción del CPU gastada en analizar SQL,
  // no el uso del CPU. V$SYSMETRIC trae la métrica ya calculada por Oracle
  // sobre la última ventana (15 s o 60 s); se toma la más corta.
  private async cpuUsage(conn: Connection): Promise<number | null> {
    try {
      const [row] = await this.rows(conn, `
        SELECT ROUND(value, 2) AS cpu_usage
        FROM v$sysmetric
        WHERE metric_name = 'Host CPU Utilization (%)'
        ORDER BY intsize_csec
        FETCH FIRST 1 ROW ONLY
      `);
      if (row?.CPU_USAGE != null) return Number(row.CPU_USAGE);
    } catch (error) {
      console.warn('V$SYSMETRIC no disponible:', (error as Error).message);
    }

    // Respaldo: promedio desde el arranque de la instancia (menos preciso)
    try {
      const [row] = await this.rows(conn, `
        SELECT ROUND(busy.value / NULLIF(busy.value + idle.value, 0) * 100, 2) AS cpu_usage
        FROM v$osstat busy, v$osstat idle
        WHERE busy.stat_name = 'BUSY_TIME' AND idle.stat_name = 'IDLE_TIME'
      `);
      return row?.CPU_USAGE != null ? Number(row.CPU_USAGE) : null;
    } catch (error) {
      console.warn('V$OSSTAT no disponible:', (error as Error).message);
      return null;
    }
  }

  // RAM física del servidor en uso, según el sistema operativo
  private async memoryUsage(conn: Connection): Promise<number | null> {
    try {
      const [row] = await this.rows(conn, `
        SELECT ROUND((tot.value - free.value) / tot.value * 100, 2) AS memory_usage
        FROM v$osstat tot, v$osstat free
        WHERE tot.stat_name = 'PHYSICAL_MEMORY_BYTES' AND free.stat_name = 'FREE_MEMORY_BYTES'
      `);
      return row?.MEMORY_USAGE != null ? Number(row.MEMORY_USAGE) : null;
    } catch (error) {
      console.warn('V$OSSTAT no disponible:', (error as Error).message);
      return null;
    }
  }

  // Espacio por tablespace.
  // - Tamaño = el máximo al que puede crecer: los datafiles con AUTOEXTEND
  //   crecen hasta MAXBYTES, así que medir contra el tamaño actual daba SYSTEM
  //   o SYSAUX al 98 % "críticos" cuando en realidad tienen espacio de sobra.
  // - LEFT JOIN: un tablespace lleno no tiene filas en DBA_FREE_SPACE y con
  //   JOIN normal desaparecía justo cuando más importa.
  private async tablespaceUsage(conn: Connection): Promise<DiskUsage[]> {
    try {
      const rows = await this.rows(conn, `
        SELECT
          df.tablespace_name AS name,
          ROUND(df.max_mb, 2) AS total_mb,
          ROUND(df.alloc_mb - NVL(fs.free_mb, 0), 2) AS used_mb,
          ROUND(df.max_mb - (df.alloc_mb - NVL(fs.free_mb, 0)), 2) AS free_mb,
          ROUND((df.alloc_mb - NVL(fs.free_mb, 0)) / df.max_mb * 100, 2) AS percent_used
        FROM (
          SELECT tablespace_name,
                 SUM(bytes) / 1024 / 1024 AS alloc_mb,
                 SUM(CASE WHEN autoextensible = 'YES' AND maxbytes > bytes THEN maxbytes ELSE bytes END)
                   / 1024 / 1024 AS max_mb
          FROM dba_data_files
          GROUP BY tablespace_name
        ) df
        LEFT JOIN (
          SELECT tablespace_name, SUM(bytes) / 1024 / 1024 AS free_mb
          FROM dba_free_space
          GROUP BY tablespace_name
        ) fs ON df.tablespace_name = fs.tablespace_name
        ORDER BY percent_used DESC
      `);
      return rows.map((r) => ({
        name: String(r.NAME),
        total_mb: Number(r.TOTAL_MB),
        used_mb: Number(r.USED_MB),
        free_mb: Number(r.FREE_MB),
        percent_used: Number(r.PERCENT_USED),
      }));
    } catch (error) {
      console.warn('DBA_DATA_FILES no disponible:', (error as Error).message);
      return [];
    }
  }

  // Top N de consultas por tiempo total de CPU (en microsegundos).
  // Se excluyen los esquemas del sistema, las consultas internas que hacen los
  // drivers y DBMS_STATS, las que se ejecutaron una sola vez y las del propio monitor.
  async getTopQueries(limit = 5): Promise<TopQuery[]> {
    return this.withConnection(async (conn) => {
      // program_id = paquete PL/SQL que lanzó la consulta (0 si vino de un
      // cliente). Las que lanzan paquetes de Oracle como DBMS_STATS son internas.
      const query = (prefix: 'dba' | 'all') => this.rows(conn, `
        SELECT
          SUBSTR(s.sql_text, 1, 500) AS query_text,
          s.executions AS execution_count,
          s.cpu_time AS total_cpu_time,
          ROUND(s.cpu_time / NULLIF(s.executions, 0), 2) AS avg_cpu_time,
          s.elapsed_time AS total_elapsed_time
        FROM v$sql s
        WHERE s.executions > 1                        -- como en SQL Server: se descartan las de una sola vez
          AND s.parsing_schema_name NOT IN ('SYS', 'SYSTEM', 'DBSNMP', 'SYSMAN')
          AND s.command_type IN (2, 3, 6, 7)          -- INSERT, SELECT, UPDATE, DELETE
          AND (s.program_id = 0 OR s.program_id NOT IN (
                SELECT o.object_id FROM ${prefix}_objects o
                WHERE o.owner IN ('SYS', 'SYSTEM', 'XDB', 'MDSYS', 'CTXSYS')))
          AND UPPER(s.sql_text) NOT LIKE '%SYS.%'     -- consultas de drivers al diccionario
          AND LOWER(s.sql_text) NOT LIKE '%dbms_stats%'
          AND LOWER(s.sql_text) NOT LIKE '%v$%'       -- vistas dinámicas (monitoreo, herramientas)
          AND UPPER(TRIM(s.sql_text)) <> 'SELECT 1 FROM DUAL'
          AND s.sql_text NOT LIKE '%/* db-monitor */%'
        ORDER BY s.cpu_time DESC
        FETCH FIRST :limit ROWS ONLY
      `, { limit });

      let rows: Row[];
      try {
        rows = await query('dba');
      } catch (error) {
        if (!isMissingView(error)) throw error;
        rows = await query('all');
      }

      return rows.map((r) => ({
        query_text: r.QUERY_TEXT,
        execution_count: Number(r.EXECUTION_COUNT),
        total_cpu_time: Number(r.TOTAL_CPU_TIME),
        avg_cpu_time: Number(r.AVG_CPU_TIME),
        total_elapsed_time: Number(r.TOTAL_ELAPSED_TIME),
      }));
    });
  }

  // Último respaldo exitoso registrado por RMAN
  async getLastBackup(): Promise<BackupInfo | null> {
    return this.withConnection(async (conn) => {
      const [row] = await this.rows(conn, `
        SELECT
          input_type AS backup_type,
          ${withServerTz('start_time')} AS start_time,
          ${withServerTz('end_time')} AS end_time,
          ROUND(output_bytes / 1024 / 1024, 2) AS backup_size_mb,
          status
        FROM v$rman_backup_job_details
        WHERE status LIKE 'COMPLETED%'
        ORDER BY end_time DESC
        FETCH FIRST 1 ROW ONLY
      `);
      if (!row) return null;
      return {
        backup_type: row.BACKUP_TYPE,
        start_time: row.START_TIME,
        end_time: row.END_TIME,
        backup_size_mb: Number(row.BACKUP_SIZE_MB),
        status: row.STATUS,
      };
    });
  }

  // Objetos con estado INVALID y su primer error de compilación.
  // Usa las vistas DBA_ (todos los esquemas); si el usuario no tiene permiso
  // (ORA-00942) cae a las ALL_ (lo que el usuario puede ver).
  async getInvalidObjects(): Promise<InvalidObject[]> {
    return this.withConnection(async (conn) => {
      const query = (prefix: 'dba' | 'all') => this.rows(conn, `
        SELECT
          o.owner,
          o.object_name,
          o.object_type,
          o.status,
          (SELECT MIN(e.text) KEEP (DENSE_RANK FIRST ORDER BY e.sequence)
             FROM ${prefix}_errors e
            WHERE e.owner = o.owner AND e.name = o.object_name AND e.type = o.object_type) AS error_message
        FROM ${prefix}_objects o
        WHERE o.status = 'INVALID'
          AND o.owner NOT IN ('SYS', 'SYSTEM')
        ORDER BY o.object_type, o.object_name
      `);

      let rows: Row[];
      try {
        rows = await query('dba');
      } catch (error) {
        if (!isMissingView(error)) throw error;
        rows = await query('all');
      }

      return rows.map((r) => ({
        object_name: r.OBJECT_NAME,
        object_type: r.OBJECT_TYPE,
        owner: r.OWNER,
        status: r.STATUS,
        error_message: r.ERROR_MESSAGE?.trim() || undefined,
      }));
    });
  }

  async getActiveConnections(): Promise<ConnectionInfo[]> {
    return this.withConnection(async (conn) => {
      const rows = await this.rows(conn, `
        SELECT
          sid AS session_id,
          username,
          machine AS host_name,
          program AS program_name,
          status,
          ${withServerTz('logon_time')} AS login_time
        FROM v$session
        WHERE type = 'USER' AND username IS NOT NULL
        ORDER BY logon_time DESC
      `);
      return rows.map((r) => ({
        session_id: Number(r.SESSION_ID),
        username: r.USERNAME,
        host_name: r.HOST_NAME,
        // Oracle guarda la ruta completa (C:\\Program Files\\nodejs\\node.exe): se deja el nombre
        program_name: String(r.PROGRAM_NAME ?? '').split(/[\\/]/).pop() ?? '',
        status: r.STATUS,
        login_time: r.LOGIN_TIME,
      }));
    });
  }

  // Recalcula las estadísticas del esquema del usuario conectado
  async updateStatistics(): Promise<MaintenanceResult> {
    try {
      await this.withConnection((conn) =>
        conn.execute(`${TAG}
          BEGIN
            DBMS_STATS.GATHER_SCHEMA_STATS(ownname => USER, cascade => TRUE);
          END;
        `),
      );
      return { success: true, message: 'Estadísticas actualizadas correctamente' };
    } catch (error) {
      return { success: false, message: (error as Error).message };
    }
  }
}
