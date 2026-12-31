import { test, expect, guardado, esMovil } from './datos'

test('todas las pantallas se abren sin errores', async ({ app }) => {
  for (const ruta of ['/', '/mes/2026-11', '/metricas', '/inversiones', '/resumen/2026', '/ajustes', '/ajustes/apariencia', '/ajustes/guia', '/ajustes/informe', '/ajustes/extractos', '/buscar', '/te-deben', '/compra', '/viajes', '/actividad', '/permitir', '/huchas', '/futuro', '/logros']) {
    await app.goto(`/#${ruta}`)
    // Que la pantalla tenga contenido (y, gracias al fixture, que no haya errores de JavaScript)
    await expect(app.locator('main h1, main h2, main input[aria-label="Título del mes"]').filter({ visible: true }).first()).toBeVisible()
  }
})

test('Inicio: patrimonio, mes en curso y aviso de mes sin cerrar', async ({ app }) => {
  // Los datos de ejemplo acaban en noviembre de 2026: el aviso depende del mes en que estemos
  await app.clock.setFixedTime(new Date('2026-11-15T12:00:00'))
  await app.goto('/#/')
  await expect(app.getByRole('heading', { name: 'Patrimonio' })).toBeVisible()
  await expect(app.getByText('Octubre 2026 sigue abierto')).toBeVisible()
  await expect(app.getByText('Noviembre 2026 · abierto')).toBeVisible()
})

test('apuntar un gasto con el panel rápido, y deshacerlo', async ({ app }) => {
  await app.goto('/#/')
  const antes = await guardado(app)
  if (esMovil(app)) await app.locator('nav[aria-label="Secciones"]').getByRole('button', { name: 'Apuntar un gasto' }).click()
  else await app.getByRole('button', { name: 'Apuntar gasto' }).click()
  await app.getByRole('radio', { name: 'Supermercado' }).click()
  for (const t of ['1', '2', 'Coma', '5']) await app.getByRole('button', { name: t, exact: true }).click()
  await app.getByLabel('Nota').fill('Mercadona')
  await app.getByRole('button', { name: 'Apuntar 12,50 € en Supermercado' }).click()
  await expect(app.getByText('Apuntado 12,50 € en Supermercado («Mercadona»).')).toBeVisible()

  await expect.poll(async () => (await guardado(app)).expense_entries.length).toBe(antes.expense_entries.length + 1)
  expect((await guardado(app)).expense_entries.at(-1)).toMatchObject({ importe: 1250, nota: 'Mercadona' })

  await app.getByRole('button', { name: 'Deshacer' }).click()
  await expect.poll(async () => (await guardado(app)).expense_entries.length).toBe(antes.expense_entries.length)
})

test('el mes: sumar a un gasto con la casilla «+ € nota»', async ({ app }) => {
  await app.goto('/#/mes/2026-11')
  // Con 0 € la casilla no sale en el móvil: primero, un importe escrito a mano
  await app.getByLabel('Importe Supermercado').fill('5')
  await app.getByLabel('Importe Supermercado').press('Tab')
  const casilla = app.getByLabel('Añadir gasto a Supermercado')
  await casilla.fill('20 cena')
  await casilla.press('Enter')
  await expect(app.getByText('Añadido 20,00 € a Supermercado («cena»)')).toBeVisible()
  await expect.poll(async () => {
    const d = await guardado(app)
    const nov = d.months.find((m) => m.fecha === '2026-11-01')!
    return d.expenses.find((g) => g.month_id === nov.id && g.concepto === 'Supermercado')!.importe
  }).toBe(2500)
})

test('cerrar un mes con el repaso', async ({ app }) => {
  await app.goto('/#/mes/2026-10')
  await app.getByRole('button', { name: 'Cerrar mes…' }).click()
  await app.getByRole('button', { name: 'Cerrar el mes' }).click()
  await expect(app.getByText('Mes cerrado: todo está en solo lectura.')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).months.find((m) => m.fecha === '2026-10-01')!.estado).toBe('Cerrado')
})

