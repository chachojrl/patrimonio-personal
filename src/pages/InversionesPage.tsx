import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../data/store'
import { useCuentas } from '../data/cuentas'
import { Boton, Card, Modal, cx } from '../components/ui'
import { Icono } from '../components/ios'
import { Desplegable, Segmentos } from '../components/movimiento'
import { FaltaMigracion } from '../components/FaltaMigracion'
import { useEur } from '../lib/discreto'
import { formatInput, parseImporte, type Cents } from '../lib/money'
import { MESES_CORTOS, hoyISO, partes } from '../lib/fechas'
import { uid } from '../lib/operaciones'
import { descargar } from '../lib/exportar'
import { aniosRenta, cartera, claveManual, compraReciente, informeRenta, ordenados, sumarMeses, type Posicion } from '../lib/inversiones/calculos'
import { AVISO_LEGAL, TIPOS, excelRenta, formatCantidad, nombrePais, pdfRenta, porComprobar, textoPlazo, unidades } from '../lib/inversiones/informe'
import type { MovimientoInversion } from '../lib/tipos'

const APARTADOS = ['cartera', 'movimientos', 'renta'] as const
const NOMBRES = { cartera: 'Cartera', movimientos: 'Movimientos', renta: 'Renta' }
const FILTROS = ['todo', 'compra', 'venta', 'dividendo'] as const
const FILTRO = { todo: 'Todo', compra: 'Compras', venta: 'Ventas', dividendo: 'Dividendos' }

/** "2026-02-27" → "27 feb 2026" */
const dia = (f: string) => { const { anio, mes } = partes(f); return `${Number(f.slice(8, 10))} ${MESES_CORTOS[mes - 1].toLowerCase()} ${anio}` }
const colorDe = (c: Cents) => (c > 0 ? 'text-emerald-700 dark:text-emerald-400' : c < 0 ? 'text-red-600 dark:text-red-400' : '')
const suave = 'text-[13px] text-slate-500 dark:text-slate-400'
const linea = 'flex items-start justify-between gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800'

function useSigno() {
  const eur = useEur()
  return (c: Cents) => (c > 0 ? '+' : '') + eur(c, { dash: false })
}

type Editando = { mov?: MovimientoInversion; clave?: string } | null

export function InversionesPage() {
  const { datos, repo } = useStore()
  const [apartado, setApartado] = useState<(typeof APARTADOS)[number]>('cartera')
  const [editando, setEditando] = useState<Editando>(null)
  const { activa } = useCuentas()
  const vacio = datos.inversion_movimientos.length === 0 && datos.config.valores_inversion.length === 0
  const falta = repo.faltan?.has('inversion_movimientos')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-slate-900 dark:text-white">Inversiones</h1>
        {!falta && <Boton variante="primario" onClick={() => setEditando({})}><Icono nombre="mas" className="h-4 w-4" grosor={2.4} />Añadir</Boton>}
      </div>
      {falta ? <FaltaMigracion /> : (
        <>
          <Segmentos etiqueta="Apartado" opciones={APARTADOS} valor={apartado} onCambio={setApartado} texto={(a) => NOMBRES[a]} fondo="bg-[#dfe4eb] dark:bg-[#1c1c1e]" claseOpcion="min-h-9 px-3 py-1 text-[15px] font-medium" />
          {vacio && apartado !== 'renta' ? (
            <Card titulo="Tus compras, ventas y dividendos, en un sitio">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {activa?.tipo === 'compartida'
                  ? 'Apunta cada compra con «Añadir».'
                  : <>Importa los PDF de acciones y de metales de Revolut, junto con el de tu cuenta de Revolut y el de Trade Republic. Sácalos desde el día en que empezaste a invertir. Lo que tengas en otros bancos, apúntalo con «Añadir».</>}
              </p>
              {activa?.tipo !== 'compartida' && <Link to="/ajustes/extractos" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-marino px-4 text-sm font-semibold text-white dark:bg-sky-700">Importar extractos</Link>}
            </Card>
          ) : apartado === 'cartera' ? <Cartera alEditar={setEditando} /> : apartado === 'movimientos' ? <Movimientos alEditar={setEditando} /> : <Renta />}
        </>
      )}
      {editando && <Formulario key={editando.mov?.id ?? 'nuevo'} {...editando} onCerrar={() => setEditando(null)} />}
    </div>
  )
}

