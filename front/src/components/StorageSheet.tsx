import { level, pct, size, levelBg, levelText } from "../lib/format"
import type { DiskUsage, Session } from "../lib/types"
import { Empty, Sheet } from "./ui"

// Barras de espacio usado contra el disponible, con marcas en 70 % y 85 %
export function StorageSheet({ disks, session }: { disks: DiskUsage[] | null; session: Session }) {
  const unit = session.dbType === "oracle" ? "Tablespaces" : "Filegroups"
  return (
    <Sheet title="Espacio" aside={disks && `${unit} de ${session.database}`}>
      {!disks ? (
        <Empty>Leyendo el espacio…</Empty>
      ) : disks.length === 0 ? (
        <Empty>No hay datos de espacio. En Oracle se necesita permiso sobre DBA_DATA_FILES y DBA_FREE_SPACE.</Empty>
      ) : (
        <ul className="space-y-4">
          {disks.map((d) => {
            const lv = level(d.percent_used)
            return (
              <li key={d.name}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{d.name}</span>
                  <span className={`font-semibold ${levelText[lv]}`}>{pct(d.percent_used)}</span>
                </div>
                <div className="relative h-2.5 mt-1.5 rounded-sm bg-ink/10 overflow-hidden" role="presentation">
                  <div className={`h-full ${levelBg[lv]}`} style={{ width: `${Math.min(d.percent_used, 100)}%` }} />
                  <span className="absolute top-0 bottom-0 w-px bg-sheet" style={{ left: "70%" }} />
                  <span className="absolute top-0 bottom-0 w-px bg-sheet" style={{ left: "85%" }} />
                </div>
                <div className="text-sm text-ink-2 mt-1">
                  {size(d.used_mb)} usados de {size(d.total_mb)}, quedan {size(d.free_mb)}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
