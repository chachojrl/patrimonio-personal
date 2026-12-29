// Movimientos ya importados en este dispositivo, para no volver a proponerlos. Solo guarda un código
// de cada uno (sin importes ni nombres). En otro dispositivo se reconocen por fecha e importe.
const CLAVE = 'presupuesto-extractos-vistos'
const MAX = 8000

export function leerVistos(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function guardar(v: Iterable<string>) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([...v].slice(-MAX)))
  } catch {
    /* sin almacenamiento */
  }
}

export const anadirVistos = (ids: string[]) => guardar(new Set([...leerVistos(), ...ids]))
export function quitarVistos(ids: string[]) {
  const fuera = new Set(ids)
  guardar([...leerVistos()].filter((i) => !fuera.has(i)))
}
/** Al restaurar una copia los datos cambian: se empieza de cero. */
export const olvidarVistos = () => guardar([])
