import { useCallback, useEffect, useRef, useState } from "react"

interface PollingState<T> {
  data: T | null
  error: string | null
  loading: boolean // primera carga
  refreshing: boolean // actualización pedida con un botón
  updatedAt: Date | null // última respuesta correcta
  refresh: () => void
}

// Ejecuta `load` al montar y luego cada `intervalMs` (si se indica). Ignora
// una nueva llamada mientras la anterior sigue en curso y descarta respuestas
// que llegan después de desmontar el componente.
export function usePolling<T>(load: () => Promise<T>, intervalMs?: number): PollingState<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const inFlight = useRef(false)
  const alive = useRef(true)
  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  }, [load])

  // manual = true cuando lo pide un botón: solo entonces se marca "refreshing",
  // para que el sondeo automático no haga parpadear los botones
  const run = useCallback(async (manual = false) => {
    if (inFlight.current) return
    inFlight.current = true
    if (manual) setRefreshing(true)
    const started = Date.now()
    try {
      const result = await loadRef.current()
      if (alive.current) {
        setData(result)
        setError(null)
        setUpdatedAt(new Date())
      }
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      // Con una base local la respuesta tarda milisegundos: se mantiene el
      // "Revisando…" al menos 400 ms para que se note que el botón hizo algo
      if (manual) await new Promise((r) => setTimeout(r, Math.max(0, 400 - (Date.now() - started))))
      inFlight.current = false
      if (alive.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    alive.current = true
    run()
    if (!intervalMs) return () => { alive.current = false }
    const id = setInterval(run, intervalMs)
    return () => {
      alive.current = false
      clearInterval(id)
    }
  }, [run, intervalMs])

  const refresh = useCallback(() => run(true), [run])

  return { data, error, loading, refreshing, updatedAt, refresh }
}
