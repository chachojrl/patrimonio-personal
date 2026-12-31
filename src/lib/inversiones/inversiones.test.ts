import { describe, expect, it } from 'vitest'
import { calcular } from '../calculos'
import { datosVacios, normalizarDatos, type Datos, type MovimientoInversion } from '../tipos'
import { exportarJSON, importarJSON } from '../exportar'
import { ACCIONES, CORRETAJE, METALES, ORO, REVOLUT } from '../extractos/ejemplos'
import { leerExtracto, type Extracto } from '../extractos/leer'
import { cartera, compraReciente, informeRenta, paisDe, sumarMeses } from './calculos'
import { conNombre, leerConversiones, leerOperaciones, proponerInversiones } from './importar'
import { excelRenta, pdfRenta, porComprobar, textoPlazo } from './informe'

let n = 0
const mov = (p: Partial<MovimientoInversion>): MovimientoInversion => ({
  id: `m${n++}`, fecha: '2026-01-10', clave: 'US0000000001', nombre: 'Inventada Inc', sitio: 'Revolut', tipo: 'compra', cantidad: 10, importe: 10000,
  importe_origen: null, moneda: 'EUR', retencion: null, estimado: false, referencia: null, ...p,
})
const con = (ms: MovimientoInversion[]): Datos => ({ ...datosVacios(), inversion_movimientos: ms })
/** Extracto con movimientos [fecha, texto, importe, detalle]. */
const extracto = (banco: Extracto['banco'], ms: [string, string, number, string?][]): Extracto => ({
  ...leerExtracto(REVOLUT), banco, movimientos: ms.map(([fecha, texto, importe, detalle], i) => ({ fecha, texto, importe, detalle: detalle ?? texto, saldo: 1000 + i })) as Extracto['movimientos'],
})

describe('ventas (primero lo más antiguo)', () => {
  it('reparte el coste de las compras más antiguas y deja el resto', () => {
    const { ventas, posiciones } = cartera([
      mov({ fecha: '2025-01-10', cantidad: 10, importe: 10000 }), mov({ fecha: '2025-06-10', cantidad: 10, importe: 20000 }),
      mov({ fecha: '2026-02-01', tipo: 'venta', cantidad: 15, importe: 30000 }),
    ], [])
    expect(ventas[0]).toMatchObject({ coste: 20000, resultado: 10000, compras: ['2025-01-10', '2025-06-10'], incompleta: false })
    expect(posiciones[0]).toMatchObject({ cantidad: 5, coste: 10000 })
  })
  it('vender todo quita la inversión de la cartera', () => {
    expect(cartera([mov({}), mov({ fecha: '2026-03-01', tipo: 'venta', importe: 9000 })], []).posiciones).toEqual([])
  })
  it('sin compras suficientes avisa de que falta coste', () => {
    const { ventas } = cartera([mov({ cantidad: 1 }), mov({ fecha: '2026-03-01', tipo: 'venta', cantidad: 3 })], [])
    expect(ventas[0].incompleta).toBe(true)
  })
  it('sin saber las participaciones, se vende todo', () => {
    const { ventas, posiciones } = cartera([mov({ cantidad: null }), mov({ fecha: '2026-03-01', tipo: 'venta', cantidad: null, importe: 12000 })], [])
    expect(ventas[0].resultado).toBe(2000)
    expect(posiciones).toEqual([])
  })
  it('una división de acciones reparte el coste', () => {
    const { ventas } = cartera([mov({}), mov({ fecha: '2026-02-01', tipo: 'split', cantidad: 90, importe: 0 }), mov({ fecha: '2026-03-01', tipo: 'venta', cantidad: 50, importe: 6000 })], [])
    expect(ventas[0]).toMatchObject({ coste: 5000, resultado: 1000 })
  })
})

