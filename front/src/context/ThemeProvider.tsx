import { useEffect, useState, type ReactNode } from "react"
import { ThemeContext, type ThemeMode } from "./theme-context"

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(
    () => (localStorage.getItem("theme") as ThemeMode | null) ?? "system",
  )

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches)
      document.documentElement.dataset.theme = dark ? "dark" : "light"
    }
    apply()
    localStorage.setItem("theme", theme)
    // Con "sistema", sigue los cambios del sistema operativo en vivo
    media.addEventListener("change", apply)
    return () => media.removeEventListener("change", apply)
  }, [theme])

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}
