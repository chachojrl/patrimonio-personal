// Saca las compras, ventas y dividendos de los extractos de inversiones de Revolut (acciones y metales)
// y de Trade Republic, y los pasa a euros. Módulo PURO.
import { ExtractoError, dinero, euros, fechaTexto, lineas, type Extracto, type Trozo } from '../extractos/leer'
import type { Cents } from '../money'
import type { Datos, MovimientoInversion, ValorInversion } from '../tipos'
import { cantidadDe, claveManual, esMetal } from './calculos'

type Divisa = 'EUR' | 'USD'

interface Operacion {
  fecha: string
  clave: string
  nombre: string
  tipo: MovimientoInversion['tipo']
  cantidad: number | null
  importe: Cents
  divisa: Divisa
  referencia: string
}
interface PosicionLeida { clave: string; nombre: string; cantidad: number; valor: Cents; divisa: Divisa }
interface Caja { fecha: string; divisa: Divisa; importe: Cents }

/** Lo que cuenta un PDF de inversiones de Revolut. */
export interface InversionesPdf {
  fecha: string
  operaciones: Operacion[]
  posiciones: PosicionLeida[]
  /** Dinero que entra (positivo) o sale (negativo) de la cuenta de inversión. */
  caja: Caja[]
  /** Tipos de movimiento que no conozco. */
  desconocidos: string[]
}

const METAL: Record<string, string> = { XAU: 'Oro', XAG: 'Plata', XPT: 'Platino', XPD: 'Paladio' }
const numero = (s: string | undefined): number | null => (s && /^-?\d[\d,]*(\.\d+)?$/.test(s.trim()) ? Number(s.replace(/,/g, '')) : null)
const divisaDe = (s: string): Divisa | null => (s === 'US$' ? 'USD' : s === '€' ? 'EUR' : null)
function cantidadConSigno(s: string | undefined): { c: Cents; divisa: Divisa } | null {
  const d = s ? dinero(s.trim().replace(/^-/, '')) : null
  const divisa = d && divisaDe(d.divisa)
  return d && divisa ? { c: s!.trim().startsWith('-') ? -d.c : d.c, divisa } : null
}

function acciones(paginas: Trozo[][], fecha: string): InversionesPdf {
  const r: InversionesPdf = { fecha, operaciones: [], posiciones: [], caja: [], desconocidos: [] }
  const activos = new Map<string, { clave: string; nombre: string }>()
  const crudas: { fecha: string; hora: string; simbolo: string; tipo: MovimientoInversion['tipo']; cantidad: number | null; importe: Cents; divisa: Divisa }[] = []
  let modo: 'cartera' | 'movimientos' | null = null
  for (const l of paginas.flatMap(lineas)) {
    if (/Portfolio breakdown$/i.test(l.texto)) { modo = 'cartera'; continue }
    if (/^[A-Z]{3} Transactions$/i.test(l.texto)) { modo = 'movimientos'; continue }
    if (/Account summary$|^Glossary/i.test(l.texto)) { modo = null; continue }
    const t = l.t.map((x) => x.s.trim())
    if (modo === 'cartera') {
      // Símbolo · Empresa · ISIN · Cantidad · Precio · Valor · %
      const i = t.findIndex((s) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s))
      const cantidad = numero(t[i + 1])
      const valor = cantidadConSigno(t[i + 3])
      if (i < 1 || cantidad === null || !valor) continue
      const a = { clave: t[i], nombre: t.slice(1, i).join(' ') || t[0] }
      activos.set(t[0], a)
      r.posiciones.push({ ...a, cantidad, valor: valor.c, divisa: valor.divisa })
      continue
    }
    if (modo !== 'movimientos' || !/^\d{1,2} \w{3} \d{4} \d{2}:\d{2}:\d{2}/.test(t[0])) continue
    const dia = fechaTexto(t[0])
    if (!dia) continue
    const hora = t[0].match(/\d{2}:\d{2}:\d{2}/)![0]
    const cobrado = t.map(cantidadConSigno).filter((x) => x !== null)
    if (/^Cash (top-up|withdrawal)/i.test(t[1])) {
      if (cobrado[0]) r.caja.push({ fecha: dia, divisa: cobrado[0].divisa, importe: cobrado[0].c })
    } else if (/^Trade\b/i.test(t[2] ?? '')) {
      // Fecha · Símbolo · Tipo · Cantidad · Precio · Lado · Valor · Tasas · Comisión
      const cantidad = numero(t[3])
      const compra = /^buy$/i.test(t[5] ?? '')
      if (cantidad === null || cobrado.length < 2 || (!compra && !/^sell$/i.test(t[5] ?? ''))) { r.desconocidos.push(l.texto); continue }
      const [precio, valor, ...gastos] = cobrado
      const comision = gastos.reduce((a, g) => a + g.c, 0)
      // El valor suele llevar ya las comisiones; si no, se suman al comprar y se restan al vender
      const bruto = cantidad * precio.c
      const conGastos = compra ? bruto + comision : bruto - comision
      const importe = comision > 0 && Math.abs(valor.c - bruto) < Math.abs(valor.c - conGastos) ? valor.c + (compra ? comision : -comision) : valor.c
      crudas.push({ fecha: dia, hora, simbolo: t[1], tipo: compra ? 'compra' : 'venta', cantidad, importe, divisa: valor.divisa })
    } else if (/^Dividend$/i.test(t[2] ?? '') && cobrado[0]) {
      crudas.push({ fecha: dia, hora, simbolo: t[1], tipo: 'dividendo', cantidad: null, importe: cobrado[0].c, divisa: cobrado[0].divisa })
    } else if (/split/i.test(t[2] ?? '') && numero(t[3]) !== null) {
      crudas.push({ fecha: dia, hora, simbolo: t[1], tipo: 'split', cantidad: numero(t[3]), importe: 0, divisa: cobrado[0]?.divisa ?? 'EUR' })
    } else r.desconocidos.push(t.slice(1, 3).join(' '))
  }
  for (const { hora, simbolo, ...o } of crudas) {
    const a = activos.get(simbolo) ?? { clave: `otro:${simbolo.toLowerCase()}`, nombre: simbolo }
    r.operaciones.push({ ...o, ...a, referencia: `revolut|${o.fecha} ${hora}|${simbolo}|${o.tipo}|${o.cantidad ?? ''}|${o.importe}` })
  }
  return r
}

