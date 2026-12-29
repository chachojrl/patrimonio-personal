import { describe, expect, it } from 'vitest'
import { calcular } from './calculos'
import { gastosPorConceptoAnio } from './gastosAnio'
import { datosIniciales } from './operaciones'
import type { Datos } from './tipos'

function base(): Datos {
  const s = datosIniciales()
  const mes = (id: string, fecha: string) => ({ ...s.months[0], id, fecha, saldo_real_cuenta: null })
  const g = (id: string, month_id: string, concepto: string, importe: number) => ({ ...s.expenses[0], id, month_id, concepto, importe })
  return {
    ...s,
    config: { ...s.config, mes_inicio: '2025-11-01' },
    months: [mes('a', '2025-11-01'), mes('b', '2025-12-01'), mes('c', '2026-01-01'), mes('d', '2026-11-01')],
    incomes: [], savings: [], expense_entries: [],
    expenses: [g('1', 'a', 'Comida', 10000), g('2', 'b', 'Comida', 50000), g('3', 'c', 'comida ', 4000), g('4', 'd', 'Comida', 8000), g('5', 'd', 'Golf', 6000), g('6', 'd', 'Otros', 0)],
  }
}

describe('gastosPorConceptoAnio', () => {
  it('ordena, junta nombres iguales y calcula la media', () => {
    const d = base()
    const r = gastosPorConceptoAnio(d, calcular(d), 2026)
    expect(r.total).toBe(18000)
    expect(r.conceptos.map((x) => [x.clave, x.total, x.media])).toEqual([['comida', 12000, 6000], ['golf', 6000, 3000]])
    expect(r.conceptos[1].meses[0]).toBe(0)
    expect(r.conceptos[0].meses[5]).toBeNull()
  })
  it('compara solo los meses que tienen los dos años', () => {
    const d = base()
    const r = gastosPorConceptoAnio(d, calcular(d), 2026)
    expect(r.mesesComparados).toBe(1) // noviembre
    expect(r.conceptos[0].comparacion).toEqual({ ahora: 8000, antes: 10000 })
    expect(r.conceptos[1].comparacion).toEqual({ ahora: 6000, antes: 0 })
    expect(gastosPorConceptoAnio(d, calcular(d), 2025).conceptos[0].comparacion).toBeNull()
  })
})
