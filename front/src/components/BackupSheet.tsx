import { api } from "../lib/api"
import { ago, dateTime, size, levelText } from "../lib/format"
import type { BackupInfo, Session } from "../lib/types"
import { usePolling } from "../hooks/usePolling"
import { Empty, ErrorNote, RefreshButton, Sheet } from "./ui"

const TYPE: Record<string, string> = {
  Full: "Completo",
  Differential: "Diferencial",
  Log: "Bitácora (log)",
  DB_FULL: "Completo",
  DB_INCR: "Incremental",
  ARCHIVELOG: "Archive log",
}

// Antigüedad del último respaldo: hasta 24 h está bien, hasta 72 h es una
// advertencia y más que eso (o ninguno) es crítico
function freshness(end: string | null) {
  if (!end) return "alert" as const
  const hours = (Date.now() - new Date(end).getTime()) / 3600000
  return hours <= 24 ? ("ok" as const) : hours <= 72 ? ("warn" as const) : ("alert" as const)
}

export function BackupSheet({ session }: { session: Session }) {
  const { data, error, loading, refreshing, updatedAt, refresh } = usePolling(
    () => api.get<BackupInfo | null>("/api/monitoring/backup/last", session.token),
    60000,
  )
  const lv = freshness(data?.end_time ?? null)
  const seconds = data ? (new Date(data.end_time).getTime() - new Date(data.start_time).getTime()) / 1000 : 0

  return (
    <Sheet title="Último respaldo" aside={<RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt} />}>
      {error ? (
        <ErrorNote>No se pudo leer el historial de respaldos: {error}</ErrorNote>
      ) : loading ? (
        <Empty>Buscando el último respaldo…</Empty>
      ) : !data ? (
        <div>
          <p className="text-[28px] font-[700] font-stretch-[120%] text-alert">Sin respaldos</p>
          <p className="text-sm text-ink-2 mt-1">No hay ningún respaldo registrado para esta base de datos.</p>
        </div>
      ) : (
        <div>
          <p className={`text-[34px] leading-tight font-[720] font-stretch-[120%] tracking-[-0.01em] ${levelText[lv]}`}>
            {ago(data.end_time)}
          </p>
          {lv !== "ok" && (
            <p className={`text-sm ${levelText[lv]}`}>Tiene más de {lv === "warn" ? "24 horas" : "3 días"}.</p>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 mt-4 text-[15px]">
            <dt className="text-ink-2">Tipo</dt>
            <dd>{TYPE[data.backup_type] ?? data.backup_type}</dd>
            <dt className="text-ink-2">Terminó</dt>
            <dd>{dateTime(data.end_time)}</dd>
            <dt className="text-ink-2">Duración</dt>
            <dd>{seconds >= 60 ? `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s` : `${Math.round(seconds)} s`}</dd>
            <dt className="text-ink-2">Tamaño</dt>
            <dd>{size(data.backup_size_mb)}</dd>
            <dt className="text-ink-2">Estado</dt>
            <dd>{/COMPLETED/i.test(data.status) ? "Completado" : data.status}</dd>
          </dl>
        </div>
      )}
    </Sheet>
  )
}