describe('pérdidas y recompras', () => {
  const venta = (p = {}) => mov({ fecha: '2026-03-01', tipo: 'venta', cantidad: 10, importe: 8000, ...p })
  it('sin compras cerca se resta entera', () => {
    const v = cartera([mov({ fecha: '2025-10-01' }), venta()], []).ventas[0]
    expect(v.aplazada).toBe(0)
    expect(textoPlazo(v, '2026-12-01', String)).toContain('se puede restar entera')
    expect(textoPlazo(v, '2026-04-01', String)).toContain('Si vuelves a comprar')
  })
  it('recomprar la mitad en dos meses aplaza la mitad', () => {
    expect(cartera([mov({ fecha: '2025-10-01' }), venta(), mov({ fecha: '2026-04-30', cantidad: 5 })], []).ventas[0].aplazada).toBe(1000)
    expect(cartera([mov({ fecha: '2025-10-01' }), venta(), mov({ fecha: '2026-05-02', cantidad: 5 })], []).ventas[0].aplazada).toBe(0)
  })
  it('también cuenta lo comprado poco antes que se queda en cartera', () => {
    expect(cartera([mov({ fecha: '2025-10-01' }), mov({ fecha: '2026-02-15', cantidad: 10 }), venta()], []).ventas[0].aplazada).toBe(2000)
  })
  it('con ganancia no se aplaza nada', () => {
    expect(cartera([mov({ fecha: '2025-10-01' }), venta({ importe: 12000 }), mov({ fecha: '2026-03-10' })], []).ventas[0].aplazada).toBe(0)
  })
  it('el oro tiene un año', () => {
    expect(cartera([mov({ clave: 'XAU', fecha: '2025-10-01' }), venta({ clave: 'XAU' }), mov({ clave: 'XAU', fecha: '2026-12-01' })], []).ventas[0].aplazada).toBe(2000)
  })
  it('avisa antes de vender si hay una compra reciente', () => {
    const valores = [{ clave: 'US0000000001', nombre: 'Inventada Inc', sitio: 'Revolut', fecha: '2026-12-28', valor: 15000 }]
    const p = cartera([mov({ fecha: '2025-10-01' }), mov({ fecha: '2026-11-16' })], valores).posiciones[0]
    expect(compraReciente(p, '2026-12-28')).toBe('2026-11-16')
    expect(compraReciente(p, '2027-02-01')).toBe(null)
  })
  it('suma meses sin salirse del mes', () => {
    expect([sumarMeses('2026-12-31', 2), sumarMeses('2026-01-15', -2), sumarMeses('2024-02-29', 12)]).toEqual(['2027-02-28', '2025-11-15', '2025-02-28'])
  })
})

describe('cartera', () => {
  it('ajusta el valor a lo vendido después del extracto', () => {
    const valores = [{ clave: 'US0000000001', nombre: 'Inventada Inc', sitio: 'Revolut', fecha: '2026-02-01', valor: 12000 }]
    expect(cartera([mov({}), mov({ fecha: '2026-03-01', tipo: 'venta', cantidad: 5, importe: 6000 })], valores).posiciones[0]).toMatchObject({ valor: 6000, ganancia: 1000 })
  })
  it('enseña lo que vale aunque falten las compras', () => {
    expect(cartera([], [{ clave: 'otro:banco', nombre: 'Banco', sitio: 'Banco', fecha: '2026-02-01', valor: 4000 }]).posiciones[0]).toMatchObject({ valor: 4000, ganancia: null, incompleta: true })
  })
})

