// Piezas con movimiento. Todas son cortas y se quedan quietas con «Reducir movimiento».
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { menosMovimiento } from '../lib/transicion'
import { cx } from './ui'

/** Al cambiar un valor, cuenta desde el anterior hasta el nuevo. La primera vez sale tal cual. */
export function useContar(valor: number, ms = 600): number {
  const [visto, setVisto] = useState(valor)
  const ultimo = useRef(valor)
  useEffect(() => {
    const desde = ultimo.current
    if (desde === valor) return
    if (menosMovimiento() || document.visibilityState !== 'visible') {
      ultimo.current = valor
      setVisto(valor)
      return
    }
    let id = 0
    let inicio: number | null = null
    const paso = (t: number) => {
      inicio ??= t
      const p = Math.min(1, (t - inicio) / ms)
      const v = p === 1 ? valor : Math.round(desde + (valor - desde) * (1 - (1 - p) ** 3))
      ultimo.current = v
      setVisto(v)
      if (p < 1) id = requestAnimationFrame(paso)
    }
    id = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(id)
  }, [valor, ms])
  return visto
}

const vistas = new Set<string>()
/** true solo la primera vez que se enseña esa gráfica desde que se abrió la app. */
export function usePrimeraVez(clave: string): boolean {
  const [primera] = useState(() => !vistas.has(clave))
  useEffect(() => { vistas.add(clave) }, [clave])
  return primera
}

/** Contenido que se abre y se cierra poco a poco. */
export function Desplegable({ abierto, children }: { abierto: boolean; children: ReactNode }) {
  const [montado, setMontado] = useState(abierto)
  const [extendido, setExtendido] = useState(abierto)
  const [quieto, setQuieto] = useState(abierto)
  useEffect(() => {
    if (abierto) {
      setMontado(true)
      // Dos fotogramas: uno para pintarlo cerrado y otro para empezar a abrirlo
      let b = 0
      const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setExtendido(true)) })
      const t = setTimeout(() => setQuieto(true), menosMovimiento() ? 0 : 320)
      return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); clearTimeout(t) }
    }
    setQuieto(false)
    setExtendido(false)
    const t = setTimeout(() => setMontado(false), menosMovimiento() ? 0 : 280)
    return () => clearTimeout(t)
  }, [abierto])
  if (!montado) return null
  return (
    <div className={cx('desplegable', extendido && 'desplegable-abierto')}>
      {/* Abierto del todo no recorta: dentro puede haber globos de ayuda */}
      <div className={cx('min-h-0 min-w-0', !(quieto && extendido) && 'overflow-hidden')}>{children}</div>
    </div>
  )
}

/** Selector de opciones con la marca que se desliza de una a otra. */
export function Segmentos<T extends string | number>({ opciones, valor, onCambio, etiqueta, texto, className, claseOpcion = 'min-h-8 px-3 py-1 text-[13px] font-medium', fondo = 'bg-[#dfe4eb] dark:bg-white/10' }: {
  opciones: readonly T[]
  valor: T
  onCambio: (v: T) => void
  etiqueta: string
  texto?: (v: T) => string
  className?: string
  claseOpcion?: string
  fondo?: string
}) {
  const i = opciones.indexOf(valor)
  return (
    <div className={cx('rounded-lg p-0.5', fondo, className)}>
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }} role="tablist" aria-label={etiqueta}>
        {i >= 0 && <span aria-hidden className="deslizar absolute inset-y-0 left-0 rounded-md bg-white shadow-sm dark:bg-[#636366]" style={{ width: `${100 / opciones.length}%`, transform: `translateX(${i * 100}%)` }} />}
        {opciones.map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            aria-selected={o === valor}
            onClick={() => onCambio(o)}
            className={cx('relative rounded-md transition-colors', claseOpcion, o === valor ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300')}
          >
            {texto ? texto(o) : o}
          </button>
        ))}
      </div>
    </div>
  )
}
