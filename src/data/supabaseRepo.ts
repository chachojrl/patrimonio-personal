import type { SupabaseClient } from '@supabase/supabase-js'
import { NoAutorizadoError, type Repo } from './repo'
import type { Ahorro, ApunteGasto, ArticuloCompra, Config, Cuenta, Datos, Deuda, Gasto, GastoViaje, Hucha, Ingreso, Mes, MovimientoHucha, MovimientoInversion, Tabla, Viaje } from '../lib/tipos'
import { CONFIG_INICIAL } from '../lib/tipos'
import type { Cambio } from '../lib/actividad'
import { centsToDecimal, toCents, toCentsOrNull } from '../lib/money'

// Campos que son importes (céntimos en la app, NUMERIC(12,2) en la BD)
const CAMPOS_DINERO = new Set([
  'importe', 'presupuesto', 'saldo_real_cuenta', 'valor_real_inversiones', 'intereses_cuenta_rem', 'saldo_real_remunerada', 'objetivo', 'aportacion_mensual', 'importe_origen', 'retencion',
  'ajuste_cuenta_gastos_inicial', 'inversiones_iniciales', 'aportado_inicial_inversiones', 'cuenta_remunerada_inicial', 'inversion_mensual',
])
// Columnas que la app escribe en cada tabla (lo demás no se envía).
// aportacion_de / aportacion_cuenta no están: las gestiona el servidor.
const COLUMNAS: Record<Tabla, string[]> = {
  months: ['id', 'fecha', 'titulo', 'estado', 'ultimo_cambio', 'saldo_real_cuenta', 'valor_real_inversiones', 'intereses_cuenta_rem', 'saldo_real_remunerada'],
  incomes: ['id', 'month_id', 'concepto', 'importe', 'orden'],
  expenses: ['id', 'month_id', 'concepto', 'fecha_vencimiento', 'importe', 'orden', 'fijo', 'presupuesto', 'reparto'],
  expense_entries: ['id', 'expense_id', 'importe', 'creado_en', 'nota', 'pagado_por', 'saldado', 'devuelto_mes', 'saldado_en'],
  savings: ['id', 'month_id', 'fecha', 'importe', 'tipo', 'origen'],
  debts: ['id', 'persona', 'concepto', 'importe', 'fecha', 'devuelto_en'],
  lista_compra: ['id', 'texto', 'hecho', 'orden', 'creado_en'],
  viajes: ['id', 'nombre', 'moneda', 'cambio', 'presupuesto', 'fecha_inicio', 'fecha_fin', 'cerrado'],
  viaje_gastos: ['id', 'viaje_id', 'fecha', 'concepto', 'categoria', 'importe', 'moneda', 'cambio'],
  huchas: ['id', 'nombre', 'emoji', 'objetivo', 'fecha_objetivo', 'aportacion_mensual', 'cuenta', 'orden', 'conseguida_en'],
  hucha_movimientos: ['id', 'hucha_id', 'fecha', 'importe', 'nota', 'mes'],
  inversion_movimientos: ['id', 'fecha', 'clave', 'nombre', 'sitio', 'tipo', 'cantidad', 'importe', 'importe_origen', 'moneda', 'retencion', 'estimado', 'referencia'],
}

function aBD(tabla: Tabla | 'config', obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (tabla !== 'config' && !COLUMNAS[tabla].includes(k)) continue
    if (tabla === 'months' && k === 'ultimo_cambio') continue // lo gestionan los triggers
    out[k] = CAMPOS_DINERO.has(k) && typeof v === 'number' ? centsToDecimal(v) : v
  }
  return out
}

type Fila = Record<string, unknown>

/** Ajustes que añadieron migraciones posteriores a la 0009 (pueden faltar en la BD). */
const CONFIG_NUEVOS = ['clasificacion', 'tae_cuenta_rem', 'retencion_intereses', 'pago_intereses', 'rentabilidad_inversiones', 'inflacion', 'pct_retirada', 'fire_excluidos', 'no_suscripciones', 'crecimiento_ahorro', 'comision_inversiones', 'impuestos_futuro', 'volatilidad', 'anio_nacimiento', 'eventos_futuro', 'inversion_mensual', 'valores_inversion']
function sinCamposNuevos<T extends object>(patch: T, campos: string[]): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([k]) => !campos.includes(k))) as Partial<T>
}
type Error_ = { message: string; code?: string } | null

