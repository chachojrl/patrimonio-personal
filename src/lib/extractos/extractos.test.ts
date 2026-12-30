import { describe, expect, it } from 'vitest'
import { datosVacios, type Datos } from '../tipos'
import { anadirGasto, aplicarPlan, planMesNuevo } from '../operaciones'
import { calcular } from '../calculos'
import { claveComercio, comercioDe, leerExtracto, leerInversiones, totalInversiones, type Trozo } from './leer'
import { aplicarLineas, combinacion, conMeses, escribirNota, leerNota, proponer } from './proponer'
import { ACCIONES, IMAGIN, METALES, REVOLUT, SANTANDER, SANTANDER_WEB, TRADE_REPUBLIC } from './ejemplos'

const TODOS = () => [SANTANDER, REVOLUT, TRADE_REPUBLIC, IMAGIN].map(leerExtracto)

/** Noviembre (cerrado o no) con un Mercadona apuntado en Supermercado. */
function base(estado: 'Abierto' | 'Cerrado' = 'Abierto'): Datos {
  let d = datosVacios()
  d.config = { ...d.config, mes_inicio: '2026-11-01', ajuste_cuenta_gastos_inicial: 1000, cuenta_remunerada_inicial: 0 }
  d = aplicarPlan(d, planMesNuevo(d, false))
  const g = d.expenses.find((x) => x.concepto === 'Supermercado')!
  d = anadirGasto(d, g.id, 1500, '2026-11-05T12:00:00.000Z', 'Mercadona').datos
  return { ...d, months: d.months.map((m) => ({ ...m, estado })) }
}
const linea = (p: ReturnType<typeof proponer>, nombre: string) => p.lineas.find((l) => l.nombre === nombre)!
const importar = (d: Datos) => {
  const p = proponer(d, TODOS())
  const lineas = p.lineas.map((l) => (l.destino === '' ? { ...l, destino: 'c:Restaurantes' } : l))
  return aplicarLineas(conMeses(d, p.mesesNuevos), lineas)
}

describe('leer extractos', () => {
  it('reconoce cada banco, su titular y comprueba los saldos', () => {
    const [s, r, t, i] = TODOS()
    expect([s, r, t, i].map((e) => [e.banco, e.movimientos.length, e.cuadra])).toEqual([['santander', 4, true], ['revolut', 4, true], ['trade-republic', 2, true], ['imagin', 2, true]])
    expect(s.titular).toBe('PRUEBA GARCIA ANA')
    expect(t.titular).toBe('ANA PRUEBA GARCIA')
    expect(s.movimientos[1]).toMatchObject({ fecha: '2026-12-12', importe: -4000, saldo: 16000 })
    expect(r.movimientos.some((m) => m.texto.includes('Pendiente'))).toBe(false)
  })

  it('Santander: el PDF impreso desde la web da lo mismo que el descargado', () => {
    // Iguales también en fecha, importe y saldo: así no se apunta dos veces al importar los dos
    expect(leerExtracto(SANTANDER_WEB)).toEqual({ ...leerExtracto(SANTANDER), titular: 'Prueba Garcia Ana' })
  })

  it('avisa si falta un movimiento (extracto filtrado)', () => {
    expect(leerExtracto([SANTANDER[0].filter((x) => x.y !== 640)]).cuadra).toBe(false)
  })

  it('explica por qué no vale un PDF', () => {
    const pdf = (s: string): Trozo[][] => [[{ s, x: 50, y: 700, w: 100 }]]
    expect(() => leerExtracto([[]])).toThrow(/no tiene texto/)
    expect(() => leerExtracto(pdf('Factura de la luz'))).toThrow(/No reconozco/)
  })

  it('saca el nombre del comercio', () => {
    const c = (texto: string) => comercioDe({ texto, banco: 'santander' })
    expect(c('Pago Movil En Mercadona Centro, Madrid Es, Tarj. :*111111')).toBe('Mercadona Centro')
    expect(c('Compra Www.amazon* Ab12, Luxembourg, Tarjeta 1111 , Comision 0,00')).toBe('Amazon')
    expect(c('Bizum A Favor De Luis Ficticio Soto Concepto: Cena')).toBe('Bizum a Luis')
    expect(claveComercio('Café Ñandú 24')).toBe('cafe nandu')
  })
})

