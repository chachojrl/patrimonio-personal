import type { Cents } from './money'

export type EstadoMes = 'Abierto' | 'Cerrado'
/** Destino de un movimiento de ahorro / traspaso. */
export type TipoAhorro = 'Inversiones' | 'Cuenta remunerada' | 'Cuenta de gastos'
/** Origen de un movimiento: 'Ingresos mensuales' es la cuenta de gastos. */
export type OrigenAhorro = 'Ingresos mensuales' | 'Cuenta remunerada' | 'Inversiones'
/** Las tres cuentas entre las que se mueve el dinero. */
export type CuentaDinero = 'gastos' | 'remunerada' | 'inversiones'

export interface Config {
  mes_inicio: string // "2026-10-01"
  ajuste_cuenta_gastos_inicial: Cents
  inversiones_iniciales: Cents
  aportado_inicial_inversiones: Cents
  cuenta_remunerada_inicial: Cents
  plantilla_ingresos: string[]
  plantilla_gastos: string[]
  /** Regla 50/30/20: concepto de gasto (normalizado) → necesidad o capricho. */
  clasificacion: Record<string, Clase>
  /** TAE de la cuenta remunerada (en %) y desde qué mes vale cada una. Vacía = sin intereses. */
  tae_cuenta_rem: TramoTae[]
  /** % de los intereses que retiene Hacienda (19 en España). La app suma los intereses netos. */
  retencion_intereses: number
  /**
   * Cuándo paga el banco los intereses de un mes: el día 1 del mes siguiente (se suman en la hoja
   * del mes siguiente) o el último día del mismo mes (se suman en ese mes).
   */
  pago_intereses: PagoIntereses
  /** Rentabilidad anual que esperas de las inversiones (%), para la proyección. */
  rentabilidad_inversiones: number
  /** Inflación anual (%), para ver la proyección en euros de hoy. */
  inflacion: number
  /** % del patrimonio que sacarías cada año al vivir de él (regla del 4 %). */
  pct_retirada: number
  /** Conceptos de gasto (normalizados) que no tendrías al vivir de tus ahorros. */
  fire_excluidos: string[]
  /** Gastos (clave normalizada) que marcaste como «no es una suscripción». */
  no_suscripciones: string[]
  /** Futuro: cuánto sube al año lo que ahorras cada mes (%). */
  crecimiento_ahorro: number
  /** Futuro: comisiones anuales de tus fondos (%). */
  comision_inversiones: number
  /** Futuro: descontar el IRPF del ahorro al vender las inversiones y al vivir de ellas. */
  impuestos_futuro: boolean
  /** Futuro: cuánto suben y bajan las inversiones de un año a otro (volatilidad, %). */
  volatilidad: number
  /** Futuro: año de nacimiento, para ver las cosas por edad (null = sin poner). */
  anio_nacimiento: number | null
  /** Futuro: cambios que ya sabes que van a pasar (importes en céntimos, en euros de hoy). */
  eventos_futuro: EventoFuturo[]
  /** Futuro: lo que inviertes al mes (céntimos), si lo escribes tú; null = la media de los últimos meses. */
  inversion_mensual: Cents | null
  /** Inversiones: lo que vale cada una según el último extracto (o lo que escribas tú). */
  valores_inversion: ValorInversion[]
}

export interface ValorInversion {
  clave: string
  nombre: string
  sitio: string
  fecha: string
  valor: Cents
}

export interface EventoFuturo {
  id: string
  nombre: string
  tipo: 'gasto_unico' | 'ingreso_unico' | 'gasto_nuevo' | 'gasto_fin' | 'sueldo' | 'pension' | 'inversion'
  importe: Cents
  desde: string
  hasta: string | null
  fijo?: boolean
}

export type PagoIntereses = 'mes-siguiente' | 'mismo-mes'

export interface TramoTae {
  desde: string // primer día del mes: "2026-10-01"
  tae: number // en %: 2.5 = 2,5 %
}

export type Clase = 'necesidad' | 'capricho'

export interface Mes {
  id: string
  fecha: string // primer día del mes
  titulo: string
  estado: EstadoMes
  ultimo_cambio: string | null
  saldo_real_cuenta: Cents | null
  valor_real_inversiones: Cents | null
  /** Intereses que pagó de verdad la cuenta remunerada ese mes (null = se estiman con la TAE). */
  intereses_cuenta_rem: Cents | null
  /** Lo que dice el banco que hay en la cuenta remunerada a final del mes (null = se calcula). */
  saldo_real_remunerada: Cents | null
}

export interface Ingreso {
  id: string
  month_id: string
  concepto: string
  importe: Cents
  orden: number
  /** Aportación automática a la cuenta compartida: id del usuario que aporta (la calcula el servidor). */
  aportacion_de?: string | null
}