/** ¿El error es "esa tabla / función no existe todavía" (migración sin ejecutar)? */
export function faltaEnBD(error: Error_): boolean {
  return !!error && ['42P01', 'PGRST205', 'PGRST202', 'PGRST204', '42883', '42703'].includes(error.code ?? '')
}

function lanzar(error: Error_) {
  if (!error) return
  if (error.code === '42501') throw new NoAutorizadoError()
  if (error.code === 'PGRST204' || error.code === '42703' || error.code === 'PGRST205' || error.code === '42P01') {
    throw new Error('Falta actualizar la base de datos: ejecuta en Supabase las migraciones nuevas de supabase/migrations (ver README).')
  }
  throw new Error(error.message)
}

/**
 * Cuentas del usuario (la personal primero). Devuelve null si la base de datos aún no
 * tiene cuentas (migración 0005 sin ejecutar): la app funciona entonces como antes.
 */
export async function cargarCuentas(sb: SupabaseClient): Promise<Cuenta[] | null> {
  const { data, error } = await sb.rpc('mis_cuentas')
  if (faltaEnBD(error)) return null
  lanzar(error)
  return (data as Fila[]).map((c) => ({
    id: c.id as string,
    nombre: c.nombre as string,
    tipo: c.tipo as Cuenta['tipo'],
    aportacion_activa: Boolean(c.aportacion_activa),
    pct_aportacion: c.pct_aportacion === null || c.pct_aportacion === undefined ? null : Number(c.pct_aportacion),
    miembros: ((c.miembros as Fila[]) ?? []).map((m) => ({
      id: m.id as string, user_id: (m.user_id as string) ?? null, email: m.email as string, nombre: (m.nombre as string) ?? '',
    })),
  }))
}

export async function crearCuentaCompartida(
  sb: SupabaseClient,
  p: { nombre: string; miNombre: string; emailPareja: string; nombrePareja: string },
): Promise<string> {
  const { data, error } = await sb.rpc('crear_cuenta_compartida', {
    p_nombre: p.nombre, p_mi_nombre: p.miNombre, p_email_pareja: p.emailPareja, p_nombre_pareja: p.nombrePareja,
  })
  lanzar(error)
  return data as string
}

export async function actualizarCuenta(sb: SupabaseClient, id: string, patch: Partial<Pick<Cuenta, 'nombre' | 'aportacion_activa' | 'pct_aportacion'>>) {
  const { error } = await sb.from('cuentas').update(patch).eq('id', id)
  lanzar(error)
}

/** Borra una cuenta compartida. El servidor exige el nombre exacto como confirmación. */
export async function borrarCuentaCompartida(sb: SupabaseClient, id: string, confirmacion: string) {
  const { error } = await sb.rpc('borrar_cuenta_compartida', { p_cuenta: id, p_confirmacion: confirmacion })
  if (faltaEnBD(error)) throw new Error('Falta actualizar la base de datos: ejecuta supabase/migrations/0006_borrar_cuenta_compartida.sql en Supabase.')
  lanzar(error)
}

export async function actualizarMiembro(sb: SupabaseClient, id: string, nombre: string) {
  const { error } = await sb.from('cuenta_miembros').update({ nombre }).eq('id', id)
  lanzar(error)
}

// ---------- Filas de la BD → tipos de la app (al cargar y al recibir cambios en tiempo real) ----------
// Los importes llegan como NUMERIC: cadena "123.45" (o número): se pasan a céntimos.

