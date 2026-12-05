import { createContext } from "react"
import type { Session } from "../lib/types"

export interface AuthContextValue {
  session: Session | null
  login: (session: Session) => void
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
