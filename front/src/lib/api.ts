// Cliente de la API. En desarrollo /api pasa por el proxy de Vite al backend.
import type { ConnectionForm, Session } from "./types"

const SESSION_KEY = "dbSession"

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

export function saveSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else localStorage.removeItem(SESSION_KEY)
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const API_DOWN = "La API no responde. Revisá que el backend esté corriendo (pnpm dev en la carpeta back)."

// Se dispara cuando el backend ya no reconoce el token (por ejemplo, si se
// reinició); AuthProvider lo escucha y vuelve a la pantalla de conexión.
export const SESSION_EXPIRED = "db-session-expired"

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "x-db-token": token } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new ApiError(API_DOWN, 0)
  }

  const text = await res.text()
  let body: { success?: boolean; error?: string; message?: string } = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    // En desarrollo, si la API está apagada, el proxy de Vite responde un 5xx
    // sin JSON: se muestra un mensaje claro en vez de "Error 500"
    if (res.status >= 500) throw new ApiError(API_DOWN, 0)
  }
  if (res.status >= 500 && !text) throw new ApiError(API_DOWN, 0)
  if (res.status === 401 && token) {
    window.dispatchEvent(new Event(SESSION_EXPIRED))
  }
  if (!res.ok || body.success === false) {
    throw new ApiError(body.error || body.message || `Error ${res.status}`, res.status)
  }
  return body as T
}

interface ConnectResponse {
  token: string
  dbType: Session["dbType"]
  host: string
  database: string
}

interface TestResponse {
  data: { server_name: string; database_name: string; version: string }
}

export const api = {
  config: () => request<{ demoOnly: boolean }>("/api/connection/config"),
  test: (form: ConnectionForm) =>
    request<TestResponse>("/api/connection/test-connection", { method: "POST", body: JSON.stringify(form) }),
  connect: (form: ConnectionForm) =>
    request<ConnectResponse>("/api/connection/connect", { method: "POST", body: JSON.stringify(form) }),
  demo: () => request<ConnectResponse>("/api/connection/demo", { method: "POST" }),
  status: (token: string) =>
    request<{ connected: boolean }>(`/api/connection/status/${encodeURIComponent(token)}`),
  disconnect: (token: string) =>
    request("/api/connection/disconnect", { method: "POST", body: JSON.stringify({ token }) }).catch(() => {}),

  // Rutas que exigen sesión; devuelven el campo data
  get: async <T,>(path: string, token: string) => (await request<{ data: T }>(path, {}, token)).data,
  post: <T,>(path: string, token: string) => request<T>(path, { method: "POST" }, token),
}