test('Ajustes: el buscador filtra y la apariencia cambia el color de la app', async ({ app }) => {
  await app.goto('/#/ajustes')
  await app.getByLabel('Buscar en Ajustes').fill('excel')
  await expect(app.getByRole('link', { name: /Exportar/ })).toBeVisible()
  await expect(app.getByRole('link', { name: /Face ID/ })).toHaveCount(0)

  await app.goto('/#/ajustes/apariencia')
  await app.getByRole('radio', { name: 'Ciruela' }).click()
  await expect(app.locator('html')).toHaveAttribute('data-acento', 'ciruela')
  await app.getByRole('radio', { name: 'Redondear' }).click()
  await expect(app.getByText('938 €')).toBeVisible()
})

test('informe PDF de un año concreto', async ({ app }) => {
  await app.goto('/#/ajustes/informe')
  await app.getByRole('radio', { name: 'Un año' }).click()
  await app.locator('select').selectOption('2026')
  await expect(app.getByText(/Entran 11 meses/)).toBeVisible()
  const [descarga] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: 'Generar PDF' }).click()])
  expect(descarga.suggestedFilename()).toMatch(/^informe-.*-2026-\d{4}-\d{2}-\d{2}\.pdf$/)
})

test('exportar a Excel', async ({ app }) => {
  await app.goto('/#/ajustes/exportar')
  const [descarga] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: /Excel/ }).click()])
  expect(descarga.suggestedFilename()).toMatch(/\.xlsx$/)
})

test('¿Me lo puedo permitir?', async ({ app }) => {
  await app.goto('/#/permitir')
  await app.getByLabel('Importe').fill('1200')
  await expect(app.getByRole('heading', { name: 'Sí, te lo puedes permitir' })).toBeVisible()
  await app.getByLabel('Importe').fill('500000')
  await expect(app.getByRole('heading', { name: 'Mejor esperar' })).toBeVisible()
})

test('Tu año en cifras: se recorre hasta el final', async ({ app }) => {
  await app.emulateMedia({ reducedMotion: 'reduce' })
  await app.goto('/#/resumen/2026')
  await app.getByRole('link', { name: /Tu 2026 en cifras/ }).click()
  const siguiente = app.getByRole('button', { name: 'Siguiente' })
  while (await siguiente.isEnabled()) await siguiente.click()
  await expect(app.getByText('Así fue tu 2026')).toBeVisible()
  await app.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await expect(app.getByRole('heading', { name: 'Resumen 2026' })).toBeVisible()
})

test('recorrido guiado desde Ajustes › Guía de uso', async ({ app }) => {
  await app.goto('/#/ajustes/guia')
  await app.getByRole('button', { name: 'Hacer el recorrido guiado' }).click()
  const dialogo = app.locator('[aria-labelledby="titulo-recorrido"]')
  await expect(dialogo.getByRole('heading', { name: 'Bienvenido' })).toBeVisible()
  for (let i = 0; i < 7; i++) await dialogo.getByRole('button', { name: /Empezar|Siguiente/ }).click()
  await expect(dialogo.getByRole('heading', { name: '¡Listo!' })).toBeVisible()
  await dialogo.getByRole('button', { name: 'Terminar' }).click()
  await expect(dialogo).toHaveCount(0)
})

test('¿Me lo puedo permitir? a plazos a medida, con entrada y TAE', async ({ app }) => {
  await app.goto('/#/permitir')
  await app.getByLabel('Importe').fill('20000')
  await app.getByRole('radio', { name: 'Otro' }).click()
  await app.getByLabel('Número de meses').fill('60')
  await app.getByLabel('Entrada').fill('4000')
  await app.getByLabel('TAE en porcentaje').fill('7,5')
  await expect(app.getByText('60 meses al 7,5 % TAE')).toBeVisible()
  await expect(app.getByText('Intereses', { exact: true })).toBeVisible()
  await expect(app.getByText('Total que pagarás')).toBeVisible()
  await app.getByLabel('Número de meses').fill('900')
  await expect(app.getByText('Escribe entre 2 y 480 meses.')).toBeVisible()
})

