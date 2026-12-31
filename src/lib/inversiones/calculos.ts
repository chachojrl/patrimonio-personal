// Inversiones: lo que tienes, lo que te costó y lo que hay que declarar de cada venta. Módulo PURO.
// Al vender, Hacienda considera que vendes primero lo más antiguo (FIFO), sin distinguir en qué banco está.
import type { Calculo } from '../calculos'
import type { Cents } from '../money'
import type { Datos, MovimientoInversion, ValorInversion } from '../tipos'
import { normalizar } from '../buscar'

export interface Lote { fecha: string; cantidad: number | null; coste: Cents; estimado: boolean }

export interface Posicion {
  clave: string
  nombre: string
  sitios: string[]
  /** null = no se sabe cuántas participaciones. */
  cantidad: number | null
  coste: Cents
  lotes: Lote[]
  valor: Cents | null
  fechaValor: string | null
  ganancia: Cents | null
  /** Se vendió más de lo que consta comprado: faltan movimientos. */
  incompleta: boolean
}

export interface Venta {
  id: string
  fecha: string
  clave: string
  nombre: string
  sitio: string
  cantidad: number | null
  recibido: Cents
  coste: Cents
  resultado: Cents
  /** Fechas de las compras que se han vendido. */
  compras: string[]
  /** Falta el coste de una parte. */
  incompleta: boolean
  estimado: boolean
  /** Parte de la pérdida que no se puede restar todavía, por haber vuelto a comprar cerca. */
  aplazada: Cents
  /** Último día en que una nueva compra aplazaría la pérdida. */
  finPlazo: string
}

const METALES = new Set(['XAU', 'XAG', 'XPT', 'XPD'])
export const esMetal = (clave: string) => METALES.has(clave)
export const claveManual = (nombre: string) => `otro:${normalizar(nombre)}`

/** Suma meses a una fecha; el día se queda en el último del mes si no existe. */
export function sumarMeses(fecha: string, n: number): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const total = a * 12 + (m - 1) + n
  const anio = Math.floor(total / 12)
  const mes = (total % 12) + 1
  const dia = Math.min(d, new Date(Date.UTC(anio, mes, 0)).getUTCDate())
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/**
 * Plazo en que volver a comprar lo mismo aplaza una pérdida: dos meses antes y después para lo que
 * cotiza en bolsa; el año siguiente para lo demás (oro…).
 */
export function plazoPerdida(clave: string, fecha: string): { desde: string; hasta: string } {
  return esMetal(clave) ? { desde: fecha, hasta: sumarMeses(fecha, 12) } : { desde: sumarMeses(fecha, -2), hasta: sumarMeses(fecha, 2) }
}

const ORDEN = { compra: 0, split: 1, venta: 2, dividendo: 3 }
export const ordenados = (ms: MovimientoInversion[]) =>
  [...ms].sort((a, b) => a.fecha.localeCompare(b.fecha) || ORDEN[a.tipo] - ORDEN[b.tipo] || (a.referencia ?? '').localeCompare(b.referencia ?? '') || a.id.localeCompare(b.id))

interface LoteVivo { fecha: string; cantidad: number | null; coste: number; estimado: boolean }
const NADA = 1e-7