function metales(paginas: Trozo[][], fecha: string, clave: string): InversionesPdf {
  const r: InversionesPdf = { fecha, operaciones: [], posiciones: [], caja: [], desconocidos: [] }
  const nombre = METAL[clave] ?? clave
  /** "0,052681 XAU" */
  const peso = (s: string) => { const m = s.trim().match(/^([\d.]+,\d+) ([A-Z]{3})$/); return m && m[2] === clave ? Number(m[1].replace(/\./g, '').replace(',', '.')) : null }
  let dentro = false
  let actual: (Operacion & { col: number }) | null = null
  let final: number | null = null
  let valor: Cents | null = null
  for (const l of paginas.flatMap(lineas)) {
    if (/^Transacciones de la cuenta/i.test(l.texto)) { dentro = true; continue }
    if (!dentro) {
      if (l.t[0].s.trim() === 'Total' && final === null) {
        const pesos = l.t.map((x) => peso(x.s)).filter((x) => x !== null)
        const eur = l.t.map((x) => euros(x.s)).filter((x) => x !== null)
        final = pesos[pesos.length - 1] ?? null
        valor = eur[eur.length - 1] ?? null
      }
      continue
    }
    const dia = l.t[0].x < 60 ? fechaTexto(l.t[0].s) : null
    if (dia) {
      const pesos = l.t.map((x) => ({ x: x.x, q: peso(x.s) })).filter((x) => x.q !== null)
      actual = null
      if (pesos.length < 2) continue
      const compra = pesos[0].x >= 405
      const saldo = pesos[pesos.length - 1].q!
      actual = { fecha: dia, clave, nombre, tipo: compra ? 'compra' : 'venta', cantidad: pesos[0].q, importe: 0, divisa: 'EUR', referencia: `revolut|${dia}|${clave}|${pesos[0].q}|${saldo}`, col: pesos[0].x }
      r.operaciones.push(actual)
    } else if (actual && actual.importe === 0) {
      const e = l.t.find((x) => Math.abs(x.x - actual!.col) < 40 && euros(x.s) !== null)
      if (e) actual.importe = euros(e.s)!
    }
  }
  r.operaciones = r.operaciones.map((o) => { const { col: _, ...x } = o as Operacion & { col: number }; return x })
  const sinEuros = r.operaciones.filter((o) => o.importe === 0)
  if (sinEuros.length) r.desconocidos.push(...sinEuros.map((o) => `${nombre} del ${o.fecha}, sin importe en euros`))
  r.operaciones = r.operaciones.filter((o) => o.importe !== 0)
  if (final !== null && valor !== null && final > 0) r.posiciones.push({ clave, nombre, cantidad: final, valor, divisa: 'EUR' })
  return r
}