describe('importar', () => {
  const pdfs = [leerOperaciones(CORRETAJE)!, leerOperaciones(ORO)!]
  const revolut = extracto('revolut', [['2026-12-01', 'Conversión a USD', -10000]])

  it('lee compras, ventas, dividendos y lo que se tiene', () => {
    expect(pdfs[0].operaciones.map((o) => [o.fecha, o.clave, o.tipo, o.cantidad, o.importe, o.divisa])).toEqual([
      ['2026-12-02', 'US0000000001', 'compra', 2.5, 11500, 'USD'], ['2026-12-10', 'US0000000001', 'compra', 1, 5000, 'USD'],
      ['2026-12-15', 'US0000000001', 'dividendo', null, 230, 'USD'],
      ['2026-11-03', 'IE0000000002', 'compra', 10, 10100, 'EUR'], ['2026-12-05', 'IE0000000002', 'venta', 4, 3600, 'EUR'],
    ])
    expect(pdfs[0].desconocidos).toEqual([])
    expect(pdfs[1].operaciones).toMatchObject([{ fecha: '2026-09-17', clave: 'XAU', nombre: 'Oro', tipo: 'compra', cantidad: 0.05, importe: 20000 }])
    expect(leerOperaciones(REVOLUT)).toBe(null)
    expect(leerOperaciones(METALES)!.operaciones).toEqual([])
    expect(leerOperaciones(ACCIONES)!.operaciones).toEqual([])
  })
  it('usa los euros que salieron de verdad y marca lo aproximado', () => {
    const p = proponerInversiones(datosVacios(), pdfs, [revolut], 1.12)
    expect(p.nuevos.filter((m) => m.moneda === 'USD').map((m) => [m.importe, m.estimado])).toEqual([[10000, false], [4348, true], [200, true]])
    expect(p.valores.map((v) => [v.clave, v.valor])).toEqual([['US0000000001', 12500], ['IE0000000002', 6600], ['XAU', 18000]])
    expect(p.avisos).toEqual([expect.stringContaining('aproximado')])
  })
  it('también los euros cambiados directamente desde el ahorro', () => {
    const t = (x: number, y: number, s: string) => ({ x, y, s, w: s.length * 4 })
    const c = leerConversiones([[t(43, 587, '1 dic 2026'), t(104, 587, '1 dic 2026'), t(166, 587, 'Conversión a USD'), t(335, 587, '100,00€'), t(519, 587, '2.000,21€'), t(335, 580, '115,00$')]])
    expect(c).toEqual([{ fecha: '2026-12-01', eur: 10000, usd: 11500 }])
    expect(proponerInversiones(datosVacios(), pdfs, [], 1.12, c).nuevos.find((m) => m.fecha === '2026-12-02')).toMatchObject({ importe: 10000, estimado: false })
  })
  it('sin el cambio del dólar no sigue', () => {
    expect(proponerInversiones(datosVacios(), pdfs, [], null).faltaCambio).toBe(true)
  })
  it('volver a importar no repite nada, y afina lo aproximado', () => {
    const p = proponerInversiones(datosVacios(), pdfs, [], 1.12)
    expect(p.nuevos.every((m) => m.moneda === 'EUR' || m.estimado)).toBe(true)
    const d = con(p.nuevos.map((m, i) => ({ ...m, id: `i${i}` })))
    d.config.valores_inversion = p.valores
    expect(proponerInversiones(d, pdfs, [], 1.12)).toMatchObject({ nuevos: [], corregidos: [], yaEstaban: 6, cambianValores: false })
    const q = proponerInversiones(d, pdfs, [revolut], 1.12)
    expect(q.nuevos).toEqual([])
    expect(q.corregidos.map((c) => c.importe)).toEqual([10000])
  })
  it('no repite lo que ya apuntaste a mano', () => {
    const d = con([mov({ fecha: '2026-09-17', clave: 'otro:oro', nombre: 'Oro', importe: 20000 })])
    expect(proponerInversiones(d, [pdfs[1]], [], null).nuevos).toEqual([])
  })
  it('avisa si las participaciones no cuadran', () => {
    const roto = { ...pdfs[0], operaciones: pdfs[0].operaciones.slice(1) }
    expect(proponerInversiones(datosVacios(), [roto], [revolut], 1.12).avisos[0]).toContain('Inventada Inc')
  })
  it('una salida a bolsa de Trade Republic: lo pagado menos lo devuelto', () => {
    const tr = extracto('trade-republic', [
      ['2026-06-06', 'Operar', -40000, 'Suscripción de la OPV'], ['2026-06-12', 'Operar', 35000, 'Reembolso de la suscripción de la OPV'], ['2026-06-20', 'Transferencia', -500, 'Otra cosa'],
    ])
    const p = proponerInversiones(datosVacios(), [], [tr], null)
    expect(p.nuevos).toMatchObject([{ fecha: '2026-06-12', tipo: 'compra', importe: 5000, sitio: 'Trade Republic', clave: '' }])
    expect(conNombre(p.nuevos[0], 'Cohetes SA')).toMatchObject({ nombre: 'Cohetes SA', clave: 'otro:cohetes sa' })
  })
})

