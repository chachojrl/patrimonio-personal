import { useEffect, useState } from 'react'
import { useStore } from '../data/store'
import { gastosRaros, type Aviso } from '../lib/analisis'
import { useEur } from '../lib/discreto'
import { formatFechaHora } from '../lib/fechas'
import { Icono } from './ios'

// Avisos ya mostrados en este dispositivo: cada uno sale una vez y no vuelve al recargar
const CLAVE_VISTOS = 'avisos-mes-vistos'
const MAX_VISTOS = 300

function leerVistos(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE_VISTOS) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function guardarVistos(nuevas: string[]) {
  try {
    const vistos = leerVistos()
    for (const c of nuevas) vistos.add(c)
    localStorage.setItem(CLAVE_VISTOS, JSON.stringify([...vistos].slice(-MAX_VISTOS)))
  } catch {
    /* sin almacenamiento: el aviso volverá a salir */
  }
}

/** Identifica un aviso: si cambia lo importante (otro duplicado, otro precio), es un aviso nuevo. */
function claveAviso(monthId: string, a: Aviso): string {
  if (a.tipo === 'duplicado') return `${monthId}:duplicado:${a.concepto}:${a.importe}:${a.cuando}`
  if (a.tipo === 'subida') return `${monthId}:subida:${a.concepto}:${a.importe}`
  return `${monthId}:por-encima:${a.concepto}`
}

/** Avisos del mes: un concepto muy por encima de su media, dos apuntes iguales seguidos o una suscripción que sube. */
export function GastosRaros({ monthId }: { monthId: string }) {
  const { datos } = useStore()
  const eur = useEur()
  // Los que ya se vieron antes de abrir la pantalla no se enseñan; los nuevos se quedan hasta salir o cerrarlos
  const [yaVistos] = useState(leerVistos)
  const [ocultos, setOcultos] = useState<Set<string>>(new Set())
  const avisos = gastosRaros(datos, monthId).filter((a) => {
    const c = claveAviso(monthId, a)
    return !yaVistos.has(c) && !ocultos.has(c)
  })
  const claves = avisos.map((a) => claveAviso(monthId, a)).join('|')
  useEffect(() => {
    if (claves) guardarVistos(claves.split('|'))
  }, [claves])
  if (avisos.length === 0) return null
  return (
    <div role="status" className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
      <div className="font-semibold">Revisa</div>
      {avisos.map((a) => {
        const clave = claveAviso(monthId, a)
        return (
          <div key={clave} className="flex items-start justify-between gap-3">
            <span>
              {a.tipo === 'por-encima' ? (
                <>
                  <strong>{a.concepto}</strong>: {eur(a.importe, { dash: false })} este mes, {a.veces!.toLocaleString('es-ES', { maximumFractionDigits: 1 })} veces tu media
                  ({eur(a.media!, { dash: false })}).
                </>
              ) : a.tipo === 'subida' ? (
                <>
                  <strong>{a.concepto}</strong> ha subido de {eur(a.antes!, { dash: false })} a {eur(a.importe, { dash: false })} al mes
                  ({eur((a.importe - a.antes!) * 12, { dash: false })} más al año).
                </>
              ) : (
                <>
                  ¿Duplicado? Dos apuntes de {eur(a.importe, { dash: false })} en <strong>{a.concepto}</strong> casi seguidos (el último, {formatFechaHora(a.cuando!)}).
                  Míralo en «apuntes».
                </>
              )}
            </span>
            <button type="button" aria-label="Ocultar aviso" title="Está bien, ocultar" className="shrink-0 opacity-70 hover:opacity-100" onClick={() => setOcultos((s) => new Set(s).add(clave))}><Icono nombre="cerrar" className="h-4 w-4" grosor={2} /></button>
          </div>
        )
      })}
    </div>
  )
}
