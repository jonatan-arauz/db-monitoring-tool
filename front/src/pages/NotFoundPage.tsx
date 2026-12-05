import { Link } from "react-router-dom"
import { Brand } from "../components/Brand"

export default function NotFoundPage() {
  return (
    <div className="min-h-screen max-w-[1120px] mx-auto px-5">
      <header className="h-16 flex items-center"><Brand /></header>
      <main className="py-24 max-w-[34rem]">
        <h1 className="text-[44px] leading-tight font-[750] font-stretch-[125%] tracking-[-0.02em]">Esta página no existe</h1>
        <p className="mt-4 text-lg text-ink-2">La dirección no corresponde a ninguna pantalla del monitor.</p>
        <Link to="/" className="inline-flex mt-8 h-10 items-center px-4 rounded-[5px] bg-cpu text-on-accent font-medium">
          Ir a la pantalla de conexión
        </Link>
      </main>
    </div>
  )
}
