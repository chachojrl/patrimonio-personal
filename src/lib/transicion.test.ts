import { describe, expect, it } from 'vitest'
import { tipoDePaso } from './transicion'

describe('tipoDePaso', () => {
  it('entre secciones, fundido', () => {
    expect(tipoDePaso('/', '/mes/2026-12')).toBe('fundido')
    expect(tipoDePaso('/resumen/2026', '/')).toBe('fundido')
  })
  it('entrar en un apartado y volver', () => {
    expect(tipoDePaso('/ajustes', '/ajustes/apariencia')).toBe('entrar')
    expect(tipoDePaso('/ajustes/apariencia', '/ajustes')).toBe('volver')
    expect(tipoDePaso('/ajustes/apariencia', '/ajustes/guia')).toBe('fundido')
  })
  it('meses: según el calendario, también al cambiar de año', () => {
    expect(tipoDePaso('/mes/2026-11', '/mes/2026-12')).toBe('entrar')
    expect(tipoDePaso('/mes/2026-01', '/mes/2025-12')).toBe('volver')
  })
  it('otro año del resumen o la misma dirección: sin animación', () => {
    expect(tipoDePaso('/resumen/2025', '/resumen/2026')).toBe('nada')
    expect(tipoDePaso('/mes/2026-12', '/mes/2026-12')).toBe('nada')
  })
})
