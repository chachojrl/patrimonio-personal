import { describe, expect, it } from 'vitest'
import { anadirGasto, aplicarPlan, apuntesQueFaltan, deshacerApunte, planMesNuevo } from './operaciones'
import { datosVacios, type Datos } from './tipos'
import { esPrevisto } from './notas'
import { aplicarLineas, proponer } from './extractos/proponer'
import type { Extracto } from './extractos/leer'

const CONCEPTO = 'Suscripciones inventadas'
/** Diciembre con un gasto fijo de tres apuntes, y enero creado a partir de él. */
function datos(): { dic: Datos; ene: Datos; id: string } {
  let d = datosVacios()
  d.config = { ...d.config, mes_inicio: '2026-12-01', plantilla_gastos: [CONCEPTO, 'Ropa'] }
  d = aplicarPlan(d, planMesNuevo(d, false))
  const g = d.expenses[0]
  d = { ...d, expenses: d.expenses.map((x) => ({ ...x, fijo: x.id === g.id })) }
  for (const [importe, dia, nota] of [[299, '05', 'Apple'], [4788, '07', 'Cetelem móvil'], [199, '31', 'Apple']] as const) d = anadirGasto(d, g.id, importe, `2026-12-${dia}T12:00:00.000Z`, nota).datos
  d = anadirGasto(d, d.expenses[1].id, 5000, '2026-12-08T12:00:00.000Z', 'Tienda').datos
  const ene = aplicarPlan(d, planMesNuevo(d, false))
  return { dic: d, ene, id: ene.expenses.find((x) => x.concepto === CONCEPTO && x.id !== g.id)!.id }
}
const apuntes = (d: Datos, id: string) => d.expense_entries.filter((a) => a.expense_id === id)
const extracto = (...ms: [string, number, string][]): Extracto => ({
  banco: 'revolut', titular: null, iban: null, cuadra: true, pendientes: [], movimientos: ms.map(([fecha, importe, texto], i) => ({ banco: 'revolut', fecha, importe, texto, detalle: '', saldo: 100000 + i })),
})
const importar = (d: Datos, e: Extracto) => {
  const p = proponer(d, [e])
  return { p, r: aplicarLineas(d, p.lineas.map((l) => ({ ...l, destino: l.destino || `c:${CONCEPTO}` }))) }
}

describe('apuntes de los gastos fijos', () => {
  it('pasan al mes siguiente el mismo día; los de un gasto normal, no', () => {
    const { ene, id } = datos()
    expect(apuntes(ene, id).map((a) => [a.creado_en.slice(0, 10), a.importe, a.nota])).toEqual([['2027-01-05', 299, 'Apple'], ['2027-01-07', 4788, 'Cetelem móvil'], ['2027-01-31', 199, 'Apple']])
    expect(apuntes(ene, id).every(esPrevisto)).toBe(true)
    expect(ene.expenses.find((x) => x.id === id)!.importe).toBe(5286)
    expect(ene.expense_entries).toHaveLength(7)
    const feb = planMesNuevo(ene, false)
    expect(feb.expense_entries.map((a) => a.creado_en.slice(0, 10))).toEqual(['2027-02-05', '2027-02-07', '2027-02-28'])
  })
  it('quitar una suscripción baja el importe y ya no pasa a los siguientes', () => {
    const { ene, id } = datos()
    const d = deshacerApunte(ene, apuntes(ene, id)[1].id).datos
    const feb = planMesNuevo(d, false)
    expect(feb.expenses.find((x) => x.concepto === CONCEPTO)!.importe).toBe(498)
    expect(feb.expense_entries.map((a) => a.nota)).toEqual(['Apple', 'Apple'])
  })
  it('un mes ya creado sin apuntes los puede traer, si el importe coincide', () => {
    const { ene, id } = datos()
    const sin = { ...ene, expense_entries: ene.expense_entries.filter((a) => a.expense_id !== id) }
    const g = sin.expenses.find((x) => x.id === id)!
    expect(apuntesQueFaltan(sin, g).map((a) => a.importe)).toEqual([299, 4788, 199])
    expect(apuntesQueFaltan(sin, { ...g, importe: 1 })).toEqual([])
    expect(apuntesQueFaltan(ene, g)).toEqual([])
  })
  it('al importar, el cobro sustituye al previsto y no se suma', () => {
    const { ene, id } = datos()
    const { r } = importar(ene, extracto(['2027-01-06', -299, 'Apple'], ['2027-01-18', -4788, 'Cetelem']))
    expect(r.datos.expenses.find((x) => x.id === id)!.importe).toBe(5286)
    expect(apuntes(r.datos, id)).toHaveLength(3)
    expect(apuntes(r.datos, id).map((a) => esPrevisto(a))).toEqual([false, false, true])
    expect(r.nuevos.expense_entries).toEqual([])
    // Otra vez el mismo extracto: nada nuevo
    expect(importar(r.datos, extracto(['2027-01-06', -299, 'Apple'])).p.lineas.every((l) => l.estado === 'apuntada')).toBe(true)
  })
  it('una subida de precio se aplica, y una compra distinta se suma', () => {
    const { ene, id } = datos()
    const r = importar(ene, extracto(['2027-01-05', -399, 'Apple'], ['2027-01-20', -3000, 'Apple'])).r
    expect(r.datos.expenses.find((x) => x.id === id)!.importe).toBe(5286 + 100 + 3000)
    expect(apuntes(r.datos, id)).toHaveLength(4)
  })
})