test('TAE de la cuenta remunerada: se cobra el día 1 del mes siguiente, en el mes y al cerrarlo', async ({ app }) => {
  await app.goto('/#/ajustes/intereses')
  await app.getByRole('button', { name: 'Poner la TAE' }).click()
  // Por defecto el banco paga el día 1 del mes siguiente
  await expect(app.getByRole('button', { name: /El día 1 del mes siguiente/ })).toHaveAttribute('aria-pressed', 'true')
  await app.getByLabel('Desde el mes').selectOption('2026-09-01')
  const tae = app.getByLabel(/^TAE desde/)
  await tae.fill('2,5')
  await tae.press('Enter')
  await expect(app.getByText('generas unos')).toBeVisible()
  await expect(app.getByText('1 de diciembre de 2026 · lo de noviembre')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).config.tae_cuenta_rem).toEqual([{ desde: '2026-09-01', tae: 2.5 }])

  // Inicio: noviembre cobra lo de octubre
  await app.goto('/#/')
  await expect(app.getByText(/de intereses cobrados este mes \(2,5 % TAE\)/)).toBeVisible()

  // Octubre cobra lo generado en septiembre
  await app.goto('/#/mes/2026-10')
  if (esMovil(app)) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
  await app.getByRole('button', { name: /^Cuadrar con el banco/ }).click()
  await expect(app.getByText('Lo de septiembre al 2,5 % TAE')).toBeVisible()
  // Septiembre aún no cobra nada: genera lo que llega el 1 de octubre
  await app.goto('/#/mes/2026-09')
  await app.getByRole('button', { name: /^Cuadrar con el banco/ }).click()
  await expect(app.getByText(/^[\d.,]+ € el 1 de octubre$/)).toBeVisible()

  // Al cerrar octubre se pueden escribir los intereses que pagó el banco
  await app.goto('/#/mes/2026-10')
  await app.getByRole('button', { name: 'Cerrar mes…' }).click()
  const dialogo = app.getByRole('dialog')
  await dialogo.getByLabel('Intereses cuenta remunerada').fill('12,34')
  await dialogo.getByLabel('Intereses cuenta remunerada').press('Tab')
  await dialogo.getByRole('button', { name: 'Cerrar el mes' }).click()
  await expect(app.getByText('Mes cerrado: todo está en solo lectura.')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).months.find((m) => m.fecha === '2026-10-01')!.intereses_cuenta_rem).toBe(1234)
  await app.getByRole('button', { name: /^Cuadrar con el banco/ }).click()
  await expect(app.getByText('Cobrado: lo de septiembre')).toBeVisible()

  // Si el banco paga a final de mes, octubre suma sus propios intereses
  await app.goto('/#/ajustes/intereses')
  await app.getByRole('button', { name: /El último día del mismo mes/ }).click()
  await expect.poll(async () => (await guardado(app)).config.pago_intereses).toBe('mismo-mes')
  await app.goto('/#/mes/2026-09')
  await app.getByRole('button', { name: /^Cuadrar con el banco/ }).click()
  await expect(app.getByText('Intereses al 2,5 % TAE')).toBeVisible()
})