function Cartera({ alEditar }: { alEditar: (e: Editando) => void }) {
  const { datos } = useStore()
  const eur = useEur()
  const signo = useSigno()
  const [abierta, setAbierta] = useState<string | null>(null)
  const [valorando, setValorando] = useState<Posicion | null>(null)
  const { posiciones } = useMemo(() => cartera(datos.inversion_movimientos, datos.config.valores_inversion), [datos])
  const conValor = posiciones.filter((p) => p.valor !== null)
  const total = conValor.reduce((a, p) => a + p.valor!, 0)
  const conocidas = posiciones.filter((p) => p.ganancia !== null)
  const coste = conocidas.reduce((a, p) => a + p.coste, 0)
  const ganancia = conocidas.reduce((a, p) => a + p.ganancia!, 0)
  const mayor = Math.max(1, ...conValor.map((p) => p.valor!))
  const fecha = conValor.map((p) => p.fechaValor!).sort()[0]
  const hoy = hoyISO()

  return (
    <>
      {conValor.length > 0 && (
        <Card>
          <p className={suave}>Valen ahora</p>
          <p className="text-[34px] font-bold leading-tight tracking-tight tabular-nums text-slate-900 dark:text-white">{eur(total, { dash: false })}</p>
          {coste > 0 && (
            <p className={cx('mt-1 text-[15px] tabular-nums', colorDe(ganancia))}>
              {signo(ganancia)} ({((ganancia / coste) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }).replace('-', '−')} %) sobre lo que te costaron
            </p>
          )}
          <p className={cx('mt-2', suave)}>Con valores del {dia(fecha)}, sin contar el efectivo sin invertir. Mientras no vendas, esta diferencia no se declara.</p>
        </Card>
      )}
      <Card titulo="Lo que tienes">
        {posiciones.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300">Ahora no tienes ninguna inversión.</p>}
        {posiciones.map((p) => {
          const abierto = abierta === p.clave
          const reciente = compraReciente(p, hoy)
          return (
            <div key={p.clave} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <button type="button" aria-expanded={abierto} onClick={() => setAbierta(abierto ? null : p.clave)} className="block w-full py-3 text-left">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-medium text-slate-900 dark:text-white">{p.nombre}</span>
                    <span className={cx('block', suave)}>{[p.cantidad !== null && `${formatCantidad(p.cantidad)} ${unidades(p.clave)}`, p.sitios.join(' y ')].filter(Boolean).join(', ')}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block font-medium text-slate-900 dark:text-white">{p.valor === null ? 'Sin valor' : eur(p.valor, { dash: false })}</span>
                    <span className={cx('block text-[13px]', p.ganancia === null ? 'text-slate-500 dark:text-slate-400' : colorDe(p.ganancia))}>
                      {p.ganancia !== null ? signo(p.ganancia) : p.incompleta ? 'falta lo que costó' : `costó ${eur(p.coste, { dash: false })}`}
                    </span>
                  </span>
                </span>
                {p.valor !== null && <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><span className="block h-full rounded-full bg-[var(--series-1)]" style={{ width: `${(p.valor / mayor) * 100}%` }} /></span>}
              </button>
              <Desplegable abierto={abierto}>
                <div className="pb-4 text-sm">
                  <p className={suave}>{p.lotes.length === 0 ? 'No hay compras apuntadas. Añádelas para saber cuánto ganas.' : p.lotes.length === 1 ? '1 compra' : `${p.lotes.length} compras, de la más antigua a la más nueva`}</p>
                  {p.lotes.map((l, i) => (
                    <div key={i} className="flex justify-between gap-3 py-1">
                      <span>{dia(l.fecha)}{l.cantidad !== null && <span className={suave}>, {formatCantidad(l.cantidad)}</span>}</span>
                      <span className="tabular-nums">{l.estimado && '≈ '}{eur(l.coste, { dash: false })}</span>
                    </div>
                  ))}
                  {p.lotes.length > 0 && <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 font-medium dark:border-slate-700"><span>Te costó</span><span className="tabular-nums">{eur(p.coste, { dash: false })}</span></div>}
                  {p.incompleta && p.lotes.length > 0 && <p className="mt-2 text-amber-700 dark:text-amber-400">Se ha vendido más de lo que consta comprado: faltan compras.</p>}
                  {reciente && <p className="mt-2 text-amber-700 dark:text-amber-400">Compraste el {dia(reciente)}. Si vendes ahora con pérdidas, parte de la pérdida no se podría restar todavía. Desde el {dia(sumarMeses(reciente, 2))} esa compra ya no afecta.</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Boton onClick={() => setValorando(p)}>{p.valor === null ? 'Poner lo que vale' : 'Cambiar lo que vale'}</Boton>
                    <Boton onClick={() => alEditar({ clave: p.clave })}>Apuntar movimiento</Boton>
                  </div>
                </div>
              </Desplegable>
            </div>
          )
        })}
      </Card>
      {valorando && <ValorModal p={valorando} onCerrar={() => setValorando(null)} />}
    </>
  )
}

function ValorModal({ p, onCerrar }: { p: Posicion; onCerrar: () => void }) {
  const { datos, actualizarConfig } = useStore()
  const [texto, setTexto] = useState(p.valor === null ? '' : formatInput(p.valor))
  const c = texto.trim() === '' ? null : parseImporte(texto)
  function guardar(e: FormEvent) {
    e.preventDefault()
    if (c === null || c < 0) return
    actualizarConfig({ valores_inversion: [...datos.config.valores_inversion.filter((v) => v.clave !== p.clave), { clave: p.clave, nombre: p.nombre, sitio: p.sitios[0] ?? '', fecha: hoyISO(), valor: c }] })
    onCerrar()
  }
  return (
    <Modal abierto onCerrar={onCerrar} titulo={p.nombre}>
      <form onSubmit={guardar} className="space-y-4">
        <label className="block">Vale hoy, en euros<input autoFocus className="campo num mt-1 text-right" inputMode="decimal" placeholder="0,00 €" value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <div className="flex justify-end gap-2"><Boton type="button" onClick={onCerrar}>Cancelar</Boton><Boton type="submit" variante="primario" disabled={c === null || c < 0}>Guardar</Boton></div>
      </form>
    </Modal>
  )
}

function Movimientos({ alEditar }: { alEditar: (e: Editando) => void }) {
  const { datos } = useStore()
  const eur = useEur()
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]>('todo')
  const lista = useMemo(() => ordenados(datos.inversion_movimientos).reverse().filter((m) => filtro === 'todo' || m.tipo === filtro), [datos.inversion_movimientos, filtro])
  const anios = [...new Set(lista.map((m) => m.fecha.slice(0, 4)))]
  return (
    <>
      <Segmentos etiqueta="Filtrar" opciones={FILTROS} valor={filtro} onCambio={setFiltro} texto={(f) => FILTRO[f]} fondo="bg-[#dfe4eb] dark:bg-[#1c1c1e]" claseOpcion="min-h-9 px-1 py-1 text-[13px] font-medium" />
      {lista.length === 0 && <Card><p className="text-sm text-slate-600 dark:text-slate-300">No hay movimientos de este tipo.</p></Card>}
      {anios.map((a) => (
        <Card key={a} titulo={a}>
          {lista.filter((m) => m.fecha.startsWith(a)).map((m) => (
            <button key={m.id} type="button" onClick={() => alEditar({ mov: m })} className={cx(linea, 'w-full text-left')}>
              <span className="min-w-0">
                <span className="block font-medium text-slate-900 dark:text-white">{m.nombre}</span>
                <span className={cx('block', suave)}>{TIPOS[m.tipo]}, {dia(m.fecha)}{m.cantidad !== null && `, ${formatCantidad(m.cantidad)} ${unidades(m.clave)}`}</span>
              </span>
              {m.tipo !== 'split' && (
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block font-medium text-slate-900 dark:text-white">{m.estimado && '≈ '}{eur(m.importe, { dash: false })}</span>
                  {m.importe_origen !== null && <span className={cx('block', suave)}>{eur(m.importe_origen, { dash: false }).replace('€', m.moneda === 'USD' ? '$' : m.moneda)}</span>}
                </span>
              )}
            </button>
          ))}
        </Card>
      ))}
    </>
  )
}

function Renta() {
  const { datos, calc, avisar } = useStore()
  const eur = useEur()
  const signo = useSigno()
  const hoy = hoyISO()
  const anios = useMemo(() => aniosRenta(datos, calc), [datos, calc])
  const [elegido, setElegido] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const anio = elegido !== null && anios.includes(elegido) ? elegido : anios[anios.length - 1]
  const r = useMemo(() => (anio === undefined ? null : informeRenta(datos, calc, anio)), [datos, calc, anio])
  if (!r) return <Card><p className="text-sm text-slate-600 dark:text-slate-300">Todavía no hay ventas, dividendos ni intereses que declarar.</p></Card>

  const pasada = hoy > `${r.anio + 1}-06-30`
  async function bajar(tipo: 'pdf' | 'xlsx') {
    setOcupado(true)
    try {
      descargar(`inversiones-renta-${r!.anio}.${tipo}`, await (tipo === 'pdf' ? pdfRenta : excelRenta)(datos, calc, r!.anio, hoy))
    } catch {
      avisar({ texto: 'No se ha podido crear el informe. Comprueba la conexión.', tipo: 'error' })
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      {anios.length > 1 && (anios.length <= 5
        ? <Segmentos etiqueta="Año" opciones={anios} valor={r.anio} onCambio={setElegido} fondo="bg-[#dfe4eb] dark:bg-[#1c1c1e]" />
        : <select className="campo" aria-label="Año" value={r.anio} onChange={(e) => setElegido(Number(e.target.value))}>{[...anios].reverse().map((a) => <option key={a}>{a}</option>)}</select>)}
      <Card>
        <p className={suave}>Renta de {r.anio}, {pasada ? 'se presentó' : 'se presenta'} en primavera de {r.anio + 1}</p>
        <div className={linea}><span>Ventas</span><b className={cx('tabular-nums', colorDe(r.resultadoVentas))}>{r.ventas.length ? signo(r.resultadoVentas) : 'Ninguna'}</b></div>
        <div className={linea}><span>Dividendos</span><b className="tabular-nums">{r.dividendos.some((x) => x.estimado) && '≈ '}{eur(r.totalDividendos, { dash: false })}</b></div>
        <div className={linea}><span>Intereses cobrados</span><b className="tabular-nums">{r.intereses.some((x) => x.estimado) && '≈ '}{eur(r.totalIntereses, { dash: false })}</b></div>
      </Card>

      <Card titulo="Ventas">
        {r.ventas.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300">No vendiste nada en {r.anio}.</p>}
        {r.ventas.map((v) => {
          const plazo = textoPlazo(v, hoy, (c) => eur(c, { dash: false }))
          const filas: [string, string][] = [
            ['Vendiste', dia(v.fecha)], ['Habías comprado', v.compras.length ? v.compras.map(dia).join(', ') : 'Sin apuntar'],
            ...(v.cantidad !== null ? [['Cantidad', `${formatCantidad(v.cantidad)} ${unidades(v.clave)}`] as [string, string]] : []),
            ['Recibiste', eur(v.recibido, { dash: false })], ['Te costaron, con comisión', (v.estimado ? '≈ ' : '') + eur(v.coste, { dash: false })],
          ]
          return (
            <div key={v.id} className="border-b border-slate-100 pb-4 pt-3 first:pt-0 last:border-0 last:pb-0 dark:border-slate-800">
              <p className="mb-2 font-medium text-slate-900 dark:text-white">{v.nombre}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {filas.map(([t, x]) => <div key={t} className="contents"><dt className="text-slate-500 dark:text-slate-400">{t}</dt><dd className="text-right tabular-nums">{x}</dd></div>)}
                <dt className="font-semibold">{v.resultado < 0 ? 'Pérdida' : 'Ganancia'}</dt>
                <dd className={cx('text-right font-semibold tabular-nums', colorDe(v.resultado))}>{signo(v.resultado)}</dd>
              </dl>
              {plazo && <p className={cx('mt-3', v.incompleta || v.aplazada > 0 ? 'text-sm text-amber-700 dark:text-amber-400' : suave)}>{plazo}</p>}
            </div>
          )
        })}
      </Card>

      <Card titulo="Dividendos">
        {r.dividendos.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300">No cobraste dividendos en {r.anio}.</p>}
        {r.dividendos.map((x) => (
          <div key={x.clave} className={linea}>
            <span className="min-w-0"><span className="block font-medium text-slate-900 dark:text-white">{x.nombre}</span><span className={cx('block', suave)}>{nombrePais(x.pais)}{x.retencion !== null && `, retenido ${eur(x.retencion, { dash: false })}`}</span></span>
            <span className="shrink-0 tabular-nums">{x.estimado && '≈ '}{eur(x.cobrado, { dash: false })}</span>
          </div>
        ))}
        {r.dividendos.length > 0 && <p className={cx('mt-2', suave)}>Lo que llegó a tu cuenta. Los de fuera pueden llevar un impuesto ya pagado allí, que se puede recuperar en parte.</p>}
      </Card>

      <Card titulo="Intereses">
        {r.intereses.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300">No hay intereses apuntados en {r.anio}.</p>}
        {r.intereses.map((x) => (
          <div key={x.nombre} className={linea}>
            <span className="min-w-0"><span className="block font-medium text-slate-900 dark:text-white">{x.nombre}</span><span className={cx('block', suave)}>{x.estimado ? 'Cobrado, con algún mes estimado por la app' : 'Lo que llegó a tu cuenta'}</span></span>
            <span className="shrink-0 tabular-nums">{x.estimado && '≈ '}{eur(x.cobrado, { dash: false })}</span>
          </div>
        ))}
      </Card>

      <Card titulo="Falta por comprobar">
        <ul className="list-disc space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
          {porComprobar(datos, r, hoy).map((x) => <li key={x.titulo}><b className="text-slate-900 dark:text-white">{x.titulo}:</b> {x.texto}</li>)}
          <li><b className="text-slate-900 dark:text-white">Guarda los PDF originales:</b> la app no los conserva y Hacienda te los puede pedir.</li>
        </ul>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Boton variante="primario" disabled={ocupado} onClick={() => void bajar('pdf')}><Icono nombre="descargar" className="h-4 w-4" />Descargar PDF</Boton>
        <Boton disabled={ocupado} onClick={() => void bajar('xlsx')}><Icono nombre="descargar" className="h-4 w-4" />Descargar Excel</Boton>
      </div>
      <p className={suave}>{AVISO_LEGAL}</p>
    </>
  )
}

/** "1.234,5678" → 1234.5678 */
function leerCantidad(s: string): number | null {
  const t = s.trim().replace(/\s/g, '')
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return t !== '' && Number.isFinite(n) && n > 0 ? n : null
}
const OTRA = '__otra__'

function Formulario({ mov, clave, onCerrar }: { mov?: MovimientoInversion; clave?: string; onCerrar: () => void }) {
  const { datos, insertar, actualizar, borrar, actualizarConfig, avisar } = useStore()
  const conocidas = useMemo(() => {
    const m = new Map<string, { nombre: string; sitio: string }>()
    for (const x of [...datos.config.valores_inversion, ...ordenados(datos.inversion_movimientos)]) m.set(x.clave, { nombre: x.nombre, sitio: x.sitio })
    return m
  }, [datos])
  const inicial = mov?.clave ?? clave ?? (conocidas.size ? [...conocidas.keys()][0] : OTRA)
  const [tipo, setTipo] = useState<'compra' | 'venta' | 'dividendo'>(mov && mov.tipo !== 'split' ? mov.tipo : 'compra')
  const [cual, setCual] = useState(inicial)
  const [nombre, setNombre] = useState('')
  const [sitio, setSitio] = useState(mov?.sitio ?? conocidas.get(inicial)?.sitio ?? '')
  const [fecha, setFecha] = useState(mov?.fecha ?? hoyISO())
  const [cantidad, setCantidad] = useState(mov?.cantidad == null ? '' : String(mov.cantidad).replace('.', ','))
  const [importe, setImporte] = useState(mov ? formatInput(mov.importe) : '')
  const [retencion, setRetencion] = useState(mov?.retencion == null ? '' : formatInput(mov.retencion))
  const [vale, setVale] = useState('')
  const [error, setError] = useState<string | null>(null)

  function guardar(e: FormEvent) {
    e.preventDefault()
    const n = cual === OTRA ? nombre.trim() : conocidas.get(cual)!.nombre
    const c = parseImporte(importe)
    const q = cantidad.trim() === '' ? null : leerCantidad(cantidad)
    const ret = retencion.trim() === '' ? null : parseImporte(retencion)
    const v = vale.trim() === '' ? null : parseImporte(vale)
    if (!n) return setError('Escribe el nombre de la inversión.')
    if (!fecha) return setError('Pon la fecha.')
    if (c === null || c <= 0) return setError('Escribe un importe mayor que 0.')
    if (cantidad.trim() !== '' && q === null && tipo !== 'dividendo') return setError('Revisa las participaciones.')
    if ((retencion.trim() !== '' && (ret === null || ret < 0)) || (vale.trim() !== '' && (v === null || v < 0))) return setError('Revisa los importes.')
    const k = cual === OTRA ? claveManual(n) : cual
    const cambiaImporte = !mov || mov.importe !== c
    const fila: MovimientoInversion = {
      id: mov?.id ?? uid(), fecha, clave: k, nombre: n, sitio: sitio.trim(), tipo, cantidad: tipo === 'dividendo' ? null : q, importe: c,
      importe_origen: mov?.importe_origen ?? null, moneda: mov?.moneda ?? 'EUR', retencion: tipo === 'dividendo' ? ret : null,
      estimado: cambiaImporte ? false : mov!.estimado, referencia: mov?.referencia ?? null,
    }
    if (mov) {
      const { id: _, ...patch } = fila
      actualizar('inversion_movimientos', mov.id, patch)
    } else insertar('inversion_movimientos', fila)
    if (v !== null) actualizarConfig({ valores_inversion: [...datos.config.valores_inversion.filter((x) => x.clave !== k), { clave: k, nombre: n, sitio: fila.sitio, fecha: hoyISO(), valor: v }] })
    avisar({ texto: mov ? 'Movimiento cambiado.' : `${TIPOS[tipo]} de ${n} ${tipo === 'dividendo' ? 'apuntado' : 'apuntada'}.` })
    onCerrar()
  }

  function quitar() {
    borrar('inversion_movimientos', mov!.id)
    avisar({ texto: 'Movimiento borrado.', accion: { texto: 'Deshacer', fn: () => insertar('inversion_movimientos', mov!) } })
    onCerrar()
  }

  if (mov?.tipo === 'split') return (
    <Modal abierto onCerrar={onCerrar} titulo={mov.nombre} pie={<><Boton variante="peligro" onClick={quitar}>Borrar</Boton><Boton onClick={onCerrar}>Cerrar</Boton></>}>
      <p>División de acciones del {dia(mov.fecha)}: {formatCantidad(mov.cantidad)} participaciones. No cambia lo que te costaron.</p>
    </Modal>
  )
  return (
    <Modal abierto onCerrar={onCerrar} titulo={mov ? 'Cambiar movimiento' : 'Añadir movimiento'}>
      <form onSubmit={guardar} className="space-y-4">
        <Segmentos etiqueta="Tipo" opciones={['compra', 'venta', 'dividendo'] as const} valor={tipo} onCambio={setTipo} texto={(t) => TIPOS[t]} />
        <label className="block">Inversión
          <select className="campo mt-1" value={cual} onChange={(e) => { setCual(e.target.value); setSitio(conocidas.get(e.target.value)?.sitio ?? '') }}>
            {[...conocidas].map(([k, x]) => <option key={k} value={k}>{x.nombre}</option>)}
            <option value={OTRA}>Otra…</option>
          </select>
        </label>
        {cual === OTRA && <label className="block">Nombre<input className="campo mt-1" value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block min-w-0">Fecha<input className="campo mt-1" type="date" value={fecha} max={hoyISO()} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="block min-w-0">Banco<input className="campo mt-1" value={sitio} onChange={(e) => setSitio(e.target.value)} /></label>
        </div>
        <label className="block">{tipo === 'compra' ? 'Pagaste, con comisiones (€)' : tipo === 'venta' ? 'Recibiste, ya sin comisiones (€)' : 'Cobraste (€)'}
          <input className="campo num mt-1 text-right" inputMode="decimal" placeholder="0,00 €" value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        {tipo === 'dividendo'
          ? <label className="block">Impuesto ya descontado (€), si lo sabes<input className="campo num mt-1 text-right" inputMode="decimal" value={retencion} onChange={(e) => setRetencion(e.target.value)} /></label>
          : <label className="block">Participaciones{tipo === 'venta' ? ' (en blanco, todas)' : ', si las sabes'}<input className="campo num mt-1 text-right" inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} /></label>}
        {!mov && tipo === 'compra' && cual === OTRA && <label className="block">Lo que vale ahora (€), si lo sabes<input className="campo num mt-1 text-right" inputMode="decimal" value={vale} onChange={(e) => setVale(e.target.value)} /></label>}
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {mov && <Boton type="button" variante="peligro" className="mr-auto" onClick={quitar}>Borrar</Boton>}
          <Boton type="button" onClick={onCerrar}>Cancelar</Boton>
          <Boton type="submit" variante="primario">Guardar</Boton>
        </div>
      </form>
    </Modal>
  )
}
