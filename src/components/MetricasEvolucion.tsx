// Métricas: cada tarjeta responde a una pregunta con una frase y una gráfica que la respalda.
import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../data/store'
import { Card, cx } from './ui'
import { usePrimeraVez } from './movimiento'
import { BarrasEntraGasta, BarrasMeses, LineaGuardado } from './Graficos'
import { useEur } from '../lib/discreto'
import type { Cents } from '../lib/money'
import { MESES_CORTOS, mesActual, partes } from '../lib/fechas'
import { calcularMetricas, metricasConcepto, metricasPorAnio } from '../lib/metricas'
import { normalizar } from '../lib/buscar'

const corto = (f: string) => { const { anio, mes } = partes(f); return `${MESES_CORTOS[mes - 1]} ${String(anio).slice(2)}` }
/** Dentro de una frase, en minúscula. */
const enFrase = (f: string) => corto(f).toLowerCase()
const pct = (v: number) => `${Math.round(v * 100)} %`
const lista = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

function Frase({ children, nota }: { children: ReactNode; nota?: ReactNode }) {
  return (
    <div className="mb-3">
      <p className="text-balance text-xl font-semibold text-slate-900 dark:text-white">{children}</p>
      {nota && <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{nota}</p>}
    </div>
  )
}

/** Qué es la línea discontinua de la gráfica. */
function MesNormal({ children }: { children: ReactNode }) {
  return (
    <p className="mb-1 flex items-center justify-end gap-2 text-[13px] text-slate-500 dark:text-slate-400">
      <span className="w-5 border-t-2 border-dashed border-current" aria-hidden />Mes normal: {children}
    </p>
  )
}

function TablaOculta({ titulo, filas }: { titulo: string; filas: [string, string][] }) {
  return (
    <table className="sr-only">
      <caption>{titulo}</caption>
      <tbody>{filas.map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>)}</tbody>
    </table>
  )
}

