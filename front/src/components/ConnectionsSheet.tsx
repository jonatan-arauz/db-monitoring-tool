import { api } from "../lib/api"
import { ago } from "../lib/format"
import type { ActiveConnection, Session } from "../lib/types"
import { usePolling } from "../hooks/usePolling"
import { Empty, ErrorNote, Sheet } from "./ui"

const STATUS: Record<string, string> = {
  running: "ejecutando",
  runnable: "en cola",
  sleeping: "en espera",
  ACTIVE: "ejecutando",
  INACTIVE: "en espera",
  KILLED: "terminada",
}

export function ConnectionsSheet({ session }: { session: Session }) {
  const { data, error, loading } = usePolling(
    () => api.get<ActiveConnection[]>("/api/monitoring/connections", session.token),
    15000,
  )
  const running = data?.filter((c) => /running|runnable|ACTIVE/.test(c.status)).length ?? 0

  return (
    <Sheet title="Conexiones activas" aside={data && `${data.length} sesiones, ${running} ejecutando`}>
      {error ? (
        <ErrorNote>No se pudieron leer las sesiones: {error}</ErrorNote>
      ) : loading ? (
        <Empty>Leyendo sesiones…</Empty>
      ) : !data?.length ? (
        <Empty>No hay sesiones de usuario conectadas.</Empty>
      ) : (
        <div className="overflow-x-auto -mx-4 px-4 sm:-mx-5 sm:px-5">
          <table className="w-full min-w-[34rem] text-[15px] font-stretch-[92%]">
            <thead>
              <tr className="text-left text-ink-2 border-b border-line">
                <th className="font-normal py-2 pr-4">Sesión</th>
                <th className="font-normal py-2 pr-4">Usuario</th>
                <th className="font-normal py-2 pr-4">Equipo</th>
                <th className="font-normal py-2 pr-4">Programa</th>
                <th className="font-normal py-2 pr-4">Estado</th>
                <th className="font-normal py-2">Conectada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((c) => {
                const active = /running|runnable|ACTIVE/.test(c.status)
                return (
                  <tr key={c.session_id}>
                    <td className="py-2 pr-4 text-ink-2">{c.session_id}</td>
                    <td className="py-2 pr-4 font-medium">{c.username}</td>
                    <td className="py-2 pr-4">{c.host_name}</td>
                    <td className="py-2 pr-4 max-w-[16rem] truncate" title={c.program_name}>{c.program_name}</td>
                    <td className="py-2 pr-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${active ? "bg-cpu" : "bg-ink/25"}`} aria-hidden />
                        {STATUS[c.status] ?? c.status}
                      </span>
                    </td>
                    <td className="py-2 text-ink-2 whitespace-nowrap">{ago(c.login_time)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Sheet>
  )
}
