import { describe, expect, it } from 'vitest'
import { calcular } from './calculos'
import { calcularMetricas, mediana, metricasConcepto, metricasPorAnio } from './metricas'
import { datosVacios, type Datos } from './tipos'

/** 14 meses inventados, de noviembre de 2025 a diciembre de 2026, con paga extra en junio. */
function ejemplo(): Datos {
  const d = datosVacios()
  for (let i = 0; i < 14; i++) {
    const fecha = `${i < 2 ? 2025 : 2026}-${String(((i + 10) % 12) + 1).padStart(2, '0')}-01`
    const id = fecha
    d.months.push({ id, fecha, titulo: fecha, estado: i === 13 ? 'Abierto' : 'Cerrado', ultimo_cambio: null, saldo_real_cuenta: null, valor_real_inversiones: null, intereses_cuenta_rem: null, saldo_real_remunerada: null })
    d.incomes.push({ id: `n${i}`, month_id: id, concepto: i < 2 ? 'nomina' : 'Nómina', importe: fecha === '2026-06-01' ? 300000 : i === 13 ? 0 : 100000 + i * 100, orden: 0 })
    if (i === 5) d.incomes.push({ id: 'b', month_id: id, concepto: 'Bizums', importe: 5000, orden: 1 })
    d.expenses.push({ fecha_vencimiento: null, fijo: false, presupuesto: null, id: `g${i}`, month_id: id, concepto: 'Golf', importe: i === 13 ? 100 : 40000 + i * 100, orden: 0 })
  }
  return d
}

describe('métricas', () => {
  const d = ejemplo()
  const c = calcular(d)
  const hoy = '2026-12-01'

  it('mediana', () => {
    expect(mediana([])).toBeNull()
    expect(mediana([3, 1, 2])).toBe(2)
    expect(mediana([4, 1, 2, 3])).toBe(2.5)
  })

  it('la nómina normal no la mueve la paga extra ni un mes sin cobrar', () => {
    const m = calcularMetricas(d, c, 12, hoy)
    expect(m.meses).toHaveLength(12)
    expect(m.nominaNormal).toBe(100800)
    expect(m.nominaAlta).toEqual(['2026-06-01'])
    // Es la misma aunque se miren todos los meses
    expect(calcularMetricas(d, c, null, hoy).nominaNormal).toBe(m.nominaNormal)
  })

  it('junta los conceptos aunque cambien las tildes y los totales cuadran', () => {
    const m = calcularMetricas(d, c, null, hoy)
    expect(m.origen.map((o) => o.nombre)).toEqual(['Nómina', 'Bizums'])
    expect(m.totalOrigen).toBe(m.ingresos)
    expect(m.meses.at(-1)!.guardado).toBeNull()
  })

  it('el mes en curso no cuenta para el mes normal', () => {
    const g = metricasConcepto(d, c, 'golf', 12, hoy)
    expect(g.valores).toHaveLength(12)
    expect(g.normal).toBe(40700)
    expect(g.maximo).toEqual({ fecha: '2026-11-01', valor: 41200 })
    expect(calcularMetricas(d, c, 12, hoy).masJusto!.fecha).not.toBe('2026-12-01')
    // Un mes después ya cuenta, aunque siga abierto
    expect(metricasConcepto(d, c, 'golf', 12, '2027-01-01').normal).toBe(40650)
  })

  it('por años', () => {
    const de = (filas: { month_id: string; concepto: string; importe: number }[], a: string) => filas.filter((f) => f.month_id.startsWith(a) && f.concepto !== 'Bizums').reduce((t, f) => t + f.importe, 0)
    expect(metricasPorAnio(d, c).map((a) => [a.anio, a.nomina, a.gastos])).toEqual(['2025', '2026'].map((a) => [Number(a), de(d.incomes, a), de(d.expenses, a)]))
  })

  it('sin datos ni nóminas', () => {
    const v = datosVacios()
    const m = calcularMetricas(v, calcular(v), 12, hoy)
    expect(m).toMatchObject({ meses: [], nominaNormal: null, guardadoNormal: null, masJusto: null, origen: [] })
  })
})