export function MetricasEvolucion({ ultimos }: { ultimos: number | null }) {
  const { datos, calc } = useStore()
  const exacto = useEur()
  /** Sin céntimos: aquí importa la tendencia. */
  const eur = (c: Cents) => exacto(c, { dash: false, redondear: true })
  const hoy = mesActual()
  const m = useMemo(() => calcularMetricas(datos, calc, ultimos, hoy), [datos, calc, ultimos, hoy])
  const anios = useMemo(() => metricasPorAnio(datos, calc), [datos, calc])
  const [elegido, setElegido] = useState<string | null>(null)
  const concepto = m.conceptos.find((c) => elegido !== null && normalizar(c.nombre) === normalizar(elegido))?.nombre ?? m.conceptos[0]?.nombre ?? null
  const g = useMemo(() => (concepto === null ? null : metricasConcepto(datos, calc, concepto, ultimos, hoy)), [datos, calc, concepto, ultimos, hoy])
  const primera = usePrimeraVez('metricas-origen')
  const meses = m.meses.map((x) => corto(x.fecha))
  const periodo = m.meses.length === 1 ? 'este mes' : `estos ${m.meses.length} meses`
  if (m.meses.length === 0) return null

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {m.nominaNormal !== null && (
        <Card titulo="Nómina" className="lg:col-span-2">
          <Frase nota={m.nominaAlta.length > 0 ? `Cobraste bastante más en ${lista(m.nominaAlta.map(enFrase))}.` : undefined}>En un mes normal cobras {eur(m.nominaNormal)}</Frase>
          <MesNormal>{eur(m.nominaNormal)}</MesNormal>
          <BarrasMeses nombre="Nómina" datos={m.meses.map((x, i) => ({ mes: meses[i], valor: x.nomina }))} referencia={m.nominaNormal} alto="h-56" />
          <TablaOculta titulo="Nómina mes a mes" filas={m.meses.map((x, i) => [meses[i], eur(x.nomina)])} />
        </Card>
      )}

      {m.origen.length > 0 && (
        <Card titulo="De dónde viene el dinero">
          <Frase>{m.origen.length === 1 ? `Todo lo que entra es ${m.origen[0].nombre}` : `${m.origen[0].nombre}: ${pct(m.origen[0].total / m.totalOrigen)} de lo que entra`}</Frase>
          <ul className="space-y-3">
            {m.origen.map((o) => (
              <li key={o.nombre}>
                <span className="flex items-baseline justify-between gap-3 text-[15px]"><span className="min-w-0">{o.nombre}</span><span className="num shrink-0 font-semibold">{eur(o.total)}</span></span>
                <span className="mt-1 block h-2" aria-hidden><span className={cx('barra-viva block h-full rounded-r-[4px]', primera && 'anim-crecer')} style={{ width: `${Math.max(0.5, (o.total / m.origen[0].total) * 100)}%`, background: 'var(--series-1)' }} /></span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card titulo="Lo que entra y lo que gastas">
        <Frase nota={`En ${periodo}. Lo que inviertes o pasas a la remunerada no cuenta como gasto.`}>Han entrado {eur(m.ingresos)} y has gastado {eur(m.gastos)}</Frase>
        <BarrasEntraGasta datos={m.meses.map((x, i) => ({ mes: meses[i], Entra: x.ingresos, Gastas: x.gastos }))} />
        <TablaOculta titulo="Ingresos y gastos mes a mes" filas={m.meses.map((x, i) => [meses[i], `entran ${eur(x.ingresos)}, gastas ${eur(x.gastos)}`])} />
      </Card>

      {m.guardadoNormal !== null && (
        <Card titulo="Cuánto guardas">
          <Frase nota={m.masJusto && `El mes más justo fue ${enFrase(m.masJusto.fecha)}: ${pct(m.masJusto.guardado!)}.`}>
            {m.guardadoNormal >= 0 ? `En un mes normal no te gastas el ${pct(m.guardadoNormal)} de lo que entra` : 'En un mes normal gastas más de lo que entra'}
          </Frase>
          <MesNormal>{pct(m.guardadoNormal)}</MesNormal>
          <LineaGuardado datos={m.meses.map((x, i) => ({ mes: meses[i], valor: x.guardado }))} referencia={m.guardadoNormal} />
          <TablaOculta titulo="Parte de lo que entra que no gastas" filas={m.meses.map((x, i) => [meses[i], x.guardado === null ? 'sin ingresos' : pct(x.guardado)])} />
        </Card>
      )}

      {g && concepto !== null && (
        <Card titulo="Gasto por concepto">
          <select aria-label="Concepto" value={concepto} onChange={(e) => setElegido(e.target.value)} className="mb-3 h-11 w-full rounded-lg bg-slate-100 px-3 text-[17px] text-slate-900 dark:bg-white/10 dark:text-white">
            {m.conceptos.map((c) => <option key={c.nombre}>{c.nombre}</option>)}
          </select>
          <Frase nota={g.maximo && `El mes más alto fue ${enFrase(g.maximo.fecha)}: ${eur(g.maximo.valor)}.`}>
            {g.normal > 0 ? `En un mes normal gastas ${eur(g.normal)}` : `${eur(g.total)} en ${periodo}`}
          </Frase>
          {g.normal > 0 && <MesNormal>{eur(g.normal)}</MesNormal>}
          <BarrasMeses nombre={concepto} datos={g.valores.map((v, i) => ({ mes: meses[i], valor: v }))} referencia={g.normal || undefined} />
          <TablaOculta titulo={`${concepto} mes a mes`} filas={g.valores.map((v, i) => [meses[i], eur(v)])} />
        </Card>
      )}

      {anios.length > 1 && (
        <Card titulo="Año a año" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="num w-full text-[15px]">
              <thead><tr><td />{anios.map((a) => <th key={a.anio} scope="col" className="py-2 pl-4 text-right text-[13px] font-medium text-slate-500 dark:text-slate-400">{a.anio}</th>)}</tr></thead>
              <tbody>
                {([
                  ['Ingresos', (a) => eur(a.ingresos)],
                  ...(m.nominaNormal !== null ? [['Nómina', (a) => eur(a.nomina)] as Fila] : []),
                  ['Gastos', (a) => eur(a.gastos)],
                  ['No gastado', (a) => (a.guardado === null ? '–' : pct(a.guardado))],
                ] as Fila[]).map(([t, f]) => (
                  <tr key={t} className="border-t border-[var(--grid)]">
                    <th scope="row" className="py-2.5 text-left font-normal">{t}</th>
                    {anios.map((a) => <td key={a.anio} className="whitespace-nowrap py-2.5 pl-4 text-right">{f(a)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}

type Fila = [string, (a: ReturnType<typeof metricasPorAnio>[number]) => string]
