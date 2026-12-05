import { useTheme } from "../hooks/useTheme"
import type { ThemeMode } from "../context/theme-context"

const OPTIONS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: "light", label: "Tema claro", icon: "M12 4V2m0 20v-2m8-8h2M2 12h2m13.66-5.66 1.41-1.41M4.93 19.07l1.41-1.41m0-11.32L4.93 4.93m14.14 14.14-1.41-1.41M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
  { value: "dark", label: "Tema oscuro", icon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" },
  { value: "system", label: "Tema del sistema", icon: "M4 5h16v11H4zM9 20h6M12 16v4" },
]

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  return (
    <div role="radiogroup" aria-label="Tema" className="inline-flex rounded-[5px] border border-line bg-sheet p-0.5">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={theme === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => setTheme(o.value)}
          className={`w-8 h-8 grid place-items-center rounded-[3px] transition-colors ${
            theme === o.value ? "bg-ink/10 text-ink" : "text-ink-2 hover:text-ink"
          }`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={o.icon} />
          </svg>
        </button>
      ))}
    </div>
  )
}
