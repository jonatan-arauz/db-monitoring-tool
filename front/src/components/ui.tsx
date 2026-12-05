import type { ButtonHTMLAttributes, ReactNode } from "react"

type Variant = "primary" | "secondary" | "quiet"

const variants: Record<Variant, string> = {
  primary: "bg-cpu text-on-accent hover:brightness-110",
  secondary: "border border-ink/25 text-ink hover:border-ink/50 hover:bg-ink/5",
  quiet: "text-ink-2 hover:text-ink hover:bg-ink/5",
}

export function Button({
  variant = "secondary",
  busy,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-[5px] px-4 h-10 text-[15px] font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

// Hoja de datos sobre el papel cuadriculado
export function Sheet({
  title,
  aside,
  children,
  className = "",
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`bg-sheet border border-line rounded-md min-w-0 ${className}`} aria-label={title}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 sm:px-5 pt-4 pb-3 border-b border-line">
        <h2 className="text-[19px] font-semibold font-stretch-[115%] tracking-[-0.005em]">{title}</h2>
        {aside && <div className="text-sm text-ink-2 flex items-center gap-3">{aside}</div>}
      </header>
      <div className="px-4 sm:px-5 py-4">{children}</div>
    </section>
  )
}

// Botón "Actualizar" de cada sección: muestra que está trabajando y a qué hora
// se actualizó por última vez
export function RefreshButton({
  onClick,
  busy,
  updatedAt,
  label = "Actualizar",
  busyLabel = "Actualizando…",
  doneLabel = "Actualizado",
}: {
  onClick: () => void
  busy: boolean
  updatedAt: Date | null
  label?: string
  busyLabel?: string
  doneLabel?: string
}) {
  return (
    <span className="flex items-center gap-2">
      {updatedAt && !busy && (
        <span className="text-xs text-ink-2" aria-live="polite">
          {doneLabel} a las {updatedAt.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", second: "2-digit" })}
        </span>
      )}
      <Button variant="quiet" className="h-8 px-2" onClick={onClick} busy={busy}>
        {busy ? busyLabel : label}
      </Button>
    </span>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-alert border-l-2 border-alert pl-3 py-1">
      {children}
    </p>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-2 py-2">{children}</p>
}
