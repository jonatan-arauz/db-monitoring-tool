// back/src/services/SQLServerService.ts
import sql, { ConnectionPool } from 'mssql';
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

const round2 = (n: number) => Math.round(n * 100) / 100;

// Todas las consultas del monitor llevan este comentario; el Top N las excluye
// para no mostrarse a sí mismo.
const TAG = '/* db-monitor */';

// SQL Server guarda fechas como datetime en la hora local del servidor, sin zona.
// El driver las leería como UTC (6 h de diferencia en Costa Rica); con
// TODATETIMEOFFSET se les agrega el desfase del servidor y llegan bien.
const localToOffset = (column: string) =>
  `TODATETIMEOFFSET(${column}, DATEPART(TZOFFSET, SYSDATETIMEOFFSET()))`;

export class SQLServerService implements IDatabaseService {
  constructor(private pool: ConnectionPool) {}

  async getResourceMetrics(): Promise<ResourceMetrics> {
    // Cada métrica se consulta por separado: si una falla (permisos, versión),
    // las otras se muestran igual.
    const [cpu, memory, disk] = await Promise.all([
      this.cpuUsage().catch((e) => this.warn('CPU', e, null)),
      this.memoryUsage().catch((e) => this.warn('RAM', e, null)),
      this.diskUsage().catch((e) => this.warn('espacio', e, [] as DiskUsage[])),
    ]);
    return { cpu_usage: cpu, memory_usage: memory, disk_usage: disk };
  }

  private warn<T>(what: string, error: unknown, fallback: T): T {
    console.warn(`No se pudo leer ${what}:`, (error as Error).message);
    return fallback;
  }

  // CPU: porcentaje de CPU que usa el proceso de SQL Server. El ring buffer
  // del scheduler guarda una muestra por minuto; se toma la más reciente.
  private async cpuUsage(): Promise<number | null> {
    const result = await this.pool.request().query(`${TAG}
      SELECT TOP 1
        record.value('(./Record/SchedulerMonitorEvent/SystemHealth/ProcessUtilization)[1]', 'int') AS cpu_usage
      FROM (
        SELECT timestamp, CAST(record AS XML) AS record
        FROM sys.dm_os_ring_buffers
        WHERE ring_buffer_type = N'RING_BUFFER_SCHEDULER_MONITOR'
          AND record LIKE N'%<SystemHealth>%'
      ) AS rb
      ORDER BY timestamp DESC
    `);
    const value = result.recordset[0]?.cpu_usage;
    return value == null ? null : Number(value);
  }

  // RAM: memoria física del servidor en uso
  private async memoryUsage(): Promise<number | null> {
    const result = await this.pool.request().query(`${TAG}
      SELECT CAST((total_physical_memory_kb - available_physical_memory_kb) * 100.0
                  / total_physical_memory_kb AS DECIMAL(5,2)) AS memory_usage
      FROM sys.dm_os_sys_memory
    `);
    const value = result.recordset[0]?.memory_usage;
    return value == null ? null : Number(value);
  }

