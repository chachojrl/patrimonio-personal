// Textos y tablas del informe para la renta: los usan la pantalla, el PDF y el Excel.
import type { Calculo } from '../calculos'
import { formatFecha } from '../fechas'
import { formatEUR, type Cents } from '../money'
import type { Datos } from '../tipos'
import { cartera, esMetal, informeRenta, ordenados, type InformeRenta, type Venta } from './calculos'

const PAISES = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['es'], { type: 'region' }) : null
export const nombrePais = (codigo: string | null) => (codigo ? PAISES?.of(codigo) ?? codigo : 'País sin poner')
export const TIPOS = { compra: 'Compra', venta: 'Venta', dividendo: 'Dividendo', split: 'División de acciones' } as const

export function formatCantidad(q: number | null): string {
  return q === null ? '' : q.toLocaleString('es-ES', { maximumFractionDigits: Math.abs(q) < 1 ? 6 : 4 })
}
export const unidades = (clave: string) => (esMetal(clave) ? 'onzas' : 'part.')

export const AVISO_LEGAL = 'Es una ayuda para rellenar y comprobar la declaración, no un documento oficial. Contrástalo con los informes fiscales de cada banco.'

/** Si una pérdida se puede restar ya, según lo que se compró cerca de la venta. */
export function textoPlazo(v: Venta, hoy: string, eur: (c: Cents) => string): string | null {
  if (v.incompleta) return 'Falta apuntar compras: el coste no está completo.'
  if (v.resultado >= 0) return null
  const cuanto = esMetal(v.clave) ? 'en el año siguiente' : 'dos meses antes ni después'
  if (v.aplazada > 0) return `Compraste lo mismo cerca de la venta: ${eur(v.aplazada)} de la pérdida no se pueden restar todavía. Se podrán restar cuando vendas esas participaciones.`
  if (v.finPlazo >= hoy) return `Si vuelves a comprar lo mismo antes del ${formatFecha(v.finPlazo)}, parte de la pérdida no se podrá restar todavía.`
  return `No compraste lo mismo ${cuanto}: la pérdida se puede restar entera.`
}

/** Lo que la app no puede saber y hay que mirar antes de presentar. */
export function porComprobar(d: Datos, r: InformeRenta, hoy: string): { titulo: string; texto: string }[] {
  const x: { titulo: string; texto: string }[] = []
  const del = d.inversion_movimientos.filter((m) => m.fecha.startsWith(String(r.anio)))
  if (hoy.startsWith(String(r.anio))) x.push({ titulo: 'El año no ha terminado', texto: 'aún pueden faltar movimientos.' })
  const sitios = [...new Set(del.filter((m) => m.tipo === 'dividendo' && m.retencion === null).map((m) => m.sitio || 'tu banco'))]
  for (const s of sitios) x.push({ titulo: `Informe fiscal de ${s}`, texto: 'dividendos antes de impuestos y lo retenido en cada país.' })
  if (r.intereses.length) x.push({ titulo: 'Certificados de intereses de tus bancos', texto: 'intereses antes de impuestos y lo retenido.' })
  const costes = r.ventas.some((v) => v.estimado)
  if (costes || r.dividendos.some((v) => v.estimado)) x.push({ titulo: 'Cambio del dólar', texto: 'los importes con ≈ usan el cambio de la fecha más cercana en que pasaste euros a dólares.' })
  if (r.ventas.some((v) => v.incompleta)) x.push({ titulo: 'Compras que faltan', texto: 'hay ventas sin todo su coste. Importa el extracto completo o apúntalas a mano.' })
  const otras = cartera(d.inversion_movimientos, []).ventas.filter((v) => v.fecha < String(r.anio) && v.aplazada > 0)
  if (otras.length) x.push({ titulo: 'Pérdidas aplazadas de otros años', texto: 'si este año vendiste lo que recompraste entonces, puede tocar restarlas ahora.' })
  return x
}

type Celda = string | number
export interface TablaInforme { titulo: string; cabecera: string[]; filas: Celda[][]; /** Columnas con euros (en céntimos). */ euros: number[]; vacio: string }

