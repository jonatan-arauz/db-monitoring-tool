// Formato de números y tiempos en español de Costa Rica (coma decimal)

const nf0 = new Intl.NumberFormat("es-CR", { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat("es-CR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const nf2 = new Intl.NumberFormat("es-CR", { maximumFractionDigits: 2 })

export const pct = (n: number | null | undefined) => (n == null ? "N/D" : `${nf1.format(n)} %`)

export const int = (n: number) => nf0.format(n)

// Megabytes a texto legible (MB o GB)
export const size = (mb: number) => (mb >= 1024 ? `${nf1.format(mb / 1024)} GB` : `${nf0.format(mb)} MB`)

// Microsegundos a texto legible
export function duration(us: number): string {
  if (us < 1000) return `${nf0.format(us)} µs`
  const ms = us / 1000
  if (ms < 1000) return `${nf2.format(ms)} ms`
  const s = ms / 1000
  if (s < 60) return `${nf1.format(s)} s`
  return `${nf1.format(s / 60)} min`
}

// "hace 3 min", "hace 16 h", "hace 2 días"
export function ago(date: string | number | Date, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(date).getTime())
  const min = Math.floor(diff / 60000)
  if (min < 1) return "hace menos de 1 min"
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.floor(h / 24)} días`
}

export function dateTime(date: string | Date): string {
  return new Date(date).toLocaleString("es-CR", { dateStyle: "medium", timeStyle: "short" })
}

// Nivel según el porcentaje de uso: < 70 normal, < 85 alto, el resto crítico
export type Level = "ok" | "warn" | "alert"
export const level = (n: number | null | undefined): Level =>
  n == null || n < 70 ? "ok" : n < 85 ? "warn" : "alert"

export const levelLabel: Record<Level, string> = { ok: "normal", warn: "alto", alert: "crítico" }

export const engineName: Record<string, string> = {
  sqlserver: "SQL Server",
  oracle: "Oracle",
  demo: "Demo",
}

// Clases de Tailwind por nivel
export const levelText = { ok: "text-cpu", warn: "text-warn", alert: "text-alert" } as const
export const levelBg = { ok: "bg-cpu", warn: "bg-warn", alert: "bg-alert" } as const