function mapGasto(x: Fila): Gasto {
  return {
    id: x.id as string, month_id: x.month_id as string, concepto: x.concepto as string,
    fecha_vencimiento: (x.fecha_vencimiento as string) ?? null, importe: toCents(x.importe as string), orden: Number(x.orden),
    fijo: (x.fijo as boolean) ?? false, presupuesto: toCentsOrNull(x.presupuesto as string),
    aportacion_cuenta: (x.aportacion_cuenta as string) ?? null,
    reparto: (x.reparto as string) ?? null,
  }
}

export function mapConfig(cfg: Fila): Config {
  return {
    mes_inicio: String(cfg.mes_inicio),
    ajuste_cuenta_gastos_inicial: toCents(cfg.ajuste_cuenta_gastos_inicial as string),
    inversiones_iniciales: toCents(cfg.inversiones_iniciales as string),
    aportado_inicial_inversiones: toCents(cfg.aportado_inicial_inversiones as string),
    cuenta_remunerada_inicial: toCents(cfg.cuenta_remunerada_inicial as string),
    plantilla_ingresos: (cfg.plantilla_ingresos as string[]) ?? CONFIG_INICIAL.plantilla_ingresos,
    plantilla_gastos: (cfg.plantilla_gastos as string[]) ?? CONFIG_INICIAL.plantilla_gastos,
    clasificacion: (cfg.clasificacion as Config['clasificacion']) ?? {},
    tae_cuenta_rem: Array.isArray(cfg.tae_cuenta_rem)
      ? (cfg.tae_cuenta_rem as { desde: string; tae: number | string }[]).map((t) => ({ desde: String(t.desde), tae: Number(t.tae) }))
      : [],
    retencion_intereses: cfg.retencion_intereses == null ? 19 : Number(cfg.retencion_intereses),
    pago_intereses: cfg.pago_intereses === 'mismo-mes' ? 'mismo-mes' : 'mes-siguiente',
    rentabilidad_inversiones: cfg.rentabilidad_inversiones == null ? 5 : Number(cfg.rentabilidad_inversiones),
    inflacion: cfg.inflacion == null ? 2 : Number(cfg.inflacion),
    pct_retirada: cfg.pct_retirada == null ? 4 : Number(cfg.pct_retirada),
    fire_excluidos: Array.isArray(cfg.fire_excluidos) ? (cfg.fire_excluidos as string[]) : [],
    no_suscripciones: Array.isArray(cfg.no_suscripciones) ? (cfg.no_suscripciones as string[]) : [],
    crecimiento_ahorro: cfg.crecimiento_ahorro == null ? 2 : Number(cfg.crecimiento_ahorro),
    comision_inversiones: cfg.comision_inversiones == null ? 0.2 : Number(cfg.comision_inversiones),
    impuestos_futuro: cfg.impuestos_futuro == null ? true : Boolean(cfg.impuestos_futuro),
    volatilidad: cfg.volatilidad == null ? 15 : Number(cfg.volatilidad),
    anio_nacimiento: cfg.anio_nacimiento == null ? null : Number(cfg.anio_nacimiento),
    eventos_futuro: Array.isArray(cfg.eventos_futuro) ? (cfg.eventos_futuro as Config['eventos_futuro']) : [],
    inversion_mensual: toCentsOrNull(cfg.inversion_mensual as string),
    valores_inversion: Array.isArray(cfg.valores_inversion) ? (cfg.valores_inversion as Config['valores_inversion']) : [],
  }
}

