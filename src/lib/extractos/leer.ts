// Lee extractos bancarios a partir del texto de un PDF con su posición en la página. Módulo PURO:
// quien abre el PDF es abrirPdf.ts. Cada banco pinta sus tablas a su manera, así que las columnas se
// reconocen por la posición. Todo se comprueba con los saldos del propio extracto (campo `cuadra`).
import { parseImporte, type Cents } from '../money'
import { normalizar } from '../buscar'

/** Un trozo de texto del PDF. `y` crece hacia arriba. */
export interface Trozo { s: string; x: number; y: number; w: number }

export type Banco = 'revolut' | 'revolut-ahorro' | 'santander' | 'imagin' | 'trade-republic'
export const NOMBRE_BANCO: Record<Banco, string> = {
  revolut: 'Revolut', 'revolut-ahorro': 'Ahorro de Revolut', santander: 'Santander', imagin: 'Imagin', 'trade-republic': 'Trade Republic',
}

export interface Movimiento {
  banco: Banco
  fecha: string // "2026-12-28"
  texto: string
  /** Líneas de debajo (referencia, destinatario, IBAN…). */
  detalle: string
  importe: Cents // con signo
  saldo: Cents // después del movimiento
}

export interface Extracto {
  banco: Banco
  titular: string | null
  iban: string | null
  movimientos: Movimiento[] // del más antiguo al más reciente
  /** Pagos que el banco aún no ha confirmado (solo Revolut). No cuentan en el saldo y su importe puede cambiar. */
  pendientes: Movimiento[]
  /** Saldo antes del primero + movimientos = saldo después del último. */
  cuadra: boolean
}

export class ExtractoError extends Error {}

export interface Linea { y: number; t: Trozo[]; texto: string }

const MES: Record<string, number> = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12, jan: 1, apr: 4, aug: 8, dec: 12 }

