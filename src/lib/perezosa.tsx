import { createElement, lazy, useState, type ComponentType } from 'react'

const pendientes: (() => Promise<unknown>)[] = []

/** Pantalla que se descarga aparte. Si ya está descargada se pinta al momento, sin el círculo de carga. */
export function perezosa(cargar: () => Promise<ComponentType>): ComponentType {
  let lista: ComponentType | null = null
  const traer = () => cargar().then((c) => { lista = c; return c })
  const Lenta = lazy(() => traer().then((c) => ({ default: c })))
  pendientes.push(traer)
  return function Perezosa() {
    // Se decide al montar: cambiarla después reiniciaría la pantalla
    const [Pantalla] = useState<ComponentType>(() => lista ?? Lenta)
    return createElement(Pantalla)
  }
}

/** Con la app ya abierta y sin nada que hacer, trae las demás pantallas para que el cambio sea fluido. */
export function precargar() {
  const t = setTimeout(async () => {
    for (const traer of pendientes) await traer().catch(() => {}) // sin conexión: se pedirá al entrar
  }, 1500)
  return () => clearTimeout(t)
}