/** null si el PDF no es de inversiones. */
export function leerOperaciones(paginas: Trozo[][]): InversionesPdf | null {
  const todo = paginas.flatMap(lineas).map((l) => l.texto).join('\n')
  const metal = todo.match(/Extracto en (X(?:AU|AG|PT|PD))/i)
  if (!metal && !/(USD|EUR|GBP) Portfolio breakdown/i.test(todo)) return null
  const g = todo.match(/(?:Generated on the|Generado el)\s+(\d{1,2} [a-z]{3,4}\.? \d{4})/i)
  const fecha = g && fechaTexto(g[1])
  if (!fecha) throw new ExtractoError('Es un extracto de inversiones, pero no encuentro su fecha.')
  return metal ? metales(paginas, fecha, metal[1].toUpperCase()) : acciones(paginas, fecha)
}

/** Compras y dividendos de Trade Republic que salen en el extracto de su cuenta. */
function deTradeRepublic(extractos: Extracto[]): Operacion[] {
  const r: Operacion[] = []
  const vistas = new Set<string>()
  const ms = extractos.filter((e) => e.banco === 'trade-republic').flatMap((e) => e.movimientos).sort((a, b) => a.fecha.localeCompare(b.fecha))
  /** Salida a bolsa: se paga por adelantado y devuelven lo que no te dan. */
  let opv: { fecha: string; pagado: Cents } | null = null
  const cerrarOpv = (fecha: string, importe: Cents) => {
    if (importe > 0) r.push({ fecha, clave: '', nombre: '', tipo: 'compra', cantidad: null, importe, divisa: 'EUR', referencia: `trade-republic|opv|${opv!.fecha}|${opv!.pagado}` })
    opv = null
  }
  for (const m of ms) {
    const k = `${m.fecha}|${m.importe}|${m.saldo}`
    if (vistas.has(k)) continue
    vistas.add(k)
    if (/\b(OPV|IPO)\b/i.test(m.detalle)) {
      if (m.importe < 0) opv = { fecha: m.fecha, pagado: -m.importe }
      else if (opv) cerrarOpv(m.fecha, opv.pagado - m.importe)
      continue
    }
    const isin = m.detalle.match(/\b([A-Z]{2}[A-Z0-9]{9}\d)\b\s*(.*)$/)
    if (!isin || /^ES\d{2}/.test(m.detalle.match(/\(([A-Z]{2}\d{20,})\)/)?.[1] ?? '')) continue
    const q = m.detalle.match(/(?:quantity|cantidad):?\s*(\d[\d.,]*)/i)?.[1]
    const nombre = isin[2].replace(/,?\s*(?:quantity|cantidad).*$/i, '').trim() || isin[1]
    const operar = /operar|comerc|trade/i.test(m.texto)
    if (!operar && m.importe < 0) continue
    r.push({
      fecha: m.fecha, clave: isin[1], nombre, tipo: operar ? (m.importe < 0 ? 'compra' : 'venta') : 'dividendo',
      cantidad: operar && q ? Number(q.replace(',', '.')) || null : null, importe: Math.abs(m.importe), divisa: 'EUR', referencia: `trade-republic|${k}`,
    })
  }
  if (opv) cerrarOpv((opv as { fecha: string }).fecha, (opv as { pagado: Cents }).pagado)
  return r
}

const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000
const creible = (usd: Cents, eur: Cents) => eur > 0 && usd / eur > 0.8 && usd / eur < 1.7

/** Euros cambiados a dólares desde el ahorro: salen en el PDF de la cuenta, fuera de sus movimientos normales. */
export interface Conversion { fecha: string; eur: Cents; usd: Cents }

export function leerConversiones(paginas: Trozo[][]): Conversion[] {
  const r: Conversion[] = []
  const ls = paginas.flatMap(lineas)
  ls.forEach((l, i) => {
    if (!/Conversi[oó]n a USD|Exchanged to USD/i.test(l.texto)) return
    const fecha = fechaTexto(l.t[0].s)
    const eur = l.t.map((x) => euros(x.s)).find((x) => x !== null)
    const usd = [l, ls[i + 1]].flatMap((x) => x?.t ?? []).map((x) => x.s.trim().match(/^([\d.]+,\d{2})\$$/)).find((x) => x)
    if (fecha && eur && usd) r.push({ fecha, eur, usd: euros(`${usd[1]}€`)! })
  })
  return r
}

