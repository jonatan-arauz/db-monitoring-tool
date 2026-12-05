import { useEffect, useState } from "react"
import { api } from "../lib/api"
import { level, levelLabel, pct, type Level, levelText } from "../lib/format"
import type { ResourceMetrics, Session } from "../lib/types"
import { usePolling } from "../hooks/usePolling"
import { StripChart, type Sample } from "./StripChart"
import { ErrorNote } from "./ui"

const POLL_MS = 5000
const WINDOW_MS = 5 * 60 * 1000

function Readout({
  label,
  value,
  color,
  loaded,
  failed,
}: {
  label: string
  value: number | null
  color: string
  loaded: boolean // true si la API respondió (el null significa falta de permiso)
  failed: boolean // la consulta falló y todavía no hay datos
}) {
  const lv: Level = level(value)
  return (
    <div>
      <div className="flex items-center gap-2 text-[15px] text-ink-2">
        <span className="inline-block w-4 h-[3px] rounded-full" style={{ background: color }} aria-hidden />
        {label}
      </div>
      <div
        className="text-[38px] sm:text-[52px] leading-none whitespace-nowrap font-[750] font-stretch-[125%] tracking-[-0.02em] mt-1"
        style={{ color }}
        aria-live="polite"
      >
        {loaded ? pct(value) : "—"}
      </div>
      <div className={`text-sm mt-1.5 ${value == null ? "text-ink-2" : levelText[lv]}`}>
        {!loaded ? (failed ? "sin datos" : "leyendo…") : value == null ? "sin permiso para leer esta métrica" : `Uso ${levelLabel[lv]}`}
      </div>
    </div>
  )
}

// Parte superior del dashboard: lecturas actuales y registro de los últimos 5 minutos
export function ResourcesHero({
  session,
  onMetrics,
}: {
  session: Session
  onMetrics: (m: ResourceMetrics) => void
}) {
  const [history, setHistory] = useState<Sample[]>([])
  const { data, error } = usePolling(
    () => api.get<ResourceMetrics>("/api/monitoring/resources", session.token),
    POLL_MS,
  )

  useEffect(() => {
    if (!data) return
    onMetrics(data)
    const now = Date.now()
    setHistory((prev) =>
      [...prev, { time: now, cpu: data.cpu_usage, ram: data.memory_usage }].filter((s) => now - s.time <= WINDOW_MS + POLL_MS),
    )
  }, [data, onMetrics])

  return (
    <section aria-label="CPU y memoria" className="grid gap-6 lg:grid-cols-[220px_1fr] items-start">
      <div className="flex lg:flex-col gap-8 lg:gap-7 lg:pt-2">
        <Readout label="CPU" value={data?.cpu_usage ?? null} color="var(--cpu)" loaded={!!data} failed={!!error} />
        <Readout label="Memoria RAM" value={data?.memory_usage ?? null} color="var(--ram)" loaded={!!data} failed={!!error} />
      </div>
      <div className="min-w-0">
        <StripChart samples={history} windowMs={WINDOW_MS} />
        <p className="text-sm text-ink-2 mt-1 pl-[34px]">
          Una muestra cada {POLL_MS / 1000} s.
          {session.dbType === "sqlserver" && " SQL Server registra el CPU una vez por minuto, por eso esa línea avanza en escalones."}
          {session.dbType === "oracle" && " Oracle recalcula el CPU cada 15 segundos."}
        </p>
        {error && <div className="mt-3 pl-[34px]"><ErrorNote>No se pudieron leer las métricas: {error}</ErrorNote></div>}
      </div>
    </section>
  )
}