test('Huchas: crear con dinero que ya tienes, llenarla y la aportación mensual al cerrar el mes', async ({ app }) => {
  await app.goto('/#/huchas')
  await app.getByRole('button', { name: 'Nueva hucha' }).click()
  const dialogo = app.getByRole('dialog')
  await dialogo.getByLabel('Nombre de la hucha').fill('Japón')
  await dialogo.getByRole('button', { name: 'Icono Viaje' }).click()
  await dialogo.getByLabel('Objetivo').fill('1000')
  await dialogo.getByLabel('Aportación mensual').fill('200')
  await dialogo.getByLabel('Meter ya').fill('600')
  await dialogo.getByRole('button', { name: 'Crear hucha' }).click()
  await expect(app.getByText('Hucha «Japón» creada con 600,00 €.')).toBeVisible()
  await expect(app.getByRole('heading', { name: 'Japón' })).toBeVisible()
  await expect(app.getByText('Con 200,00 € al mes llegas en')).toBeVisible()

  // Meter lo que falta: se llena
  await app.getByRole('button', { name: 'Meter', exact: true }).click()
  await app.getByRole('dialog').getByLabel('Importe').fill('400')
  await app.getByRole('dialog').getByRole('button', { name: 'Meter' }).click()
  await expect(app.getByText('¡Has llenado «Japón»!')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).hucha_movimientos.reduce((s, m) => s + m.importe, 0)).toBe(100000)

  // Sacar más de lo que hay no se puede
  await app.getByRole('button', { name: 'Sacar' }).click()
  await app.getByRole('dialog').getByLabel('Importe').fill('2000')
  await app.getByRole('dialog').getByRole('button', { name: 'Sacar' }).click()
  await expect(app.getByRole('alert')).toHaveText('En la hucha solo hay 1.000,00 €.')
  await app.getByRole('dialog').getByLabel('Importe').fill('300')
  await app.getByRole('dialog').getByRole('button', { name: 'Sacar' }).click()
  await expect(app.getByText('Sacados 300,00 € de «Japón».')).toBeVisible()

  // En Huchas: reservado y libre
  await app.goto('/#/huchas')
  await expect(app.getByText('70 %')).toBeVisible()

  // Al cerrar un mes propone la aportación mensual (200 €, sin pasarse de lo que falta)
  await app.goto('/#/mes/2026-10')
  await app.getByRole('button', { name: 'Cerrar mes…' }).click()
  const cierre = app.getByRole('dialog')
  await expect(cierre.getByText('Aportaciones a tus huchas')).toBeVisible()
  await expect(cierre.getByLabel('Importe para Japón')).toHaveValue('200,00')
  await cierre.getByLabel('Importe para Japón').fill('150')
  await cierre.getByRole('button', { name: 'Cerrar el mes' }).click()
  await expect(app.getByText('Mes cerrado: todo está en solo lectura.')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).hucha_movimientos.find((m) => m.mes === '2026-10-01')?.importe).toBe(15000)

  // Inicio la muestra
  await app.goto('/#/')
  await expect(app.getByRole('heading', { name: /Huchas ·/ })).toBeVisible()
  if (esMovil(app)) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
})

test('Futuro: proyección, ahorro extra y libertad financiera', async ({ app }) => {
  await app.goto('/#/futuro')
  await expect(app.getByText(/En 10 años \(.+\) tendrías unos/)).toBeVisible()
  const antes = await app.locator('strong', { hasText: '€' }).first().textContent()
  await app.getByRole('tab', { name: '30 años' }).click()
  await expect(app.getByText(/En 30 años \(.+\) tendrías unos/)).toBeVisible()
  // Ahorrar más da más patrimonio
  await app.getByRole('tab', { name: '10 años' }).click()
  await app.getByLabel('Ahorro extra al mes').fill('500')
  await expect(app.getByText('+500,00 €')).toBeVisible()
  const despues = await app.locator('strong', { hasText: '€' }).first().textContent()
  const num = (t: string | null) => Number((t ?? '').replace(/[^\d,]/g, '').replace(',', '.'))
  expect(num(despues)).toBeGreaterThan(num(antes))
  // Libertad financiera: quitar un gasto baja el número
  await expect(app.getByRole('heading', { name: 'Libertad financiera' })).toBeVisible()
  const numero = async () => num(await app.getByText('Tu número').locator('xpath=following-sibling::div[1]').textContent())
  const n1 = await numero()
  await app.getByText('Quitar gastos que entonces no tendrías').click()
  await app.locator('details li input[type=checkbox]').first().uncheck()
  await expect.poll(numero).toBeLessThan(n1)
  await expect.poll(async () => (await guardado(app)).config.fire_excluidos.length).toBe(1)
  if (esMovil(app)) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
})

