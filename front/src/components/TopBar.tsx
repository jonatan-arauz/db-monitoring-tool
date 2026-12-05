import { useEffect, useState } from "react"
import oracleLogo from "../assets/logo_oracle.png"
import sqlserverLogo from "../assets/logo_sqlserver.png"
import { engineName } from "../lib/format"
import type { Session } from "../lib/types"
import { Brand } from "./Brand"
import { ThemeSwitch } from "./ThemeSwitch"
import { Button } from "./ui"

const LOGOS: Record<string, string> = { oracle: oracleLogo, sqlserver: sqlserverLogo }

function useMinutesSince(start: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])
  return Math.max(0, Math.floor((now - start) / 60000))
}

export function TopBar({ session, onDisconnect }: { session: Session; onDisconnect: () => void }) {
  const minutes = useMinutesSince(session.startedAt)
  const logo = LOGOS[session.dbType]

  return (
    <header className="border-b border-line bg-sheet/90 backdrop-blur supports-[backdrop-filter]:bg-sheet/75 sticky top-0 z-10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-5 h-16 flex items-center gap-3 sm:gap-5">
        <Brand compact />
        <div className="hidden sm:flex items-center gap-3 min-w-0 pl-5 border-l border-line h-8">
          {logo ? (
            // Fondo claro para que los logos oscuros se vean también en modo oscuro
            <span className="grid place-items-center h-8 w-8 rounded-md bg-white shrink-0">
              <img src={logo} alt="" className="h-6 w-6 object-contain" />
            </span>
          ) : (
            <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-ram/15 text-ram">Demo</span>
          )}
          <div className="min-w-0 leading-tight">
            <div className="font-semibold truncate">
              {session.database}
              <span className="text-ink-2 font-normal"> en {session.dbType === "demo" ? "datos simulados" : session.host}</span>
            </div>
            <div className="text-xs text-ink-2">
              {engineName[session.dbType]}, conectado hace {minutes < 1 ? "menos de 1 min" : `${minutes} min`}
            </div>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <ThemeSwitch />
          <Button onClick={onDisconnect}>Desconectar</Button>
        </div>
      </div>
    </header>
  )
}
