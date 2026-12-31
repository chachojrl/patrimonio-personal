import { useState } from 'react'
import { useStore } from '../data/store'
import { BotonGrande, Fila, FilaCampo, Grupo, claseCampoIos } from './ios'
import { useEur } from '../lib/discreto'
import { formatInput, parseImporte } from '../lib/money'
import { mesLargo } from '../lib/fechas'
import { mesesOrdenados } from '../lib/operaciones'
import { totalInversiones, ultimosValores, type ValorInversiones } from '../lib/extractos/leer'

// El cambio y las otras inversiones se recuerdan en este dispositivo para el mes siguiente
const CLAVE = 'presupuesto-inversiones-importar'
export function recordado(): { cambio: string; otras: string } {
  try {
    return { cambio: '', otras: '', ...(JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as object) }
  } catch {
    return { cambio: '', otras: '' }
  }
}

/** Dólares por euro; null si está vacío o no es creíble. */
export function leerCambio(s: string): number | null {
  const n = /^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : null
  return n !== null && n >= 0.7 && n <= 1.7 ? n : null
}

/** Suma lo que valen tus inversiones según los PDF y lo escribe en el mes que elijas. */
export function ValorInversionesCard({ valores, cambioT, setCambio }: { valores: ValorInversiones[]; cambioT: string; setCambio: (v: string) => void }) {
  const { datos, actualizar, avisar } = useStore()
  const eur = useEur()
  const [otrasT, setOtras] = useState(() => recordado().otras)
  const [elegido, setElegido] = useState<string | null>(null)

  const ultimos = ultimosValores(valores)
  const acciones = ultimos.find((v) => v.tipo === 'acciones')
  const metales = ultimos.find((v) => v.tipo === 'metales')
  const abiertos = mesesOrdenados(datos).filter((m) => m.estado === 'Abierto').reverse()
  const fecha = ultimos.map((v) => v.fecha).sort().slice(-1)[0]
  const mes = abiertos.find((m) => m.id === elegido) ?? abiertos.find((m) => m.fecha.slice(0, 7) === fecha.slice(0, 7)) ?? abiertos[0]

  const hayDolares = !!acciones && acciones.usd > 0
  const cambio = leerCambio(cambioT)
  const otras = otrasT.trim() === '' ? 0 : parseImporte(otrasT)
  const total = otras === null || otras < 0 || (hayDolares && cambio === null) ? null : totalInversiones(valores, cambio, otras)

  function guardar() {
    if (total === null || !mes) return
    const antes = mes.valor_real_inversiones
    actualizar('months', mes.id, { valor_real_inversiones: total })
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ cambio: cambioT, otras: otrasT }))
    } catch {
      /* sin almacenamiento */
    }
    avisar({ texto: `Valor de tus inversiones de ${mesLargo(mes.fecha)}: ${eur(total, { dash: false })}.`, accion: { texto: 'Deshacer', fn: () => actualizar('months', mes.id, { valor_real_inversiones: antes }) } })
  }

  const falta = !acciones ? 'Falta el PDF de acciones: si tienes, añádelo antes de guardar.' : !metales ? 'Falta el PDF de metales (oro): si tienes, añádelo antes de guardar.' : null
  return (
    <>
      <Grupo
        titulo="Valor de tus inversiones"
        pie={<>{falta && <span className="block text-amber-700 dark:text-amber-400">{falta}</span>}{hayDolares && 'El cambio es cuántos dólares vale un euro (por ejemplo, 1,17): míralo en Revolut. '}En «Otras» pon lo que tengas en otros bancos.</>}
      >
        {acciones && acciones.eur > 0 && <Fila titulo="Acciones en euros" valor={eur(acciones.eur, { dash: false })} />}
        {hayDolares && <Fila titulo="Acciones en dólares" valor={eur(acciones.usd, { dash: false }).replace('€', 'US$')} />}
        {hayDolares && (
          <FilaCampo etiqueta="Dólares por euro">
            <input className={claseCampoIos} aria-label="Dólares por euro" inputMode="decimal" placeholder="1,17" value={cambioT} onChange={(e) => setCambio(e.target.value)} />
          </FilaCampo>
        )}
        {metales && <Fila titulo="Metales" valor={eur(metales.eur, { dash: false })} />}
        <FilaCampo etiqueta="Otras inversiones">
          <input className={claseCampoIos} aria-label="Otras inversiones" inputMode="decimal" placeholder={formatInput(0)} value={otrasT} onChange={(e) => setOtras(e.target.value)} />
        </FilaCampo>
        {mes && (
          <FilaCampo etiqueta="Mes">
            <select className={claseCampoIos} aria-label="Mes del valor" value={mes.id} onChange={(e) => setElegido(e.target.value)}>
              {abiertos.map((m) => <option key={m.id} value={m.id}>{mesLargo(m.fecha)}</option>)}
            </select>
          </FilaCampo>
        )}
        {mes && <Fila titulo="Ahora tienes puesto" valor={mes.valor_real_inversiones === null ? 'Sin poner' : eur(mes.valor_real_inversiones, { dash: false })} />}
      </Grupo>
      <BotonGrande onClick={guardar} disabled={total === null || !mes}>
        {!mes ? 'No hay ningún mes abierto' : total !== null ? `Guardar ${eur(total, { dash: false })}` : hayDolares && cambio === null ? 'Pon el cambio del dólar' : 'Revisa «Otras inversiones»'}
      </BotonGrande>
    </>
  )
}
