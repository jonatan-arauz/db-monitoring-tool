import { useCallback, useEffect, useState, type ReactNode } from "react"
import { api, loadSession, saveSession, SESSION_EXPIRED } from "../lib/api"
import type { Session } from "../lib/types"
import { AuthContext } from "./auth-context"

export function AuthProvider({ children }: { children: ReactNode }) {
  // Se lee la sesión al crear el estado: al recargar /dashboard ya está disponible
  const [session, setSession] = useState<Session | null>(loadSession)

  const login = useCallback((s: Session) => {
    saveSession(s)
    setSession(s)
  }, [])

  const logout = useCallback(async () => {
    const current = loadSession()
    saveSession(null)
    setSession(null)
    if (current) await api.disconnect(current.token)
  }, [])

  // Al abrir la app con una sesión guardada, se confirma con el backend. Si se
  // reinició, la sesión ya no existe y se vuelve a la pantalla de conexión.
  // Si la API está apagada no se toca la sesión: el dashboard muestra el error.
  useEffect(() => {
    const saved = loadSession()
    if (!saved) return
    api
      .status(saved.token)
      .then((s) => {
        if (!s.connected) {
          saveSession(null)
          setSession(null)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const expire = () => {
      saveSession(null)
      setSession(null)
    }
    window.addEventListener(SESSION_EXPIRED, expire)
    return () => window.removeEventListener(SESSION_EXPIRED, expire)
  }, [])

  return <AuthContext.Provider value={{ session, login, logout }}>{children}</AuthContext.Provider>
}