export function lineas(pagina: Trozo[]): Linea[] {
  const r: Linea[] = []
  for (const t of pagina.filter((x) => x.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const u = r[r.length - 1]
    if (u && u.y - t.y <= 2) u.t.push(t)
    else r.push({ y: t.y, t: [t], texto: '' })
  }
  for (const l of r) {
    l.t.sort((a, b) => a.x - b.x)
    l.texto = l.t.map((x) => x.s.trim()).join(' ')
  }
  return r
}

/** "24 sept 2025" → "2025-09-24" */
export function fechaTexto(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2}) ([a-z]{3,4})\.? (\d{4})\b/i)
  const mes = m && MES[m[2].toLowerCase()]
  return m && mes ? `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}

/** "28/12/2026" → "2026-12-28" */
function fechaBarras(s: string): string | null {
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

export const euros = (s: string): Cents | null => (/^-?[\d.]+,\d{2}\s*(€|EUR)?$/.test(s.trim()) ? parseImporte(s.replace(/EUR/, '')) : null)
/** Primer importe de los trozos que empiezan entre x0 y x1. */
export function importeEn(t: Trozo[], x0: number, x1: number): Cents | null {
  for (const i of t) if (i.x >= x0 && i.x < x1) { const v = euros(i.s); if (v !== null) return v }
  return null
}
const unir = (t: Trozo[]) => t.map((x) => x.s.trim()).filter(Boolean).join(' ')

type Fila = Omit<Movimiento, 'banco'>

function revolut(pags: Linea[][]): Fila[] {
  const r: Fila[] = []
  let dentro = false
  let actual: Fila | null = null
  for (const l of pags.flat()) {
    if (/^(Transacciones de|Pendientes desde|Revertid|Resumen del)/i.test(l.texto)) {
      dentro = /^Transacciones de la cuenta/i.test(l.texto)
      actual = null
      continue
    }
    if (!dentro) continue
    const fecha = l.t[0].x < 60 ? fechaTexto(l.t[0].s) : null
    if (fecha) {
      const sale = importeEn(l.t, 325, 405)
      const entra = importeEn(l.t, 405, 495)
      const saldo = importeEn(l.t, 495, 600)
      if (saldo === null || (sale === null && entra === null)) continue
      actual = { fecha, texto: unir(l.t.filter((x) => x.x >= 160 && x.x < 325)), detalle: '', importe: (entra ?? 0) - (sale ?? 0), saldo }
      r.push(actual)
    } else if (actual && Math.abs(l.t[0].x - 165.8) < 3) {
      actual.detalle = `${actual.detalle} ${unir(l.t.filter((x) => x.x < 325))}`.trim()
    }
  }
  return r
}

/** El apartado «Pendientes desde…»: sin fecha valor ni saldo. En `saldo` va un número de orden, para distinguir dos pagos iguales. */
function revolutPendientes(pags: Linea[][]): Fila[] {
  const r: Fila[] = []
  let dentro = false
  let actual: Fila | null = null
  for (const l of pags.flat()) {
    if (/^(Transacciones de|Pendientes desde|Revertid|Resumen del)/i.test(l.texto)) {
      dentro = /^Pendientes desde/i.test(l.texto)
      actual = null
      continue
    }
    if (!dentro) continue
    const fecha = l.t[0].x < 60 ? fechaTexto(l.t[0].s) : null
    if (fecha) {
      const importe = (importeEn(l.t, 405, 495) ?? 0) - (importeEn(l.t, 325, 405) ?? 0)
      if (importe === 0) continue
      const iguales = r.filter((x) => x.fecha === fecha && x.importe === importe).length
      actual = { fecha, texto: unir(l.t.filter((x) => x.x >= 60 && x.x < 325)), detalle: '', importe, saldo: -1 - iguales }
      r.push(actual)
    } else if (actual && Math.abs(l.t[0].x - 124.8) < 3) {
      actual.detalle = `${actual.detalle} ${unir(l.t.filter((x) => x.x < 325))}`.trim()
    }
  }
  return r
}

function revolutAhorro(pags: Linea[][]): Fila[] {
  const r: Fila[] = []
  for (const pag of pags) {
    for (const l of pag) {
      const fecha = l.t[0].x < 60 ? fechaTexto(l.t[0].s) : null
      if (!fecha) continue
      // La descripción y los importes pueden ir partidos en la línea de arriba y la de abajo
      const cerca = pag.filter((o) => Math.abs(o.y - l.y) <= 7.5).flatMap((o) => o.t)
      const entra = importeEn(cerca, 405, 450)
      const sale = importeEn(cerca, 450, 505)
      const saldo = importeEn(cerca, 505, 600)
      if (saldo === null || (entra === null && sale === null)) continue
      r.push({ fecha, texto: unir(cerca.filter((x) => x.x >= 160 && x.x < 325)), detalle: '', importe: (entra ?? 0) - (sale ?? 0), saldo })
    }
  }
  return r
}

/** Santander tiene dos PDF: el que se descarga («28/12/2026», «-45,00 EUR») y el que se imprime desde su web («28 dec 2026», y el signo, la cifra y el € en trozos sueltos). */
function santander(pags: Linea[][]): Fila[] {
  const cifra = (t: Trozo[], x0: number, x1: number) =>
    euros(t.filter((i) => i.x >= x0 && i.x < x1).map((i) => i.s.trim()).join('').replace(/[−–]/g, '-'))
  const fechaDe = (s: string) => fechaBarras(s) ?? fechaTexto(s.replace(/^.*?:\s*/, ''))
  const r: Fila[] = []
  for (const pag of pags) {
    let actual: Fila | null = null
    for (const l of pag) {
      const saldo = cifra(l.t, 495, 600)
      const importe = cifra(l.t, 400, 495)
      const op = l.t[0].x < 60 ? fechaDe(l.t[0].s) : null
      if (op && saldo !== null && importe !== null) {
        actual = { fecha: op, texto: unir(l.t.filter((x) => x.x >= 140 && x.x < 400)), detalle: '', importe, saldo }
        r.push(actual)
        continue
      }
      if (!actual) continue
      const valor = l.t.find((x) => x.x < 60 && /valor|value/i.test(x.s))
      if (valor) actual.fecha = fechaDe(valor.s) ?? actual.fecha
      const resto = unir(l.t.filter((x) => Math.abs(x.x - 143.8) < 2))
      if (resto && l.t[0].x > 35) actual.texto += ` ${resto}`
    }
  }
  return r.reverse()
}

function imagin(pags: Linea[][]): Fila[] {
  const r: Fila[] = []
  for (const l of pags.flat()) {
    const f = l.t.find((x) => x.x > 200 && x.x < 300 && /^\d{2}\/\d{2}\/\d{4}$/.test(x.s.trim()))
    const importe = importeEn(l.t, 330, 440)
    const saldo = importeEn(l.t, 440, 600)
    if (!f || importe === null || saldo === null) continue
    r.push({ fecha: fechaBarras(f.s)!, texto: unir(l.t.filter((x) => x.x < 200)), detalle: '', importe, saldo })
  }
  return r.reverse()
}

function tradeRepublic(pags: Linea[][]): Fila[] {
  const r: Fila[] = []
  for (const pag of pags) {
    for (const l of pag) {
      const saldo = importeEn(l.t, 470, 600)
      const entra = importeEn(l.t, 380, 430)
      const sale = importeEn(l.t, 430, 470)
      if (saldo === null || (entra === null && sale === null)) continue
      // Fecha y descripción se reparten en tres líneas alrededor de la del importe
      const cerca = pag.filter((o) => Math.abs(o.y - l.y) <= 6).flatMap((o) => o.t)
      const fecha = fechaTexto(unir(cerca.filter((x) => x.x < 110)))
      if (!fecha) continue
      const tipo = unir(cerca.filter((x) => x.x >= 74 && x.x < 159)).replace(/^\d{1,2} \S+/, '').replace(/\b\d{4}\b/, '').trim()
      r.push({ fecha, texto: tipo, detalle: unir(cerca.filter((x) => x.x >= 159 && x.x < 380)), importe: (entra ?? 0) - (sale ?? 0), saldo })
    }
  }
  return r
}

function titularDe(banco: Banco, pag: Linea[]): string | null {
  if (banco === 'santander') return pag.find((l) => /^(INCUMBENT|TITULAR|HOLDER)\b/i.test(l.texto))?.texto.replace(/^\S+\s*:?\s*/, '') || null
  if (banco === 'trade-republic') return pag.find((l) => l.t.some((x) => x.s.trim() === 'FECHA') && l.t[0].s.trim() !== 'FECHA')?.t[0].s.trim() ?? null
  if (banco === 'imagin') return null
  // Revolut: la primera línea pegada a la izquierda, encima de la dirección
  return pag.find((l) => l.t[0].x < 45 && l.y < 705 && l.y > 670)?.t[0].s.trim() ?? null
}

/** Lo que valen tus inversiones según un extracto de Revolut (acciones o metales). */
export interface ValorInversiones {
  tipo: 'acciones' | 'metales'
  fecha: string // día en que se generó
  eur: Cents
  usd: Cents
}

/** "US$6,450.58" o "€10,539.65" (formato inglés del extracto de acciones). */
export function dinero(s: string): { divisa: string; c: Cents } | null {
  const m = s.trim().match(/^(US\$|€|£|[A-Z]{3}\s?)(\d[\d,]*(?:\.\d{1,2})?)$/)
  return m ? { divisa: m[1].trim(), c: Math.round(Number(m[2].replace(/,/g, '')) * 100) } : null
}

/** El valor de las inversiones si el PDF es de acciones o metales de Revolut; null si es otra cosa. */
export function leerInversiones(paginas: Trozo[][]): ValorInversiones | null {
  const ls = paginas.flatMap(lineas)
  const todo = ls.map((l) => l.texto).join('\n')
  const metales = /Extracto en X(AU|AG|PT|PD)/i.test(todo)
  if (!metales && !/(USD|EUR|GBP) Portfolio breakdown/i.test(todo)) return null
  const g = todo.match(/(?:Generated on the|Generado el)\s+(\d{1,2} [a-z]{3,4}\.? \d{4})/i)
  const fecha = g && fechaTexto(g[1])
  if (!fecha) throw new ExtractoError('Es un extracto de inversiones, pero no encuentro su fecha.')
  const r: ValorInversiones = { tipo: metales ? 'metales' : 'acciones', fecha, eur: 0, usd: 0 }
  const vistas = new Set<string>()
  for (const l of ls) {
    if (l.t[0].s.trim() !== 'Total') continue
    if (metales) {
      // Producto · Saldo inicial en EUR · Saldo final en EUR · …
      const v = l.t.map((x) => euros(x.s)).filter((x) => x !== null)
      if (v.length === 2 && !vistas.has('EUR')) { r.eur = v[1]; vistas.add('EUR') }
      continue
    }
    // El resumen de cada divisa lleva el valor inicial y el final
    const v = l.t.map((x) => dinero(x.s)).filter((x) => x !== null)
    if (v.length !== 2 || vistas.has(v[1].divisa)) continue
    vistas.add(v[1].divisa)
    if (v[1].divisa === '€') r.eur = v[1].c
    else if (v[1].divisa === 'US$') r.usd = v[1].c
    else throw new ExtractoError(`Es un extracto de inversiones con una divisa que no conozco (${v[1].divisa}).`)
  }
  if (vistas.size === 0) throw new ExtractoError('Es un extracto de inversiones, pero no encuentro el valor total.')
  return r
}

/** Total en euros. `cambio`: dólares por euro (1,17). Se queda con el extracto más reciente de cada tipo; null si falta el cambio. */
export function totalInversiones(valores: ValorInversiones[], cambio: number | null, otras: Cents): Cents | null {
  const u = ultimosValores(valores)
  const usd = u.reduce((a, v) => a + v.usd, 0)
  if (usd > 0 && !(cambio && cambio > 0)) return null
  return u.reduce((a, v) => a + v.eur, 0) + (usd > 0 ? Math.round(usd / cambio!) : 0) + otras
}

export function ultimosValores(valores: ValorInversiones[]): ValorInversiones[] {
  const m = new Map<string, ValorInversiones>()
  for (const v of valores) if (!m.has(v.tipo) || m.get(v.tipo)!.fecha < v.fecha) m.set(v.tipo, v)
  return [...m.values()]
}

/** Reconoce el banco y saca los movimientos. Lanza ExtractoError con un texto para la persona si no puede. */
export function leerExtracto(paginas: Trozo[][]): Extracto {
  const pags = paginas.map(lineas)
  const cabecera = (pags[0] ?? []).map((l) => l.texto).join('\n')
  if (!cabecera.trim()) throw new ExtractoError('Este PDF no tiene texto que se pueda leer (quizá es una foto o un escaneo).')
  const iban = cabecera.replace(/\s/g, '').match(/ES\d{22}/)?.[0] ?? null
  const entidad = iban?.slice(4, 8)
  let banco: Banco
  let filas: Fila[]
  if (/Extracto de Ahorros/i.test(cabecera)) [banco, filas] = ['revolut-ahorro', revolutAhorro(pags)]
  else if (/Revolut/i.test(cabecera) && /Extracto en EUR/i.test(cabecera)) [banco, filas] = ['revolut', revolut(pags)]
  else if (/TRADE REPUBLIC BANK/i.test(cabecera)) [banco, filas] = ['trade-republic', tradeRepublic(pags)]
  else if (entidad === '0049' || (!entidad && /SANTANDER/i.test(cabecera))) [banco, filas] = ['santander', santander(pags)]
  else if (entidad === '2100') [banco, filas] = ['imagin', imagin(pags)]
  else throw new ExtractoError('No reconozco este extracto. Valen los PDF de Revolut, Santander, Imagin y Trade Republic.')
  if (filas.length === 0) throw new ExtractoError(`Es de ${NOMBRE_BANCO[banco]}, pero no encuentro movimientos.`)
  const movimientos = filas.map((f) => ({ banco, ...f }))
  const total = movimientos.reduce((a, m) => a + m.importe, 0)
  const cuadra = movimientos[0].saldo - movimientos[0].importe + total === movimientos[movimientos.length - 1].saldo
  return { banco, titular: titularDe(banco, pags[0]), iban, movimientos, pendientes: banco === 'revolut' ? revolutPendientes(pags).map((f) => ({ banco, ...f })) : [], cuadra }
}

const PREFIJOS = /^(nyx|sumup|sq|sp|loomisp|paypal|zettle|ea|pp|izettle)\s*\*\s*|^sp\s+(?=\S)/i
const MARCAS: [RegExp, string][] = [
  [/^amazon prime/i, 'Amazon Prime'], [/^(www\.)?amazon|^amzn/i, 'Amazon'], [/^openai|chatgpt/i, 'ChatGPT'],
  [/^apple\.com.bill|^apple$/i, 'Apple'], [/^microsoft/i, 'Microsoft'], [/^ubr?\W|^uber\b(?!.*eats)/i, 'Uber'],
  [/^cabify/i, 'Cabify'], [/^(freenow|frn\b)/i, 'FreeNow'], [/^bolt\b/i, 'Bolt'], [/^glovo/i, 'Glovo'],
  [/^(licencia|lic\b|taxi)/i, 'Taxi'], [/^retirada de ef/i, 'Efectivo (cajero)'],
]

/** Nombre corto del comercio o de la persona: es lo que se guarda como nota del apunte. */
export function comercioDe(m: Pick<Movimiento, 'texto' | 'banco'>): string {
  let t = m.texto.replace(/\s+/g, ' ').trim()
  const b = t.match(/^Bizum (?:A Favor De|De) (\S+)/i)
  if (b) return `Bizum ${/^Bizum A Favor/i.test(t) ? 'a' : 'de'} ${b[1]}`
  if (m.banco === 'santander') {
    t = t.replace(/^(Devolucion|Anul)\s+/i, '').replace(/^(Pago Movil En|Compra Internet En|Compra En|Compra)\s+/i, '')
    t = t.replace(/,?\s*(Tarj\.|Tarjeta|Comision).*$/i, '').replace(/^(Recibo .*?)\s*N[ºo°] Recibo.*$/i, '$1').replace(/,[^,]*$/, '')
  }
  t = t.replace(PREFIJOS, '').trim()
  for (const [re, n] of MARCAS) if (re.test(t)) return n
  return t.split('*')[0].replace(/[\s,.-]+$/, '').trim() || t
}

/** Para comparar comercios: sin tildes, números ni signos. */
export function claveComercio(s: string): string {
  return normalizar(s).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()
}