describe('informe de la renta', () => {
  const d = con([
    mov({ fecha: '2025-10-01' }), mov({ fecha: '2026-03-01', tipo: 'venta', importe: 8000 }),
    mov({ fecha: '2026-04-01', tipo: 'dividendo', cantidad: null, importe: 850, retencion: 150 }), mov({ fecha: '2026-05-01', tipo: 'dividendo', cantidad: null, importe: 85, retencion: null, estimado: true }),
    mov({ fecha: '2025-05-01', tipo: 'dividendo', cantidad: null, importe: 999 }),
  ])
  d.months = [{ id: 'a', fecha: '2026-12-01', titulo: null, estado: 'Abierto', ultimo_cambio: null, saldo_real_cuenta: null, valor_real_inversiones: null, intereses_cuenta_rem: null, saldo_real_remunerada: null } as unknown as Datos['months'][number]]
  d.incomes = [{ id: 'x', month_id: 'a', concepto: 'Intereses Banco', importe: 300, orden: 0 } as Datos['incomes'][number], { id: 'y', month_id: 'a', concepto: 'Nomina', importe: 200000, orden: 1 } as Datos['incomes'][number]]
  const c = calcular(d)
  it('junta ventas, dividendos e intereses del año', () => {
    const r = informeRenta(d, c, 2026)
    expect(r).toMatchObject({ resultadoVentas: -2000, totalDividendos: 935, totalIntereses: 300 })
    expect(r.dividendos).toMatchObject([{ pais: 'US', cobrado: 935, retencion: null, estimado: true }])
    expect(porComprobar(d, r, '2027-04-10').map((x) => x.titulo)).toEqual(['Informe fiscal de Revolut', 'Certificados de intereses de tus bancos', 'Cambio del dólar'])
  })
  it('crea el PDF y el Excel', async () => {
    const pdf = await pdfRenta(d, c, 2026, '2027-04-10')
    expect((await pdf.text()).slice(0, 5)).toBe('%PDF-')
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await (await excelRenta(d, c, 2026, '2027-04-10')).arrayBuffer())
    expect(wb.SheetNames).toEqual(['Resumen', 'Ventas', 'Dividendos', 'Intereses', 'Movimientos'])
    expect(wb.Sheets.Ventas.I2.v).toBe(-20)
    expect(wb.Sheets.Movimientos.A6).toBeDefined()
  })
  it('el país sale del ISIN', () => {
    expect([paisDe('US0000000001'), paisDe('XAU'), paisDe('otro:algo')]).toEqual(['US', null, null])
  })
  it('la copia de seguridad guarda las inversiones y admite copias antiguas', () => {
    const e = { ...d, config: { ...d.config, valores_inversion: [{ clave: 'XAU', nombre: 'Oro', sitio: 'Revolut', fecha: '2026-01-01', valor: 12345 }] } }
    const vuelta = importarJSON(exportarJSON(e))
    expect(vuelta.inversion_movimientos).toEqual(e.inversion_movimientos)
    expect(vuelta.config.valores_inversion).toEqual(e.config.valores_inversion)
    const { inversion_movimientos: _, ...vieja } = datosVacios()
    expect(normalizarDatos(vieja as Datos).inversion_movimientos).toEqual([])
  })
})
