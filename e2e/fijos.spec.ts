import { test, expect, guardado } from './datos'

test('gastos fijos: los apuntes del mes anterior se traen y se pueden quitar', async ({ app }) => {
  await app.goto('/')
  await app.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('presupuesto-local-v1')!)
    const mes = (f: string) => d.months.find((m: { fecha: string }) => m.fecha === f).id
    const [a, b] = ['2026-10-01', '2026-11-01'].map((f) => d.expenses.find((g: { month_id: string }) => g.month_id === mes(f)))
    b.concepto = a.concepto
    a.fijo = b.fijo = true
    a.importe = b.importe = 1498
    d.expense_entries.push({ id: 'e1', expense_id: a.id, importe: 999, creado_en: '2026-10-05T12:00:00.000Z', nota: 'Música' }, { id: 'e2', expense_id: a.id, importe: 499, creado_en: '2026-10-09T12:00:00.000Z', nota: 'Nube' })
    localStorage.setItem('presupuesto-local-v1', JSON.stringify(d))
  })
  await app.goto('/#/mes/2026-11')
  await app.reload()
  await app.getByRole('button', { name: 'Traer apuntes' }).click()
  await app.getByRole('button', { name: '2 apuntes' }).click()
  const d = app.getByRole('dialog')
  await expect(d.getByText('05/11/2026')).toBeVisible()
  await expect(d.getByText('14,98 €')).toBeVisible()
  await d.getByRole('button', { name: 'Deshacer apunte' }).first().click()
  await expect(d.getByText('4,99 €').first()).toBeVisible()
  await expect.poll(async () => (await guardado(app)).expense_entries.length).toBe(3)
})

test('buscar: el total cabe en su tarjeta', async ({ app }) => {
  await app.goto('/#/buscar')
  await app.getByRole('searchbox').first().fill('Nomina')
  await expect(app.getByText('Media al mes').first()).toBeVisible()
  const fuera = await app.locator('.tarjeta .num').evaluateAll((xs) => xs.filter((x) => x.getBoundingClientRect().right > x.closest('.tarjeta')!.getBoundingClientRect().right).length)
  expect(fuera).toBe(0)
})
