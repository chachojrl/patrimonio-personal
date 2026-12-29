// Cambio de página suave. Se apoya en las «view transitions» del navegador: la pantalla vieja y la nueva
// se cruzan y la barra de abajo y la cabecera se quedan quietas. Donde no existen, se cambia sin más.
import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigationType, type Location } from 'react-router-dom'

export type Paso = 'fundido' | 'entrar' | 'volver' | 'nada'

/** Cómo se pasa de una dirección a otra: entrar en un apartado, volver de él o cambiar de sección. */
export function tipoDePaso(de: string, a: string): Paso {
  if (de === a) return 'nada'
  const [, seccion, detalle = ''] = de.split('/')
  const [, seccionA, detalleA = ''] = a.split('/')
  if (seccion !== seccionA) return 'fundido'
  // Meses: hacia delante o hacia atrás en el tiempo
  if (seccion === 'mes') return detalleA > detalle ? 'entrar' : 'volver'
  // Resumen de otro año: es la misma pantalla con otras cifras
  if (seccion === 'resumen') return 'nada'
  if (!detalle) return 'entrar'
  if (!detalleA) return 'volver'
  return 'fundido'
}

export const menosMovimiento = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Al volver deslizando desde el borde, Safari ya anima por su cuenta: no se anima dos veces
let turno = 0
let animadoPorElNavegador = false
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (e) => { animadoPorElNavegador = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition }, true)
}

/** La dirección que se está enseñando: va un paso por detrás de la real para poder animar el cambio. */
export function useLocationSuave(): Location {
  const real = useLocation()
  const tipo = useNavigationType()
  const [mostrada, setMostrada] = useState(real)
  const actual = useRef(real)
  const alturas = useRef(new Map<string, number>())

  useLayoutEffect(() => {
    const antes = actual.current
    if (antes === real) return
    alturas.current.set(antes.key, window.scrollY)
    actual.current = real
    const paso = tipoDePaso(antes.pathname, real.pathname)
    const cambiar = () => {
      flushSync(() => setMostrada(real))
      // Página nueva: desde arriba. Al volver: donde estabas.
      if (paso !== 'nada') window.scrollTo({ top: tipo === 'POP' ? (alturas.current.get(real.key) ?? 0) : 0, behavior: 'instant' })
    }
    const yaAnimado = tipo === 'POP' && animadoPorElNavegador
    animadoPorElNavegador = false
    if (paso === 'nada' || yaAnimado || menosMovimiento() || !document.startViewTransition || document.visibilityState !== 'visible') {
      // flushSync no se puede llamar dentro de un efecto
      queueMicrotask(() => { if (actual.current === real) cambiar() })
      return
    }
    document.documentElement.dataset.paso = paso
    const altura = () => document.querySelector('.vt-pagina')?.getBoundingClientRect().top ?? 0
    const t = document.startViewTransition(() => {
      if (actual.current !== real) return
      const arriba = altura()
      cambiar()
      document.documentElement.style.setProperty('--salto', `${arriba - altura()}px`)
    })
    // Si se toca otra cosa a mitad, la transición se corta: no es un error
    t.ready.catch(() => {})
    const id = String(++turno)
    document.documentElement.dataset.turno = id
    t.finished.catch(() => {}).finally(() => {
      // Si ya ha empezado otra, la limpia ella
      if (document.documentElement.dataset.turno !== id) return
      delete document.documentElement.dataset.paso
      delete document.documentElement.dataset.turno
    })
  }, [real, tipo])

  return mostrada
}
