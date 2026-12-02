import { describe, expect, it } from 'vitest'
import { calcular } from './calculos'
import { repartoCompartida } from './analisis'
import { adelantosPendientes, cambiosPendiente, cambiosSaldar, partesAdelanto, pendientePorPersona, quienDebe } from './adelantos'
import { anadirGasto } from './operaciones'
import { CONFIG_INICIAL, datosVacios, type ApunteGasto, type Datos, type Gasto, type Mes } from './tipos'

const mes = (id: string, fecha: string): Mes => ({ id, fecha, titulo: 'Casa', estado: 'Abierto', ultimo_cambio: null, saldo_real_cuenta: null, valor_real_inversiones: null, intereses_cuenta_rem: null, saldo_real_remunerada: null })
const gasto = (id: string, month_id: string, reparto: string | null = null): Gasto => ({ id, month_id, concepto: id, fecha_vencimiento: null, importe: 0, orden: 0, fijo: false, presupuesto: null, reparto })

/** Cuenta compartida con noviembre y diciembre: 1.000 € de aportaciones al mes y una fila «Casa». */
function cuenta(): Datos {
  const d = datosVacios()
  d.config = { ...CONFIG_INICIAL, mes_inicio: '2026-11-01', ajuste_cuenta_gastos_inicial: 0 }
  d.months = [mes('nov', '2026-11-01'), mes('dic', '2026-12-01')]
  d.incomes = ['nov', 'dic'].map((m) => ({ id: `ap-${m}`, month_id: m, concepto: 'Aportaciones', importe: 100000, orden: 0 }))
  d.expenses = [gasto('casa', 'nov'), gasto('casa-dic', 'dic'), gasto('gimnasio', 'nov', 'u:ana')]
  return d
}
function apuntar(d: Datos, gastoId: string, importe: number, pagadoPor: string | null = null): { d: Datos; a: ApunteGasto } {
  const r = anadirGasto(d, gastoId, importe, '2026-11-15T10:00:00Z', 'Mesa', pagadoPor)
  return { d: r.datos, a: r.apunte }
}
const saldar = (d: Datos, id: string, cambios: Partial<ApunteGasto>): Datos => ({ ...d, expense_entries: d.expense_entries.map((x) => (x.id === id ? { ...x, ...cambios } : x)) })

