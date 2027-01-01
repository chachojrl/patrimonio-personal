// De los movimientos del banco a apuntes de la app: propone qué hacer con cada uno, reconoce lo que ya
// está apuntado y aplica lo que la persona confirma. Módulo PURO.
import type { Cents } from '../money'
import type { Ahorro, ApunteGasto, Datos, Gasto, Ingreso, OrigenAhorro, TipoAhorro } from '../tipos'
import { normalizar } from '../buscar'
import { aplicarPlan, mesesOrdenados, planMesNuevo, uid } from '../operaciones'
import { escribirNota, esPrevisto, leerNota, textoImporte } from '../notas'
import { claveComercio, comercioDe, type Banco, type Extracto, type Movimiento } from './leer'

export { escribirNota, leerNota }

export type Cuenta = 'gastos' | 'remunerada' | 'inversiones'

/**
 * Qué se hace con un movimiento:
 *  c:<concepto> gasto · i:<concepto> ingreso · d:<id> se resta de ese gasto (l:<línea> o a:<apunte>)
 *  t:<origen>><destino> traspaso · r intereses de la cuenta remunerada · x nada · '' falta decidir
 */
export type Destino = string

export interface Linea {
  id: string
  banco: Banco
  fecha: string
  importe: Cents // con signo
  nombre: string
  /** Texto completo del banco. */
  original: string
  destino: Destino
  /** Por qué no se apunta, o qué conviene mirar. */
  motivo: string | null
  revisar: boolean
  estado: 'nueva' | 'apuntada' | 'cerrado' | 'fuera'
}

const dia = (f: string) => Date.parse(f.slice(0, 10)) / 86400000
const texto = textoImporte
const mesDe = (f: string) => `${f.slice(0, 7)}-01`

