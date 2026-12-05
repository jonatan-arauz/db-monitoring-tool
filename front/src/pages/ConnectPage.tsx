import { useEffect, useState, type FormEvent } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import oracleLogo from "../assets/logo_oracle.png"
import sqlserverLogo from "../assets/logo_sqlserver.png"
import { Brand } from "../components/Brand"
import { ThemeSwitch } from "../components/ThemeSwitch"
import { Button, ErrorNote } from "../components/ui"
import { useAuth } from "../hooks/useAuth"
import { api } from "../lib/api"
import type { ConnectionForm } from "../lib/types"

const DEFAULT_PORT = { sqlserver: "1433", oracle: "1521" }

const ENGINES = [
  { value: "sqlserver" as const, label: "SQL Server", logo: sqlserverLogo },
  { value: "oracle" as const, label: "Oracle", logo: oracleLogo },
]

function Field({
  label,
  hint,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input
        {...props}
        className="mt-1 w-full h-10 px-3 rounded-[5px] border border-ink/25 bg-paper/60 text-ink placeholder:text-ink-2/70 focus:border-cpu focus:outline-none focus-visible:outline-2"
      />
      {hint && <span className="block text-xs text-ink-2 mt-1">{hint}</span>}
    </label>
  )
}

export default function ConnectPage() {
  const { session, login } = useAuth()
  const navigate = useNavigate()
  const [demoOnly, setDemoOnly] = useState(false)
  const [form, setForm] = useState<ConnectionForm>({
    dbType: "sqlserver",
    host: "localhost",
    port: DEFAULT_PORT.sqlserver,
    database: "",
    username: "",
    password: "",
  })
  const [busy, setBusy] = useState<"test" | "connect" | "demo" | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    api.config().then((c) => setDemoOnly(c.demoOnly)).catch(() => {})
  }, [])

  if (session) return <Navigate to="/dashboard" replace />

  const set = (key: keyof ConnectionForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value })

  const chooseEngine = (dbType: ConnectionForm["dbType"]) => {
    // Cambia el puerto solo si el usuario no había puesto uno propio
    const port = form.port === DEFAULT_PORT[form.dbType] ? DEFAULT_PORT[dbType] : form.port
    setForm({ ...form, dbType, port })
    setMessage(null)
  }

  const enter = (res: { token: string; dbType: ConnectionForm["dbType"] | "demo"; host: string; database: string }) => {
    login({ token: res.token, dbType: res.dbType, host: res.host, database: res.database, startedAt: Date.now() })
    navigate("/dashboard")
  }

  const test = async () => {
    setBusy("test")
    setMessage(null)
    try {
      const { data } = await api.test(form)
      const version = String(data.version).split("\n")[0].slice(0, 90)
      setMessage({ ok: true, text: `Conexión correcta con ${data.server_name}. ${version}` })
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  const connect = async (e: FormEvent) => {
    e.preventDefault()
    setBusy("connect")
    setMessage(null)
    try {
      enter(await api.connect(form))
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message })
      setBusy(null)
    }
  }

  const demo = async () => {
    setBusy("demo")
    try {
      enter(await api.demo())
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message })
      setBusy(null)
    }
  }

  const isOracle = form.dbType === "oracle"

  return (
    <div className="min-h-screen flex flex-col">
      <header className="max-w-[1120px] w-full mx-auto px-5 h-16 flex items-center justify-between">
        <Brand />
        <ThemeSwitch />
      </header>

      <main className="flex-1 max-w-[1120px] w-full mx-auto px-5 py-10 lg:py-16 grid gap-12 lg:grid-cols-[1fr_440px] items-start">
        <div className="max-w-[34rem] lg:pt-6">
          <h1 className="text-[40px] sm:text-[48px] leading-[1.05] font-[750] font-stretch-[125%] tracking-[-0.025em]">
            El estado de tu base de datos, de un vistazo
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-ink-2 max-w-[46ch]">
            Uso de CPU y memoria en vivo, espacio por filegroup o tablespace, las consultas que más CPU consumen,
            el último respaldo y los objetos inválidos. Funciona con SQL Server y con Oracle.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Button variant={demoOnly ? "primary" : "secondary"} onClick={demo} busy={busy === "demo"}>
              {busy === "demo" ? "Abriendo la demo…" : "Abrir la demo"}
            </Button>
            <span className="text-sm text-ink-2">Usa datos simulados de una tienda ficticia.</span>
          </div>
        </div>

        <div className="bg-sheet border border-line rounded-md">
          {demoOnly ? (
            <div className="p-6">
              <h2 className="text-xl font-semibold font-stretch-[115%]">Conectar a un servidor</h2>
              <p className="text-ink-2 mt-2">
                Esta instancia pública solo permite la demo. Para conectarte a tu propio SQL Server u Oracle,
                corré el proyecto en tu máquina.
              </p>
            </div>
          ) : (
            <form onSubmit={connect} className="p-6 space-y-4">
              <h2 className="text-xl font-semibold font-stretch-[115%]">Conectar a un servidor</h2>

              <div role="radiogroup" aria-label="Motor" className="grid grid-cols-2 gap-2">
                {ENGINES.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    role="radio"
                    aria-checked={form.dbType === e.value}
                    onClick={() => chooseEngine(e.value)}
                    className={`h-12 flex items-center justify-center gap-2 rounded-[5px] border transition-colors ${
                      form.dbType === e.value ? "border-cpu bg-cpu/10 font-semibold" : "border-ink/20 text-ink-2 hover:border-ink/40"
                    }`}
                  >
                    <img src={e.logo} alt="" className="h-5 w-auto" />
                    {e.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-[1fr_6.5rem] gap-3">
                <Field label="Servidor" value={form.host} onChange={set("host")} required autoComplete="off" />
                <Field label="Puerto" value={form.port} onChange={set("port")} required inputMode="numeric" />
              </div>
              <Field
                label={isOracle ? "Service name" : "Base de datos"}
                hint={isOracle ? "Por ejemplo XEPDB1 o FREEPDB1. Con SHOW PDBS ves las disponibles." : undefined}
                value={form.database}
                onChange={set("database")}
                required
                autoComplete="off"
              />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Usuario" value={form.username} onChange={set("username")} required autoComplete="username" />
                <Field label="Contraseña" type="password" value={form.password} onChange={set("password")} required autoComplete="current-password" />
              </div>

              {message &&
                (message.ok ? (
                  <p role="status" className="text-sm text-cpu border-l-2 border-cpu pl-3 py-1 break-words">{message.text}</p>
                ) : (
                  <ErrorNote>{message.text}</ErrorNote>
                ))}

              <div className="flex flex-wrap gap-3 pt-1">
                <Button type="submit" variant="primary" busy={busy === "connect"} className="flex-1">
                  {busy === "connect" ? "Conectando…" : "Conectar"}
                </Button>
                <Button type="button" onClick={test} busy={busy === "test"}>
                  {busy === "test" ? "Probando…" : "Probar conexión"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </main>

      <footer className="max-w-[1120px] w-full mx-auto px-5 py-6 text-sm text-ink-2">
        Las credenciales solo se usan para abrir la conexión desde el backend y no se guardan en el navegador.
      </footer>
    </div>
  )
}
