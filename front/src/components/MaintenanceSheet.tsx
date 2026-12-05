import { useState } from "react"
import { api } from "../lib/api"
import type { InvalidObject, Session } from "../lib/types"
import { usePolling } from "../hooks/usePolling"
import { Button, Empty, ErrorNote, RefreshButton, Sheet } from "./ui"

const TYPE: Record<string, string> = {
  SQL_STORED_PROCEDURE: "procedimiento",
  SQL_SCALAR_FUNCTION: "función",
  SQL_INLINE_TABLE_VALUED_FUNCTION: "función de tabla",
  SQL_TABLE_VALUED_FUNCTION: "función de tabla",
  VIEW: "vista",
  SQL_TRIGGER: "trigger",
  PROCEDURE: "procedimiento",
  FUNCTION: "función",
  PACKAGE: "paquete",
  "PACKAGE BODY": "cuerpo de paquete",
  TRIGGER: "trigger",
  SYNONYM: "sinónimo",
}

export function MaintenanceSheet({ session, onStatsUpdated }: { session: Session; onStatsUpdated: () => void }) {
  const invalid = usePolling(() => api.get<InvalidObject[]>("/api/monitoring/objects/invalid", session.token))
  const [stats, setStats] = useState<{ ok: boolean; text: string } | null>(null)
  const [updating, setUpdating] = useState(false)

  const updateStats = async () => {
    setUpdating(true)
    setStats(null)
    try {
      const res = await api.post<{ message: string }>("/api/maintenance/statistics/update", session.token)
      setStats({ ok: true, text: res.message })
      onStatsUpdated()
    } catch (e) {
      setStats({ ok: false, text: (e as Error).message })
    } finally {
      setUpdating(false)
    }
  }

  const how =
    session.dbType === "oracle"
      ? "Ejecuta DBMS_STATS.GATHER_SCHEMA_STATS sobre tu esquema."
      : session.dbType === "sqlserver"
        ? "Ejecuta sp_updatestats en la base conectada, o UPDATE STATISTICS tabla por tabla si el usuario no es sysadmin."
        : "En la demo la acción es simulada."

  return (
    <Sheet title="Mantenimiento">
      <div className="space-y-6">
        <div>
          <h3 className="font-semibold">Estadísticas del optimizador</h3>
          <p className="text-sm text-ink-2 mt-0.5 max-w-[60ch]">
            Recalcula las estadísticas que el motor usa para elegir planes de ejecución. {how}
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <Button variant="primary" onClick={updateStats} busy={updating}>
              {updating ? "Actualizando estadísticas…" : "Actualizar estadísticas"}
            </Button>
            {stats && (
              <span role="status" className={`text-sm ${stats.ok ? "text-cpu" : "text-alert"}`}>
                {stats.text}
              </span>
            )}
          </div>
        </div>

        <div className="border-t border-line pt-5">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-semibold">
              Objetos inválidos
              {invalid.data && <span className="text-ink-2 font-normal"> ({invalid.data.length})</span>}
            </h3>
            <RefreshButton
              onClick={invalid.refresh}
              busy={invalid.refreshing}
              updatedAt={invalid.updatedAt}
              label="Volver a revisar"
              busyLabel="Revisando…"
              doneLabel="Revisado"
            />
          </div>
          <div className="mt-2">
            {invalid.error ? (
              <ErrorNote>No se pudieron revisar los objetos: {invalid.error}</ErrorNote>
            ) : invalid.loading ? (
              <Empty>Revisando procedimientos, funciones, vistas y triggers…</Empty>
            ) : !invalid.data?.length ? (
              <p className="text-sm text-cpu">Todos los procedimientos, funciones, vistas y triggers compilan.</p>
            ) : (
              <ul className="divide-y divide-line">
                {invalid.data.map((o, i) => (
                  <li key={i} className="py-2.5">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium break-all">
                        {o.owner && !o.object_name.includes(".") ? `${o.owner}.` : ""}
                        {o.object_name}
                      </span>
                      <span className="text-sm text-ink-2">{TYPE[o.object_type] ?? o.object_type.toLowerCase()}</span>
                    </div>
                    {o.error_message && <p className="text-sm text-alert mt-0.5 break-words">{o.error_message}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  )
}
