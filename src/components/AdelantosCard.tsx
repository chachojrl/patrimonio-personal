import { useStore } from '../data/store'
import { nombreMiembro, useCuentas } from '../data/cuentas'
import { adelantosPendientes, cambiosPendiente, cambiosSaldar, partesAdelanto, pendientePorPersona, quienDebe, type Adelanto } from '../lib/adelantos'
import { mesesOrdenados } from '../lib/operaciones'
import { hoyISO, nombreMes } from '../lib/fechas'
import { useEur } from '../lib/discreto'
import { Boton, Card, Dinero, Info } from './ui'

/**
 * Cuenta compartida: lo que alguien pagó de su bolsillo y aún no se le ha devuelto.
 * Lo normal es pagar con la cuenta común; esto es para las excepciones (una mesa, un regalo…).
 */
export function AdelantosCard() {
  const { datos, actualizar, avisar } = useStore()
  const { activa, userId } = useCuentas()
  const eur = useEur()
  if (activa?.tipo !== 'compartida') return null
  const miembros = activa.miembros.filter((m) => m.user_id)
  if (miembros.length < 2) return null
  const pendientes = adelantosPendientes(datos)
  if (pendientes.length === 0) return null

  const ids = miembros.map((m) => m.user_id!)
  const proporcional = activa.aportacion_activa && activa.pct_aportacion !== null
  const nombre = (uid: string) => {
    const m = miembros.find((x) => x.user_id === uid)
    return !m ? 'alguien' : m.user_id === userId ? 'ti' : nombreMiembro(m)
  }
  const sujeto = (uid: string) => (uid === userId ? 'Tú' : nombre(uid))
  const mesAbierto = mesesOrdenados(datos).filter((m) => m.estado === 'Abierto').at(-1)
  const totales = [...pendientePorPersona(pendientes)]

  function saldar(a: Adelanto, forma: 'cuenta' | 'fuera', texto: string) {
    actualizar('expense_entries', a.apunte.id, cambiosSaldar(forma, mesAbierto?.id ?? null, hoyISO()))
    avisar({ texto, tipo: 'ok', accion: { texto: 'Deshacer', fn: () => actualizar('expense_entries', a.apunte.id, cambiosPendiente) } })
  }

  return (
    <Card
      titulo={
        <>
          Pagado de su bolsillo{' '}
          <Info texto="Gastos de la casa que alguien pagó con su dinero en vez de con la cuenta común. Cuentan como gasto, pero no bajan el saldo de la cuenta hasta que se devuelven." />
        </>
      }
    >
      <p className="text-[15px]">
        {totales.map(([uid, importe], i) => (
          <span key={uid}>
            {i > 0 && ' · '}A {nombre(uid)} {uid === userId ? 'se te deben' : 'se le deben'} <strong><Dinero c={importe} dash={false} /></strong>
          </span>
        ))}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        {proporcional
          ? 'Cada uno paga su parte en proporción a lo que aporta ese mes (las aportaciones automáticas están activadas).'
          : 'Cada uno paga la mitad (las aportaciones automáticas no están activadas).'}{' '}
        Si el gasto tiene un reparto elegido («A medias» o «Lo paga entero…»), se usa ese.
      </p>
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/10">
        {pendientes.map((a) => {
          const debe = quienDebe(a, partesAdelanto(datos, a, ids, proporcional))
          const quien = a.apunte.pagado_por
          return (
            <li key={a.apunte.id} className="py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0">
                  <span className="font-medium">{a.apunte.nota || a.gasto.concepto}</span>
                  <span className="block text-xs text-slate-500">
                    {a.apunte.nota ? `${a.gasto.concepto} · ` : ''}{a.mes ? nombreMes(a.mes.fecha) : ''} · {quien === userId ? 'lo pagaste tú' : `lo pagó ${nombre(quien)}`}
                  </span>
                </span>
                <Dinero c={a.apunte.importe} dash={false} className="font-semibold" />
              </div>
              {debe.length > 0 && (
                <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">
                  {debe.map((x, i) => (
                    <span key={x.de}>{i > 0 && ' · '}Le toca a {nombre(x.de)}: <Dinero c={x.importe} dash={false} /></span>
                  ))}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <Boton
                  className="text-xs"
                  disabled={!mesAbierto}
                  title={mesAbierto ? undefined : 'No hay ningún mes abierto en esta cuenta'}
                  onClick={() => saldar(a, 'cuenta', `Devueltos ${eur(a.apunte.importe)} a ${nombre(quien)} desde la cuenta común${mesAbierto ? ` (${nombreMes(mesAbierto.fecha)})` : ''}.`)}
                >
                  Devolver desde la cuenta común
                </Boton>
                {debe.length > 0 && (
                  <Boton
                    className="text-xs"
                    onClick={() => saldar(a, 'fuera', `Apuntado: ${debe.map((x) => `${sujeto(x.de)} ${x.de === userId ? 'pagaste' : 'pagó'} ${eur(x.importe)}`).join(', ')} a ${nombre(quien)}.`)}
                  >
                    {debe.length === 1 ? `${sujeto(debe[0].de)} ya ${debe[0].de === userId ? 'le has pagado' : 'le ha pagado'} su parte` : 'Ya le han pagado su parte'}
                  </Boton>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {mesAbierto && (
        <p className="mt-1 text-xs text-slate-500">
          «Devolver desde la cuenta común» le paga todo desde la cuenta: baja el saldo de {nombreMes(mesAbierto.fecha)} sin contar otra vez como gasto.
        </p>
      )}
    </Card>
  )
}