interface CambioDia { fecha: string; eurPorUsd: number }

/** El cambio real de cada día en que se pasó dinero a dólares: los euros que salieron entre los dólares que llegaron. */
export function cambiosReales(pdfs: InversionesPdf[], extractos: Extracto[], conversiones: Conversion[] = []): CambioDia[] {
  const caja = pdfs.flatMap((p) => p.caja)
  const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  const r: CambioDia[] = []
  for (const fecha of new Set(caja.filter((c) => c.divisa === 'USD' && c.importe > 0).map((c) => c.fecha))) {
    const hoy = caja.filter((c) => c.fecha === fecha)
    const usd = suma(hoy.filter((c) => c.divisa === 'USD' && c.importe > 0).map((c) => c.importe))
    const vistos = new Set<string>()
    const salidas = extractos.filter((e) => e.banco === 'revolut').flatMap((e) => e.movimientos)
      .filter((m) => m.fecha === fecha && m.importe < 0 && /cuenta de inversi|investment account|(conversi[oó]n a|exchanged to) USD/i.test(m.texto))
      .filter((m) => { const k = `${m.importe}|${m.saldo}`; const nuevo = !vistos.has(k); vistos.add(k); return nuevo })
      .map((m) => -m.importe)
    // Lo que entró en la cuenta de inversión en euros no se cambió
    for (const e of hoy.filter((c) => c.divisa === 'EUR' && c.importe > 0)) {
      const i = salidas.indexOf(e.importe)
      if (i >= 0) salidas.splice(i, 1)
    }
    const directas = conversiones.filter((c) => c.fecha === fecha && Math.abs(c.usd - usd) <= 1)
    if (salidas.length === 0 && directas.length) {
      r.push({ fecha, eurPorUsd: directas[0].eur / directas[0].usd })
      continue
    }
    // Sin salidas de la cuenta: el dinero venía de la propia cuenta de inversión en euros
    const eur = salidas.length ? suma(salidas) : suma(hoy.filter((c) => c.divisa === 'EUR' && c.importe < 0).map((c) => -c.importe))
    if (creible(usd, eur)) r.push({ fecha, eurPorUsd: eur / usd })
  }
  return r.sort((a, b) => a.fecha.localeCompare(b.fecha))
}

export type NuevoMovimiento = Omit<MovimientoInversion, 'id'>
export interface PropuestaInversiones {
  nuevos: NuevoMovimiento[]
  /** Ya importados con un cambio aproximado del que ahora se sabe el real. */
  corregidos: { id: string; importe: Cents }[]
  yaEstaban: number
  /** Valores al día de todas las inversiones, con los del extracto cambiados. */
  valores: ValorInversion[]
  cambianValores: boolean
  /** Faltan los dólares por euro para poder seguir. */
  faltaCambio: boolean
  avisos: string[]
}