/** Todo el informe en tablas. Los importes van en céntimos. */
export function tablasInforme(d: Datos, r: InformeRenta): TablaInforme[] {
  const aprox = (si: boolean) => (si ? 'Aproximado' : '')
  return [
    {
      titulo: 'Ventas', vacio: 'No vendiste nada.', euros: [6, 7, 8, 9],
      cabecera: ['Inversión', 'ISIN', 'Dónde', 'Vendida', 'Comprada', 'Cantidad', 'Recibido', 'Coste', 'Resultado', 'Pérdida aplazada', 'Nota'],
      filas: r.ventas.map((v) => [v.nombre, isin(v.clave), v.sitio, formatFecha(v.fecha), v.compras.map(formatFecha).join(', '), v.cantidad ?? '', v.recibido, v.coste, v.resultado, v.aplazada, v.incompleta ? 'Falta coste' : aprox(v.estimado)]),
    },
    {
      titulo: 'Dividendos', vacio: 'No cobraste dividendos.', euros: [3, 4],
      cabecera: ['Inversión', 'ISIN', 'País', 'Cobrado', 'Retención', 'Nota'],
      filas: r.dividendos.map((x) => [x.nombre, isin(x.clave), nombrePais(x.pais), x.cobrado, x.retencion ?? 'Por comprobar', aprox(x.estimado)]),
    },
    {
      titulo: 'Intereses cobrados', vacio: 'No cobraste intereses.', euros: [1],
      cabecera: ['Cuenta', 'Cobrado', 'Nota'],
      filas: r.intereses.map((x) => [x.nombre, x.cobrado, x.estimado ? 'Estimado por la app' : '']),
    },
    {
      titulo: `Todos los movimientos hasta ${r.anio}`, vacio: 'Sin movimientos.', euros: [6],
      cabecera: ['Fecha', 'Tipo', 'Inversión', 'ISIN', 'Dónde', 'Cantidad', 'Euros', 'Moneda original', 'Nota'],
      filas: ordenados(d.inversion_movimientos).filter((m) => m.fecha.slice(0, 4) <= String(r.anio)).map((m) => [
        formatFecha(m.fecha), TIPOS[m.tipo], m.nombre, isin(m.clave), m.sitio, m.cantidad ?? '', m.importe,
        m.importe_origen === null ? '' : `${(m.importe_origen / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${m.moneda}`, aprox(m.estimado),
      ]),
    },
  ]
}
const isin = (clave: string) => (clave.startsWith('otro:') ? '' : clave)

export function prepararInforme(d: Datos, c: Calculo, anio: number) {
  const r = informeRenta(d, c, anio)
  return { r, tablas: tablasInforme(d, r) }
}

