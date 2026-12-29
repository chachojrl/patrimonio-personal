import { jsPDF } from 'jspdf'
import { test, expect, guardado } from './datos'
import { IMAGIN, REVOLUT, SANTANDER, TRADE_REPUBLIC } from '../src/lib/extractos/ejemplos'
import type { Trozo } from '../src/lib/extractos/leer'

/** Un PDF de verdad con el texto en esas posiciones. */
function pdf(nombre: string, paginas: Trozo[][]) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const alto = doc.internal.pageSize.getHeight()
  doc.setFontSize(5)
  paginas.forEach((p, i) => {
    if (i > 0) doc.addPage()
    for (const t of p) doc.text(t.s, t.x, alto - t.y)
  })
  return { name: nombre, mimeType: 'application/pdf', buffer: Buffer.from(doc.output('arraybuffer')) }
}

test('importar extractos: leer los PDF, decidir, guardar y deshacer', async ({ app }) => {
  await app.goto('/#/ajustes/extractos')
  const antes = await guardado(app)
  await app.getByLabel('Extractos en PDF').setInputFiles([pdf('s.pdf', SANTANDER), pdf('r.pdf', REVOLUT), pdf('t.pdf', TRADE_REPUBLIC), pdf('i.pdf', IMAGIN)])
  await expect(app.getByText('Los saldos cuadran.')).toHaveCount(4)
  await expect(app.getByRole('button', { name: 'Faltan 1 por decidir' })).toBeDisabled()
  await app.getByLabel(/^Dónde va Meson Inventado/).selectOption('c:Restaurantes')
  await expect(app.getByLabel(/^Dónde va Bizum de Luis/)).toHaveValue(/^d:l:/)
  await app.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(app.getByText('Guardado: 2 gastos, 2 ingresos y 2 traspasos.')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).savings.length).toBe(antes.savings.length + 2)
  const d = await guardado(app)
  expect(d.months.some((m) => m.fecha === '2026-12-01')).toBe(true)
  expect(d.expense_entries.map((a) => a.importe).sort()).toEqual([2000, 2100])

  await app.getByRole('button', { name: 'Deshacer' }).click()
  await expect.poll(async () => (await guardado(app)).savings.length).toBe(antes.savings.length)
  expect((await guardado(app)).expense_entries).toEqual([])
})

test('importar extractos: un PDF que no es un extracto se explica', async ({ app }) => {
  await app.goto('/#/ajustes/extractos')
  await app.getByLabel('Extractos en PDF').setInputFiles([pdf('luz.pdf', [[{ s: 'Factura de la luz', x: 50, y: 700, w: 80 }]])])
  await expect(app.getByText('No reconozco este extracto.', { exact: false })).toBeVisible()
})
