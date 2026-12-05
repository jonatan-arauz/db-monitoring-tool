// Marca: un trazo de registrador dentro de un cuadro
export function Brand({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="6" fill="var(--cpu)" />
        <path d="M5 20h5l3-9 4 13 3-8 2 4h5" fill="none" stroke="var(--sheet)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={`${compact ? "hidden sm:inline" : ""} text-[19px] whitespace-nowrap font-[700] font-stretch-[125%] tracking-[-0.01em]`}>DB Monitor</span>
    </span>
  )
}