describe('Gastos pagados de su bolsillo (cuenta compartida)', () => {
  it('un apunte normal no lleva quién lo pagó (y se puede guardar sin la migración)', () => {
    const { a } = apuntar(cuenta(), 'casa', 300)
    expect('pagado_por' in a).toBe(false)
  })

  it('cuenta como gasto, pero no baja el saldo de la cuenta común', () => {
    const base = calcular(cuenta()).porId.get('nov')!
    const { d } = apuntar(cuenta(), 'casa', 30000, 'ana')
    const nov = calcular(d).porId.get('nov')!
    expect(nov.gastosTotales).toBe(base.gastosTotales + 30000)
    expect(nov.saldoDisponible).toBe(base.saldoDisponible)
    expect(nov.adelantos).toBe(30000)
    expect(nov.ingresosTotales).toBe(base.ingresosTotales + 30000)
  })

  it('queda pendiente: la cuenta común se lo debe a quien pagó', () => {
    let { d } = apuntar(cuenta(), 'casa', 30000, 'ana')
    ;({ d } = apuntar(d, 'casa', 4500, 'ana'))
    ;({ d } = apuntar(d, 'casa', 2000, 'rod'))
    ;({ d } = apuntar(d, 'casa', 9999)) // con la tarjeta común: no se debe nada
    const p = adelantosPendientes(d)
    expect(p).toHaveLength(3)
    expect(pendientePorPersona(p)).toEqual(new Map([['ana', 34500], ['rod', 2000]]))
    expect(p[0].mes?.id).toBe('nov')
  })

  it('devolverlo desde la cuenta común baja el saldo en el mes de la devolución, sin contar como gasto', () => {
    const r = apuntar(cuenta(), 'casa', 30000, 'ana')
    const antes = calcular(r.d)
    const d = saldar(r.d, r.a.id, cambiosSaldar('cuenta', 'dic', '2026-12-02'))
    const c = calcular(d)
    expect(adelantosPendientes(d)).toHaveLength(0)
    expect(c.porId.get('nov')!.saldoDisponible).toBe(antes.porId.get('nov')!.saldoDisponible) // noviembre no cambia
    expect(c.porId.get('dic')!.devolucionesAdelantos).toBe(30000)
    expect(c.porId.get('dic')!.gastosTotales).toBe(antes.porId.get('dic')!.gastosTotales)
    expect(c.porId.get('dic')!.saldoDisponible).toBe(antes.porId.get('dic')!.saldoDisponible - 30000)
  })

  it('arreglarlo por fuera no toca la cuenta común', () => {
    const r = apuntar(cuenta(), 'casa', 30000, 'ana')
    const antes = calcular(r.d)
    const d = saldar(r.d, r.a.id, cambiosSaldar('fuera', null, '2026-12-02'))
    expect(adelantosPendientes(d)).toHaveLength(0)
    expect(calcular(d).porId.get('dic')!.saldoDisponible).toBe(antes.porId.get('dic')!.saldoDisponible)
  })

  it('se puede volver a dejar pendiente, y si se borra el mes de la devolución vuelve a estarlo', () => {
    const r = apuntar(cuenta(), 'casa', 30000, 'ana')
    let d = saldar(r.d, r.a.id, cambiosSaldar('cuenta', 'dic', '2026-12-02'))
    expect(adelantosPendientes(saldar(d, r.a.id, cambiosPendiente))).toHaveLength(1)
    d = saldar(d, r.a.id, { devuelto_mes: null }) // la BD lo pone a null al borrar el mes
    expect(adelantosPendientes(d)).toHaveLength(1)
  })

  it('devolver desde la cuenta común necesita un mes abierto', () => {
    expect(() => cambiosSaldar('cuenta', null, '2026-12-02')).toThrow(/mes abierto/)
  })

  it('en un gasto «Lo paga entero» la misma persona no se le debe nada ni tiene que ponerlo otra vez', () => {
    const { d } = apuntar(cuenta(), 'gimnasio', 4000, 'ana')
    expect(adelantosPendientes(d)).toHaveLength(0)
    const r = repartoCompartida(d, 'nov', ['rod', 'ana'])
    expect(r.miembros.find((m) => m.user_id === 'ana')!.propios).toBe(0)
  })

  it('si lo pagó el otro, el gasto de Ana sí se le debe a él', () => {
    const { d } = apuntar(cuenta(), 'gimnasio', 4000, 'rod')
    expect(pendientePorPersona(adelantosPendientes(d))).toEqual(new Map([['rod', 4000]]))
    expect(repartoCompartida(d, 'nov', ['rod', 'ana']).miembros.find((m) => m.user_id === 'ana')!.propios).toBe(4000)
  })

  describe('Cuánto le toca a cada uno', () => {
    /** Aportaciones de noviembre: Rodrigo 600 €, Ana 400 € (60 % / 40 %). */
    function conAportaciones(): Datos {
      const d = cuenta()
      d.incomes = [
        { id: 'a1', month_id: 'nov', concepto: 'Aportación Rodrigo', importe: 60000, orden: 0, aportacion_de: 'rod' },
        { id: 'a2', month_id: 'nov', concepto: 'Aportación Ana', importe: 40000, orden: 1, aportacion_de: 'ana' },
      ]
      return d
    }
    const unico = (d: Datos) => adelantosPendientes(d)[0]

    it('con aportaciones automáticas: proporcional a lo que aporta cada uno ese mes', () => {
      const { d } = apuntar(conAportaciones(), 'casa', 30000, 'ana')
      const partes = partesAdelanto(d, unico(d), ['rod', 'ana'], true)
      expect(partes).toEqual([{ user_id: 'rod', parte: 18000 }, { user_id: 'ana', parte: 12000 }])
      expect(quienDebe(unico(d), partes)).toEqual([{ de: 'rod', importe: 18000 }])
    })

    it('sin aportaciones automáticas: a medias', () => {
      const { d } = apuntar(conAportaciones(), 'casa', 30001, 'ana')
      const partes = partesAdelanto(d, unico(d), ['rod', 'ana'], false)
      expect(partes.map((p) => p.parte).sort()).toEqual([15000, 15001])
      expect(partes.reduce((a, p) => a + p.parte, 0)).toBe(30001)
    })

    it('con aportaciones activadas pero sin aportaciones ese mes: a medias', () => {
      const { d } = apuntar(cuenta(), 'casa', 30000, 'ana')
      expect(partesAdelanto(d, unico(d), ['rod', 'ana'], true)).toEqual([{ user_id: 'rod', parte: 15000 }, { user_id: 'ana', parte: 15000 }])
    })

    it('respeta el reparto elegido para el gasto', () => {
      let d = conAportaciones()
      d.expenses = d.expenses.map((g) => (g.id === 'casa' ? { ...g, reparto: 'mitad' } : g))
      ;({ d } = apuntar(d, 'casa', 30000, 'ana'))
      expect(quienDebe(unico(d), partesAdelanto(d, unico(d), ['rod', 'ana'], true))).toEqual([{ de: 'rod', importe: 15000 }])
      const g = apuntar(conAportaciones(), 'gimnasio', 4000, 'rod').d // «Lo paga entero Ana»
      expect(quienDebe(unico(g), partesAdelanto(g, unico(g), ['rod', 'ana'], true))).toEqual([{ de: 'ana', importe: 4000 }])
    })

    it('el redondeo no pierde ni un céntimo', () => {
      const d = conAportaciones()
      d.incomes[0].importe = 33333
      d.incomes[1].importe = 66667
      const r = apuntar(d, 'casa', 10001, 'rod')
      const partes = partesAdelanto(r.d, unico(r.d), ['rod', 'ana'], true)
      expect(partes.reduce((a, p) => a + p.parte, 0)).toBe(10001)
    })
  })
})
