// Tipos que devuelve la API (back/src/services/interfaces/IDatabaseService.ts)

export type DbType = "sqlserver" | "oracle" | "demo"

export interface DiskUsage {
  name: string
  total_mb: number
  used_mb: number
  free_mb: number
  percent_used: number
}

export interface ResourceMetrics {
  cpu_usage: number | null
  memory_usage: number | null
  disk_usage: DiskUsage[]
}

export interface TopQuery {
  query_text: string
  execution_count: number
  total_cpu_time: number // microsegundos
  avg_cpu_time: number // microsegundos
  total_elapsed_time: number // microsegundos
}

export interface BackupInfo {
  backup_type: string
  start_time: string
  end_time: string
  backup_size_mb: number
  status: string
}

export interface InvalidObject {
  object_name: string
  object_type: string
  owner?: string
  status: string
  error_message?: string
  missing_object?: string
}

export interface ActiveConnection {
  session_id: number
  username: string
  host_name: string
  program_name: string
  status: string
  login_time: string
}

export interface Session {
  token: string
  dbType: DbType
  host: string
  database: string
  startedAt: number
}

export interface ConnectionForm {
  dbType: "sqlserver" | "oracle"
  host: string
  port: string
  database: string
  username: string
  password: string
}