export async function excelRenta(d: Datos, c: Calculo, anio: number, hoy: string): Promise<Blob> {
  const XLSX = await import('xlsx')
  const { r, tablas } = prepararInforme(d, c, anio)
  const wb = XLSX.utils.book_new()
  const hoja = (nombre: string, filas: Celda[][], euros: number[], anchos: number[]) => {
    const ws = XLSX.utils.aoa_to_sheet(filas.map((f, i) => (i === 0 ? f : f.map((v, j) => (euros.includes(j) && typeof v === 'number' ? v / 100 : v)))))
    ws['!cols'] = anchos.map((wch) => ({ wch }))
    for (let i = 1; i < filas.length; i++) for (const j of euros) {
      const ref = XLSX.utils.encode_cell({ r: i, c: j })
      if (ws[ref]?.t === 'n') ws[ref].z = '#,##0.00 "€";[Red]-#,##0.00 "€"'
    }
    XLSX.utils.book_append_sheet(wb, ws, nombre)
  }
  hoja('Resumen', [
    [`Inversiones para la renta de ${anio}`, ''],
    ['Resultado de las ventas', r.resultadoVentas], ['Pérdidas que no se pueden restar todavía', r.aplazada], ['Dividendos cobrados', r.totalDividendos], ['Intereses cobrados', r.totalIntereses],
    [''], ['Falta por comprobar'], ...porComprobar(d, r, hoy).map((x) => [`${x.titulo}: ${x.texto}`]), [''], [AVISO_LEGAL],
  ], [1], [46, 16])
  tablas.forEach((t, i) => {
    const filas = [t.cabecera, ...t.filas]
    hoja(['Ventas', 'Dividendos', 'Intereses', 'Movimientos'][i], filas, t.euros, t.cabecera.map((_, j) => Math.min(44, Math.max(12, ...filas.map((f) => (typeof f[j] === 'string' ? (f[j] as string).length + 1 : 12))))))
  })
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export async function pdfRenta(d: Datos, c: Calculo, anio: number, hoy: string): Promise<Blob> {
  const [{ jsPDF }, { autoTable }, { textoPdf }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('../informe')])
  const { r, tablas } = prepararInforme(d, c, anio)
  const eur = (x: Cents) => textoPdf(formatEUR(x, { dash: false }))
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true })
  doc.setProperties({ title: textoPdf(`Inversiones para la renta de ${anio}`), creator: 'Presupuesto personal' })
  const M = 14
  const ANCHO = 297 - 2 * M
  let y = 18
  const parrafo = (s: string, tam: number, negrita = false) => {
    doc.setFont('helvetica', negrita ? 'bold' : 'normal').setFontSize(tam)
    const l = doc.splitTextToSize(textoPdf(s), ANCHO) as string[]
    const alto = l.length * tam * 0.42
    if (y + alto > 196) { doc.addPage(); y = 18 }
    doc.text(l, M, y)
    y += alto + 1.6
  }
  doc.setTextColor(31, 56, 100)
  parrafo(`Inversiones para la renta de ${anio}`, 18, true)
  doc.setTextColor(100, 116, 139)
  parrafo(`Hecho el ${formatFecha(hoy)}. ${AVISO_LEGAL}`, 9)
  doc.setTextColor(30, 41, 59)
  y += 2
  for (const [t, v] of [['Resultado de las ventas', r.resultadoVentas], ...(r.aplazada ? [['Pérdidas que no se pueden restar todavía', r.aplazada]] : []), ['Dividendos cobrados', r.totalDividendos], ['Intereses cobrados', r.totalIntereses]] as [string, Cents][]) parrafo(`${t}: ${eur(v)}`, 11)
  const tabla = (t: TablaInforme) => {
    y += 5
    if (y > 170) { doc.addPage(); y = 18 }
    doc.setTextColor(31, 56, 100)
    parrafo(t.titulo, 13, true)
    doc.setTextColor(30, 41, 59)
    if (t.filas.length === 0) return parrafo(t.vacio, 10)
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 16, bottom: 14 }, theme: 'plain',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: { bottom: 0.2 } },
      headStyles: { fillColor: [31, 56, 100], textColor: 255, fontStyle: 'bold' },
      columnStyles: Object.fromEntries(t.euros.map((j) => [j, { halign: 'right' as const }])),
      head: [t.cabecera.map(textoPdf)],
      body: t.filas.map((f) => f.map((v, j) => (typeof v !== 'number' ? textoPdf(v) : t.euros.includes(j) ? eur(v) : formatCantidad(v)))),
      didParseCell: (h) => { if (h.section === 'head' && t.euros.includes(h.column.index)) h.cell.styles.halign = 'right' },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4
  }
  tablas.slice(0, 3).forEach(tabla)
  for (const v of r.ventas) {
    const s = textoPlazo(v, hoy, eur)
    if (s) parrafo(`${v.nombre}, venta del ${formatFecha(v.fecha)}: ${s}`, 9)
  }
  y += 4
  doc.setTextColor(31, 56, 100)
  parrafo('Falta por comprobar', 13, true)
  doc.setTextColor(30, 41, 59)
  // El símbolo ≈ no existe en las letras del PDF: allí esas filas dicen «Aproximado»
  for (const x of porComprobar(d, r, hoy)) parrafo(`• ${x.titulo}: ${x.texto.replace('con ≈', 'aproximados')}`, 10)
  tabla(tablas[3])
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(100, 116, 139)
    doc.text(`${i} de ${n}`, 297 - M, 203, { align: 'right' })
  }
  return doc.output('blob')
}
