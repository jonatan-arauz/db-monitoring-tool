// back/src/services/interfaces/IDatabaseService.ts

// Definición de las interfaces y tipos que deben implementar los servicios de base de datos de manera uniforme y estandarizada
// cpu_usage y memory_usage son porcentajes (0-100); null si el usuario no
// tiene permisos para leer la métrica o el motor no la expone.
export interface ResourceMetrics {
  cpu_usage: number | null;
  memory_usage: number | null;
  disk_usage: DiskUsage[];
}

export interface DiskUsage {
  name: string;
  total_mb: number;
  used_mb: number;
  free_mb: number;
  percent_used: number;
}

// Tiempos en microsegundos (así los reportan ambos motores)
export interface TopQuery {
  query_text: string;
  execution_count: number;
  total_cpu_time: number;
  avg_cpu_time: number;
  total_elapsed_time: number;
}

export interface BackupInfo {
  backup_type: string;
  start_time: Date;
  end_time: Date;
  backup_size_mb: number;
  status: string;
}

export interface InvalidObject {
  object_name: string;
  object_type: string;
  owner?: string;
  status: string;
  error_message?: string;   // Primer error de compilación (Oracle) o referencia rota (SQL Server)
  missing_object?: string;  // SQL Server: objeto referenciado que ya no existe
}

export interface ConnectionInfo {
  session_id: number;
  username: string;
  host_name: string;
  program_name: string;
  status: string;
  login_time: Date;
}

export interface MaintenanceResult {
  success: boolean;
  message: string;
}

// La interfaz principal que ambos servicios deben implementar
export interface IDatabaseService {
  getResourceMetrics(): Promise<ResourceMetrics>;
  getTopQueries(limit: number): Promise<TopQuery[]>;
  getLastBackup(): Promise<BackupInfo | null>;
  getInvalidObjects(): Promise<InvalidObject[]>;
  getActiveConnections(): Promise<ConnectionInfo[]>;
  updateStatistics(): Promise<MaintenanceResult>;
}