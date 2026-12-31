// Métricas: cómo cambian con el tiempo los ingresos, los gastos y lo que se guarda.
// El «mes normal» es la mediana: a diferencia de la media, una paga extra no la mueve.
import type { Calculo } from './calculos'
import type { Datos } from './tipos'
import type { Cents } from './money'
import { normalizar } from './buscar'

export interface MesMetricas {
  /** AAAA-MM-01 */
  fecha: string
  nomina: Cents
  ingresos: Cents
  gastos: Cents
  /** Parte de lo que entra que no se gasta (null si no entró nada). */
  guardado: number | null
}

export interface Reparto { nombre: string; total: Cents }

export interface Metricas {
  meses: MesMetricas[]
  /** ¿Hay más meses de los que caben en «12 meses»? */
  hayMas: boolean
  /** Nómina de un mes normal, siempre de los 12 últimos meses en que se cobró. null = no hay nóminas. */
  nominaNormal: Cents | null
  /** Meses en que la nómina pasa claramente de lo normal. */
  nominaAlta: string[]
  origen: Reparto[]
  totalOrigen: Cents
  ingresos: Cents
  gastos: Cents
  guardadoNormal: number | null
  masJusto: MesMetricas | null
  /** Conceptos de gasto, del que más suma al que menos. */
  conceptos: Reparto[]
}

export interface MetricasConcepto {
  valores: Cents[]
  normal: Cents
  total: Cents
  maximo: { fecha: string; valor: Cents } | null
}

export interface AnioMetricas { anio: number; ingresos: Cents; nomina: Cents; gastos: Cents; guardado: number | null }

export function mediana(xs: number[]): number | null {
  if (xs.length === 0) return null
  const o = [...xs].sort((a, b) => a - b)
  const k = o.length >> 1
  return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2
}

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const esNomina = (concepto: string) => /\b(nomina|sueldo|salario)s?\b/.test(normalizar(concepto))
const parteGuardada = (ingresos: Cents, gastos: Cents) => (ingresos > 0 ? (ingresos - gastos) / ingresos : null)

function mesesDe(d: Datos, c: Calculo): MesMetricas[] {
  const nomina = new Map<string, Cents>()
  for (const i of d.incomes) if (esNomina(i.concepto)) nomina.set(i.month_id, (nomina.get(i.month_id) ?? 0) + i.importe)
  return c.meses.map((m) => ({
    fecha: m.mes.fecha,
    nomina: nomina.get(m.mes.id) ?? 0,
    ingresos: m.ingresosTotales,
    gastos: m.gastosTotales,
    guardado: parteGuardada(m.ingresosTotales, m.gastosTotales),
  }))
}

const recorte = <T>(xs: T[], ultimos: number | null) => (ultimos === null ? xs : xs.slice(-ultimos))

/** El mes en curso está a medias: se dibuja, pero no cuenta para decir cómo es un mes normal. */
function terminados(ms: MesMetricas[], c: Calculo, actual: string): MesMetricas[] {
  const enCurso = new Set(c.meses.filter((m) => m.mes.fecha >= actual && m.mes.estado !== 'Cerrado').map((m) => m.mes.fecha))
  const r = ms.filter((m) => !enCurso.has(m.fecha))
  return r.length ? r : ms
}

/** Suma por concepto (sin distinguir mayúsculas ni tildes), con el nombre más reciente. */
function porConcepto(filas: { month_id: string; concepto: string; importe: Cents }[], ids: Map<string, number>): Reparto[] {
  const r = new Map<string, Reparto & { orden: number }>()
  for (const f of filas) {
    const orden = ids.get(f.month_id)
    if (orden === undefined) continue
    const k = normalizar(f.concepto)
    const x = r.get(k) ?? { nombre: f.concepto, total: 0, orden: -1 }
    if (orden >= x.orden) { x.nombre = f.concepto; x.orden = orden }
    x.total += f.importe
    r.set(k, x)
  }
  return [...r.values()].filter((x) => x.total > 0).sort((a, b) => b.total - a.total).map(({ nombre, total }) => ({ nombre, total }))
}

/** `ultimos`: cuántos meses mirar (null = todos). `actual`: el mes de hoy, AAAA-MM-01. */
export function calcularMetricas(d: Datos, c: Calculo, ultimos: number | null, actual: string): Metricas {
  const todos = mesesDe(d, c)
  const meses = recorte(todos, ultimos)
  const ids = new Map(recorte(c.meses, ultimos).map((m, i) => [m.mes.id, i]))
  const nominaNormal = mediana(todos.slice(-12).map((m) => m.nomina).filter((n) => n > 0))
  const origen = porConcepto(d.incomes, ids)
  const conIngresos = terminados(meses, c, actual).filter((m) => m.guardado !== null)
  return {
    meses,
    hayMas: todos.length > 12,
    nominaNormal: nominaNormal === null ? null : Math.round(nominaNormal),
    nominaAlta: nominaNormal === null ? [] : meses.filter((m) => m.nomina > nominaNormal * 1.4).map((m) => m.fecha),
    origen,
    totalOrigen: suma(origen.map((o) => o.total)),
    ingresos: suma(meses.map((m) => m.ingresos)),
    gastos: suma(meses.map((m) => m.gastos)),
    guardadoNormal: mediana(conIngresos.map((m) => m.guardado!)),
    masJusto: conIngresos.length > 1 ? conIngresos.reduce((a, b) => (b.guardado! < a.guardado! ? b : a)) : null,
    conceptos: porConcepto(d.expenses, ids),
  }
}

export function metricasConcepto(d: Datos, c: Calculo, concepto: string, ultimos: number | null, actual: string): MetricasConcepto {
  const k = normalizar(concepto)
  const meses = recorte(mesesDe(d, c), ultimos)
  const porMes = new Map<string, Cents>()
  for (const g of d.expenses) if (normalizar(g.concepto) === k) porMes.set(g.month_id, (porMes.get(g.month_id) ?? 0) + g.importe)
  const valor = new Map(c.meses.map((m) => [m.mes.fecha, porMes.get(m.mes.id) ?? 0]))
  const valores = meses.map((m) => valor.get(m.fecha)!)
  const max = Math.max(0, ...valores)
  return {
    valores,
    normal: Math.round(mediana(terminados(meses, c, actual).map((m) => valor.get(m.fecha)!)) ?? 0),
    total: suma(valores),
    maximo: max > 0 ? { fecha: meses[valores.indexOf(max)].fecha, valor: max } : null,
  }
}

export function metricasPorAnio(d: Datos, c: Calculo): AnioMetricas[] {
  const r = new Map<number, AnioMetricas>()
  for (const m of mesesDe(d, c)) {
    const anio = Number(m.fecha.slice(0, 4))
    const x = r.get(anio) ?? { anio, ingresos: 0, nomina: 0, gastos: 0, guardado: null }
    x.ingresos += m.ingresos
    x.nomina += m.nomina
    x.gastos += m.gastos
    x.guardado = parteGuardada(x.ingresos, x.gastos)
    r.set(anio, x)
  }
  return [...r.values()].sort((a, b) => a.anio - b.anio)
}
