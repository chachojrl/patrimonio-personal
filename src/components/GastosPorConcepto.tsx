// «En qué gastas»: los conceptos del año de mayor a menor; al tocar uno, su evolución mes a mes.
import { useMemo, useState } from 'react'
import { useStore } from '../data/store'
import { Card, cx } from './ui'
import { Desplegable, usePrimeraVez } from './movimiento'
import { Icono } from './ios'
import { BarrasMeses } from './Graficos'
import { useEur } from '../lib/discreto'
import { gastosPorConceptoAnio, type ConceptoAnio } from '../lib/gastosAnio'
import { MESES, MESES_CORTOS } from '../lib/fechas'

const VISIBLES = 8

export function GastosPorConcepto({ anio }: { anio: number }) {
  const { datos, calc } = useStore()
  const eur = useEur()
  const r = useMemo(() => gastosPorConceptoAnio(datos, calc, anio), [datos, calc, anio])
  const [abierto, setAbierto] = useState<string | null>(null)
  const primera = usePrimeraVez('gastos')
  const [todos, setTodos] = useState(false)
  if (r.conceptos.length === 0) return null
  const max = r.conceptos[0].total
  const lista = todos ? r.conceptos : r.conceptos.slice(0, VISIBLES)

  return (
    <Card titulo="En qué gastas">
      <ul className="-mx-2">
        {lista.map((x) => {
          const activo = abierto === x.clave
          return (
            <li key={x.clave}>
              <button type="button" aria-expanded={activo} onClick={() => setAbierto(activo ? null : x.clave)} className="w-full rounded-lg px-2 py-2 text-left hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-white/5 dark:active:bg-white/10">
                <span className="flex items-baseline justify-between gap-3 text-[17px]">
                  <span className="min-w-0">{x.concepto}</span>
                  <span className="num shrink-0 font-semibold">{eur(x.total, { dash: false })}</span>
                </span>
                <span className="mt-1 flex items-center gap-2" aria-hidden>
                  <span className="h-2 flex-1"><span className={cx('barra-viva block h-full rounded-r-[4px]', primera && 'anim-crecer')} style={{ width: `${Math.max(0.5, (x.total / max) * 100)}%`, background: 'var(--series-1)' }} /></span>
                  <Icono nombre="siguiente" className={cx('h-4 w-4 shrink-0 text-slate-400 transition-transform duration-300', activo && 'rotate-90')} grosor={2.2} />
                </span>
                <span className="mt-1 flex flex-wrap justify-between gap-x-2 text-[13px] text-slate-500 dark:text-slate-400">
                  <span className="num">{eur(x.media, { dash: false })} al mes · {x.parte < 0.01 ? '<1' : Math.round(x.parte * 100)} %</span>
                  <Comparacion x={x} anio={anio} />
                </span>
              </button>
              <Desplegable abierto={activo}>
                <div className="px-2 pb-3">
                  <BarrasMeses nombre={x.concepto} datos={x.meses.map((v, i) => ({ mes: MESES_CORTOS[i], valor: v }))} />
                  <table className="sr-only">
                    <caption>{x.concepto} mes a mes</caption>
                    <tbody>{x.meses.map((v, i) => v !== null && <tr key={i}><th scope="row">{MESES[i]}</th><td>{eur(v, { dash: false })}</td></tr>)}</tbody>
                  </table>
                </div>
              </Desplegable>
            </li>
          )
        })}
      </ul>
      {r.conceptos.length > VISIBLES && (
        <button type="button" onClick={() => setTodos(!todos)} className="mt-1 h-11 text-[15px] font-medium text-marino dark:text-sky-300">
          {todos ? 'Ver menos' : `Ver los ${r.conceptos.length} conceptos`}
        </button>
      )}
      <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">
        Toca un concepto para verlo mes a mes.
        {r.mesesComparados > 0 && r.mesesComparados < 12 && ` Con ${anio - 1} se compara${r.mesesComparados === 1 ? ' solo el mes que tienes' : `n solo los ${r.mesesComparados} meses que tienes`} en los dos años.`}
      </p>
    </Card>
  )
}

/** Gastar más se marca en rojo y gastar menos en verde, siempre con flecha y texto. */
function Comparacion({ x, anio }: { x: ConceptoAnio; anio: number }) {
  if (!x.comparacion) return null
  const { ahora, antes } = x.comparacion
  if (antes === 0) return ahora > 0 ? <span>nuevo respecto a {anio - 1}</span> : null
  const v = Math.round((ahora / antes - 1) * 100)
  if (v === 0) return <span>igual que en {anio - 1}</span>
  return (
    <span className={v > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}>
      {v > 0 ? '▲' : '▼'} {Math.abs(v).toLocaleString('es-ES')} % {v > 0 ? 'más' : 'menos'} que {anio - 1}
    </span>
  )
}