  // Espacio por filegroup de la base conectada (el log aparece aparte).
  // FILEPROPERTY(..., 'SpaceUsed') solo funciona con archivos de la base
  // actual; por eso se usa sys.database_files y no sys.master_files.
  // COLLATE DATABASE_DEFAULT: los nombres del catálogo y el texto 'LOG' pueden
  // tener intercalaciones distintas (por ejemplo Latin1_General_CI_AS_KS_WS y
  // Modern_Spanish_CI_AS) y SQL Server no los mezcla sin indicarlo.
  private async diskUsage(): Promise<DiskUsage[]> {
    const result = await this.pool.request().query(`${TAG}
      SELECT
        name,
        CAST(SUM(size_pages) * 8.0 / 1024 AS DECIMAL(12,2)) AS total_mb,
        CAST(SUM(used_pages) * 8.0 / 1024 AS DECIMAL(12,2)) AS used_mb
      FROM (
        SELECT
          CASE WHEN f.type = 1 THEN N'LOG' COLLATE DATABASE_DEFAULT
               ELSE COALESCE(fg.name COLLATE DATABASE_DEFAULT, f.type_desc COLLATE DATABASE_DEFAULT)
          END AS name,
          CAST(f.size AS BIGINT) AS size_pages,
          CAST(FILEPROPERTY(f.name, 'SpaceUsed') AS BIGINT) AS used_pages
        FROM sys.database_files f
        LEFT JOIN sys.filegroups fg ON f.data_space_id = fg.data_space_id
      ) AS files
      GROUP BY name
      ORDER BY name
    `);

    return result.recordset.map((d: any): DiskUsage => {
      const total = Number(d.total_mb) || 0;
      const used = Number(d.used_mb) || 0;
      return {
        name: String(d.name),
        total_mb: total,
        used_mb: used,
        free_mb: round2(total - used),
        percent_used: total > 0 ? round2((used / total) * 100) : 0,
      };
    });
  }

  // Top N de consultas por tiempo total de CPU (en microsegundos), de la base
  // conectada. Se filtra por la base en que se compiló cada plan; si no, salen
  // las consultas internas de SSMS y de otras bases.
  async getTopQueries(limit = 5): Promise<TopQuery[]> {
    const result = await this.pool
      .request()
      .input('limit', sql.Int, limit)
      .query(`${TAG}
        SELECT TOP (@limit)
          SUBSTRING(qt.text, (qs.statement_start_offset / 2) + 1,
            ((CASE qs.statement_end_offset
                WHEN -1 THEN DATALENGTH(qt.text)
                ELSE qs.statement_end_offset
              END - qs.statement_start_offset) / 2) + 1) AS query_text,
          qs.execution_count,
          qs.total_worker_time AS total_cpu_time,
          qs.total_worker_time / qs.execution_count AS avg_cpu_time,
          qs.total_elapsed_time
        FROM sys.dm_exec_query_stats qs
        CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) qt
        CROSS APPLY sys.dm_exec_plan_attributes(qs.plan_handle) pa
        WHERE pa.attribute = 'dbid'
          AND CONVERT(INT, pa.value) = DB_ID()           -- solo la base conectada
          AND qt.text NOT LIKE '%/* db-monitor */%'      -- sin las consultas del monitor
          AND qs.execution_count > 1
        ORDER BY qs.total_worker_time DESC
      `);

    return result.recordset.map((row: any) => ({
      query_text: row.query_text,
      execution_count: Number(row.execution_count),
      total_cpu_time: Number(row.total_cpu_time),
      avg_cpu_time: Number(row.avg_cpu_time),
      total_elapsed_time: Number(row.total_elapsed_time),
    }));
  }

  // Último respaldo de la base conectada. msdb.dbo.backupset solo registra
  // respaldos que terminaron bien.
  async getLastBackup(): Promise<BackupInfo | null> {
    const result = await this.pool.request().query(`${TAG}
      SELECT TOP 1
        CASE type
          WHEN 'D' THEN 'Full'
          WHEN 'I' THEN 'Differential'
          WHEN 'L' THEN 'Log'
          ELSE 'Other'
        END AS backup_type,
        ${localToOffset('backup_start_date')} AS start_time,
        ${localToOffset('backup_finish_date')} AS end_time,
        CAST(backup_size / 1024.0 / 1024.0 AS DECIMAL(12,2)) AS backup_size_mb,
        'COMPLETED' AS status
      FROM msdb.dbo.backupset
      WHERE database_name = DB_NAME()
      ORDER BY backup_finish_date DESC
    `);

    const row = result.recordset[0];
    return row ? { ...row, backup_size_mb: Number(row.backup_size_mb) } : null;
  }