test('Futuro: edad, tus planes, invertir lo que sobra y el coste de una compra', async ({ app }) => {
  await app.goto('/#/futuro')
  await expect(app.getByText(/8 de cada 10 veces tendrías entre/)).toBeVisible()
  // Edad
  await app.getByLabel('Año en que naciste').fill('1990')
  await app.getByLabel('Año en que naciste').press('Enter')
  await expect(app.getByText(/En 10 años \(.+, con \d+ años\)/)).toBeVisible()
  await expect.poll(async () => (await guardado(app)).config.anio_nacimiento).toBe(1990)
  // Un plan: una pensión que adelanta la libertad financiera
  const llegada = async () => (await app.getByText(/^Llegarías en /).textContent()) ?? ''
  const antes = await llegada()
  await app.getByRole('button', { name: 'Añadir cambio' }).click()
  const form = app.getByRole('group', { name: 'Nuevo cambio' })
  await form.getByLabel('Tipo de cambio').selectOption('pension')
  await form.getByLabel('Nombre del cambio').fill('Alquiler del piso')
  await form.getByLabel('Importe del cambio').fill('900')
  await form.getByLabel('Desde').fill('2028-01')
  await form.getByRole('button', { name: 'Guardar cambio' }).click()
  await expect(app.getByText('+900,00 € al mes')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).config.eventos_futuro.map((e) => e.tipo)).toEqual(['pension'])
  await expect.poll(llegada).not.toBe(antes)
  // Lo que inviertes al mes, escrito a mano, y un plan para invertir menos más adelante
  await app.getByLabel('Inviertes al mes').fill('1200')
  await app.getByLabel('Inviertes al mes').press('Enter')
  await expect.poll(async () => (await guardado(app)).config.inversion_mensual).toBe(120000)
  await expect(app.getByText(/1\.200,00 € van a inversiones \(lo que has escrito\)/)).toBeVisible()
  await app.getByRole('button', { name: 'Añadir cambio' }).click()
  await form.getByLabel('Tipo de cambio').selectOption('inversion')
  await form.getByLabel('Nombre del cambio').fill('Invertir menos')
  await form.getByLabel('Importe del cambio').fill('500')
  await form.getByLabel('Desde').fill('2029-01')
  await form.getByRole('button', { name: 'Guardar cambio' }).click()
  await expect(app.getByText('500,00 € al mes a inversiones')).toBeVisible()
  await app.getByRole('button', { name: 'Quitar «Invertir menos»' }).click()
  // Con 1.200 € al mes ya no sobra nada en la cuenta de gastos; con la media, sí
  await app.getByRole('button', { name: /^Usar la media/ }).click()
  await expect.poll(async () => (await guardado(app)).config.inversion_mensual).toBeNull()
  // Invertir lo que sobra en la cuenta de gastos
  await app.getByRole('button', { name: 'Probar a invertirlo' }).click()
  await expect(app.getByText(/Estás probando a/)).toBeVisible()
  // La gráfica: el desglose
  await app.getByRole('tab', { name: 'De dónde sale' }).click()
  await expect(app.getByText('Lo que pondrás tú')).toBeVisible()
  expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
  // Quitar el plan
  await app.getByRole('button', { name: 'Quitar «Alquiler del piso»' }).click()
  await expect.poll(async () => (await guardado(app)).config.eventos_futuro).toEqual([])

  // «¿Me lo puedo permitir?» cuenta lo que supone para el futuro
  await app.goto('/#/permitir')
  await app.getByLabel('Importe').fill('5000')
  await expect(app.getByText('Y en tu futuro')).toBeVisible()
  await expect(app.getByText('Invertido, en 20 años')).toBeVisible()
  await expect(app.getByText('Libertad financiera')).toBeVisible()
})

test('Logros: rachas, logros conseguidos y aviso de uno nuevo', async ({ app }) => {
  await app.goto('/#/logros')
  await expect(app.getByRole('heading', { name: 'Logros' })).toBeVisible()
  await expect(app.getByText('Ahorrando', { exact: true })).toBeVisible()
  await expect(app.getByText(/Conseguidos · \d+/)).toBeVisible()
  await expect(app.getByText('Primer mes cerrado')).toBeVisible()
  // La primera vez no avisa de lo anterior; al conseguir uno nuevo (primera hucha) sí
  await app.goto('/#/huchas')
  await app.getByRole('button', { name: 'Nueva hucha' }).click()
  const d = app.getByRole('dialog')
  await d.getByLabel('Nombre de la hucha').fill('Bici')
  await d.getByLabel('Objetivo').fill('100')
  await d.getByLabel('Meter ya').fill('100')
  await d.getByRole('button', { name: 'Crear hucha' }).click()
  await app.getByRole('button', { name: 'Conseguida' }).click()
  await expect(app.getByText('¡Nuevo logro! Primera hucha conseguida')).toBeVisible()
  await app.goto('/#/')
  await expect(app.locator('main').getByRole('link', { name: /Racha de ahorro|Logros/ })).toBeVisible()
})

