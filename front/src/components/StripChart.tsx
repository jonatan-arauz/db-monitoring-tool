import { useEffect, useRef, useState } from "react"

export interface Sample {
  time: number
  cpu: number | null
  ram: number | null
}

interface Props {
  samples: Sample[]
  windowMs: number
}

const H = 260
const PAD = { top: 14, right: 48, bottom: 28, left: 34 }

// Gráfico tipo registrador: el tiempo avanza hacia la derecha y "ahora" queda
// en el borde. Las series se rotulan al final de la línea, sin leyenda aparte.
export function StripChart({ samples, windowMs }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const innerW = width - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom
  const end = samples.length ? samples[samples.length - 1].time : 0
  const x = (t: number) => PAD.left + innerW * (1 - (end - t) / windowMs)
  const y = (v: number) => PAD.top + innerH * (1 - v / 100)

  const series = [
    { key: "cpu" as const, label: "CPU", color: "var(--cpu)" },
    { key: "ram" as const, label: "RAM", color: "var(--ram)" },
  ]

  // Une los puntos con datos; un null (métrica no disponible) corta la línea
  const path = (key: "cpu" | "ram") => {
    let d = ""
    let pen = false
    for (const s of samples) {
      const v = s[key]
      if (v == null || end - s.time > windowMs) {
        pen = false
        continue
      }
      d += `${pen ? "L" : "M"}${x(s.time).toFixed(1)} ${y(v).toFixed(1)}`
      pen = true
    }
    return d
  }

  // Etiquetas de fin de línea; si quedan muy juntas se separan
  const last = samples[samples.length - 1]
  const ends = series
    .map((s) => ({ ...s, value: last?.[s.key] ?? null }))
    .filter((s) => s.value != null)
    .map((s) => ({ ...s, ly: y(s.value!) }))
  if (ends.length === 2 && Math.abs(ends[0].ly - ends[1].ly) < 16) {
    const mid = (ends[0].ly + ends[1].ly) / 2
    const up = ends[0].ly < ends[1].ly ? 0 : 1
    ends[up].ly = mid - 8
    ends[1 - up].ly = mid + 8
  }

  const minutes = Math.round(windowMs / 60000)

  return (
    <div ref={ref} className="w-full">
      <svg
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        role="img"
        aria-label={`Uso de CPU y RAM en los últimos ${minutes} minutos`}
        className="block"
      >
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {v}
            </text>
          </g>
        ))}

        {Array.from({ length: minutes + 1 }, (_, i) => {
          const tx = PAD.left + (innerW * i) / minutes
          // En pantallas angostas se rotula un minuto sí y uno no
          const showLabel = innerW >= 480 || i === minutes || (minutes - i) % 2 === 0
          const label = !showLabel ? "" : i === minutes ? "ahora" : `−${minutes - i} min`
          return (
            <g key={i}>
              <line x1={tx} x2={tx} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--line)" strokeDasharray="2 4" />
              <text x={tx} y={H - 8} textAnchor={i === 0 ? "start" : i === minutes ? "end" : "middle"} fontSize={11} fill="var(--ink-2)">
                {label}
              </text>
            </g>
          )
        })}

        {/* Umbral crítico */}
        <line x1={PAD.left} x2={PAD.left + innerW} y1={y(85)} y2={y(85)} stroke="var(--alert)" strokeWidth={1} strokeDasharray="6 4" />
        <text x={PAD.left + 6} y={y(85) - 5} fontSize={11} fill="var(--alert)">
          85 %, nivel crítico
        </text>

        {series.map((s) => (
          <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
        ))}

        {ends.map((s) => (
          <g key={s.key}>
            <circle cx={x(last!.time)} cy={y(s.value!)} r={3.5} fill={s.color} />
            <text x={PAD.left + innerW + 10} y={s.ly + 4} fontSize={12} fontWeight={600} fill={s.color}>
              {s.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}
