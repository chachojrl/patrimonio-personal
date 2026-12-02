// Cuenta compartida: gastos que un miembro paga de su bolsillo (lo normal es pagar con la cuenta común).
// Cuentan como gasto de la cuenta, pero no bajan su saldo: el dinero no salió de ahí. La cuenta común se
// lo debe a quien pagó hasta que se salda (devolviéndoselo desde la cuenta común o arreglándolo por fuera).
import type { Cents } from './money'
import type { ApunteGasto, Datos, Gasto, Mes } from './tipos'

const suma = (xs: Cents[]) => xs.reduce((a, b) => a + b, 0)

/** ¿Lo pagó alguien de su bolsillo? */
export function esDeSuBolsillo(a: ApunteGasto): a is ApunteGasto & { pagado_por: string } {
  return !!a.pagado_por
}

/**
 * ¿Se le debe a quien lo pagó? No, si el gasto es «Lo paga entero» esa misma persona: ya es suyo.
 * Tampoco si ya se saldó (una devolución cuyo mes se borró vuelve a quedar pendiente).
 */
export function sinSaldar(a: ApunteGasto, gasto: Pick<Gasto, 'reparto'> | undefined): boolean {
  if (!esDeSuBolsillo(a)) return false
  if (gasto?.reparto === `u:${a.pagado_por}`) return false
  if (a.saldado === 'fuera') return false
  if (a.saldado === 'cuenta' && a.devuelto_mes) return false
  return true
}

export interface Adelanto {
  apunte: ApunteGasto & { pagado_por: string }
  gasto: Gasto
  mes: Mes | undefined
}

/** Lo que la cuenta común debe todavía a cada uno, del más antiguo al más nuevo. */
export function adelantosPendientes(d: Datos): Adelanto[] {
  const gastos = new Map(d.expenses.map((g) => [g.id, g]))
  const meses = new Map(d.months.map((m) => [m.id, m]))
  return d.expense_entries
    .filter((a) => sinSaldar(a, gastos.get(a.expense_id)) && gastos.has(a.expense_id))
    .map((a) => {
      const gasto = gastos.get(a.expense_id)!
      return { apunte: a as Adelanto['apunte'], gasto, mes: meses.get(gasto.month_id) }
    })
    .sort((x, y) => x.apunte.creado_en.localeCompare(y.apunte.creado_en))
}

/** Total pendiente por persona (user_id → céntimos). */
export function pendientePorPersona(pendientes: Adelanto[]): Map<string, Cents> {
  const m = new Map<string, Cents>()
  for (const p of pendientes) m.set(p.apunte.pagado_por, (m.get(p.apunte.pagado_por) ?? 0) + p.apunte.importe)
  return m
}

/**
 * Efecto en el saldo de la cuenta común de cada mes:
 * - adelantos: lo pagado de su bolsillo en los gastos de ese mes (no salió de la cuenta);
 * - devoluciones: lo que se devolvió ese mes desde la cuenta común.
 */
export function adelantosPorMes(d: Datos): { adelantos: Map<string, Cents>; devoluciones: Map<string, Cents> } {
  const mesDeGasto = new Map(d.expenses.map((g) => [g.id, g.month_id]))
  const existe = new Set(d.months.map((m) => m.id))
  const adelantos = new Map<string, Cents>()
  const devoluciones = new Map<string, Cents>()
  for (const a of d.expense_entries) {
    if (!esDeSuBolsillo(a)) continue
    const mid = mesDeGasto.get(a.expense_id)
    if (mid) adelantos.set(mid, (adelantos.get(mid) ?? 0) + a.importe)
    if (a.saldado === 'cuenta' && a.devuelto_mes && existe.has(a.devuelto_mes)) {
      devoluciones.set(a.devuelto_mes, (devoluciones.get(a.devuelto_mes) ?? 0) + a.importe)
    }
  }
  return { adelantos, devoluciones }
}