test('Resumen: calendario de gastos y suscripciones (con subida de precio)', async ({ app }) => {
  await app.goto('/#/')
  // Tres meses pagando Netflix (apuntado en «Otros» con nota) y una subida en noviembre
  await app.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('presupuesto-local-v1')!)
    const meses = [...d.months].sort((a: { fecha: string }, b: { fecha: string }) => a.fecha.localeCompare(b.fecha)).slice(-3)
    meses.forEach((m: { id: string; fecha: string }, i: number) => {
      const otros = d.expenses.find((g: { month_id: string; concepto: string }) => g.month_id === m.id && g.concepto === 'Otros')
      const importe = i === 2 ? 1399 : 1299
      otros.importe += importe
      d.expense_entries.push({ id: `nf${i}`, expense_id: otros.id, importe, creado_en: `${m.fecha.slice(0, 8)}05T12:00:00`, nota: 'Netflix' })
    })
    localStorage.setItem('presupuesto-local-v1', JSON.stringify(d))
  })
  await app.reload()
  await app.goto('/#/resumen/2026')
  const sus = app.locator('section', { has: app.getByRole('heading', { name: 'Suscripciones' }) })
  await expect(sus.getByText('Netflix', { exact: true })).toBeVisible()
  await expect(sus.getByText(/Subió en noviembre de 2026: 12,99 € → 13,99 €/)).toBeVisible()
  await expect(sus.getByText(/13,99 €/).first()).toBeVisible()

  // Calendario: el día 5 de noviembre tiene el apunte
  const cal = app.locator('section', { has: app.getByRole('heading', { name: 'Calendario de gastos' }) })
  await cal.getByRole('gridcell', { name: /^05\/11\/2026/ }).click()
  await expect(cal.getByText('Otros · Netflix')).toBeVisible()
  await expect(cal.getByText('Gasto medio por día de la semana · 2026')).toBeVisible()

  // El mes avisa de la subida
  await app.goto('/#/mes/2026-11')
  await expect(app.getByText(/Netflix ha subido de 12,99 € a 13,99 € al mes/)).toBeVisible()

  // «No es una suscripción» la quita y se guarda
  await app.goto('/#/resumen/2026')
  await sus.getByRole('button', { name: 'Netflix no es una suscripción' }).click()
  await expect(sus.getByText('Netflix', { exact: true })).toHaveCount(0)
  await expect.poll(async () => (await guardado(app)).config.no_suscripciones).toEqual(['nota:netflix'])
  if (esMovil(app)) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
})

