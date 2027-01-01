// Notas y fechas de los apuntes de un gasto. Módulo PURO.
import type { Cents } from './money'
import type { ApunteGasto } from './tipos'

// ---------- Notas de los gastos con devoluciones ----------

const RE_NOTA = / · pagaste ([\d.]+,\d{2}) €, te devolvieron ([\d.]+,\d{2}) €$/
const aCents = (s: string) => Math.round(Number(s.replace(/\./g, '').replace(',', '.')) * 100)
export const textoImporte = (c: Cents) => (c / 100).toFixed(2).replace('.', ',')

export function leerNota(nota: string | null): { nombre: string; pagado: Cents | null; devuelto: Cents } {
  const m = nota?.match(RE_NOTA)
  return m ? { nombre: nota!.replace(RE_NOTA, ''), pagado: aCents(m[1]), devuelto: aCents(m[2]) } : { nombre: nota ?? '', pagado: null, devuelto: 0 }
}
export const escribirNota = (nombre: string, pagado: Cents, devuelto: Cents) =>
  devuelto > 0 ? `${nombre} · pagaste ${textoImporte(pagado)} €, te devolvieron ${textoImporte(devuelto)} €` : nombre

// ---------- Apuntes previstos ----------

/**
 * Los apuntes de un gasto fijo se copian al mes siguiente como previstos: aún no se sabe si se han cobrado.
 * Se distinguen por la hora (las 12:00:00.001), que no usa ningún otro apunte. Al importar el extracto,
 * el cobro de verdad ocupa su sitio.
 */
export const horaPrevista = (fecha: string) => `${fecha}T12:00:00.001Z`
export const esPrevisto = (a: Pick<ApunteGasto, 'creado_en'>) => Date.parse(a.creado_en) % 86_400_000 === 43_200_001