  // Procedimientos, funciones, vistas y triggers que referencian objetos que
  // ya no existen (dependencias rotas).
  //
  // Una referencia sin esquema (SELECT * FROM Tabla) queda "caller dependent"
  // y SQL Server deja referenced_id en NULL aunque la tabla exista. Por eso se
  // resuelve el nombre con OBJECT_ID() en el esquema del objeto y en dbo, y se
  // ignoran las referencias a otras bases o servidores y a tipos de datos.
  async getInvalidObjects(): Promise<InvalidObject[]> {
    const result = await this.pool.request().query(`${TAG}
      SELECT DISTINCT
        OBJECT_SCHEMA_NAME(d.referencing_id) AS owner,
        OBJECT_SCHEMA_NAME(d.referencing_id) + '.' + OBJECT_NAME(d.referencing_id) AS object_name,
        o.type_desc AS object_type,
        COALESCE(d.referenced_schema_name + '.', '') + d.referenced_entity_name AS missing_object
      FROM sys.sql_expression_dependencies d
      JOIN sys.objects o ON o.object_id = d.referencing_id
      WHERE o.is_ms_shipped = 0
        AND o.type IN ('P', 'FN', 'IF', 'TF', 'V', 'TR')
        AND d.referenced_class = 1
        AND d.referenced_server_name IS NULL
        AND d.referenced_database_name IS NULL
        AND d.referenced_id IS NULL
        AND OBJECT_ID(QUOTENAME(COALESCE(d.referenced_schema_name, OBJECT_SCHEMA_NAME(d.referencing_id)))
                      + '.' + QUOTENAME(d.referenced_entity_name)) IS NULL
        AND (d.referenced_schema_name IS NOT NULL
             OR OBJECT_ID('dbo.' + QUOTENAME(d.referenced_entity_name)) IS NULL)
      ORDER BY object_type, object_name
    `);

    return result.recordset.map((row: any) => ({
      object_name: row.object_name,
      object_type: row.object_type,
      owner: row.owner,
      status: 'INVALID',
      missing_object: row.missing_object,
      error_message: `Referencia a ${row.missing_object}, que no existe`,
    }));
  }

  async getActiveConnections(): Promise<ConnectionInfo[]> {
    const result = await this.pool.request().query(`${TAG}
      SELECT
        session_id,
        login_name AS username,
        host_name,
        program_name,
        status,
        ${localToOffset('login_time')} AS login_time
      FROM sys.dm_exec_sessions
      WHERE is_user_process = 1
      ORDER BY login_time DESC
    `);
    return result.recordset;
  }

  // Recalcula las estadísticas de las tablas de la base.
  // sp_updatestats solo actualiza las que cambiaron, pero exige ser sysadmin o
  // el dueño de la base (dbo); un miembro de db_owner recibe "User does not have
  // permission". En ese caso se recorre cada tabla con UPDATE STATISTICS, que
  // sí está permitido con db_owner.
  async updateStatistics(): Promise<MaintenanceResult> {
    try {
      await this.pool.request().query(`${TAG} EXEC sp_updatestats`);
      return { success: true, message: 'Estadísticas actualizadas correctamente (sp_updatestats)' };
    } catch (error) {
      if (!/permission/i.test((error as Error).message)) {
        return { success: false, message: (error as Error).message };
      }
    }

    try {
      const result = await this.pool.request().query(`${TAG}
        DECLARE @sql NVARCHAR(MAX) = N'';
        SELECT @sql += N'UPDATE STATISTICS ' + QUOTENAME(s.name) + N'.' + QUOTENAME(t.name) + N';'
        FROM sys.tables t
        JOIN sys.schemas s ON s.schema_id = t.schema_id
        WHERE t.is_ms_shipped = 0;
        EXEC sp_executesql @sql;
        SELECT COUNT(*) AS tables FROM sys.tables WHERE is_ms_shipped = 0;
      `);
      const tables = Number(result.recordset?.[0]?.tables ?? 0);
      return { success: true, message: `Estadísticas actualizadas en ${tables} ${tables === 1 ? 'tabla' : 'tablas'}` };
    } catch (error) {
      return { success: false, message: (error as Error).message };
    }
  }
}