function seguir(ms: MovimientoInversion[]): { lotes: LoteVivo[]; ventas: Venta[]; incompleta: boolean } {
  const lotes: LoteVivo[] = []
  const ventas: Venta[] = []
  let falta = false
  for (const m of ms) {
    if (m.tipo === 'compra') lotes.push({ fecha: m.fecha, cantidad: m.cantidad, coste: m.importe, estimado: m.estimado })
    else if (m.tipo === 'split' && m.cantidad) {
      // Las participaciones nuevas se reparten entre las que había; el coste no cambia
      const total = lotes.reduce((a, l) => a + (l.cantidad ?? 0), 0)
      if (total > 0) for (const l of lotes) if (l.cantidad !== null) l.cantidad *= (total + m.cantidad) / total
    } else if (m.tipo === 'venta') {
      const compras: string[] = []
      let coste = 0
      let estimado = m.estimado
      let queda = m.cantidad ?? Infinity // sin cantidad: se vende todo
      while (queda > NADA && lotes.length > 0) {
        const l = lotes[0]
        const parte = l.cantidad === null || l.cantidad <= queda + NADA ? 1 : queda / l.cantidad
        if (!compras.includes(l.fecha)) compras.push(l.fecha)
        coste += l.coste * parte
        estimado ||= l.estimado
        if (parte === 1) {
          queda = l.cantidad === null ? 0 : queda - l.cantidad
          lotes.shift()
        } else {
          l.coste *= 1 - parte
          l.cantidad! -= queda
          queda = 0
        }
      }
      const incompleta = compras.length === 0 || (m.cantidad !== null && queda > 1e-6)
      falta ||= incompleta
      const c = Math.round(coste)
      const { desde, hasta } = plazoPerdida(m.clave, m.fecha)
      let aplazada = 0
      if (!incompleta && m.importe < c) {
        // Lo comprado cerca que sigue en cartera después de vender
        const antes = lotes.filter((l) => l.fecha >= desde && l.fecha <= m.fecha)
        const despues = ms.filter((x) => x.tipo === 'compra' && x.fecha > m.fecha && x.fecha <= hasta)
        const cerca = [...antes, ...despues]
        if (cerca.length > 0) {
          const q = cerca.some((x) => x.cantidad === null) || m.cantidad === null ? null : cerca.reduce((a, x) => a + x.cantidad!, 0)
          aplazada = Math.round((c - m.importe) * (q === null ? 1 : Math.min(1, q / m.cantidad!)))
        }
      }
      ventas.push({
        id: m.id, fecha: m.fecha, clave: m.clave, nombre: m.nombre, sitio: m.sitio, cantidad: m.cantidad, recibido: m.importe,
        coste: c, resultado: m.importe - c, compras, incompleta, estimado, aplazada, finPlazo: hasta,
      })
    }
  }
  return { lotes, ventas, incompleta: falta }
}

function porClave(ms: MovimientoInversion[]): Map<string, MovimientoInversion[]> {
  const r = new Map<string, MovimientoInversion[]>()
  for (const m of ordenados(ms)) r.set(m.clave, [...(r.get(m.clave) ?? []), m])
  return r
}

/** Lo que valía en su fecha, ajustado a lo comprado o vendido después. */
function alDia(ms: MovimientoInversion[], vs: ValorInversion[]): Cents {
  const valor = vs.reduce((a, v) => a + v.valor, 0)
  const fecha = vs.map((v) => v.fecha).sort()[0]
  const despues = ms.filter((m) => m.fecha > fecha && (m.tipo === 'compra' || m.tipo === 'venta'))
  if (despues.length === 0) return valor
  const antes = cantidadDe(ms.filter((m) => m.fecha <= fecha))
  if (antes > 0 && ms.every((m) => m.tipo === 'dividendo' || m.cantidad !== null)) return Math.round((valor * Math.max(0, cantidadDe(ms))) / antes)
  return Math.max(0, despues.reduce((a, m) => a + (m.tipo === 'compra' ? m.importe : -m.importe), valor))
}

export function cartera(movs: MovimientoInversion[], valores: ValorInversion[]): { posiciones: Posicion[]; ventas: Venta[] } {
  const posiciones: Posicion[] = []
  const ventas: Venta[] = []
  for (const [clave, ms] of porClave(movs)) {
    const s = seguir(ms)
    ventas.push(...s.ventas)
    if (s.lotes.length === 0) continue
    const vs = valores.filter((v) => v.clave === clave)
    const valor = vs.length ? alDia(ms, vs) : null
    const coste = Math.round(s.lotes.reduce((a, l) => a + l.coste, 0))
    posiciones.push({
      clave, nombre: ms[ms.length - 1].nombre, sitios: [...new Set(ms.map((m) => m.sitio).filter(Boolean))],
      cantidad: s.lotes.some((l) => l.cantidad === null) ? null : s.lotes.reduce((a, l) => a + l.cantidad!, 0),
      coste, lotes: s.lotes.map((l) => ({ ...l, coste: Math.round(l.coste) })), valor,
      fechaValor: vs.map((v) => v.fecha).sort()[0] ?? null,
      ganancia: valor === null || s.incompleta ? null : valor - coste, incompleta: s.incompleta,
    })
  }
  // Lo que dice el banco que tienes, sin ninguna compra apuntada
  for (const v of valores) {
    if (movs.some((m) => m.clave === v.clave) || posiciones.some((p) => p.clave === v.clave)) continue
    const vs = valores.filter((x) => x.clave === v.clave)
    posiciones.push({
      clave: v.clave, nombre: v.nombre, sitios: [...new Set(vs.map((x) => x.sitio).filter(Boolean))], cantidad: null, coste: 0, lotes: [],
      valor: vs.reduce((a, x) => a + x.valor, 0), fechaValor: vs.map((x) => x.fecha).sort()[0], ganancia: null, incompleta: true,
    })
  }
  posiciones.sort((a, b) => (b.valor ?? b.coste) - (a.valor ?? a.coste))
  ventas.sort((a, b) => a.fecha.localeCompare(b.fecha))
  return { posiciones, ventas }
}