export const MAPEOS: { [T in Tabla]: (x: Fila) => Datos[T][number] } = {
  months: (m): Mes => ({
    id: m.id as string,
    fecha: m.fecha as string,
    titulo: m.titulo as string,
    estado: m.estado as Mes['estado'],
    ultimo_cambio: (m.ultimo_cambio as string) ?? null,
    saldo_real_cuenta: toCentsOrNull(m.saldo_real_cuenta as string),
    valor_real_inversiones: toCentsOrNull(m.valor_real_inversiones as string),
    intereses_cuenta_rem: toCentsOrNull(m.intereses_cuenta_rem as string),
    saldo_real_remunerada: toCentsOrNull(m.saldo_real_remunerada as string),
  }),
  incomes: (x): Ingreso => ({
    id: x.id as string, month_id: x.month_id as string, concepto: x.concepto as string, importe: toCents(x.importe as string), orden: Number(x.orden),
    aportacion_de: (x.aportacion_de as string) ?? null,
  }),
  expenses: mapGasto,
  expense_entries: (x): ApunteGasto => ({
    id: x.id as string, expense_id: x.expense_id as string, importe: toCents(x.importe as string), creado_en: x.creado_en as string, nota: (x.nota as string) ?? null,
    pagado_por: (x.pagado_por as string) ?? null, saldado: (x.saldado as ApunteGasto['saldado']) ?? null,
    devuelto_mes: (x.devuelto_mes as string) ?? null, saldado_en: (x.saldado_en as string) ?? null,
  }),
  savings: (x): Ahorro => ({
    id: x.id as string, month_id: x.month_id as string, fecha: (x.fecha as string) ?? null, importe: toCents(x.importe as string),
    tipo: x.tipo as Ahorro['tipo'], origen: x.origen as Ahorro['origen'],
  }),
  debts: (x): Deuda => ({
    id: x.id as string, persona: (x.persona as string) ?? '', concepto: (x.concepto as string) ?? '',
    importe: toCents(x.importe as string), fecha: x.fecha as string, devuelto_en: (x.devuelto_en as string) ?? null,
  }),
  lista_compra: (x): ArticuloCompra => ({
    id: x.id as string, texto: (x.texto as string) ?? '', hecho: x.hecho === true || x.hecho === 'true', orden: Number(x.orden ?? 0), creado_en: x.creado_en as string,
  }),
  viajes: (x): Viaje => ({
    id: x.id as string, nombre: (x.nombre as string) ?? '', moneda: (x.moneda as string) ?? 'EUR', cambio: Number(x.cambio ?? 1),
    presupuesto: toCentsOrNull(x.presupuesto as string), fecha_inicio: (x.fecha_inicio as string) ?? null, fecha_fin: (x.fecha_fin as string) ?? null,
    cerrado: x.cerrado === true || x.cerrado === 'true',
  }),
  viaje_gastos: (x): GastoViaje => ({
    id: x.id as string, viaje_id: x.viaje_id as string, fecha: x.fecha as string, concepto: (x.concepto as string) ?? '',
    categoria: (x.categoria as GastoViaje['categoria']) ?? 'otros', importe: toCents(x.importe as string), moneda: (x.moneda as string) ?? 'EUR', cambio: Number(x.cambio ?? 1),
  }),
  huchas: (x): Hucha => ({
    id: x.id as string, nombre: (x.nombre as string) ?? '', emoji: (x.emoji as string) ?? 'hucha', objetivo: toCents(x.objetivo as string),
    fecha_objetivo: (x.fecha_objetivo as string) ?? null, aportacion_mensual: toCentsOrNull(x.aportacion_mensual as string),
    cuenta: (x.cuenta as Hucha['cuenta']) ?? null, orden: Number(x.orden ?? 0), conseguida_en: (x.conseguida_en as string) ?? null,
  }),
  hucha_movimientos: (x): MovimientoHucha => ({
    id: x.id as string, hucha_id: x.hucha_id as string, fecha: x.fecha as string, importe: toCents(x.importe as string),
    nota: (x.nota as string) ?? null, mes: (x.mes as string) ?? null,
  }),
  inversion_movimientos: (x): MovimientoInversion => ({
    id: x.id as string, fecha: x.fecha as string, clave: x.clave as string, nombre: (x.nombre as string) ?? '', sitio: (x.sitio as string) ?? '',
    tipo: x.tipo as MovimientoInversion['tipo'], cantidad: x.cantidad === null || x.cantidad === undefined ? null : Number(x.cantidad),
    importe: toCents(x.importe as string), importe_origen: toCentsOrNull(x.importe_origen as string), moneda: (x.moneda as string) ?? 'EUR',
    retencion: toCentsOrNull(x.retencion as string), estimado: Boolean(x.estimado), referencia: (x.referencia as string) ?? null,
  }),
}

