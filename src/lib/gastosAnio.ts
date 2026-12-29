// En qué se va el dinero de un año: total por concepto, media y comparación con el año anterior. Módulo puro.
import type { Cents } from './money'
import type { Calculo } from './calculos'
import type { Datos } from './tipos'
import { normalizar } from './buscar'
import { partes } from './fechas'

export interface ConceptoAnio {
  clave: string
  concepto: string
  total: Cents
  /** Parte del total de gastos apuntados (0–1). */
  parte: number
  /** Media al mes, contando los meses del año que tienen datos. */
  media: Cents
  /** Enero a diciembre; null si ese mes no tiene datos. */
  meses: (Cents | null)[]
  /** Este año y el anterior, solo en los meses que tienen los dos. Null si no hay ninguno. */
  comparacion: { ahora: Cents; antes: Cents } | null
}

export interface GastosAnio {
  conceptos: ConceptoAnio[]
  total: Cents
  mesesComparados: number
}

export function gastosPorConceptoAnio(d: Datos, c: Calculo, anio: number): GastosAnio {
  const mesesDe = (a: number) => new Map(c.meses.filter((m) => m.conMovimientos && partes(m.mes.fecha).anio === a).map((m) => [m.mes.id, partes(m.mes.fecha).mes - 1]))
  const estos = mesesDe(anio)
  const previos = mesesDe(anio - 1)
  const conDatos = new Set(estos.values())
  const comunes = new Set([...previos.values()].filter((m) => conDatos.has(m)))

  const sumar = (ids: Map<string, number>) => {
    const r = new Map<string, { concepto: string; meses: Cents[] }>()
    for (const g of d.expenses) {
      const mes = ids.get(g.month_id)
      if (mes === undefined || g.importe <= 0) continue
      const k = normalizar(g.concepto)
      const x = r.get(k) ?? { concepto: g.concepto.trim(), meses: Array<Cents>(12).fill(0) }
      x.meses[mes] += g.importe
      r.set(k, x)
    }
    return r
  }
  const ahora = sumar(estos)
  const antes = sumar(previos)
  const suma = (xs: Cents[]) => xs.reduce((a, b) => a + b, 0)
  const enComunes = (xs: Cents[] | undefined) => suma((xs ?? []).filter((_, i) => comunes.has(i)))
  const total = suma([...ahora.values()].map((x) => suma(x.meses)))

  const conceptos = [...ahora].map(([clave, x]) => {
    const t = suma(x.meses)
    return {
      clave,
      concepto: x.concepto,
      total: t,
      parte: total > 0 ? t / total : 0,
      media: Math.round(t / estos.size),
      meses: x.meses.map((v, i) => (conDatos.has(i) ? v : null)),
      comparacion: comunes.size > 0 ? { ahora: enComunes(x.meses), antes: enComunes(antes.get(clave)?.meses) } : null,
    }
  })
  return { conceptos: conceptos.sort((a, b) => b.total - a.total), total, mesesComparados: comunes.size }
}
