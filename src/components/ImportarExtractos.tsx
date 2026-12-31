import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../data/store'
import { BotonGrande, Fila, FilaLibre, Grupo } from './ios'
import { Boton, cx } from './ui'
import { useEur } from '../lib/discreto'
import { calcular } from '../lib/calculos'
import { mesLargo } from '../lib/fechas'
import { mesesOrdenados } from '../lib/operaciones'
import { normalizar } from '../lib/buscar'
import { NOMBRE_BANCO, claveComercio, leerExtracto, leerInversiones, type Banco, type Extracto, type ValorInversiones } from '../lib/extractos/leer'
import { aplicarLineas, conMeses, gastosRestables, proponer, saldosBancos, type Linea, type Propuesta } from '../lib/extractos/proponer'
import { ValorInversionesCard, leerCambio, recordado } from './ValorInversionesCard'
import { ImportarInversiones } from './ImportarInversiones'
import { leerConversiones, leerOperaciones, type Conversion, type InversionesPdf } from '../lib/inversiones/importar'
import { anadirVistos, leerVistos, quitarVistos } from '../lib/extractos/vistos'

interface Leido { nombre: string; extracto: Extracto | null; valor?: ValorInversiones; inversiones?: InversionesPdf | null; error: string | null }

const BANCOS: Banco[] = ['revolut', 'revolut-ahorro', 'santander', 'imagin', 'trade-republic']
const TRASPASOS: [string, string][] = [
  ['t:gastos>remunerada', 'Gastos → remunerada'], ['t:remunerada>gastos', 'Remunerada → gastos'], ['t:gastos>inversiones', 'Gastos → inversiones'],
  ['t:inversiones>gastos', 'Inversiones → gastos'], ['t:remunerada>inversiones', 'Remunerada → inversiones'], ['t:inversiones>remunerada', 'Inversiones → remunerada'],
]
const diaCorto = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`

export function ImportarExtractos() {
  const { datos, avisar, aplicar, crearMes, obtener, repo } = useStore()
  const eur = useEur()
  const entrada = useRef<HTMLInputElement>(null)
  const [leidos, setLeidos] = useState<Leido[]>([])
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const extractos = useMemo(() => leidos.flatMap((l) => (l.extracto ? [l.extracto] : [])), [leidos])
  const valores = useMemo(() => leidos.flatMap((l) => (l.valor ? [l.valor] : [])), [leidos])
  const pdfsInversion = useMemo(() => leidos.flatMap((l) => (l.inversiones ? [l.inversiones] : [])), [leidos])
  /** Extractos que se han leído (siguen sirviendo para las inversiones después de guardar los apuntes). */
  const [vistosAqui, setVistosAqui] = useState<Extracto[]>([])
  const [conversiones, setConversiones] = useState<Conversion[]>([])
  const [cambioT, setCambio] = useState(() => recordado().cambio)
  const lineas = propuesta?.lineas ?? []

  async function elegir(archivos: File[]) {
    if (archivos.length === 0) return
    setOcupado('Leyendo…')
    const nuevos: Leido[] = []
    const cambiadas: Conversion[] = []
    try {
      const { textoDePdf } = await import('../lib/extractos/abrirPdf')
      for (const f of archivos) {
        try {
          const paginas = await textoDePdf(f)
          const valor = leerInversiones(paginas)
          if (valor) {
            nuevos.push({ nombre: f.name, extracto: null, valor, inversiones: leerOperaciones(paginas), error: null })
            continue
          }
          const e = leerExtracto(paginas)
          if (e.banco === 'revolut') cambiadas.push(...leerConversiones(paginas))
          nuevos.push(e.cuadra
            ? { nombre: f.name, extracto: e, error: null }
            : { nombre: f.name, extracto: null, error: `Es de ${NOMBRE_BANCO[e.banco]}, pero los saldos no cuadran: puede estar filtrado o incompleto. No se usa.` })
        } catch (e) {
          nuevos.push({ nombre: f.name, extracto: null, error: (e as Error).message })
        }
      }
      const todos = [...leidos.filter((l) => !nuevos.some((n) => n.nombre === l.nombre)), ...nuevos]
      const buenos = todos.flatMap((l) => (l.extracto ? [l.extracto] : []))
      setLeidos(todos)
      setConversiones((c) => [...c, ...cambiadas])
      setVistosAqui((v) => [...v, ...nuevos.flatMap((l) => (l.extracto ? [l.extracto] : []))])
      setPropuesta(buenos.length ? proponer(obtener(), buenos, leerVistos()) : null)
    } catch {
      avisar({ texto: 'No se ha podido cargar el lector de PDF. Comprueba la conexión.', tipo: 'error' })
    } finally {
      setOcupado(null)
    }
  }

  const futuro = useMemo(() => (propuesta ? conMeses(datos, propuesta.mesesNuevos) : datos), [datos, propuesta])
  const cambios = useMemo(() => (propuesta ? aplicarLineas(futuro, propuesta.lineas) : null), [futuro, propuesta])

  const conceptos = useMemo(() => {
    const ultimo = mesesOrdenados(futuro).slice(-1)[0]
    return ultimo ? futuro.expenses.filter((g) => g.month_id === ultimo.id && !g.aportacion_cuenta).sort((a, b) => a.orden - b.orden).map((g) => g.concepto) : datos.config.plantilla_gastos
  }, [futuro, datos.config.plantilla_gastos])
  const ingresos = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of ['Nomina', 'Bizums', 'Otros', ...datos.incomes.map((i) => i.concepto)]) m.set(normalizar(c), c)
    return [...m.values()]
  }, [datos.incomes])
  const restables = useMemo(() => gastosRestables(datos, lineas), [datos, lineas])

  function cambiar(l: Linea, destino: string) {
    setPropuesta((p) => p && {
      ...p,
      lineas: p.lineas.map((x) => {
        if (x.id === l.id) return { ...x, destino, revisar: false }
        // Si un gasto deja de serlo, lo que se le restaba vuelve a ser un ingreso
        if (x.destino === `d:l:${l.id}` && !destino.startsWith('c:')) return { ...x, destino: /bizum/i.test(x.original) ? 'i:Bizums' : 'i:Otros', revisar: true }
        // El mismo comercio va al mismo sitio
        const igual = destino.startsWith('c:') && x.estado === 'nueva' && x.importe < 0 && x.destino === l.destino && claveComercio(x.nombre) === claveComercio(l.nombre)
        return igual ? { ...x, destino } : x
      }),
    })
  }

  const nuevas = lineas.filter((l) => l.estado === 'nueva')
  const pendientes = nuevas.filter((l) => l.destino === '')
  const otros = conceptos.find((c) => normalizar(c) === 'otros') ?? 'Otros'
  // Mientras decides, una línea no cambia de grupo por elegir concepto
  const gastos = nuevas.filter((l) => l.importe < 0 && !esAhorro(l) && l.destino !== '')
  const entradas = nuevas.filter((l) => l.importe > 0 && !esAhorro(l) && l.destino !== '')
  const ahorro = nuevas.filter(esAhorro)
  const apuntadas = lineas.filter((l) => l.estado === 'apuntada')
  const cerradas = lineas.filter((l) => l.estado === 'cerrado')

  async function guardar() {
    if (!propuesta || pendientes.length > 0) return
    setOcupado('Guardando…')
    try {
      for (const f of propuesta.mesesNuevos) {
        if (obtener().months.some((m) => m.fecha === f)) continue
        await crearMes(false)
        await new Promise((r) => setTimeout(r)) // deja que lleguen los datos del servidor
      }
      const c = aplicarLineas(obtener(), propuesta.lineas)
      const { nuevos, editados } = c
      const ids = nuevas.map((l) => l.id).filter((i) => !i.startsWith('int-'))
      const tablas = ['incomes', 'expenses', 'expense_entries', 'savings'] as const
      const ops: (() => Promise<void>)[] = []
      for (const t of tablas) for (let i = 0; i < nuevos[t].length; i += 500) ops.push(() => repo.insertar(t, nuevos[t].slice(i, i + 500)))
      for (const e of editados) ops.push(() => repo.actualizar(e.tabla, e.id, e.patch))
      aplicar(c.datos, ops)
      anadirVistos(ids)
      setPropuesta(null)
      setLeidos((ls) => ls.filter((l) => l.valor)) // el valor de las inversiones se guarda aparte
      const r = c.resumen
      avisar({
        texto: `Guardado: ${r.gastos} gastos, ${r.ingresos} ingresos y ${r.traspasos} traspasos.`,
        accion: {
          texto: 'Deshacer',
          fn: () => {
            let d = obtener()
            for (const t of tablas) {
              const fuera = new Set(nuevos[t].map((x) => x.id))
              d = { ...d, [t]: (d[t] as { id: string }[]).filter((x) => !fuera.has(x.id)) }
            }
            for (const e of editados) d = { ...d, [e.tabla]: (d[e.tabla] as { id: string }[]).map((x) => (x.id === e.id ? { ...x, ...e.antes } : x)) }
            aplicar(d, [
              ...editados.map((e) => () => repo.actualizar(e.tabla, e.id, e.antes)),
              ...[...tablas].reverse().map((t) => async () => {
                for (let i = 0; i < nuevos[t].length; i += 100) await repo.borrar(t, nuevos[t].slice(i, i + 100).map((x) => x.id))
              }),
            ])
            quitarVistos(ids)
          },
        },
      })
    } catch (e) {
      avisar({ texto: `No se ha podido guardar: ${(e as Error).message}`, tipo: 'error' })
    } finally {
      setOcupado(null)
    }
  }

  const fila = (l: Linea) => (
    <FilaExtracto key={l.id} l={l} importe={eur(l.importe, { dash: false })} onCambio={(v) => cambiar(l, v)}>
      {l.importe < 0 && !esAhorro(l) && (
        <optgroup label="Gasto">
          {[...new Set([...conceptos, ...(l.destino.startsWith('c:') ? [l.destino.slice(2)] : [])])].map((c) => <option key={c} value={`c:${c}`}>{c}</option>)}
        </optgroup>
      )}
      {l.importe > 0 && !esAhorro(l) && l.destino !== 'r' && (
        <>
          <optgroup label="Ingreso">{ingresos.map((c) => <option key={c} value={`i:${c}`}>{c}</option>)}{l.destino.startsWith('i:') && !ingresos.includes(l.destino.slice(2)) && <option value={l.destino}>{l.destino.slice(2)}</option>}</optgroup>
          <optgroup label="Restar de un gasto">
            {restables.filter((g) => `d:${g.id}` === l.destino || Math.abs(Date.parse(g.fecha) - Date.parse(l.fecha)) <= 31 * 86400000)
              .sort((a, b) => Math.abs(Date.parse(a.fecha) - Date.parse(l.fecha)) - Math.abs(Date.parse(b.fecha) - Date.parse(l.fecha)))
              .map((g) => <option key={g.id} value={`d:${g.id}`}>{`Restar de ${g.nombre} (${diaCorto(g.fecha)}, ${eur(g.total, { dash: false })})`}</option>)}
          </optgroup>
        </>
      )}
      {l.destino === 'r' && <option value="r">Intereses de la remunerada</option>}
      <optgroup label="Traspaso">{TRASPASOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</optgroup>
      <option value="x">No apuntar</option>
    </FilaExtracto>
  )

  const saldos = saldosBancos(extractos)
  const deGastos = BANCOS.filter((b) => b !== 'trade-republic' && saldos[b] !== undefined)
  const final = cambios && extractos.length ? calcular(cambios.datos).meses.slice(-1)[0] : null
  const faltan = BANCOS.filter((b) => saldos[b] === undefined)

  return (
    <>
      <input
        ref={entrada} type="file" accept="application/pdf,.pdf" multiple className="hidden" aria-label="Extractos en PDF"
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void elegir(f) }}
      />
      <Grupo pie="Revolut (cuenta, ahorro, acciones y metales), Santander, Imagin y Trade Republic. Mejor todos juntos: así se reconocen los traspasos entre tus cuentas.">
        <Fila titulo={ocupado === 'Leyendo…' ? 'Leyendo…' : leidos.length ? 'Añadir más PDF…' : 'Elegir los PDF…'} accion="azul" disabled={!!ocupado} onClick={() => entrada.current?.click()} />
      </Grupo>

      {leidos.length > 0 && (
        <Grupo titulo="Extractos" pie={extractos.length > 0 && faltan.length > 0 ? `Sin cargar: ${faltan.map((b) => NOMBRE_BANCO[b]).join(', ')}. Lo que pase por ahí no se apuntará.` : undefined}>
          {leidos.map((l) => {
            const m = l.extracto?.movimientos
            return (
              <FilaLibre key={l.nombre}>
                <span className="block font-medium text-slate-900 dark:text-white">{l.extracto ? NOMBRE_BANCO[l.extracto.banco] : l.valor ? (l.valor.tipo === 'acciones' ? 'Acciones de Revolut' : 'Metales de Revolut') : l.nombre}</span>
                <span className={cx('block text-[13px]', l.error ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400')}>
                  {l.error ?? (l.valor ? `Valor a ${diaCorto(l.valor.fecha)}/${l.valor.fecha.slice(0, 4)}. Lo tienes abajo.` : `${m!.length} movimientos, del ${diaCorto(m![0].fecha)}/${m![0].fecha.slice(0, 4)} al ${diaCorto(m![m!.length - 1].fecha)}/${m![m!.length - 1].fecha.slice(0, 4)}. Los saldos cuadran.${l.extracto!.pendientes.length > 0 ? ` Además, ${l.extracto!.pendientes.length === 1 ? '1 pago pendiente' : `${l.extracto!.pendientes.length} pagos pendientes`} de confirmar.` : ''}`)}
                </span>
              </FilaLibre>
            )
          })}
        </Grupo>
      )}

      {valores.length > 0 && <ValorInversionesCard valores={valores} cambioT={cambioT} setCambio={setCambio} />}
      <ImportarInversiones pdfs={pdfsInversion} extractos={vistosAqui} conversiones={conversiones} cambio={leerCambio(cambioT)} />

      {propuesta && nuevas.length === 0 && (
        <Grupo><FilaLibre>No hay nada nuevo que apuntar: todo está ya en la app{cerradas.length > 0 ? ' o es de meses cerrados' : ''}.</FilaLibre></Grupo>
      )}

      {pendientes.length > 0 && (
        <Grupo titulo={`Elige el concepto (${pendientes.length})`} pie="La próxima vez la app recordará dónde pusiste cada comercio.">
          {pendientes.map(fila)}
          {pendientes.some((l) => l.importe < 0) && (
            <div className="px-4 py-3"><Boton onClick={() => setPropuesta((p) => p && { ...p, lineas: p.lineas.map((l) => (l.estado === 'nueva' && l.destino === '' && l.importe < 0 ? { ...l, destino: `c:${otros}` } : l)) })}>Poner los gastos que faltan en «{otros}»</Boton></div>
          )}
        </Grupo>
      )}
      {entradas.length > 0 && <Grupo titulo={`Dinero que entra (${entradas.length})`} pie="Comprueba los Bizum: la app los resta del gasto que parece corresponder y puede equivocarse.">{entradas.map(fila)}</Grupo>}
      {gastos.length > 0 && <Grupo titulo={`Gastos (${gastos.length})`}>{gastos.map(fila)}</Grupo>}
      {ahorro.length > 0 && <Grupo titulo={`Ahorro e inversiones (${ahorro.length})`}>{ahorro.map(fila)}</Grupo>}

      {propuesta && nuevas.length > 0 && cambios && (
        <>
          {final && (
            <Grupo titulo="Cómo quedaría" pie="Si no coincide, puede faltar un extracto, haber algo apuntado a mano que el banco aún no recoge, o movimientos de meses cerrados.">
              <Comparar titulo="Cuenta de gastos" sub={deGastos.map((b) => NOMBRE_BANCO[b]).join(' + ')} banco={deGastos.length ? deGastos.reduce((a, b) => a + saldos[b]!, 0) : null} app={final.saldoDisponible} />
              <Comparar titulo="Cuenta remunerada" sub="Trade Republic" banco={saldos['trade-republic'] ?? null} app={final.cuentaRemAcum} />
            </Grupo>
          )}
          {propuesta.mesesNuevos.length > 0 && <p className="mb-4 px-4 text-[13px] text-slate-500 dark:text-slate-400">Se creará {propuesta.mesesNuevos.map((f) => mesLargo(f)).join(', ')}.</p>}
          <div className="mb-8">
            <BotonGrande onClick={guardar} disabled={!!ocupado || pendientes.length > 0}>
              {ocupado ?? (pendientes.length > 0 ? `Faltan ${pendientes.length} por decidir` : 'Guardar')}
            </BotonGrande>
          </div>
        </>
      )}

      {(apuntadas.length > 0 || cerradas.length > 0) && (
        <p className="mb-8 px-4 text-[13px] text-slate-500 dark:text-slate-400">
          {apuntadas.length > 0 && `${apuntadas.length} movimientos ya estaban apuntados. `}
          {cerradas.length > 0 && `${cerradas.length} son de meses cerrados o anteriores a tu primer mes y no se tocan.`}
        </p>
      )}
    </>
  )
}

const esAhorro = (l: Linea) => l.banco === 'trade-republic' || l.destino.startsWith('t:')

function FilaExtracto({ l, importe, onCambio, children }: { l: Linea; importe: string; onCambio: (v: string) => void; children: ReactNode }) {
  const aviso = l.motivo ?? (l.revisar ? 'Compruébalo' : null)
  return (
    <div className="ios-fila"><div className="ios-sep ml-4 py-2.5 pr-4">
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 truncate text-[17px] text-slate-900 dark:text-white" title={l.original}>{l.nombre}</span>
        <span className={cx('shrink-0 text-[17px] tabular-nums', l.importe > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white')}>{importe}</span>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <span className="shrink-0 text-[13px] text-slate-500 dark:text-slate-400">{diaCorto(l.fecha)} · {NOMBRE_BANCO[l.banco]}</span>
        <select
          aria-label={`Dónde va ${l.nombre} (${diaCorto(l.fecha)}, ${importe})`}
          value={l.destino}
          onChange={(e) => onCambio(e.target.value)}
          className={cx('ml-auto h-9 min-w-0 max-w-[60%] truncate rounded-lg px-2 text-[17px]', l.destino === '' ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}
        >
          {l.destino === '' && <option value="" disabled>Elegir…</option>}
          {children}
        </select>
      </div>
      {aviso && <p className="mt-1 text-[13px] text-amber-700 dark:text-amber-400">{aviso}</p>}
    </div></div>
  )
}

function Comparar({ titulo, sub, banco, app }: { titulo: string; sub: string; banco: number | null; app: number }) {
  const eur = useEur()
  if (banco === null) return null
  const dif = app - banco
  return (
    <FilaLibre>
      <span className="flex justify-between gap-3 font-medium text-slate-900 dark:text-white"><span>{titulo}</span><span className="tabular-nums">{eur(app, { dash: false })}</span></span>
      <span className={cx('block text-[13px]', dif === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400')}>
        {dif === 0 ? `Igual que en el banco (${sub}).` : `${sub}: ${eur(banco, { dash: false })}. Diferencia: ${eur(dif, { dash: false })}.`}
      </span>
    </FilaLibre>
  )
}