/** Cuánto se tiene de una inversión (para comprobarlo con el extracto). */
export function cantidadDe(ms: MovimientoInversion[]): number {
  return ms.reduce((a, m) => a + (m.tipo === 'compra' || m.tipo === 'split' ? 1 : m.tipo === 'venta' ? -1 : 0) * (m.cantidad ?? 0), 0)
}

/** Si vendieras hoy con pérdidas, ¿hay una compra reciente que las aplazaría? Devuelve su fecha. */
export function compraReciente(p: Posicion, hoy: string): string | null {
  if (p.ganancia === null || p.ganancia >= 0 || esMetal(p.clave) || p.lotes.length === 0) return null
  const u = p.lotes[p.lotes.length - 1].fecha
  // Con una sola compra se vendería entera: no queda nada en cartera
  return p.lotes.length > 1 && u >= sumarMeses(hoy, -2) ? u : null
}

export interface DividendosDe { clave: string; nombre: string; pais: string | null; cobrado: Cents; retencion: Cents | null; estimado: boolean }
export interface InteresesDe { nombre: string; cobrado: Cents; estimado: boolean }

export interface InformeRenta {
  anio: number
  ventas: Venta[]
  resultadoVentas: Cents
  aplazada: Cents
  dividendos: DividendosDe[]
  totalDividendos: Cents
  intereses: InteresesDe[]
  totalIntereses: Cents
}

/** País de origen según el ISIN («US67066G1040» → «US»). */
export const paisDe = (clave: string) => (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(clave) && !clave.startsWith('X') ? clave.slice(0, 2) : null)

export function informeRenta(d: Datos, c: Calculo, anio: number): InformeRenta {
  const del = (f: string) => f.startsWith(String(anio))
  const ventas = cartera(d.inversion_movimientos, []).ventas.filter((v) => del(v.fecha))
  const div = new Map<string, DividendosDe>()
  for (const m of ordenados(d.inversion_movimientos)) {
    if (m.tipo !== 'dividendo' || !del(m.fecha)) continue
    const x = div.get(m.clave)
    if (!x) div.set(m.clave, { clave: m.clave, nombre: m.nombre, pais: paisDe(m.clave), cobrado: m.importe, retencion: m.retencion, estimado: m.estimado })
    else {
      x.cobrado += m.importe
      x.estimado ||= m.estimado
      // Si falta la retención de alguno, la del total no se sabe
      x.retencion = x.retencion === null || m.retencion === null ? null : x.retencion + m.retencion
    }
  }
  const dividendos = [...div.values()].sort((a, b) => b.cobrado - a.cobrado)

  const intereses: InteresesDe[] = []
  const rem = c.meses.filter((m) => del(m.mes.fecha) && m.interesesCtaRem !== 0)
  if (rem.length) intereses.push({ nombre: 'Cuenta remunerada', cobrado: rem.reduce((a, m) => a + m.interesesCtaRem, 0), estimado: rem.some((m) => !m.interesesReales) })
  const meses = new Set(d.months.filter((m) => del(m.fecha)).map((m) => m.id))
  const otros = new Map<string, InteresesDe>()
  for (const i of d.incomes) {
    if (!meses.has(i.month_id) || i.importe === 0 || !/\binteres(es)?\b/.test(normalizar(i.concepto))) continue
    const k = normalizar(i.concepto)
    const x = otros.get(k) ?? { nombre: i.concepto, cobrado: 0, estimado: false }
    x.cobrado += i.importe
    otros.set(k, x)
  }
  intereses.push(...otros.values())
  return {
    anio, ventas, resultadoVentas: ventas.reduce((a, v) => a + v.resultado, 0), aplazada: ventas.reduce((a, v) => a + v.aplazada, 0),
    dividendos, totalDividendos: dividendos.reduce((a, x) => a + x.cobrado, 0),
    intereses, totalIntereses: intereses.reduce((a, x) => a + x.cobrado, 0),
  }
}

/** Años con algo que enseñar en el informe, del más antiguo al más reciente. */
export function aniosRenta(d: Datos, c: Calculo): number[] {
  const r = new Set(d.inversion_movimientos.map((m) => Number(m.fecha.slice(0, 4))))
  for (const m of c.meses) {
    const a = Number(m.mes.fecha.slice(0, 4))
    if (!r.has(a) && informeRenta(d, c, a).intereses.length > 0) r.add(a)
  }
  return [...r].sort((a, b) => a - b)
}
