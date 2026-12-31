import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../data/store'
import { BadgeEstado, Card, CeldaImporte, Dinero, Info, Kpi, cx } from '../components/ui'
import { LineaDineroTotal } from '../components/Graficos'
import { InversionesKpi } from '../components/InversionesKpi'
import { MetricasEvolucion } from '../components/MetricasEvolucion'
import { Segmentos } from '../components/movimiento'
import { ColchonCard } from '../components/ColchonCard'
import { MESES_CORTOS, formatFecha, partes } from '../lib/fechas'
import { formatTae } from '../lib/money'

const TOOLTIP_INTERESES =
  'Intereses netos que se sumaron ese mes a la cuenta remunerada (si el banco paga el día 1, son los del mes anterior): estimados con la TAE de Ajustes, o los que pagó el banco si los escribiste en el mes.'
const TOOLTIP_VALOR =
  'Escribe el valor total de la cartera ese mes, no la ganancia. En blanco se conserva la última valoración más aportaciones posteriores.'

export function MetricasPage() {
  const { calc, actualizar } = useStore()
  const k = calc.kpis
  const [periodo, setPeriodo] = useState<'12' | 'todo'>('12')
  const lineas = calc.meses.map((m) => {
    const { anio, mes } = partes(m.mes.fecha)
    return { mes: `${MESES_CORTOS[mes - 1]} ${String(anio).slice(2)}`, valor: m.dineroTotal }
  })

  const cols: { t: string; info?: string }[] = [
    { t: 'Fecha' }, { t: 'Hoja' }, { t: 'Estado' }, { t: 'Ingresos' }, { t: 'Gastos' }, { t: 'Ahorro' }, { t: 'Saldo disponible' },
    { t: 'Neto del mes' }, { t: 'Inversiones (mes)' }, { t: 'Cuenta remunerada (mes)' }, { t: 'Intereses cuenta rem.', info: TOOLTIP_INTERESES }, { t: 'Inversión desde cuenta rem. (mes)' },
    { t: 'Inversiones acum.' }, { t: 'Cuenta rem. acum.' }, { t: 'Ahorro acumulado' }, { t: 'Dinero total' },
    { t: 'Valor real inversiones', info: TOOLTIP_VALOR }, { t: 'Estado del mes' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-slate-900 dark:text-white">Métricas</h1>
        {calc.meses.length > 12 && (
          <Segmentos etiqueta="Periodo" opciones={['12', 'todo'] as const} valor={periodo} onCambio={setPeriodo} texto={(p) => (p === '12' ? '12 meses' : 'Todo')} fondo="bg-[#dfe4eb] dark:bg-[#1c1c1e]" />
        )}
      </div>

      <MetricasEvolucion ultimos={periodo === '12' ? 12 : null} />

      <h2 className="pt-2 text-xl font-semibold text-slate-900 dark:text-white">Tu patrimonio</h2>

      {lineas.length > 1 && (
        <Card titulo="Dinero total por mes">
          <LineaDineroTotal datos={lineas} />
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card titulo="General">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 xl:grid-cols-2">
            <Kpi titulo="Dinero total actual" valor={k.dineroTotalActual} grande />
            <Kpi titulo="Saldo inicial total" valor={k.saldoInicialTotal} />
            <Kpi titulo="Último mes registrado" valor={k.ultimoMes ?? '–'} />
            <ColchonCard compacta />
          </div>
        </Card>
        <Card titulo="Inversiones">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 xl:grid-cols-2">
            <InversionesKpi grande />
            <Kpi titulo="Total invertido (aportado)" valor={k.totalInvertido} />
            <Kpi titulo="Ganancia / pérdida" valor={k.gananciaInversiones} verde />
          </div>
        </Card>
        <Card titulo="Cuenta remunerada">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 xl:grid-cols-2">
            <Kpi titulo="Total en cuenta remunerada" valor={k.totalCuentaRem} grande />
            <Kpi titulo="Cuenta remunerada inicial" valor={k.cuentaRemInicial} />
            {k.interesesTotales !== 0 && <Kpi titulo="Intereses generados" valor={k.interesesTotales} verde />}
          </div>
        </Card>
      </div>

      <h2 className="pt-2 text-xl font-semibold text-slate-900 dark:text-white">Mes a mes</h2>
      <Card className="p-0 sm:p-0">
        <div className="max-h-[70vh] overflow-auto rounded-xl">
          <table className="w-full min-w-[110rem] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {cols.map((c, i) => (
                  <th
                    key={c.t}
                    className={cx(
                      'sticky top-0 z-10 border-b border-slate-200 bg-white px-3 py-2.5 text-left text-[13px] font-medium text-slate-500 dark:border-white/15 dark:bg-[#1c1c1e] dark:text-slate-400',
                      i === 0 && 'left-0 z-20',
                      i >= 3 && i <= 16 && 'text-right',
                    )}
                  >
                    {c.t}
                    {c.info && <Info texto={c.info} />}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calc.historial.map((h) => {
                const c = h.calc
                const td = 'border-b border-slate-100 px-3 py-2 dark:border-white/10'
                return (
                  <tr key={h.fecha} className="hover:bg-slate-50 dark:hover:bg-white/5">
                    <td className={cx(td, 'num sticky left-0 bg-white dark:bg-[#1c1c1e]')}>{formatFecha(h.fecha)}</td>
                    <td className={td}>
                      {c ?  <Link className="text-marino hover:underline dark:text-sky-300" to={`/mes/${h.fecha.slice(0, 7)}`}>{h.nombre}</Link> : <span className="text-slate-400">{h.nombre}</span>}
                    </td>
                    <td className={cx(td, !c && 'text-slate-400')}>{c ? 'Registrado' : 'Sin hoja'}</td>
                    {c ? (
                      <>
                        <td className={cx(td, 'text-right')}><Dinero c={c.ingresosTotales} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.gastosTotales} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.ahorroTotal} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.saldoDisponible} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.neto} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.invMes} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.ctaRemMes} /></td>
                        <td className={cx(td, 'text-right', !c.interesesReales && c.interesesCtaRem !== 0 && 'text-slate-500 dark:text-slate-400')} title={c.interesesReales ? 'Lo que pagó el banco' : c.interesesCtaRem ? `Estimado con ${formatTae(c.tae)} TAE` : undefined}>
                          <Dinero c={c.interesesCtaRem} />
                        </td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.invDesdeCtaRem} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.inversionesAcum} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.cuentaRemAcum} /></td>
                        <td className={cx(td, 'text-right')}><Dinero c={c.ahorroAcumulado} /></td>
                        <td className={cx(td, 'text-right font-semibold')}><Dinero c={c.dineroTotal} /></td>
                        <td className={cx(td, 'w-40')}>
                          <CeldaImporte
                            ariaLabel={`Valor real inversiones ${h.nombre}`}
                            valor={c.mes.valor_real_inversiones}
                            permitirVacio
                            placeholder="—"
                            onCambio={(v) => actualizar('months', c.mes.id, { valor_real_inversiones: v })}
                          />
                        </td>
                        <td className={td}><BadgeEstado estado={c.mes.estado} /></td>
                      </>
                    ) : (
                      <td className={td} colSpan={15} />
                    )}
                  </tr>
                )
              })}
              {calc.historial.length === 0 && (
                <tr><td className="px-3 py-6 text-slate-500" colSpan={cols.length}>Aún no hay meses.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

    </div>
  )
}