test('Guía de uso: buscar, abrir todas y seguir un enlace', async ({ app }) => {
  await app.goto('/#/ajustes/guia')
  await expect(app.getByText('Cómo está organizada la app')).toBeVisible()
  await app.getByLabel('Buscar en la guía').fill('retencion')
  await expect(app.getByRole('button', { name: /Intereses de la cuenta remunerada/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(app.getByText(/La retención de Hacienda viene al 19 %/)).toBeVisible()
  await app.getByLabel('Buscar en la guía').fill('zzzz')
  await expect(app.getByText('No hay nada en la guía sobre «zzzz».')).toBeVisible()
  await app.getByLabel('Buscar en la guía').fill('')
  await app.getByRole('button', { name: 'Abrir todas' }).click()
  await expect(app.getByText(/Arrastra el asa ⋮⋮/)).toBeVisible()
  await app.getByRole('link', { name: 'Ir a Huchas' }).click()
  await expect(app.getByRole('heading', { name: 'Huchas', level: 1 })).toBeVisible()
})

test('Saldo real de la cuenta remunerada: ajusta lo calculado', async ({ app }) => {
  await app.goto('/#/mes/2026-11')
  const fila = app.locator('section[aria-labelledby="titulo-cuadrar"]')
  await app.getByRole('button', { name: /^Cuadrar con el banco/ }).click()
  await fila.getByLabel('Saldo real de la cuenta remunerada').fill('5969,15')
  await fila.getByLabel('Saldo real de la cuenta remunerada').press('Tab')
  await expect(fila.getByText('Ajustada −30,85 € con el banco')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).months.find((m) => m.fecha === '2026-11-01')!.saldo_real_remunerada).toBe(596915)
  await app.goto('/#/')
  await expect(app.getByText('5.969,15 €').first()).toBeVisible()
  if (esMovil(app)) {
    await app.goto('/#/mes/2026-11')
    expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
  }
})

test('el aviso de apunte duplicado sale una vez y no vuelve al recargar', async ({ app }) => {
  await app.goto('/#/mes/2026-11')
  // Con 0 € la casilla no sale en el móvil: primero, un importe escrito a mano
  await app.getByLabel('Importe Supermercado').fill('5')
  await app.getByLabel('Importe Supermercado').press('Tab')
  const casilla = app.getByLabel('Añadir gasto a Supermercado')
  for (let i = 0; i < 2; i++) {
    await casilla.fill('17')
    await casilla.press('Enter')
  }
  await expect(app.getByText(/¿Duplicado\? Dos apuntes de 17,00/)).toBeVisible()
  await app.reload()
  await expect(app.getByLabel('Añadir gasto a Supermercado')).toBeVisible()
  await expect(app.getByText(/¿Duplicado\?/)).toHaveCount(0)
})

test('apuntar un ingreso desde el panel rápido: sumar a la nómina y crear uno nuevo', async ({ app }) => {
  const abrir = async () => {
    await app.goto('/#/')
    if (esMovil(app)) await app.locator('nav[aria-label="Secciones"]').getByRole('button', { name: 'Apuntar un gasto' }).click()
    else await app.getByRole('button', { name: 'Apuntar gasto' }).click()
    await app.getByRole('tab', { name: 'Ingreso' }).click()
  }
  const teclear = async (teclas: string[]) => { for (const t of teclas) await app.getByRole('button', { name: t, exact: true }).click() }
  await app.goto('/#/')
  const antes = await guardado(app)
  const mesId = [...antes.months].sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1)!.id
  const nomina = antes.incomes.find((x) => x.month_id === mesId)!

  await abrir()
  await app.getByRole('radio', { name: nomina.concepto }).click()
  await teclear(['1', '0', '0'])
  await app.getByRole('button', { name: nomina.importe > 0 ? `Sumar 100,00 € a ${nomina.concepto}` : `Apuntar 100,00 € en ${nomina.concepto}` }).click()
  await expect.poll(async () => (await guardado(app)).incomes.find((x) => x.id === nomina.id)!.importe).toBe(nomina.importe + 10000)

  await abrir()
  await app.getByRole('radio', { name: '+ Nuevo' }).click()
  await teclear(['5', '0'])
  await expect(app.getByRole('button', { name: 'Escribe el nombre del ingreso' })).toBeDisabled()
  await app.getByLabel('Nombre del ingreso').fill('Bizum')
  await app.getByRole('button', { name: 'Añadir ingreso de 50,00 €' }).click()
  await expect(app.getByText('Añadido el ingreso Bizum de 50,00 €.')).toBeVisible()
  await expect.poll(async () => (await guardado(app)).incomes.find((x) => x.concepto === 'Bizum')).toMatchObject({ month_id: mesId, importe: 5000 })
})

test('Resumen: en qué gastas, con la evolución de un concepto', async ({ app }) => {
  await app.goto('/#/resumen/2026')
  const tarjeta = app.locator('section').filter({ has: app.getByRole('heading', { name: 'En qué gastas' }) })
  const primero = tarjeta.getByRole('listitem').first().getByRole('button')
  await expect(tarjeta.getByRole('table')).toHaveCount(0)
  await primero.click()
  await expect(primero).toHaveAttribute('aria-expanded', 'true')
  await expect(tarjeta.getByRole('table')).toHaveCount(1)
  if (esMovil(app)) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(app.viewportSize()!.width)
})

test('Mes: el vencimiento se pone desde los tres puntos', async ({ app }) => {
  await app.goto('/#/mes/2026-11')
  const concepto = await app.getByLabel('Concepto de gasto').first().inputValue()
  await app.getByRole('button', { name: `Opciones de ${concepto}`, exact: true }).click()
  await app.getByRole('dialog').getByLabel('Fecha de vencimiento', { exact: true }).fill('2026-11-20')
  await app.getByRole('dialog').getByRole('button', { name: 'Listo' }).click()
  await expect(app.getByLabel(`Vencimiento ${concepto}`, { exact: true })).toBeVisible()
  await expect(app.getByLabel(`Vencimiento ${concepto}`, { exact: true })).toHaveValue('2026-11-20')
})

test('Mes: un concepto sin gasto ocupa una línea en el móvil y «+ € nota» sale al tener gasto', async ({ app }) => {
  await app.goto('/#/mes/2026-11')
  const nombre = 'Supermercado' // sin gasto en los datos de ejemplo
  const importe = app.getByLabel(`Importe ${nombre}`, { exact: true })
  const casilla = app.getByLabel(`Añadir gasto a ${nombre}`, { exact: true })
  if (esMovil(app)) await expect(casilla).toBeHidden()
  await importe.fill('12,50')
  await importe.press('Tab')
  await expect(casilla).toBeVisible()
  // Al entrar, la casilla cambia «12,50 €» por «12,50» y lo selecciona: esperar a que termine antes de escribir
  await importe.focus()
  await expect.poll(() => importe.evaluate((x: HTMLInputElement) => x.value === '12,50' && x.selectionStart === 0 && x.selectionEnd === 5)).toBe(true)
  await importe.fill('0')
  await importe.press('Tab')
  if (esMovil(app)) await expect(casilla).toBeHidden()
  else await expect(casilla).toBeVisible()
})

test('cambiar de página: empieza arriba, al volver recuerda la altura y no deja restos de la animación', async ({ app }) => {
  await app.goto('/#/ajustes')
  await expect(app.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  // Bajar hasta el enlace antes de medir: si no, el clic baja solo y la altura sería otra
  const enlace = app.getByRole('link', { name: /Apariencia/ })
  await enlace.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const altura = await app.evaluate(() => window.scrollY)
  if (esMovil(app)) expect(altura).toBeGreaterThan(0)
  await enlace.click()
  await expect(app).toHaveURL(/ajustes\/apariencia/)
  await expect.poll(() => app.evaluate(() => window.scrollY)).toBe(0)
  await app.goBack()
  await expect.poll(() => app.evaluate(() => window.scrollY)).toBe(altura)
  await expect.poll(() => app.evaluate(() => document.documentElement.dataset.paso ?? 'nada')).toBe('nada')
})

test('con «Reducir movimiento» las páginas cambian sin animación', async ({ app }) => {
  await app.emulateMedia({ reducedMotion: 'reduce' })
  await app.goto('/#/')
  await app.evaluate(() => {
    const w = window as unknown as { veces: number }
    w.veces = 0
    const original = document.startViewTransition?.bind(document)
    if (original) document.startViewTransition = ((f: () => void) => { w.veces++; return original(f) }) as typeof document.startViewTransition
  })
  await app.getByRole('link', { name: 'Resumen', exact: true }).filter({ visible: true }).first().click()
  await expect(app.getByRole('heading', { name: 'Resumen 2026' })).toBeVisible()
  expect(await app.evaluate(() => (window as unknown as { veces: number }).veces)).toBe(0)
})

test('Métricas: frases, concepto, modo discreto y la dirección antigua', async ({ app }) => {
  await app.goto('/#/historial')
  await expect(app).toHaveURL(/#\/metricas$/)
  await expect(app.getByRole('heading', { name: 'Métricas' })).toBeVisible()
  await expect(app.getByText('En un mes normal cobras 2.850 €')).toBeVisible()
  await expect(app.getByRole('heading', { name: 'Año a año' })).toBeVisible()
  const concepto = app.getByLabel('Concepto')
  const segundo = await concepto.locator('option').nth(1).innerText()
  await concepto.selectOption(segundo)
  await expect(app.getByRole('table', { name: `${segundo} mes a mes` })).toBeAttached()
  await app.evaluate(() => localStorage.setItem('presupuesto-discreto', '1'))
  await app.reload()
  await expect(app.getByText(/En un mes normal cobras/)).toBeVisible()
  await expect(app.getByText('2.850 €')).toHaveCount(0)
})
