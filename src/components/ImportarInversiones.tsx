import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../data/store'
import { BotonGrande, Fila, FilaCampo, FilaLibre, Grupo } from './ios'
import { useEur } from '../lib/discreto'
import { uid } from '../lib/operaciones'
import { formatFecha } from '../lib/fechas'
import type { Extracto } from '../lib/extractos/leer'
import type { MovimientoInversion } from '../lib/tipos'
import { conNombre, proponerInversiones, type Conversion, type InversionesPdf } from '../lib/inversiones/importar'
import { FaltaMigracion } from './FaltaMigracion'

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Compras, ventas y dividendos encontrados en los PDF, para guardarlos en Inversiones. */
export function ImportarInversiones({ pdfs, extractos, conversiones, cambio }: { pdfs: InversionesPdf[]; extractos: Extracto[]; conversiones: Conversion[]; cambio: number | null }) {
  const { datos, aplicar, actualizarConfig, avisar, obtener, repo } = useStore()
  const eur = useEur()
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const p = useMemo(() => proponerInversiones(datos, pdfs, extractos, cambio, conversiones), [datos, pdfs, extractos, cambio, conversiones])
  if (pdfs.length === 0 && p.nuevos.length === 0) return null

  const de = (t: MovimientoInversion['tipo']) => p.nuevos.filter((m) => m.tipo === t)
  const sinNombre = p.nuevos.filter((m) => !m.clave)
  const faltaNombre = sinNombre.some((m) => !(nombres[m.referencia!] ?? '').trim())
  const hay = p.nuevos.length + p.corregidos.length > 0 || p.cambianValores
  if (repo.faltan?.has('inversion_movimientos')) return hay ? <FaltaMigracion /> : null

  function guardar() {
    const filas: MovimientoInversion[] = p.nuevos.map((m) => ({ ...conNombre(m, (nombres[m.referencia!] ?? '').trim()), id: uid() }))
    const ids = new Set(filas.map((f) => f.id))
    const d = obtener()
    const antes = d.config.valores_inversion
    const viejos = new Map(d.inversion_movimientos.map((m) => [m.id, m]))
    const nuevos = new Map(p.corregidos.map((c) => [c.id, c.importe]))
    const ops: (() => Promise<void>)[] = []
    for (let i = 0; i < filas.length; i += 500) ops.push(() => repo.insertar('inversion_movimientos', filas.slice(i, i + 500)))
    for (const c of p.corregidos) ops.push(() => repo.actualizar('inversion_movimientos', c.id, { importe: c.importe, estimado: false }))
    aplicar({ ...d, inversion_movimientos: [...d.inversion_movimientos.map((m) => (nuevos.has(m.id) ? { ...m, importe: nuevos.get(m.id)!, estimado: false } : m)), ...filas] }, ops)
    if (p.cambianValores) actualizarConfig({ valores_inversion: p.valores })
    avisar({
      texto: filas.length ? `Guardado en Inversiones: ${cuantos(filas.length, 'movimiento', 'movimientos')}.` : 'Inversiones al día.',
      accion: {
        texto: 'Deshacer',
        fn: () => {
          const a = obtener()
          aplicar(
            { ...a, inversion_movimientos: a.inversion_movimientos.filter((m) => !ids.has(m.id)).map((m) => (nuevos.has(m.id) ? viejos.get(m.id)! : m)) },
            [
              ...p.corregidos.map((c) => () => repo.actualizar('inversion_movimientos', c.id, { importe: viejos.get(c.id)!.importe, estimado: true })),
              async () => { const l = [...ids]; for (let i = 0; i < l.length; i += 100) await repo.borrar('inversion_movimientos', l.slice(i, i + 100)) },
            ],
          )
          if (p.cambianValores) actualizarConfig({ valores_inversion: antes })
        },
      },
    })
  }

  return (
    <>
      <Grupo
        titulo="Para tu declaración de la renta"
        pie={<>
          {p.avisos.map((a) => <span key={a} className="mb-1 block text-amber-700 dark:text-amber-400">{a}</span>)}
          Se guarda en <Link to="/inversiones" className="font-medium text-marino-claro underline dark:text-sky-300">Inversiones</Link>. No cambia tu dinero total.
        </>}
      >
        {de('compra').length > 0 && <Fila titulo="Compras" valor={de('compra').length} />}
        {de('venta').length > 0 && <Fila titulo="Ventas" valor={de('venta').length} />}
        {de('dividendo').length > 0 && <Fila titulo="Dividendos" valor={de('dividendo').length} />}
        {de('split').length > 0 && <Fila titulo="Divisiones de acciones" valor={de('split').length} />}
        {p.corregidos.length > 0 && <Fila titulo="Con el cambio ya exacto" valor={p.corregidos.length} />}
        {p.nuevos.length === 0 && <FilaLibre>{p.yaEstaban > 0 ? 'Las compras, ventas y dividendos de estos PDF ya están guardados.' : 'No hay compras, ventas ni dividendos en estos PDF.'}</FilaLibre>}
        {sinNombre.map((m) => (
          <FilaCampo key={m.referencia} debajo etiqueta={<span className="text-[15px]">¿De qué empresa son los {eur(m.importe, { dash: false })} de la salida a bolsa del {formatFecha(m.fecha)}?</span>}>
            <input className="campo" placeholder="Nombre de la empresa" value={nombres[m.referencia!] ?? ''} onChange={(e) => setNombres((n) => ({ ...n, [m.referencia!]: e.target.value }))} />
          </FilaCampo>
        ))}
      </Grupo>
      {(hay || p.faltaCambio) && (
        <BotonGrande onClick={guardar} disabled={p.faltaCambio || faltaNombre}>
          {p.faltaCambio ? 'Pon el cambio del dólar' : faltaNombre ? 'Falta el nombre de la empresa' : 'Guardar en Inversiones'}
        </BotonGrande>
      )}
    </>
  )
}
