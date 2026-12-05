// back/src/services/DemoService.ts
// Implementación de IDatabaseService con datos simulados de una base ficticia
// ("TiendaCR"). Permite probar el dashboard sin un SQL Server ni un Oracle, y
// publicar una demo sin exponer conexiones reales.
import {
  IDatabaseService,
  ResourceMetrics,
  TopQuery,
  BackupInfo,
  InvalidObject,
  ConnectionInfo,
  MaintenanceResult,
} from './interfaces/IDatabaseService';

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

// Ruido determinista a partir del tiempo, para que dos peticiones seguidas den
// una curva continua y no saltos aleatorios.
const wave = (t: number, periodS: number, phase = 0) => Math.sin((t / 1000 / periodS) * 2 * Math.PI + phase);

const HOUR = 3600 * 1000;

export class DemoService implements IDatabaseService {
  constructor(private sessionStart: Date, private now: () => number = Date.now) {}

  async getResourceMetrics(): Promise<ResourceMetrics> {
    const t = this.now();
    // Carga base con ciclos lentos y rápidos, y un pico cada ~3 minutos
    const spike = Math.max(0, wave(t, 180, 1.3)) ** 6 * 34;
    const cpu = 31 + 12 * wave(t, 97) + 6 * wave(t, 23, 0.7) + 3 * wave(t, 7, 2.1) + spike;
    const ram = 63 + 4 * wave(t, 240, 0.4) + 1.5 * wave(t, 31) + spike * 0.15;

    // El filegroup de datos crece un poco mientras la sesión está abierta
    const minutes = (t - this.sessionStart.getTime()) / 60000;
    const dataUsed = 3890 + minutes * 0.8;

    const files = [
      { name: 'PRIMARY', total_mb: 5120, used_mb: dataUsed },
      { name: 'INDICES', total_mb: 2048, used_mb: 1210 },
      { name: 'HISTORICO', total_mb: 4096, used_mb: 3790 },
      { name: 'LOG', total_mb: 1024, used_mb: 260 + 120 * (0.5 + 0.5 * wave(t, 300)) },
    ];

    return {
      cpu_usage: round2(clamp(cpu, 2, 99)),
      memory_usage: round2(clamp(ram, 5, 99)),
      disk_usage: files.map((f) => ({
        name: f.name,
        total_mb: f.total_mb,
        used_mb: round2(f.used_mb),
        free_mb: round2(f.total_mb - f.used_mb),
        percent_used: round2((f.used_mb / f.total_mb) * 100),
      })),
    };
  }

  async getTopQueries(limit = 5): Promise<TopQuery[]> {
    // Las ejecuciones aumentan con el tiempo para que el panel "se mueva"
    const k = 1 + (this.now() - this.sessionStart.getTime()) / HOUR;
    const queries: Array<[string, number, number]> = [
      [`SELECT c.cliente_id, c.nombre, SUM(f.total) AS total_anual
FROM ventas.factura f JOIN ventas.cliente c ON c.cliente_id = f.cliente_id
WHERE f.fecha >= DATEADD(YEAR, -1, GETDATE())
GROUP BY c.cliente_id, c.nombre ORDER BY total_anual DESC`, 412, 184_000],
      [`SELECT p.sku, p.descripcion, i.existencia
FROM inventario.producto p JOIN inventario.existencia i ON i.producto_id = p.producto_id
WHERE i.existencia < p.minimo`, 2_950, 9_800],
      [`UPDATE inventario.existencia SET existencia = existencia - @cantidad
WHERE producto_id = @producto_id AND bodega_id = @bodega_id`, 18_420, 1_150],
      [`SELECT * FROM ventas.factura_detalle WHERE descripcion LIKE '%' + @texto + '%'`, 640, 22_700],
      [`INSERT INTO ventas.factura (cliente_id, fecha, total) VALUES (@cliente_id, GETDATE(), @total)`, 9_310, 620],
      [`SELECT TOP 50 * FROM auditoria.bitacora ORDER BY fecha DESC`, 1_200, 3_100],
    ];

    return queries
      .map(([query_text, execs, avg]) => {
        const execution_count = Math.round(execs * k);
        const total = execution_count * avg;
        return {
          query_text,
          execution_count,
          total_cpu_time: total,
          avg_cpu_time: avg,
          total_elapsed_time: Math.round(total * 1.35),
        };
      })
      .sort((a, b) => b.total_cpu_time - a.total_cpu_time)
      .slice(0, limit);
  }

  async getLastBackup(): Promise<BackupInfo | null> {
    // Respaldo completo diario a las 2:00 a. m. (hora del servidor)
    const end = new Date(this.now());
    end.setHours(2, 14, 37, 0);
    if (end.getTime() > this.now()) end.setDate(end.getDate() - 1);
    const start = new Date(end.getTime() - 6 * 60 * 1000 - 12 * 1000);
    return {
      backup_type: 'Full',
      start_time: start,
      end_time: end,
      backup_size_mb: 3412.6,
      status: 'COMPLETED',
    };
  }

  async getInvalidObjects(): Promise<InvalidObject[]> {
    return [
      {
        object_name: 'ventas.sp_reporte_mensual',
        object_type: 'SQL_STORED_PROCEDURE',
        owner: 'ventas',
        status: 'INVALID',
        missing_object: 'ventas.resumen_2024',
        error_message: 'Referencia a ventas.resumen_2024, que no existe',
      },
      {
        object_name: 'inventario.v_productos_inactivos',
        object_type: 'VIEW',
        owner: 'inventario',
        status: 'INVALID',
        missing_object: 'inventario.producto_baja',
        error_message: 'Referencia a inventario.producto_baja, que no existe',
      },
    ];
  }

  async getActiveConnections(): Promise<ConnectionInfo[]> {
    const t = this.now();
    const ago = (min: number) => new Date(t - min * 60000);
    return [
      { session_id: 52, username: 'app_tienda', host_name: 'web-01', program_name: 'node-mssql', status: 'running', login_time: ago(2) },
      { session_id: 57, username: 'app_tienda', host_name: 'web-02', program_name: 'node-mssql', status: 'sleeping', login_time: ago(9) },
      { session_id: 61, username: 'reportes', host_name: 'bi-srv', program_name: 'Power BI', status: 'sleeping', login_time: ago(48) },
      { session_id: 64, username: 'dba_admin', host_name: 'LAPTOP-DBA', program_name: 'SSMS', status: 'sleeping', login_time: ago(75) },
      { session_id: 70, username: 'etl_job', host_name: 'etl-01', program_name: 'SQLAgent - Job', status: 'running', login_time: ago(131) },
    ];
  }

  async updateStatistics(): Promise<MaintenanceResult> {
    return { success: true, message: 'Estadísticas actualizadas en 38 tablas (simulado)' };
  }
}
