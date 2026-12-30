import { jsPDF } from 'jspdf'
import { test, expect, guardado } from './datos'
import { ACCIONES, IMAGIN, METALES, REVOLUT, SANTANDER, TRADE_REPUBLIC } from '../src/lib/extractos/ejemplos'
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
  await expect(app.getByText('Además, 1 pago pendiente de confirmar.')).toBeVisible()
  await expect(app.getByText('Pendiente en el banco: el importe aún puede cambiar.')).toBeVisible()
  await expect(app.getByRole('button', { name: 'Faltan 2 por decidir' })).toBeDisabled()
  await app.getByLabel(/^Dónde va Bar Pendiente/).selectOption('c:Restaurantes')
  await app.getByLabel(/^Dónde va Meson Inventado/).selectOption('c:Restaurantes')
  await expect(app.getByLabel(/^Dónde va Bizum de Luis/)).toHaveValue(/^d:l:/)
  await app.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(app.getByText('Guardado: 3 gastos, 2 ingresos y 2 traspasos.')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).savings.length).toBe(antes.savings.length + 2)
  const d = await guardado(app)
  expect(d.months.some((m) => m.fecha === '2026-12-01')).toBe(true)
  expect(d.expense_entries.map((a) => a.importe).sort()).toEqual([2000, 2100, 900])

  await app.getByRole('button', { name: 'Deshacer' }).click()
  await expect.poll(async () => (await guardado(app)).savings.length).toBe(antes.savings.length)
  expect((await guardado(app)).expense_entries).toEqual([])
})

test('importar extractos: un PDF que no es un extracto se explica', async ({ app }) => {
  await app.goto('/#/ajustes/extractos')
  await app.getByLabel('Extractos en PDF').setInputFiles([pdf('luz.pdf', [[{ s: 'Factura de la luz', x: 50, y: 700, w: 80 }]])])
  await expect(app.getByText('No reconozco este extracto.', { exact: false })).toBeVisible()
})

test('importar extractos: valor de las inversiones', async ({ app }) => {
  await app.goto('/#/ajustes/extractos')
  await app.getByLabel('Extractos en PDF').setInputFiles([pdf('a.pdf', ACCIONES), pdf('m.pdf', METALES)])
  const boton = app.getByRole('button', { name: 'Pon el cambio del dólar' })
  await expect(boton).toBeDisabled()
  await app.getByLabel('Dólares por euro').fill('1,17')
  await app.getByLabel('Otras inversiones').fill('100')
  await app.getByLabel('Mes del valor').selectOption({ label: 'noviembre de 2026' })
  await app.getByRole('button', { name: 'Guardar 3.600,50 €' }).click()
  const nov = async () => (await guardado(app)).months.find((m) => m.fecha === '2026-11-01')!.valor_real_inversiones
  await expect.poll(nov).toBe(360050)
  await app.getByRole('button', { name: 'Deshacer' }).click()
  await expect.poll(nov).toBe(null)
})