/**
 * Repositorio de una cuenta. Con cuentaId = null (base de datos sin cuentas) se comporta
 * como las versiones anteriores: todo lo que el usuario puede ver.
 */
export function crearSupabaseRepo(sb: SupabaseClient, cuentaId: string | null): Repo {
  // Filtra por la cuenta (si la hay). Tipado laxo: los builders de Supabase son genéricos muy profundos.
  const enCuenta = <T,>(q: T): T => (cuentaId ? (q as unknown as { eq(c: string, v: string): T }).eq('cuenta_id', cuentaId) : q)
  const conCuenta = (f: Fila): Fila => (cuentaId ? { ...f, cuenta_id: cuentaId } : f)

  async function leerTodo(tabla: string, orden: string): Promise<Fila[]> {
    const res: Fila[] = []
    const PAG = 1000
    for (let desde = 0; ; desde += PAG) {
      const { data, error } = await enCuenta(sb.from(tabla).select('*')).order(orden).order('id').range(desde, desde + PAG - 1)
      if (error) throw error
      res.push(...(data as Fila[]))
      if (!data || data.length < PAG) return res
    }
  }

  /** Tablas de migraciones posteriores: si aún no existen, [] para que la app siga funcionando. */
  const faltan = new Set<string>()
  async function leerOpcional(tabla: string, orden: string, migracion: string): Promise<Fila[]> {
    try {
      const filas = await leerTodo(tabla, orden)
      faltan.delete(tabla)
      return filas
    } catch (e) {
      if (faltaEnBD(e as Error_)) {
        faltan.add(tabla)
        console.warn(`Falta la tabla "${tabla}": ejecuta supabase/migrations/${migracion}`)
        return []
      }
      throw e
    }
  }

  async function asegurarConfig(): Promise<Fila> {
    const { data, error } = await enCuenta(sb.from('config').select('*')).maybeSingle()
    lanzar(error)
    if (data) return data
    const ins = await sb.from('config').insert(conCuenta({})).select('*').single()
    lanzar(ins.error)
    return ins.data as Fila
  }

  return {
    modo: 'supabase',
    faltan,
    async cargar() {
      const cfg = await asegurarConfig()
      const [months, incomes, expenses, entries, savings, debts, compra, viajes, viajeGastos, huchas, huchaMovs, inversiones] = await Promise.all([
        leerTodo('months', 'fecha'),
        leerTodo('incomes', 'orden'),
        leerTodo('expenses', 'orden'),
        leerTodo('expense_entries', 'creado_en'),
        leerTodo('savings', 'fecha'),
        leerOpcional('debts', 'fecha', '0004_deudas.sql'),
        leerOpcional('lista_compra', 'orden', '0009_historial_compra_viajes.sql'),
        leerOpcional('viajes', 'created_at', '0009_historial_compra_viajes.sql'),
        leerOpcional('viaje_gastos', 'fecha', '0009_historial_compra_viajes.sql'),
        leerOpcional('huchas', 'orden', '0014_huchas.sql'),
        leerOpcional('hucha_movimientos', 'fecha', '0014_huchas.sql'),
        leerOpcional('inversion_movimientos', 'fecha', '0022_inversiones.sql'),
      ])
      return {
        config: mapConfig(cfg),
        months: months.map(MAPEOS.months),
        incomes: incomes.map(MAPEOS.incomes),
        expenses: expenses.map(MAPEOS.expenses),
        expense_entries: entries.map(MAPEOS.expense_entries),
        savings: savings.map(MAPEOS.savings),
        debts: debts.map(MAPEOS.debts),
        lista_compra: compra.map(MAPEOS.lista_compra),
        viajes: viajes.map(MAPEOS.viajes),
        viaje_gastos: viajeGastos.map(MAPEOS.viaje_gastos),
        huchas: huchas.map(MAPEOS.huchas),
        hucha_movimientos: huchaMovs.map(MAPEOS.hucha_movimientos),
        inversion_movimientos: inversiones.map(MAPEOS.inversion_movimientos),
      }
    },
    async insertar(tabla, filas) {
      if (filas.length === 0) return
      // months y debts llevan la cuenta; el resto la hereda de su mes en el servidor
      const conC = tabla === 'months' || tabla === 'debts' || tabla === 'lista_compra' || tabla === 'viajes' || tabla === 'huchas' || tabla === 'inversion_movimientos'
      const preparar = (f: object) => {
        const fila = aBD(tabla, f as Fila)
        // Columnas de migraciones nuevas: vacías no se envían (así funciona aunque falte la migración)
        if (tabla === 'months' && fila.intereses_cuenta_rem == null) delete fila.intereses_cuenta_rem
        if (tabla === 'months' && fila.saldo_real_remunerada == null) delete fila.saldo_real_remunerada
        return conC ? conCuenta(fila) : fila
      }
      const { error } = await sb.from(tabla).insert(filas.map(preparar))
      lanzar(error)
    },
    async actualizar(tabla, id, patch) {
      const p = aBD(tabla, patch)
      if (Object.keys(p).length === 0) return
      const { error } = await sb.from(tabla).update(p).eq('id', id)
      lanzar(error)
    },
    async actualizarConfig(patch) {
      if (cuentaId) {
        let { error } = await sb.from('config').update(aBD('config', patch as Fila)).eq('cuenta_id', cuentaId)
        // Sin las migraciones nuevas faltan columnas: se guarda el resto (p. ej. al restaurar una copia)
        const resto = sinCamposNuevos(patch, CONFIG_NUEVOS)
        if (error && faltaEnBD(error) && Object.keys(resto).length > 0 && Object.keys(resto).length < Object.keys(patch).length) {
          ;({ error } = await sb.from('config').update(aBD('config', resto as Fila)).eq('cuenta_id', cuentaId))
        }
        lanzar(error)
        return
      }
      const { data: u } = await sb.auth.getUser()
      const { error } = await sb.from('config').update(aBD('config', patch as Fila)).eq('user_id', u.user?.id ?? '')
      lanzar(error)
    },
    async borrar(tabla, ids) {
      if (ids.length === 0) return
      const { error } = await sb.from(tabla).delete().in('id', ids)
      lanzar(error)
    },
    async crearMes(plan) {
      const args = {
        p_mes: { id: plan.mes.id, fecha: plan.mes.fecha, titulo: plan.mes.titulo },
        p_incomes: plan.incomes.map((x) => ({ id: x.id, concepto: x.concepto, orden: x.orden })),
        p_expenses: plan.expenses.map((x) => ({
          id: x.id, concepto: x.concepto, orden: x.orden, fijo: x.fijo,
          importe: centsToDecimal(x.importe), fecha_vencimiento: x.fecha_vencimiento,
          presupuesto: x.presupuesto === null ? null : centsToDecimal(x.presupuesto),
          reparto: x.reparto ?? null,
        })),
        p_cerrar: plan.cerrarMesId,
      }
      const { error } = await sb.rpc('insertar_mes', cuentaId ? { p_cuenta: cuentaId, ...args } : args)
      lanzar(error)
      if (plan.expense_entries.length === 0) return
      try {
        await this.insertar('expense_entries', plan.expense_entries)
      } catch (e) {
        // El mes ya está creado con sus importes: los apuntes se pueden traer después desde el propio mes
        console.warn('No se han podido copiar los apuntes de los gastos fijos:', (e as Error).message)
      }
    },
    suscribir(alCambiar) {
      if (!cuentaId) return () => undefined
      const canal = sb.channel(`cuenta-${cuentaId}`)
      const filtro = `cuenta_id=eq.${cuentaId}`
      for (const tabla of Object.keys(MAPEOS) as Tabla[]) {
        for (const tipo of ['INSERT', 'UPDATE'] as const) {
          canal.on('postgres_changes', { event: tipo, schema: 'public', table: tabla, filter: filtro }, (p) => {
            alCambiar({ tabla, tipo, fila: MAPEOS[tabla](p.new as Fila) })
          })
        }
        // Los borrados no se pueden filtrar por cuenta: llega solo el id y se ignora si no es nuestro
        canal.on('postgres_changes', { event: 'DELETE', schema: 'public', table: tabla }, (p) => {
          const id = (p.old as Fila)?.id
          if (typeof id === 'string') alCambiar({ tabla, tipo: 'DELETE', id })
        })
      }
      canal.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'config', filter: filtro }, (p) => {
        alCambiar({ tabla: 'config', tipo: 'UPDATE', config: mapConfig(p.new as Fila) })
      })
      canal.subscribe()
      return () => {
        sb.removeChannel(canal)
      }
    },
    async leerCambios(limite = 300) {
      if (!cuentaId) return null
      const { data, error } = await sb.from('cambios').select('*').eq('cuenta_id', cuentaId).order('creado_en', { ascending: false }).limit(limite)
      if (faltaEnBD(error)) return null
      lanzar(error)
      return data as Cambio[]
    },
    async leerAportaciones() {
      if (!cuentaId) return []
      const { data, error } = await sb.from('expenses').select('*').eq('cuenta_id', cuentaId).not('aportacion_cuenta', 'is', null)
      lanzar(error)
      return (data as Fila[]).map(mapGasto)
    },
    async reemplazarTodo(d: Datos) {
      // Las aportaciones automáticas no se restauran: el servidor las vuelve a calcular
      d = { ...d, incomes: d.incomes.filter((x) => !x.aportacion_de), expenses: d.expenses.filter((x) => !x.aportacion_cuenta) }
      const gastos = new Set(d.expenses.map((x) => x.id))
      d = { ...d, expense_entries: d.expense_entries.filter((x) => gastos.has(x.expense_id)) }
      // 1) borrar todos los meses de ESTA cuenta (en cascada se borra todo lo demás) y sus deudas
      const del = await enCuenta(sb.from('months').delete().not('id', 'is', null))
      lanzar(del.error)
      for (const t of ['debts', 'lista_compra', 'viajes', 'huchas', 'inversion_movimientos']) { // viajes y huchas borran lo suyo en cascada
        const del2 = await enCuenta(sb.from(t).delete().not('id', 'is', null))
        if (del2.error && !faltaEnBD(del2.error)) lanzar(del2.error)
      }
      // 2) configuración
      await this.actualizarConfig(d.config)
      // 3) meses abiertos primero (los cerrados no admiten hijos), luego hijos, luego estados
      await this.insertar('months', d.months.map((m) => ({ ...m, estado: 'Abierto' })))
      for (const tabla of ['incomes', 'expenses', 'expense_entries', 'savings', 'debts', 'lista_compra', 'viajes', 'viaje_gastos'] as const) {
        const filas = d[tabla] as object[]
        for (let i = 0; i < filas.length; i += 500) await this.insertar(tabla, filas.slice(i, i + 500))
      }
      // Huchas (0014): si falta la migración, se restaura el resto
      if (d.huchas.length > 0) {
        try {
          await this.insertar('huchas', d.huchas)
          for (let i = 0; i < d.hucha_movimientos.length; i += 500) await this.insertar('hucha_movimientos', d.hucha_movimientos.slice(i, i + 500))
        } catch (e) {
          if (!/migraciones nuevas|does not exist|schema cache/i.test((e as Error).message)) throw e
        }
      }
      // Inversiones (0022): igual
      try {
        for (let i = 0; i < d.inversion_movimientos.length; i += 500) await this.insertar('inversion_movimientos', d.inversion_movimientos.slice(i, i + 500))
      } catch (e) {
        if (!/migraciones nuevas|does not exist|schema cache/i.test((e as Error).message)) throw e
      }
      const cerrados = d.months.filter((m) => m.estado === 'Cerrado').map((m) => m.id)
      if (cerrados.length) {
        const { error } = await sb.from('months').update({ estado: 'Cerrado' }).in('id', cerrados)
        lanzar(error)
      }
    },
  }
}
