import { useEffect } from "react"
import { api } from "../lib/api"
import { duration, int } from "../lib/format"
import type { Session, TopQuery } from "../lib/types"
import { usePolling } from "../hooks/usePolling"
import { Empty, ErrorNote, RefreshButton, Sheet } from "./ui"

// Top 5 por tiempo total de CPU. Es un ranking, por eso la lista va numerada.
export function QueriesSheet({ session, refreshKey }: { session: Session; refreshKey: number }) {
  const { data, error, loading, refreshing, updatedAt, refresh } = usePolling(
    () => api.get<TopQuery[]>("/api/monitoring/queries/top?limit=5", session.token),
    30000,
  )
  // Después de actualizar estadísticas se vuelve a consultar
  useEffect(() => {
    if (refreshKey) refresh()
  }, [refreshKey, refresh])

  const max = Math.max(1, ...(data ?? []).map((q) => q.total_cpu_time))

  return (
    <Sheet
      title="Consultas que más CPU consumen"
      aside={<RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt} />}
    >
      {error ? (
        <ErrorNote>No se pudieron leer las consultas: {error}</ErrorNote>
      ) : loading ? (
        <Empty>Analizando el caché de consultas…</Empty>
      ) : !data?.length ? (
        <Empty>El motor todavía no tiene consultas registradas. Ejecutá algunas y volvé a actualizar.</Empty>
      ) : (
        <ol className="divide-y divide-line">
          {data.map((q, i) => (
            <li key={i} className="grid grid-cols-[2rem_1fr] gap-x-3 py-3 first:pt-0 last:pb-0">
              <span className="text-[22px] font-[700] font-stretch-[125%] text-ink-2 leading-none pt-1">{i + 1}</span>
              <div className="min-w-0">
                <details className="group">
                  <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <code className="block font-mono text-[13px] leading-5 text-ink line-clamp-2 group-open:hidden whitespace-pre-wrap break-words">
                      {q.query_text.replace(/\s+/g, " ").trim()}
                    </code>
                    <span className="text-xs text-ink-2 group-open:hidden">Ver completa</span>
                    <span className="text-xs text-ink-2 hidden group-open:inline">Ocultar</span>
                  </summary>
                  <pre className="mt-1 font-mono text-[13px] leading-5 whitespace-pre-wrap break-words bg-ink/5 rounded p-3">
                    {q.query_text.trim()}
                  </pre>
                </details>
                <div className="mt-2 h-1.5 rounded-sm bg-ink/10 overflow-hidden" role="presentation">
                  <div className="h-full bg-cpu" style={{ width: `${(q.total_cpu_time / max) * 100}%` }} />
                </div>
                <dl className="flex flex-wrap gap-x-6 gap-y-1 mt-1.5 text-sm">
                  <div className="flex gap-1.5"><dt className="text-ink-2">CPU total</dt><dd className="font-semibold">{duration(q.total_cpu_time)}</dd></div>
                  <div className="flex gap-1.5"><dt className="text-ink-2">Promedio</dt><dd>{duration(q.avg_cpu_time)}</dd></div>
                  <div className="flex gap-1.5"><dt className="text-ink-2">Ejecuciones</dt><dd>{int(q.execution_count)}</dd></div>
                </dl>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  )
}