/** Lo que pagó cada uno de su bolsillo en los gastos «Lo paga entero» suyos de un mes (ya puesto, no se le debe). */
export function propiosYaPagados(d: Datos, monthId: string, userId: string): Cents {
  const ids = new Set(d.expenses.filter((g) => g.month_id === monthId && g.reparto === `u:${userId}`).map((g) => g.id))
  return suma(d.expense_entries.filter((a) => ids.has(a.expense_id) && a.pagado_por === userId).map((a) => a.importe))
}

/** Cambios para saldar un adelanto: desde la cuenta común (en ese mes, abierto) o por fuera. */
export function cambiosSaldar(forma: 'cuenta' | 'fuera', mesDevolucion: string | null, hoy: string): Partial<ApunteGasto> {
  if (forma === 'cuenta') {
    if (!mesDevolucion) throw new Error('Para devolverlo desde la cuenta común hace falta un mes abierto.')
    return { saldado: 'cuenta', devuelto_mes: mesDevolucion, saldado_en: hoy }
  }
  return { saldado: 'fuera', devuelto_mes: null, saldado_en: hoy }
}

/** Cambios para volver a dejarlo pendiente. */
export const cambiosPendiente: Partial<ApunteGasto> = { saldado: null, devuelto_mes: null, saldado_en: null }

export interface Parte {
  user_id: string
  parte: Cents
}

/** Reparte un importe en céntimos exactos según unos pesos (el resto, a los de mayor decimal). */
function repartir(importe: Cents, pesos: { user_id: string; peso: number }[]): Parte[] {
  const total = pesos.reduce((a, p) => a + p.peso, 0)
  const exactas = pesos.map((p) => ({ user_id: p.user_id, x: total > 0 ? (importe * p.peso) / total : importe / pesos.length }))
  const partes = exactas.map((e) => ({ user_id: e.user_id, parte: Math.floor(e.x), resto: e.x - Math.floor(e.x) }))
  let falta = importe - partes.reduce((a, p) => a + p.parte, 0)
  for (const p of [...partes].sort((a, b) => b.resto - a.resto)) {
    if (falta <= 0) break
    p.parte++
    falta--
  }
  return partes.map(({ user_id, parte }) => ({ user_id, parte }))
}

/**
 * Cuánto le toca pagar a cada miembro de algo que alguien adelantó:
 * - si el gasto tiene un reparto elegido («A medias» o «Lo paga entero …»), ese;
 * - si no, proporcional a las aportaciones de ese mes cuando las aportaciones automáticas están activadas;
 * - y si no lo están (o ese mes aún no hay aportaciones), a medias.
 */
export function partesAdelanto(d: Datos, a: Adelanto, miembros: string[], proporcional: boolean): Parte[] {
  if (miembros.length === 0) return []
  const importe = a.apunte.importe
  const reparto = a.gasto.reparto
  if (reparto?.startsWith('u:') && miembros.includes(reparto.slice(2))) {
    return miembros.map((u) => ({ user_id: u, parte: u === reparto.slice(2) ? importe : 0 }))
  }
  if (reparto !== 'mitad' && proporcional) {
    const pesos = miembros.map((u) => ({
      user_id: u,
      peso: suma(d.incomes.filter((x) => x.month_id === a.gasto.month_id && x.aportacion_de === u).map((x) => x.importe)),
    }))
    if (pesos.some((p) => p.peso > 0)) return repartir(importe, pesos)
  }
  return repartir(importe, miembros.map((u) => ({ user_id: u, peso: 1 })))
}

/** Lo que cada uno de los demás le debe a quien lo adelantó (si se arregla entre vosotros, por fuera). */
export function quienDebe(a: Adelanto, partes: Parte[]): { de: string; importe: Cents }[] {
  return partes.filter((p) => p.user_id !== a.apunte.pagado_por && p.parte > 0).map((p) => ({ de: p.user_id, importe: p.parte }))
}