describe('valor de las inversiones', () => {
  it('suma euros, dólares, metales y otras', () => {
    const v = [ACCIONES, METALES].map((p) => leerInversiones(p)!)
    expect(v).toEqual([{ tipo: 'acciones', fecha: '2026-12-28', eur: 200050, usd: 117000 }, { tipo: 'metales', fecha: '2026-12-29', eur: 50000, usd: 0 }])
    expect(totalInversiones(v, 1.17, 10000)).toBe(200050 + 100000 + 50000 + 10000)
    expect(totalInversiones(v, null, 0)).toBeNull()
    // Si se carga dos veces, cuenta el más reciente
    expect(totalInversiones([...v, { ...v[1], fecha: '2026-11-30', eur: 1 }], 1.17, 0)).toBe(350050)
  })
  it('los demás PDF no son de inversiones', () => {
    for (const p of [SANTANDER, REVOLUT, TRADE_REPUBLIC, IMAGIN]) expect(leerInversiones(p)).toBeNull()
  })
})

describe('proponer', () => {
  it('categoriza, separa los traspasos y crea el mes', () => {
    const p = proponer(base(), TODOS())
    expect(p.mesesNuevos).toEqual(['2026-12-01'])
    expect(linea(p, 'Mercadona Centro').destino).toBe('c:Supermercado')
    expect(linea(p, 'Meson Inventado').destino).toBe('')
    expect(linea(p, 'NOMINA (TRF)').destino).toBe('i:Nomina')
    expect(linea(p, 'A cuenta de inversión').destino).toBe('t:gastos>inversiones')
    expect(linea(p, 'Entrada en Trade Republic').destino).toBe('t:gastos>remunerada')
    expect(linea(p, 'Intereses de Trade Republic').destino).toBe('r')
    expect(p.lineas.filter((l) => l.estado === 'fuera')).toHaveLength(5)
    // La cena era de 40 € y le devuelven la mitad
    expect(linea(p, 'Bizum de Luis').destino).toBe(`d:l:${linea(p, 'Meson Inventado').id}`)
  })

  it('al aplicar, los saldos son los de los bancos', () => {
    const r = importar(base('Cerrado'))
    const m = calcular(r.datos).meses.slice(-1)[0]
    // 10 € de Imagin al empezar; noviembre gastó 15 € que no están en los extractos; 9 € aún pendientes
    expect(m.saldoDisponible).toBe(15900 + 150000 + 1000 - 1500 - 900)
    expect(m.cuentaRemAcum).toBe(100550)
    expect(r.nuevos.expense_entries.find((a) => a.nota?.startsWith('Meson'))).toMatchObject({ importe: 2000, nota: 'Meson Inventado · pagaste 40,00 €, te devolvieron 20,00 €' })
    expect(r.datos.expense_entries.every((a) => a.importe > 0)).toBe(true)
  })

  describe('pagos pendientes de Revolut', () => {
    const bar = (r: ReturnType<typeof proponer>) => r.lineas.filter((l) => l.nombre === 'Bar Pendiente')
    /** El extracto siguiente: el pendiente ya confirmado, por el importe que se diga. */
    const siguiente = (importe: number) => {
      const e = leerExtracto(REVOLUT)
      const u = e.movimientos[e.movimientos.length - 1]
      return { ...e, pendientes: [], movimientos: [...e.movimientos, { ...e.pendientes[0], importe: -importe, saldo: u.saldo - importe }] }
    }
    it('se leen aparte y se proponen con aviso', () => {
      const e = leerExtracto(REVOLUT)
      expect(e.cuadra).toBe(true)
      expect(e.pendientes).toMatchObject([{ fecha: '2026-12-28', texto: 'Bar Pendiente', importe: -900 }])
      expect(bar(proponer(base(), [e]))).toMatchObject([{ importe: -900, estado: 'nueva', revisar: true, motivo: expect.stringMatching(/Pendiente en el banco/) }])
    })
    it('al confirmarse por lo mismo, no se repite', () => {
      expect(bar(proponer(importar(base()).datos, [siguiente(900)]))).toMatchObject([{ estado: 'apuntada' }])
    })
    it('si se confirma por otro importe, avisa', () => {
      expect(bar(proponer(importar(base()).datos, [siguiente(1150)]))).toMatchObject([{ importe: -1150, estado: 'nueva', revisar: true, motivo: expect.stringMatching(/Ya tienes 9,00 €/) }])
    })
    it('con el extracto viejo y el nuevo a la vez, solo cuenta el confirmado', () => {
      const p = proponer(base(), [leerExtracto(REVOLUT), siguiente(900)])
      expect(bar(p)).toHaveLength(1)
      expect(bar(p)[0].motivo).toBeNull()
    })
  })

  it('importar dos veces no duplica nada', () => {
    const p = proponer(importar(base()).datos, TODOS())
    expect(p.lineas.filter((l) => l.estado === 'nueva')).toEqual([])
    expect(p.mesesNuevos).toEqual([])
  })

  it('no toca los meses cerrados', () => {
    const d = importar(base()).datos
    const vacio = { ...d, expense_entries: [], savings: [], months: d.months.map((m) => ({ ...m, estado: 'Cerrado' as const })) }
    const p = proponer(vacio, TODOS())
    expect(p.lineas.some((l) => l.estado === 'nueva')).toBe(false)
    expect(aplicarLineas(vacio, p.lineas).editados).toEqual([])
  })

  it('un gasto fijo copiado del mes anterior se sustituye por el real', () => {
    let d = base()
    d = { ...d, expenses: d.expenses.map((g) => (g.concepto === 'Supermercado' ? { ...g, fijo: true } : g)) }
    const g = importar(d).datos
    const dic = g.months.find((m) => m.fecha === '2026-12-01')!
    expect(g.expenses.find((x) => x.month_id === dic.id && x.concepto === 'Supermercado')!.importe).toBe(2100)
  })

  it('una devolución se puede restar de un gasto ya apuntado', () => {
    const d = base()
    const p = proponer(d, TODOS())
    const a = d.expense_entries[0]
    const r = aplicarLineas(conMeses(d, p.mesesNuevos), [{ ...linea(p, 'Bizum de Luis'), importe: 500, destino: `d:a:${a.id}` }])
    expect(r.datos.expense_entries[0]).toMatchObject({ importe: 1000, nota: 'Mercadona · pagaste 15,00 €, te devolvieron 5,00 €' })
    expect(r.editados.map((e) => e.tabla)).toEqual(['expenses', 'expense_entries'])
  })

  it('junta los Bizum de una misma cena y no los resta de una compra', () => {
    let d = base()
    const poner = (concepto: string, importe: number, nota: string) => { d = anadirGasto(d, d.expenses.find((x) => x.concepto === concepto)!.id, importe, '2026-11-20T12:00:00.000Z', nota).datos }
    poner('Ropa', 9500, 'Tienda')
    poner('Restaurantes', 6785, 'Cena de tres')
    const mov = (importe: number, saldo: number, quien: string) => ({ banco: 'santander' as const, fecha: '2026-11-21', texto: `Bizum De ${quien} Ficticio Concepto Sin Concepto`, detalle: '', importe, saldo })
    const p = proponer(d, [{ banco: 'santander', titular: null, iban: null, cuadra: true, pendientes: [], movimientos: [mov(2365, 2365, 'Uno'), mov(2211, 4576, 'Dos')] }])
    const cena = d.expense_entries.find((a) => a.nota === 'Cena de tres')!
    expect(p.lineas.map((l) => l.destino)).toEqual([`d:a:${cena.id}`, `d:a:${cena.id}`])
    expect(aplicarLineas(d, p.lineas).datos.expense_entries.find((a) => a.id === cena.id)!.importe).toBe(2209)
  })

  it('reconoce una compra repartida en dos conceptos', () => {
    let d = importar(base()).datos
    const a = d.expense_entries.find((x) => x.nota === 'Mercadona Centro')!
    d = { ...d, expense_entries: d.expense_entries.flatMap((x) => (x === a ? [{ ...x, importe: 600 }, { ...x, id: 'otro', importe: 1500 }] : [x])) }
    expect(proponer(d, TODOS()).lineas.filter((l) => l.estado === 'nueva')).toEqual([])
  })
})

it('notas y combinaciones', () => {
  expect(leerNota(escribirNota('Bar', 123456, 1000))).toEqual({ nombre: 'Bar', pagado: 123456, devuelto: 1000 })
  expect(combinacion([500, 300, 200, 700], 1000)).toEqual([1, 3])
  expect(combinacion([500], 400)).toBeNull()
})