/** `cambio`: dólares por euro de hoy; hace falta para lo que valen las acciones en dólares. */
export function proponerInversiones(d: Datos, pdfs: InversionesPdf[], extractos: Extracto[], cambio: number | null, conversiones: Conversion[] = []): PropuestaInversiones {
  const reales = cambiosReales(pdfs, extractos, conversiones)
  const deRevolut = pdfs.flatMap((p) => p.operaciones)
  const leidas = [...deRevolut.map((o) => ({ ...o, sitio: 'Revolut' })), ...deTradeRepublic(extractos).map((o) => ({ ...o, sitio: 'Trade Republic' }))]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const existentes = new Map(d.inversion_movimientos.filter((m) => m.referencia).map((m) => [m.referencia!, m]))
  const aMano = d.inversion_movimientos.filter((m) => !m.referencia)
  const usadas = new Set<string>()
  const nuevos: NuevoMovimiento[] = []
  const corregidos: PropuestaInversiones['corregidos'] = []
  const vistas = new Set<string>()
  let yaEstaban = 0
  let faltaCambio = false

  for (const o of leidas) {
    if (vistas.has(o.referencia)) continue
    vistas.add(o.referencia)
    let importe = o.importe
    let estimado = false
    if (o.divisa === 'USD') {
      const c = reales.reduce<CambioDia | null>((a, x) => (!a || dias(x.fecha, o.fecha) < dias(a.fecha, o.fecha) ? x : a), null)
      estimado = o.tipo !== 'split' && (o.tipo === 'dividendo' || !c || dias(c.fecha, o.fecha) > 3)
      const tasa = c?.eurPorUsd ?? (cambio ? 1 / cambio : null)
      if (tasa === null) { faltaCambio = true; continue }
      importe = Math.round(o.importe * tasa)
    }
    const ya = existentes.get(o.referencia)
    if (ya) {
      yaEstaban++
      if (ya.estimado && !estimado && ya.importe !== importe) corregidos.push({ id: ya.id, importe })
      continue
    }
    // Lo mismo, apuntado a mano
    const m = aMano.find((x) => !usadas.has(x.id) && x.tipo === o.tipo && x.fecha === o.fecha && Math.abs(x.importe - importe) <= 1 && (!o.clave || !x.clave.startsWith('otro:') ? x.clave === o.clave || !o.clave : true))
    if (m) { usadas.add(m.id); yaEstaban++; continue }
    nuevos.push({
      fecha: o.fecha, clave: o.clave, nombre: o.nombre, sitio: o.sitio, tipo: o.tipo, cantidad: o.cantidad, importe,
      importe_origen: o.divisa === 'EUR' ? null : o.importe, moneda: o.divisa, retencion: null, estimado, referencia: o.referencia,
    })
  }

  // Lo que valen, del extracto más reciente
  const avisos: string[] = []
  let valores = d.config.valores_inversion
  const metal = (p: InversionesPdf) => p.posiciones.length > 0 && esMetal(p.posiciones[0].clave)
  for (const p of [...pdfs].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    // Las acciones que ya no salen en el extracto se han vendido
    if (p.posiciones.length > 0 && !metal(p)) valores = valores.filter((v) => v.sitio !== 'Revolut' || esMetal(v.clave) || v.fecha > p.fecha || p.posiciones.some((x) => x.clave === v.clave))
    for (const x of p.posiciones) {
      if (x.divisa === 'USD' && !cambio) { faltaCambio = true; continue }
      const valor = x.divisa === 'USD' ? Math.round(x.valor / cambio!) : x.valor
      const antes = valores.find((v) => v.clave === x.clave && v.sitio === 'Revolut')
      if (antes && antes.fecha > p.fecha) continue
      valores = [...valores.filter((v) => v !== antes), { clave: x.clave, nombre: x.nombre, sitio: 'Revolut', fecha: p.fecha, valor }]
    }
  }
  // Las participaciones tienen que ser las que dice el banco
  const todos = [...d.inversion_movimientos.filter((m) => m.sitio === 'Revolut'), ...nuevos.map((n) => ({ ...n, id: '' }))].filter((m) => m.sitio === 'Revolut')
  const comprobar = new Map<string, PosicionLeida>()
  for (const p of [...pdfs].sort((a, b) => a.fecha.localeCompare(b.fecha))) for (const x of p.posiciones) comprobar.set(x.clave, x)
  if (!faltaCambio) {
    const mal = [...comprobar.values()].filter((x) => Math.abs(cantidadDe(todos.filter((m) => m.clave === x.clave)) - x.cantidad) > 1e-5)
    if (mal.length) avisos.push(`No cuadran las participaciones de ${mal.map((x) => x.nombre).join(', ')}. Saca el extracto desde el día en que abriste la cuenta de inversión.`)
  }
  const raros = [...new Set(pdfs.flatMap((p) => p.desconocidos))]
  if (raros.length) avisos.push(`Hay movimientos que no reconozco y no se apuntan: ${raros.slice(0, 5).join('; ')}.`)
  if (nuevos.some((n) => n.estimado && n.tipo !== 'dividendo')) avisos.push('Algunas compras en dólares llevan un cambio aproximado. Añade también el PDF de tu cuenta de Revolut de esas fechas para usar los euros exactos.')

  const igual = (a: ValorInversion[], b: ValorInversion[]) => a.length === b.length && a.every((x) => b.some((y) => y.clave === x.clave && y.sitio === x.sitio && y.valor === x.valor && y.fecha === x.fecha))
  return { nuevos, corregidos, yaEstaban, valores, cambianValores: !igual(valores, d.config.valores_inversion), faltaCambio, avisos }
}

/** Pone nombre a una compra que venía sin él (una salida a bolsa de Trade Republic no dice de qué empresa es). */
export const conNombre = (m: NuevoMovimiento, nombre: string): NuevoMovimiento => (m.clave ? m : { ...m, nombre, clave: claveManual(nombre) })