export interface Gasto {
  id: string
  month_id: string
  concepto: string
  fecha_vencimiento: string | null
  importe: Cents
  orden: number
  /** Gasto fijo: al crear el mes siguiente se copia con el mismo importe. */
  fijo: boolean
  /** Límite de presupuesto para este concepto (null = sin límite). */
  presupuesto: Cents | null
  /** Aportación automática a esa cuenta compartida (la calcula el servidor). */
  aportacion_cuenta?: string | null
  /** Cuenta compartida: null = proporcional (aportaciones), 'mitad' o 'u:<user_id>' (lo paga ese miembro). */
  reparto?: string | null
}

export interface ApunteGasto {
  id: string
  expense_id: string
  importe: Cents
  creado_en: string
  nota: string | null
  /** Cuenta compartida: quién lo pagó de su bolsillo (null / sin poner = la cuenta común, lo normal). */
  pagado_por?: string | null
  /** Cómo se le devolvió: desde la cuenta común, por fuera, o null = pendiente. */
  saldado?: 'cuenta' | 'fuera' | null
  /** Mes de la cuenta compartida del que salió la devolución (con saldado = 'cuenta'). */
  devuelto_mes?: string | null
  /** Día en que se saldó. */
  saldado_en?: string | null
}

export interface Ahorro {
  id: string
  month_id: string
  fecha: string | null
  importe: Cents
  tipo: TipoAhorro
  origen: OrigenAhorro
}

/** Dinero que te deben. No forma parte de ningún mes ni de los cálculos. */
export interface Deuda {
  id: string
  persona: string
  concepto: string
  importe: Cents
  fecha: string // día en que prestaste o pagaste
  /** Fecha en que te lo devolvieron (null = pendiente). */
  devuelto_en: string | null
}

/** Artículo de la lista de la compra (por cuenta; la compartida la veis los dos). */
export interface ArticuloCompra {
  id: string
  texto: string
  hecho: boolean
  orden: number
  creado_en: string
}

export type CategoriaViaje = 'alojamiento' | 'transporte' | 'comida' | 'ocio' | 'compras' | 'otros'

export interface Viaje {
  id: string
  nombre: string
  moneda: string // código ISO: EUR, GBP, USD…
  cambio: number // euros por 1 unidad de la moneda (por defecto para los gastos nuevos)
  presupuesto: Cents | null // en euros
  fecha_inicio: string | null
  fecha_fin: string | null
  cerrado: boolean
}

export interface GastoViaje {
  id: string
  viaje_id: string
  fecha: string
  concepto: string
  categoria: CategoriaViaje
  importe: Cents // en céntimos de la moneda del gasto
  moneda: string
  cambio: number // euros por unidad, el del día del gasto
}

/** Hucha: un objetivo de ahorro. Reserva dinero, no lo mueve (el dinero total no cambia). */
export interface Hucha {
  id: string
  nombre: string
  emoji: string
  objetivo: Cents
  fecha_objetivo: string | null
  /** Lo que piensas meter cada mes (null = sin aportación mensual). «Cerrar mes…» lo propone. */
  aportacion_mensual: Cents | null
  /** Cuenta donde está el dinero (opcional). */
  cuenta: CuentaDinero | null
  orden: number
  /** Día en que la marcaste como conseguida (null = en curso). */
  conseguida_en: string | null
}

/** Dinero que se mete (positivo) o se saca (negativo) de una hucha. */
export interface MovimientoHucha {
  id: string
  hucha_id: string
  fecha: string
  importe: Cents
  nota: string | null
  /** Mes de la aportación mensual (primer día del mes); null si se metió a mano. */
  mes: string | null
}

export type TipoMovInversion = 'compra' | 'venta' | 'dividendo' | 'split'

/** Compra, venta o dividendo de una inversión. Solo sirve para tenerlo documentado: no cambia el dinero total. */
export interface MovimientoInversion {
  id: string
  fecha: string
  /** Identifica la inversión: el ISIN si se sabe, «XAU» para el oro, u «otro:nombre». */
  clave: string
  nombre: string
  /** Dónde la tienes: Revolut, Trade Republic… */
  sitio: string
  tipo: TipoMovInversion
  /** Participaciones (null = no se sabe). En un split, las que se suman. */
  cantidad: number | null
  /** En euros: lo pagado con comisiones, lo recibido al vender o lo cobrado. */
  importe: Cents
  /** Importe en su moneda, si no era en euros. */
  importe_origen: Cents | null
  moneda: string
  /** Impuesto ya descontado de un dividendo (null = no se sabe). */
  retencion: Cents | null
  /** El cambio a euros es aproximado. */
  estimado: boolean
  /** Identifica el movimiento en el extracto, para no importarlo dos veces. */
  referencia: string | null
}

export type TipoCuenta = 'personal' | 'compartida'

export interface MiembroCuenta {
  id: string
  user_id: string | null // null = invitación pendiente
  email: string
  nombre: string
}

/** Una cuenta: la personal de cada usuario o una compartida entre varios. */
export interface Cuenta {
  id: string
  nombre: string
  tipo: TipoCuenta
  aportacion_activa: boolean
  pct_aportacion: number | null // porcentaje (0–100)
  miembros: MiembroCuenta[]
}

