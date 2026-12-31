import { jsPDF } from 'jspdf'
import { test, expect, guardado } from './datos'
import { CORRETAJE, ORO } from '../src/lib/extractos/ejemplos'
import type { Trozo } from '../src/lib/extractos/leer'

function pdf(nombre: string, paginas: Trozo[][]) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const alto = doc.internal.pageSize.getHeight()
  doc.setFontSize(4)
  paginas.forEach((p, i) => {
    if (i > 0) doc.addPage()
    for (const t of p) doc.text(t.s, t.x, alto - t.y)
  })
  return { name: nombre, mimeType: 'application/pdf', buffer: Buffer.from(doc.output('arraybuffer')) }
}

test('inversiones: importar, ver la cartera y descargar el informe', async ({ app }) => {
  await app.goto('/#/ajustes/extractos')
  await app.getByLabel('Extractos en PDF').setInputFiles([pdf('a.pdf', CORRETAJE), pdf('o.pdf', ORO)])
  await expect(app.getByText('Para tu declaración de la renta')).toBeVisible()
  await app.getByLabel('Dólares por euro').fill('1,12')
  await app.getByRole('button', { name: 'Guardar en Inversiones' }).click()
  await expect.poll(async () => (await guardado(app)).inversion_movimientos.length).toBe(6)
  await expect(app.getByText('ya están guardados')).toBeVisible()
  await app.getByRole('button', { name: 'Deshacer' }).click()
  await expect.poll(async () => (await guardado(app)).inversion_movimientos.length).toBe(0)
  await app.getByRole('button', { name: 'Guardar en Inversiones' }).click()
  await expect.poll(async () => (await guardado(app)).inversion_movimientos.length).toBe(6)

  await app.goto('/#/inversiones')
  await app.getByRole('button', { name: /Fondo Ficticio ETF/ }).click()
  await expect(app.getByText('Te costó')).toBeVisible()
  await expect(app.getByText('60,60 €').first()).toBeVisible()
  await app.getByRole('tab', { name: 'Movimientos' }).click()
  await app.getByRole('tab', { name: 'Ventas' }).click()
  await expect(app.getByText('Venta, 5 dic 2026, 4 part.')).toBeVisible()
  await app.getByRole('tab', { name: 'Renta' }).click()
  await expect(app.getByText('Pérdida', { exact: true })).toBeVisible()
  await expect(app.getByText('Compraste lo mismo cerca de la venta', { exact: false })).toBeVisible()
  for (const [boton, nombre] of [['Descargar PDF', 'inversiones-renta-2026.pdf'], ['Descargar Excel', 'inversiones-renta-2026.xlsx']]) {
    const [d] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: boton }).click()])
    expect(d.suggestedFilename()).toBe(nombre)
  }
})

test('inversiones: apuntar a mano, cambiar y borrar', async ({ app }) => {
  await app.goto('/#/inversiones')
  await app.getByRole('button', { name: 'Añadir' }).click()
  const d = app.getByRole('dialog')
  await d.getByRole('button', { name: 'Guardar' }).click()
  await expect(d.getByRole('alert')).toHaveText('Escribe el nombre de la inversión.')
  await d.getByLabel('Nombre').fill('Banco Inventado')
  await d.getByLabel('Pagaste').fill('100')
  await d.getByLabel('Participaciones').fill('12,5')
  await d.getByLabel('Lo que vale ahora').fill('120')
  await d.getByRole('button', { name: 'Guardar' }).click()
  const uno = async () => (await guardado(app)).inversion_movimientos[0]
  await expect.poll(uno).toMatchObject({ clave: 'otro:banco inventado', tipo: 'compra', cantidad: 12.5, importe: 10000 })
  await expect(app.getByText('+20,00 €').first()).toBeVisible()
  await app.getByRole('tab', { name: 'Movimientos' }).click()
  await app.getByRole('button', { name: /Banco Inventado/ }).click()
  await d.getByLabel('Pagaste').fill('110')
  await d.getByRole('button', { name: 'Guardar' }).click()
  await expect.poll(async () => (await uno()).importe).toBe(11000)
  await app.getByRole('button', { name: /Banco Inventado/ }).click()
  await d.getByRole('button', { name: 'Borrar' }).click()
  await expect.poll(async () => (await guardado(app)).inversion_movimientos.length).toBe(0)
})