export function idMovimiento(m: Pick<Movimiento, 'banco' | 'fecha' | 'importe' | 'saldo'>): string {
  // Resumido: así no quedan importes ni saldos en el almacenamiento del navegador
  let a = 5381
  let b = 52711
  for (const ch of `${m.banco}|${m.fecha}|${m.importe}|${m.saldo}`) {
    a = Math.imul(a, 33) ^ ch.charCodeAt(0)
    b = Math.imul(b, 31) + ch.charCodeAt(0)
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

// ---------- Conceptos ----------

const GENERICAS = new Set(['restaurante', 'cafeteria', 'bizum', 'hotel', 'tienda', 'centro', 'club', 'heladeria', 'farmacia', 'recibo', 'alimentacion', 'autoservicio', 'cerveceria', 'confiteria', 'taberna', 'mercado', 'pizzeria', 'universidad', 'transferencia', 'compra', 'supermercado', 'supermercados', 'madrid', 'grupo'])

/** Comercios muy conocidos, para cuando aún no hay nada parecido apuntado. */
const CONOCIDOS: [RegExp, RegExp][] = [
  [/mercadona|carrefour|\blidl|\baldi|alcampo|ahorra ?mas|\bdia\b|consum\b|eroski|hipercor|supercor|primaprix|alimerka|costco/, /super|compra diaria/],
  [/repsol|cepsa|moeve|\bshell|\bgalp|ballenoil|plenoil|waylet/, /gasolina|coche|transporte/],
  [/\buber\b(?!.*eats)|cabify|freenow|\bbolt\b|taxi/, /uber|taxi|transporte/],
  [/renfe|\bcrtm|\bmetro\b|\bemt\b|parking|autopista/, /transporte|coche/],
  [/booking|airbnb|ryanair|iberia|vueling|\bhotel/, /viaje/],
  [/netflix|spotify|\bapple$|microsoft|chatgpt|amazon prime|disney|\bhbo|icloud/, /suscrip|subscrip/],
  [/movistar|vodafone|orange|digi\b|yoigo|pepephone|cetelem/, /telefono|movil/],
  [/burger|mcdonald|\bkfc|glovo|just eat|uber.*eats|restaurante|pizz|cerveceria|cafeteria|llao/, /restaurante/],
  [/cinesa|yelmo|steam|playstation|eneba/, /ocio|entretenimiento/],
  [/\bzara|pull bear|massimo|shein|primark|\bh m\b|decathlon|el corte ingles/, /ropa|compras/],
  [/farmacia|dental|clinica/, /salud|farmacia|otros/],
]

/** Aprende de las notas de tus apuntes a qué concepto va cada comercio. */
export function aprender(d: Datos): (nombre: string) => string | null {
  const meses = mesesOrdenados(d)
  const orden = new Map(meses.map((m, i) => [m.id, i]))
  const gasto = new Map(d.expenses.map((g) => [g.id, g]))
  // Solo conceptos que sigues usando, con el nombre más reciente
  const vigentes = new Map<string, string>()
  const recientes = new Set(meses.slice(-2).map((m) => m.id))
  for (const g of d.expenses) if (recientes.has(g.month_id) && !g.aportacion_cuenta) vigentes.set(normalizar(g.concepto), g.concepto)
  const exactas = new Map<string, Map<string, number>>()
  const parecidas = new Map<string, Map<string, number>>()
  const sumar = (m: Map<string, Map<string, number>>, k: string, c: string, peso: number) => {
    const x = m.get(k) ?? new Map<string, number>()
    x.set(c, (x.get(c) ?? 0) + peso)
    m.set(k, x)
  }
  for (const a of d.expense_entries) {
    const g = gasto.get(a.expense_id)
    if (!g || !a.nota) continue
    const c = normalizar(g.concepto)
    if (!vigentes.has(c)) continue
    const peso = 1 + (orden.get(g.month_id) ?? 0) / Math.max(1, meses.length)
    const { nombre } = leerNota(a.nota)
    for (const n of [nombre, nombre.match(/\(([^)]+)\)$/)?.[1]]) {
      const k = n && claveComercio(n)
      if (!k) continue
      sumar(exactas, k, c, peso)
      const p = primera(k)
      if (p) sumar(parecidas, p, c, peso)
    }
  }
  const mejor = (x: Map<string, number> | undefined, minimo: number) => {
    if (!x) return null
    const o = [...x].sort((a, b) => b[1] - a[1])
    const total = o.reduce((s, [, n]) => s + n, 0)
    return o[0][1] / total >= minimo ? vigentes.get(o[0][0]) ?? null : null
  }
  return (nombre) => {
    const k = claveComercio(nombre)
    const p = primera(k)
    const visto = mejor(exactas.get(k), 0.5) ?? (p ? mejor(parecidas.get(p), 0.75) : null)
    if (visto) return visto
    if (k.startsWith('bizum')) return null
    for (const [re, con] of CONOCIDOS) if (re.test(k)) for (const [n, c] of vigentes) if (con.test(n)) return c
    return null
  }
}

/** Primera palabra del comercio si dice algo por sí sola («mercadona clara» → «mercadona»). */
function primera(k: string): string | null {
  const p = k.split(' ')[0]
  return p.length >= 5 && !GENERICAS.has(p) ? p : null
}

// ---------- Propuesta ----------

const traspaso = (o: Cuenta, d: Cuenta): Destino => `t:${o}>${d}`
const AHORRO: Record<Cuenta, { origen: OrigenAhorro; tipo: TipoAhorro }> = {
  gastos: { origen: 'Ingresos mensuales', tipo: 'Cuenta de gastos' },
  remunerada: { origen: 'Cuenta remunerada', tipo: 'Cuenta remunerada' },
  inversiones: { origen: 'Inversiones', tipo: 'Inversiones' },
}
export function ahorroDe(destino: Destino): { origen: OrigenAhorro; tipo: TipoAhorro } | null {
  const m = destino.match(/^t:(\w+)>(\w+)$/)
  return m ? { origen: AHORRO[m[1] as Cuenta].origen, tipo: AHORRO[m[2] as Cuenta].tipo } : null
}

/** Índices de una combinación que suma justo `objetivo` (null si no hay). Prefiere la más corta. */
export function combinacion(importes: Cents[], objetivo: Cents): number[] | null {
  let sumas = new Map<Cents, number[]>([[0, []]])
  for (let i = 0; i < importes.length; i++) {
    const sig = new Map(sumas)
    for (const [s, ix] of sumas) {
      const n = s + importes[i]
      if (n <= objetivo && (sig.get(n)?.length ?? Infinity) > ix.length + 1) sig.set(n, [...ix, i])
    }
    sumas = sig
    if (sumas.size > 20000) break
  }
  const r = sumas.get(objetivo)
  return r?.length ? r : null
}

const conceptoIngreso = (d: Datos, re: RegExp, defecto: string) => [...d.incomes].reverse().find((x) => re.test(normalizar(x.concepto)))?.concepto ?? defecto

export interface Propuesta {
  lineas: Linea[]
  /** Meses que habrá que crear. */
  mesesNuevos: string[]
}

/** Pagos sin confirmar del extracto más reciente de cada banco. */
function pendientesVigentes(extractos: Extracto[]): Movimiento[] {
  // Manda hasta dónde llega lo confirmado; a igualdad, el último pendiente
  const fin = (ms: Movimiento[]) => ms.reduce((f, m) => (m.fecha > f ? m.fecha : f), '')
  const hasta = (e: Extracto) => `${fin(e.movimientos)}|${fin(e.pendientes)}`
  const ultimo = new Map<Banco, Extracto>()
  for (const e of extractos) if (!ultimo.has(e.banco) || hasta(ultimo.get(e.banco)!) < hasta(e)) ultimo.set(e.banco, e)
  return [...ultimo.values()].flatMap((e) => e.pendientes)
}

/** `vistos`: movimientos ya importados en este dispositivo. */
export function proponer(d: Datos, extractos: Extracto[], vistos: ReadonlySet<string> = new Set()): Propuesta {
  const cargados = new Set(extractos.map((e) => e.banco))
  const ibanes = new Set(extractos.flatMap((e) => (e.iban ? [e.iban] : [])))
  const titulares = [...new Set(extractos.flatMap((e) => (e.titular ? [claveComercio(e.titular).split(' ').sort().join(' ')] : [])))].map((t) => t.split(' ')).filter((t) => t.length > 1)
  const unicos = new Map<string, Movimiento>()
  for (const e of extractos) for (const m of e.movimientos) unicos.set(idMovimiento(m), m)
  // Los pendientes, solo del extracto más reciente: en los demás ya se habrán confirmado o anulado
  const sinConfirmar = new Set<string>()
  for (const m of pendientesVigentes(extractos)) {
    unicos.set(idMovimiento(m), m)
    sinConfirmar.add(idMovimiento(m))
  }
  const movs = [...unicos].map(([id, m]) => ({ id, m })).sort((a, b) => a.m.fecha.localeCompare(b.m.fecha))

  const esPropio = (m: Movimiento) => {
    if (/bizum/i.test(m.texto)) return false
    const t = `${m.texto} ${m.detalle}`
    if ([...(t.match(/ES\d{22}/g) ?? [])].some((i) => ibanes.has(i))) return true
    const palabras = new Set(claveComercio(t.split(/concepto/i)[0]).split(' '))
    return /transfer|pago de|^to |^a |env[ií]o/i.test(t) && titulares.some((n) => n.every((p) => palabras.has(p)))
  }
  const ahorroRevolut = (m: Movimiento) => m.banco === 'revolut' && /instant access|savings|cuenta remunerada|ahorro/i.test(m.texto)

  // Empareja salidas de una cuenta con entradas en otra (mismo importe, pocos días)
  const usadas = new Set<string>()
  const pareja = (yo: Movimiento, vale: (o: Movimiento) => boolean, dias: number) => {
    const o = movs.find((x) => !usadas.has(x.id) && x.m.banco !== yo.banco && x.m.importe === -yo.importe && Math.abs(dia(x.m.fecha) - dia(yo.fecha)) <= dias && vale(x.m))
    if (o) usadas.add(o.id)
    return !!o
  }
  const rangoRevolut = extractos.filter((e) => e.banco === 'revolut').flatMap((e) => e.movimientos.map((m) => m.fecha)).sort()
  const concepto = aprender(d)
  const nomina = conceptoIngreso(d, /nomin|sueldo|salario/, 'Nomina')
  const PROPIO = 'Entre tus cuentas'

  const lineas: Linea[] = []
  const intereses = new Map<string, { banco: Banco; mes: string; movs: Movimiento[] }>()
  for (const { id, m } of movs) {
    const l: Linea = { id, banco: m.banco, fecha: m.fecha, importe: m.importe, nombre: comercioDe(m), original: `${m.texto} ${m.detalle}`.trim(), destino: '', motivo: null, revisar: false, estado: 'nueva' }
    const t = l.original
    const nada = (motivo: string) => { l.destino = 'x'; l.motivo = motivo; l.estado = 'fuera' }
    if (m.importe === 0) continue
    if (m.banco === 'revolut-ahorro' || m.banco === 'trade-republic') {
      if (/inter[eé]s/i.test(t) && m.importe > 0) {
        const k = `${m.banco}|${mesDe(m.fecha)}`
        const x = intereses.get(k) ?? { banco: m.banco, mes: mesDe(m.fecha), movs: [] }
        x.movs.push(m)
        intereses.set(k, x)
        continue
      }
    }
    if (m.banco === 'revolut-ahorro') {
      const dentro = rangoRevolut.length > 0 && m.fecha >= rangoRevolut[0] && m.fecha <= rangoRevolut[rangoRevolut.length - 1]
      if (m.importe < 0 && dentro && !pareja(m, (o) => ahorroRevolut(o), 1)) {
        l.destino = traspaso('gastos', 'inversiones')
        l.nombre = 'Del ahorro de Revolut a inversiones'
        l.motivo = 'Salió del ahorro sin pasar por tu cuenta de Revolut: suele ser una inversión.'
        l.revisar = true
      } else nada(PROPIO)
    } else if (m.banco === 'trade-republic') {
      if (/operar|trad(e|ing)|compra|venta|opv/i.test(t)) l.destino = m.importe < 0 ? traspaso('remunerada', 'inversiones') : traspaso('inversiones', 'remunerada')
      else if (esPropio(m) || /apple pay|top up/i.test(t)) l.destino = m.importe > 0 ? traspaso('gastos', 'remunerada') : traspaso('remunerada', 'gastos')
      else l.motivo = 'No sé qué es este movimiento de Trade Republic.'
      l.nombre = m.importe > 0 ? 'Entrada en Trade Republic' : 'Salida de Trade Republic'
    } else if (ahorroRevolut(m)) nada(PROPIO)
    else if (m.banco === 'revolut' && /cuenta de inversi|conversi[oó]n a X|investment account/i.test(t)) {
      l.destino = m.importe < 0 ? traspaso('gastos', 'inversiones') : traspaso('inversiones', 'gastos')
    } else if (esPropio(m)) {
      if (/ES\d{2}1586/.test(t) && !cargados.has('trade-republic')) l.destino = m.importe < 0 ? traspaso('gastos', 'remunerada') : traspaso('remunerada', 'gastos')
      else nada(PROPIO)
    } else if (m.importe < 0 && /trade republic/i.test(t)) {
      if (cargados.has('trade-republic')) nada(PROPIO)
      else l.destino = traspaso('gastos', 'remunerada')
    } else if (m.banco === 'imagin' && /env[ií]o de dinero/i.test(t)) {
      if (m.importe < 0 && pareja(m, esPropio, 4)) nada(PROPIO)
      else { l.motivo = 'No encuentro a dónde fue. ¿Falta algún extracto?'; l.revisar = true }
    } else if (m.importe > 0) {
      if (/n[oó]mina|salario|payroll|pensi[oó]n/i.test(t)) l.destino = `i:${nomina}`
      else { l.destino = /bizum/i.test(t) ? 'i:Bizums' : 'i:Otros'; l.revisar = true }
    } else if (/^(ac\.|compra de (valores|acciones)|valores)/i.test(comercioDe(m)) || /\bac\.\s?banco/i.test(t)) {
      l.destino = traspaso('gastos', 'inversiones')
    } else {
      const c = concepto(l.nombre)
      l.destino = c ? `c:${c}` : ''
    }
    if (sinConfirmar.has(id) && l.estado === 'nueva') { l.motivo = 'Pendiente en el banco: el importe aún puede cambiar.'; l.revisar = true }
    lineas.push(l)
  }

  marcarApuntadas(d, lineas, vistos)
  for (const x of intereses.values()) lineas.push(lineaIntereses(d, x))
  const nuevos = estados(d, lineas)
  emparejarDevoluciones(d, lineas)
  lineas.sort((a, b) => a.fecha.localeCompare(b.fecha))
  return { lineas, mesesNuevos: nuevos }
}

function lineaIntereses(d: Datos, x: { banco: Banco; mes: string; movs: Movimiento[] }): Linea {
  const total = x.movs.reduce((a, m) => a + m.importe, 0)
  const mes = d.months.find((m) => m.fecha === x.mes)
  const l: Linea = {
    id: `int-${x.banco}-${x.mes}`, banco: x.banco, fecha: x.movs[x.movs.length - 1].fecha, importe: total, original: `${x.movs.length} abonos de intereses`,
    nombre: x.banco === 'trade-republic' ? 'Intereses de Trade Republic' : 'Intereses de Revolut', destino: 'r', motivo: null, revisar: false, estado: 'nueva',
  }
  if (x.banco === 'trade-republic') {
    const hay = mes?.intereses_cuenta_rem ?? null
    if (hay === total) l.estado = 'apuntada'
    else if (hay !== null) { l.revisar = true; l.motivo = `Sustituye a los ${texto(hay)} € que tenías.` }
    return l
  }
  const c = 'Intereses Revolut'
  l.destino = `i:${c}`
  const hay = mes ? d.incomes.filter((i) => i.month_id === mes.id && normalizar(i.concepto) === normalizar(c)).reduce((a, i) => a + i.importe, 0) : 0
  if (hay > 0) {
    // Lo apuntado puede ser de un extracto que acababa a mitad de mes
    let s = 0
    if (x.movs.some((m) => (s += m.importe) === hay)) l.importe = total - hay
    else { l.revisar = true; l.destino = 'x'; l.motivo = `Ya tienes ${texto(hay)} € apuntados y no coinciden con el extracto.` }
    if (l.importe === 0) { l.importe = total; l.estado = 'apuntada' }
  }
  return l
}

/** Reconoce lo que ya está en la app: por fecha e importe (y por lo que dicen las notas). */
function marcarApuntadas(d: Datos, lineas: Linea[], vistos: ReadonlySet<string>) {
  const mesId = new Map(d.months.map((m) => [m.fecha, m.id]))
  const marcar = (l: Linea) => { l.estado = 'apuntada'; l.revisar = false }
  for (const l of lineas) if (l.estado === 'nueva' && vistos.has(l.id)) marcar(l)

  // Traspasos
  const ahorros = new Set(d.savings)
  for (const l of lineas) {
    const a = l.estado === 'nueva' ? ahorroDe(l.destino) : null
    if (!a) continue
    const s = [...ahorros].find((x) => x.importe === Math.abs(l.importe) && x.origen === a.origen && x.tipo === a.tipo && (x.fecha ? Math.abs(dia(x.fecha) - dia(l.fecha)) <= 4 : x.month_id === mesId.get(mesDe(l.fecha))))
    if (s) { ahorros.delete(s); marcar(l) }
  }

  // Gastos: primero la misma fecha y luego hasta 4 días de diferencia
  // (los previstos no cuentan: el cobro los sustituye al guardar)
  const apuntes = d.expense_entries.filter((a) => !esPrevisto(a)).map((a) => ({ a, ...leerNota(a.nota), libre: true }))
  const porImporte = new Map<Cents, typeof apuntes>()
  for (const x of apuntes) for (const c of new Set([x.a.importe, x.pagado ?? x.a.importe])) porImporte.set(c, [...(porImporte.get(c) ?? []), x])
  const gastos = lineas.filter((l) => l.importe < 0 && l.estado === 'nueva' && !l.destino.startsWith('t:'))
  for (const dias of [0, 1, 4]) {
    for (const l of gastos) {
      if (l.estado !== 'nueva') continue
      const x = porImporte.get(-l.importe)?.find((o) => o.libre && Math.abs(dia(o.a.creado_en) - dia(l.fecha)) <= dias)
      if (x) { x.libre = false; marcar(l) }
    }
  }

  // Una compra repartida entre varios conceptos: apuntes del mismo comercio y día que suman el importe
  for (const l of gastos) {
    if (l.estado !== 'nueva') continue
    const k = claveComercio(l.nombre)
    const cand = apuntes.filter((o) => o.libre && claveComercio(o.nombre).includes(k) && k && Math.abs(dia(o.a.creado_en) - dia(l.fecha)) <= 1)
    const c = combinacion(cand.map((o) => o.a.importe), -l.importe)
    if (c) { c.forEach((i) => { cand[i].libre = false }); marcar(l) }
  }

  // Mismo comercio y día con otro importe, y ese apunte no corresponde a ningún otro movimiento: suele
  // ser un pago que se importó pendiente y se ha confirmado por otra cantidad (gasolineras, propinas)
  for (const l of gastos) {
    if (l.estado !== 'nueva') continue
    const k = claveComercio(l.nombre)
    const x = k && apuntes.find((o) => o.libre && dia(o.a.creado_en) === dia(l.fecha) && claveComercio(o.nombre) === k)
    if (!x) continue
    x.libre = false
    l.revisar = true
    l.motivo = `Ya tienes ${texto(x.pagado ?? x.a.importe)} € de ${l.nombre} ese día. Si es el mismo pago con otro importe, elige «No apuntar» y corrige el que tienes.`
  }

  // Devoluciones ya restadas de un gasto («te devolvieron…»)
  const entradas = lineas.filter((l) => l.importe > 0 && l.estado === 'nueva' && l.destino.startsWith('i:'))
  for (const x of apuntes.filter((o) => o.devuelto > 0)) {
    const cand = entradas.filter((l) => l.estado === 'nueva' && dia(l.fecha) - dia(x.a.creado_en) >= -10 && dia(l.fecha) - dia(x.a.creado_en) <= 31)
      .sort((p, q) => Math.abs(dia(p.fecha) - dia(x.a.creado_en)) - Math.abs(dia(q.fecha) - dia(x.a.creado_en)))
    combinacion(cand.map((l) => l.importe), x.devuelto)?.forEach((i) => marcar(cand[i]))
  }

  // Ingresos: los de un mes y concepto que suman lo que ya hay
  for (const i of d.incomes) {
    if (i.importe <= 0) continue
    const cand = entradas.filter((l) => l.estado === 'nueva' && mesId.get(mesDe(l.fecha)) === i.month_id && normalizar(l.destino.slice(2)) === normalizar(i.concepto))
    const c = combinacion(cand.map((l) => l.importe), i.importe)
    if (c) c.forEach((k) => marcar(cand[k]))
    // Nómina apuntada sin céntimos
    else if (cand.length === 1 && Math.abs(cand[0].importe - i.importe) < 100 && i.importe >= 10000) marcar(cand[0])
  }
}

/** Meses cerrados o anteriores al primero no se tocan; los siguientes al último se crearán. */
function estados(d: Datos, lineas: Linea[]): string[] {
  const meses = mesesOrdenados(d)
  const ultimo = meses[meses.length - 1]?.fecha ?? null
  const mes = new Map(meses.map((m) => [m.fecha, m]))
  let max: string | null = null
  for (const l of lineas) {
    if (l.estado !== 'nueva') continue
    const f = mesDe(l.fecha)
    const m = mes.get(f)
    if (m?.estado === 'Cerrado' || (!m && ultimo && f <= ultimo) || (!ultimo && f < d.config.mes_inicio)) {
      l.estado = 'cerrado'
      l.destino = 'x'
      l.revisar = false
      l.motivo = m ? 'El mes está cerrado' : 'Es de antes de tu primer mes'
    } else if (!m && (!max || f > max)) max = f
  }
  const nuevos: string[] = []
  let s = d
  while (max && nuevos.length < 60) {
    const p = planMesNuevo(s, false)
    if (p.mes.fecha > max) break
    nuevos.push(p.mes.fecha)
    s = aplicarPlan(s, p)
  }
  return nuevos
}

export interface GastoRestable {
  id: string
  nombre: string
  concepto: string
  fecha: string
  /** Lo que queda por restar. */
  total: Cents
  /** Lo que costó de verdad, antes de devoluciones. */
  pagado: Cents
}

/** Gastos de los que se puede restar una devolución: los de esta importación y los ya apuntados en meses abiertos. */
export function gastosRestables(d: Datos, lineas: Linea[]): GastoRestable[] {
  const abiertos = new Set(d.months.filter((m) => m.estado === 'Abierto').map((m) => m.id))
  const g = new Map(d.expenses.filter((x) => abiertos.has(x.month_id)).map((x) => [x.id, x]))
  return [
    ...lineas.filter((l) => l.importe < 0 && l.estado === 'nueva' && (l.destino === '' || l.destino.startsWith('c:'))).map((l) => ({ id: `l:${l.id}`, nombre: l.nombre, concepto: l.destino.slice(2), fecha: l.fecha, total: -l.importe, pagado: -l.importe })),
    ...d.expense_entries.filter((a) => g.has(a.expense_id) && !esPrevisto(a)).map((a) => {
      const concepto = g.get(a.expense_id)!.concepto
      const n = leerNota(a.nota)
      return { id: `a:${a.id}`, nombre: n.nombre || concepto, concepto, fecha: a.creado_en.slice(0, 10), total: a.importe, pagado: n.pagado ?? a.importe }
    }),
  ]
}

/** Compras que casi nunca se pagan a medias: muebles, ropa, recibos… */
const RARO_COMPARTIR = /compras|ropa|mueble|regalo|suscrip|subscrip|telefono|movil|salud|farmacia|alquiler|hipoteca|vivienda|suministro|electricidad|\bgas\b|seguro|cuota/

/** Lo que sí se comparte aunque los importes no encajen a partes iguales ('' = aún sin concepto). */
const SE_COMPARTE = /^$|restaurante|comida|cena|\bbar|ocio|viaje|entretenimiento|golf|super/

type Restable = GastoRestable & { queda: Cents }

/**
 * Varios Bizum que encajan con el mismo gasto repartido a partes parecidas (una cena de tres: dos Bizum
 * de un tercio cada uno). Se resuelven los grupos más claros primero. Devuelve los que ha colocado.
 */
function emparejarGrupos(bizums: Linea[], gastos: Restable[]): Set<string> {
  const hechos = new Set<string>()
  for (;;) {
    let mejor: { g: Restable; ls: Linea[]; p: number } | null = null
    for (const g of gastos) {
      if (g.nombre.startsWith('Bizum') || RARO_COMPARTIR.test(normalizar(g.concepto))) continue
      const cerca = bizums.filter((l) => !hechos.has(l.id) && dia(l.fecha) - dia(g.fecha) >= -1 && dia(l.fecha) - dia(g.fecha) <= 4)
      for (let partes = 3; partes <= 15 && cerca.length >= 2; partes++) {
        const parte = g.pagado / partes
        const desvio = (l: Linea) => Math.abs(l.importe - parte) / parte
        const ls = cerca.filter((l) => desvio(l) <= 0.25).sort((a, b) => desvio(a) - desvio(b)).slice(0, partes - 1)
        if (ls.length < 2 || ls.length < (partes - 1) / 2 || ls.reduce((a, l) => a + l.importe, 0) > g.queda) continue
        // Cuentan lo parecidos que son, los que faltan por pagar y los días que pasan
        const media = (f: (l: Linea) => number) => ls.reduce((a, l) => a + f(l), 0) / ls.length
        const p = media(desvio) * 4 + (partes - 1 - ls.length) / partes + media((l) => Math.abs(dia(l.fecha) - dia(g.fecha))) * 0.25 - ls.length * 0.05
        if (!mejor || p < mejor.p) mejor = { g, ls, p }
      }
    }
    if (!mejor || mejor.p > 1.2) return hechos
    for (const l of mejor.ls) {
      l.destino = `d:${mejor.g.id}`
      mejor.g.queda -= l.importe
      hechos.add(l.id)
    }
  }
}

/** Propone de qué gasto restar cada Bizum recibido o cada devolución de una compra. */
function emparejarDevoluciones(d: Datos, lineas: Linea[]) {
  const gastos = gastosRestables(d, lineas).map((g) => ({ ...g, queda: g.total }))
  const entradas = lineas.filter((x) => x.importe > 0 && x.estado === 'nueva' && x.revisar && x.destino.startsWith('i:'))
  const enGrupo = emparejarGrupos(entradas.filter((l) => /bizum/i.test(l.original)), gastos)
  for (const l of entradas) {
    if (enGrupo.has(l.id)) continue
    const bizum = /bizum/i.test(l.original)
    const clave = claveComercio(l.nombre)
    let mejor: { g: (typeof gastos)[number]; p: number } | null = null
    for (const g of gastos) {
      const dd = dia(l.fecha) - dia(g.fecha)
      if (g.queda < l.importe) continue
      let p: number
      if (!bizum) {
        // Devolución de una compra: mismo comercio
        if (claveComercio(g.nombre) !== clave || dd < -1 || dd > 60) continue
        p = (g.queda === l.importe ? 0 : 5) + dd / 60
      } else {
        if (dd < -2 || dd > 8 || g.nombre.startsWith('Bizum')) continue
        const partes = Math.round(g.pagado / l.importe)
        const igual = g.queda === l.importe
        const reparto = partes >= 2 && partes <= 12 && Math.abs(g.pagado / partes - l.importe) <= 50
        const concepto = normalizar(g.concepto)
        const aOjo = SE_COMPARTE.test(concepto)
        if (!igual && (RARO_COMPARTIR.test(concepto) || (!reparto && !(aOjo && g.pagado >= 2 * l.importe && dd >= 0 && dd <= 3)))) continue
        p = (igual ? 0 : reparto ? 1 : 4) + Math.abs(dd) * 0.4 + (dd < 0 ? 1 : 0) - Math.log10(g.pagado) * 0.5
      }
      if (!mejor || p < mejor.p) mejor = { g, p }
    }
    if (!mejor) continue
    mejor.g.queda -= l.importe
    l.destino = `d:${mejor.g.id}`
  }
}

// ---------- Aplicar ----------

export interface Cambios {
  datos: Datos
  nuevos: { incomes: Ingreso[]; expenses: Gasto[]; expense_entries: ApunteGasto[]; savings: Ahorro[] }
  editados: { tabla: 'incomes' | 'expenses' | 'expense_entries' | 'months'; id: string; patch: Record<string, unknown>; antes: Record<string, unknown> }[]
  /** Apuntes, ingresos y traspasos que se guardan. */
  resumen: { gastos: number; ingresos: number; traspasos: number; restados: number }
}

/** Crea en memoria los meses que faltan (al guardar los crea la app de verdad). */
export function conMeses(d: Datos, fechas: string[]): Datos {
  return fechas.reduce((x) => aplicarPlan(x, planMesNuevo(x, false)), d)
}

/** Qué apunte previsto corresponde a cada cobro: el mismo importe o el mismo comercio, en su mes. */
function emparejarPrevistos(d: Datos, gastos: Linea[]): Map<string, ApunteGasto> {
  const r = new Map<string, ApunteGasto>()
  const gasto = new Map(d.expenses.map((g) => [g.id, g]))
  const mes = new Map(d.months.map((m) => [m.id, m.fecha]))
  const libres = new Set(d.expense_entries.filter(esPrevisto))
  const comercio = (l: Linea, a: ApunteGasto) => {
    const [x, y] = [claveComercio(l.nombre), claveComercio(leerNota(a.nota).nombre)]
    return !!x && !!y && (x === y || x.includes(y) || y.includes(x))
  }
  const concepto = (l: Linea, a: ApunteGasto) => normalizar(gasto.get(a.expense_id)?.concepto ?? '') === normalizar(l.destino.slice(2))
  const pasadas: ((l: Linea, a: ApunteGasto) => boolean)[] = [
    (l, a) => -l.importe === a.importe && comercio(l, a),
    (l, a) => -l.importe === a.importe && concepto(l, a),
    // Ha cambiado de precio
    (l, a) => comercio(l, a) && concepto(l, a) && -l.importe <= a.importe * 2 && -l.importe >= a.importe / 2,
  ]
  for (const vale of pasadas) for (const l of gastos) {
    if (r.has(l.id)) continue
    const a = [...libres].filter((x) => mes.get(gasto.get(x.expense_id)?.month_id ?? '') === mesDe(l.fecha) && vale(l, x))
      .sort((x, y) => Math.abs(dia(x.creado_en) - dia(l.fecha)) - Math.abs(dia(y.creado_en) - dia(l.fecha)))[0]
    if (a) { libres.delete(a); r.set(l.id, a) }
  }
  return r
}

/** Aplica las líneas nuevas. Los meses que faltan tienen que existir ya en `d`. */
export function aplicarLineas(d: Datos, lineas: Linea[]): Cambios {
  const mes = new Map(d.months.filter((m) => m.estado === 'Abierto').map((m) => [m.fecha, m]))
  const n: Cambios['nuevos'] = { incomes: [], expenses: [], expense_entries: [], savings: [] }
  const incomes = new Map(d.incomes.map((x) => [x.id, x]))
  const expenses = new Map(d.expenses.map((x) => [x.id, x]))
  const entries = new Map(d.expense_entries.map((x) => [x.id, x]))
  const months = new Map(d.months.map((x) => [x.id, x]))
  const conApuntes = new Set(d.expense_entries.map((a) => a.expense_id))
  const resumen = { gastos: 0, ingresos: 0, traspasos: 0, restados: 0 }
  const activas = lineas.filter((l) => l.destino && l.destino !== 'x' && l.estado === 'nueva' && mes.has(mesDe(l.fecha)))
  const porId = new Map(activas.map((l) => [l.id, l]))
  const previstos = emparejarPrevistos(d, activas.filter((l) => l.destino.startsWith('c:')))

  const filaGasto = (monthId: string, concepto: string): Gasto => {
    const del = [...expenses.values()].filter((g) => g.month_id === monthId)
    const g = del.find((x) => normalizar(x.concepto) === normalizar(concepto) && !x.aportacion_cuenta)
    if (g) return g
    const x: Gasto = { id: uid(), month_id: monthId, concepto, fecha_vencimiento: null, importe: 0, orden: Math.max(-1, ...del.map((y) => y.orden)) + 1, fijo: false, presupuesto: null }
    expenses.set(x.id, x)
    n.expenses.push(x)
    return x
  }
  const sumarIngreso = (l: Linea, concepto: string, importe: Cents) => {
    const m = mes.get(mesDe(l.fecha))!
    const del = [...incomes.values()].filter((i) => i.month_id === m.id)
    let i = del.find((x) => normalizar(x.concepto) === normalizar(concepto) && !x.aportacion_de)
    if (!i) {
      i = { id: uid(), month_id: m.id, concepto, importe: 0, orden: Math.max(-1, ...del.map((x) => x.orden)) + 1 }
      n.incomes.push(i)
    }
    incomes.set(i.id, { ...i, importe: i.importe + importe })
  }

  // Devoluciones primero: cuánto se resta de cada gasto. Lo que no quepa va a ingresos.
  const restar = new Map<string, Cents>()
  for (const l of activas.filter((x) => x.destino.startsWith('d:'))) {
    const k = l.destino.slice(2)
    const g = k.startsWith('l:') ? porId.get(k.slice(2)) : undefined
    const total = g?.destino.startsWith('c:') ? -g.importe : k.startsWith('a:') ? entries.get(k.slice(2))?.importe ?? 0 : 0
    const cabe = Math.min(l.importe, total - (restar.get(k) ?? 0))
    if (cabe > 0) { restar.set(k, (restar.get(k) ?? 0) + cabe); resumen.restados++ }
    if (l.importe > cabe) sumarIngreso(l, /bizum/i.test(l.original) ? 'Bizums' : 'Otros', l.importe - cabe)
  }
  for (const [k, c] of restar) {
    if (!k.startsWith('a:')) continue
    const a = entries.get(k.slice(2))!
    const g = expenses.get(a.expense_id)!
    const nota = leerNota(a.nota)
    // La base de datos no admite apuntes a cero: se deja un céntimo, que se compensa en ingresos
    const resta = Math.min(c, a.importe - 1)
    entries.set(a.id, { ...a, importe: a.importe - resta, nota: escribirNota(nota.nombre || g.concepto, nota.pagado ?? a.importe, nota.devuelto + resta) })
    expenses.set(g.id, { ...g, importe: g.importe - resta })
    if (resta < c) {
      const m = d.months.find((x) => x.id === g.month_id)!
      sumarIngreso({ fecha: m.fecha } as Linea, 'Bizums', c - resta)
    }
  }

  for (const l of activas) {
    const m = mes.get(mesDe(l.fecha))!
    const a = ahorroDe(l.destino)
    if (l.destino.startsWith('c:')) {
      const devuelto = restar.get(`l:${l.id}`) ?? 0
      const importe = -l.importe - devuelto
      if (importe <= 0) continue
      const previsto = previstos.get(l.id)
      if (previsto) {
        const antes = expenses.get(previsto.expense_id)!
        expenses.set(antes.id, { ...antes, importe: Math.max(0, antes.importe - previsto.importe) })
      }
      const g0 = filaGasto(m.id, l.destino.slice(2))
      const g = expenses.get(g0.id)!
      // Un gasto fijo sin apuntes es la previsión copiada del mes anterior: manda lo que dice el banco
      const base = g.fijo && !conApuntes.has(g.id) ? 0 : g.importe
      conApuntes.add(g.id)
      expenses.set(g.id, { ...g, importe: base + importe })
      const apunte = { expense_id: g.id, importe, creado_en: `${l.fecha}T12:00:00.000Z`, nota: escribirNota((previsto && leerNota(previsto.nota).nombre) || l.nombre, -l.importe, devuelto) }
      if (previsto) entries.set(previsto.id, { ...previsto, ...apunte })
      else n.expense_entries.push({ id: uid(), ...apunte })
      resumen.gastos++
    } else if (l.destino.startsWith('i:')) {
      sumarIngreso(l, l.destino.slice(2), l.importe)
      resumen.ingresos++
    } else if (l.destino === 'r') {
      months.set(m.id, { ...months.get(m.id)!, intereses_cuenta_rem: l.importe })
      resumen.ingresos++
    } else if (a) {
      n.savings.push({ id: uid(), month_id: m.id, fecha: l.fecha, importe: Math.abs(l.importe), ...a })
      resumen.traspasos++
    }
  }

  const editados: Cambios['editados'] = []
  const comparar = <T extends { id: string }>(tabla: Cambios['editados'][number]['tabla'], antes: T[], ahora: Map<string, T>, campos: (keyof T & string)[]) => {
    for (const x of antes) {
      const y = ahora.get(x.id)!
      const c = campos.filter((k) => x[k] !== y[k])
      if (c.length) editados.push({ tabla, id: x.id, patch: Object.fromEntries(c.map((k) => [k, y[k]])), antes: Object.fromEntries(c.map((k) => [k, x[k]])) })
    }
  }
  comparar('incomes', d.incomes, incomes, ['importe'])
  comparar('expenses', d.expenses, expenses, ['importe'])
  comparar('expense_entries', d.expense_entries, entries, ['importe', 'nota', 'creado_en', 'expense_id'])
  comparar('months', d.months, months, ['intereses_cuenta_rem'])
  // Las filas nuevas se guardan ya con su importe final
  n.incomes = n.incomes.map((x) => incomes.get(x.id)!)
  n.expenses = n.expenses.map((x) => expenses.get(x.id)!)
  return {
    datos: {
      ...d, months: d.months.map((x) => months.get(x.id)!), incomes: [...incomes.values()], expenses: [...expenses.values()],
      expense_entries: [...entries.values(), ...n.expense_entries], savings: [...d.savings, ...n.savings],
    },
    nuevos: n, editados, resumen,
  }
}

/** Saldo de cada cuenta al final de los extractos cargados. */
/** Lo que hay en cada banco, ya descontados los pagos pendientes. */
export function saldosBancos(extractos: Extracto[]): Partial<Record<Banco, Cents>> {
  const r: Partial<Record<Banco, { f: string; s: Cents }>> = {}
  for (const e of extractos) {
    const u = e.movimientos[e.movimientos.length - 1]
    if (!r[e.banco] || r[e.banco]!.f <= u.fecha) r[e.banco] = { f: u.fecha, s: u.saldo }
  }
  for (const m of pendientesVigentes(extractos)) if (r[m.banco]) r[m.banco]!.s += m.importe
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v!.s]))
}