export interface Datos {
  config: Config
  months: Mes[]
  incomes: Ingreso[]
  expenses: Gasto[]
  expense_entries: ApunteGasto[]
  savings: Ahorro[]
  debts: Deuda[]
  lista_compra: ArticuloCompra[]
  viajes: Viaje[]
  viaje_gastos: GastoViaje[]
  huchas: Hucha[]
  hucha_movimientos: MovimientoHucha[]
  inversion_movimientos: MovimientoInversion[]
}

export type Tabla = 'months' | 'incomes' | 'expenses' | 'expense_entries' | 'savings' | 'debts' | 'lista_compra' | 'viajes' | 'viaje_gastos' | 'huchas' | 'hucha_movimientos' | 'inversion_movimientos'

/** Un cambio hecho desde otro dispositivo (o por el servidor), recibido en tiempo real. */
export type CambioRemoto =
  | { tabla: Tabla; tipo: 'INSERT' | 'UPDATE'; fila: Datos[Tabla][number] }
  | { tabla: Tabla; tipo: 'DELETE'; id: string }
  | { tabla: 'config'; tipo: 'UPDATE'; config: Config }

export const PLANTILLA_INGRESOS = ['Nomina', 'Fuente de ingresos 2', 'Fuente de ingresos 3', 'Fuente de ingresos 4', 'Otros']
export const PLANTILLA_GASTOS = [
  'Alquiler/hipoteca', 'Electricidad', 'Gas', 'Teléfono móvil/WiFi', 'Supermercado', 'Pago del coche',
  'Gastos del automóvil/Gasolina', 'Seguro del automóvil', 'Restaurantes', 'Entretenimiento',
  'Comida oficina', 'Regalos', 'Ropa', 'Otros',
]

export const CONFIG_INICIAL: Config = {
  mes_inicio: '2026-10-01',
  ajuste_cuenta_gastos_inicial: -32796,
  inversiones_iniciales: 933600,
  aportado_inicial_inversiones: 1157000,
  cuenta_remunerada_inicial: 1848875,
  plantilla_ingresos: PLANTILLA_INGRESOS,
  plantilla_gastos: PLANTILLA_GASTOS,
  clasificacion: {},
  tae_cuenta_rem: [],
  retencion_intereses: 19,
  pago_intereses: 'mes-siguiente',
  rentabilidad_inversiones: 5,
  inflacion: 2,
  pct_retirada: 4,
  fire_excluidos: [],
  no_suscripciones: [],
  crecimiento_ahorro: 2,
  comision_inversiones: 0.2,
  impuestos_futuro: true,
  volatilidad: 15,
  anio_nacimiento: null,
  eventos_futuro: [],
  inversion_mensual: null,
  valores_inversion: [],
}

export function datosVacios(): Datos {
  return { config: { ...CONFIG_INICIAL }, months: [], incomes: [], expenses: [], expense_entries: [], savings: [], debts: [], lista_compra: [], viajes: [], viaje_gastos: [], huchas: [], hucha_movimientos: [], inversion_movimientos: [] }
}

/** Completa campos que pueden faltar en datos antiguos (copias JSON o modo local de versiones previas). */
export function normalizarDatos(d: Datos): Datos {
  return {
    ...d,
    config: {
      ...d.config,
      clasificacion: d.config?.clasificacion ?? {},
      tae_cuenta_rem: d.config?.tae_cuenta_rem ?? [],
      retencion_intereses: d.config?.retencion_intereses ?? 19,
      pago_intereses: d.config?.pago_intereses ?? 'mes-siguiente',
      rentabilidad_inversiones: d.config?.rentabilidad_inversiones ?? 5,
      inflacion: d.config?.inflacion ?? 2,
      pct_retirada: d.config?.pct_retirada ?? 4,
      fire_excluidos: d.config?.fire_excluidos ?? [],
      no_suscripciones: d.config?.no_suscripciones ?? [],
      crecimiento_ahorro: d.config?.crecimiento_ahorro ?? 2,
      comision_inversiones: d.config?.comision_inversiones ?? 0.2,
      impuestos_futuro: d.config?.impuestos_futuro ?? true,
      volatilidad: d.config?.volatilidad ?? 15,
      anio_nacimiento: d.config?.anio_nacimiento ?? null,
      eventos_futuro: d.config?.eventos_futuro ?? [],
      inversion_mensual: d.config?.inversion_mensual ?? null,
      valores_inversion: d.config?.valores_inversion ?? [],
    },
    months: d.months.map((m) => ({ ...m, intereses_cuenta_rem: m.intereses_cuenta_rem ?? null, saldo_real_remunerada: m.saldo_real_remunerada ?? null })),
    expenses: d.expenses.map((g) => ({ ...g, fijo: g.fijo ?? false, presupuesto: g.presupuesto ?? null })),
    expense_entries: d.expense_entries ?? [],
    debts: d.debts ?? [],
    lista_compra: d.lista_compra ?? [],
    viajes: d.viajes ?? [],
    viaje_gastos: d.viaje_gastos ?? [],
    huchas: d.huchas ?? [],
    hucha_movimientos: d.hucha_movimientos ?? [],
    inversion_movimientos: d.inversion_movimientos ?? [],
  }
}
