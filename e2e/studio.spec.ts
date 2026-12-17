import { ask, expect, openCatalog, openInStudio, studioMeasures, studioTitle, test, type Page } from './helpers'

test('a ficha opens in the Studio with the conversation ready', async ({ page }) => {
  await openInStudio(page, 'Librero abierto')
  await expect(studioMeasures(page)).toContainText('900 × 290 × 1950 mm')
  const viewport3d = page.getByRole('img', { name: /^Librero abierto en 3D/ })
  await expect(viewport3d).toBeVisible()
  await expect(viewport3d.locator('canvas')).toBeVisible()
  await expect(page.getByText('No se pudo dibujar el mueble en 3D')).toBeHidden()
  await expect(page.getByRole('textbox', { name: 'Mensaje para Knotty' })).toBeVisible()
})

test('a change with critical findings stays a proposal until the person chooses', async ({ page }) => {
  await openInStudio(page, 'Librero abierto')
  await ask(page, 'Hazlo de 200 cm de ancho')
  const log = page.getByRole('log', { name: 'Conversación' })
  await expect(log.getByText(/Queda como propuesta/)).toBeVisible()
  await expect(log.getByText('Crítico').first()).toBeVisible()
  await expect(page.getByText('Viendo la propuesta sin aplicar')).toBeVisible()

  await page.getByRole('button', { name: 'Aplicar con un apoyo al centro' }).click()
  await expect(studioMeasures(page)).toContainText('2000 × 290 × 1950 mm')
  await expect(page.getByText('Viendo la propuesta sin aplicar')).toBeHidden()
  await expect(page.getByRole('button', { name: /^Versión 2/ })).toBeVisible()
})

test('the review before buying gives a verdict and the shopping list', async ({ page }) => {
  await openInStudio(page, 'Librero abierto')
  await page.getByRole('button', { name: 'Preparar materiales' }).click()
  await expect(page.getByRole('heading', { name: 'Preparar materiales', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Revisar y ver materiales' }).click()
  await expect(page.getByRole('heading', { name: 'Se puede hacer' })).toBeVisible()
  await expect(page.getByText('Revisa lo que falta decidir antes de comprar.')).toBeVisible()
  const list = page.getByRole('region', { name: 'Lo que vas a comprar' })
  await expect(list.getByText('Triplay de pino 18 mm').first()).toBeVisible()
  await expect(list.getByText('Triplay de pino 6 mm (trasera)').first()).toBeVisible()
  const edit = list.getByTitle('Cambiar por el precio de tu tienda').first()
  const original = await edit.innerText()
  await edit.click()
  const price = page.getByLabel('Precio en pesos')
  await price.fill('-1000')
  await price.press('Enter')
  await expect(price).toHaveAttribute('aria-invalid', 'true')
  await expect(price).toHaveAccessibleDescription(/Usa un precio/)
  await price.press('Escape')
  await expect(edit).toHaveText(original, { useInnerText: true })
})

test('the design survives a reload', async ({ page }) => {
  await openInStudio(page, 'Librero abierto')
  await ask(page, 'Hazlo de 120 cm de ancho')
  await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
  await page.reload()
  await expect(studioTitle(page)).toHaveText('Librero abierto')
  await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
  await expect(studioMeasures(page)).toContainText('con cambios')
})

test.describe('the spotlight', () => {
  const pickShoeRack = async (page: Page) => {
    await page.keyboard.press('ControlOrMeta+k')
    const search = page.getByRole('combobox', { name: 'Buscar un mueble' })
    await search.fill('zapatera')
    await expect(page.getByRole('option', { name: /^Zapatera GN-OTR-01/ })).toBeVisible()
    await search.press('Enter')
  }

  test('swaps at once when the open ficha is as it was opened', async ({ page }) => {
    await openInStudio(page, 'Librero abierto')
    await pickShoeRack(page)
    await expect(studioTitle(page)).toHaveText('Zapatera')
  })

  test('asks first when the person would lose a change, and keeps it on «Seguir con …»', async ({ page }) => {
    await openInStudio(page, 'Librero abierto')
    await ask(page, 'Hazlo de 120 cm de ancho')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
    await pickShoeRack(page)

    const dialog = page.getByRole('dialog', { name: '¿Abrir Zapatera?' })
    await expect(dialog).toContainText('Estás trabajando en «Librero abierto»')
    await expect(dialog.getByRole('button', { name: 'Descargar mi diseño' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Guardar y abrir Zapatera' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Seguir con Librero abierto' }).click()
    // Asked from the search, keeping goes back to the search, still open, to pick something else.
    await expect(page.getByRole('combobox', { name: 'Buscar un mueble' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(studioTitle(page)).toHaveText('Librero abierto')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')

    await pickShoeRack(page)
    await dialog.getByRole('button', { name: 'Abrir Zapatera', exact: true }).click()
    await expect(studioTitle(page)).toHaveText('Zapatera')
  })

  test('saves the change and opens the other piece in one step, and the search brings the change back', async ({ page }) => {
    await openInStudio(page, 'Librero abierto')
    await ask(page, 'Hazlo de 120 cm de ancho')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
    await pickShoeRack(page)
    await page.getByRole('dialog', { name: '¿Abrir Zapatera?' }).getByRole('button', { name: 'Guardar y abrir Zapatera' }).click()
    await expect(studioTitle(page)).toHaveText('Zapatera')

    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('combobox', { name: 'Buscar un mueble' }).fill('librero abierto')
    const mine = page.getByRole('option', { name: /^Tu versión: «Librero abierto»/ })
    await expect(mine).toContainText('120 × 29 × 195 cm')
    await mine.click()
    await expect(studioTitle(page)).toHaveText('Librero abierto')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
  })

  test('the saved version opens from the home screen, where the design stays open', async ({ page }) => {
    await openInStudio(page, 'Librero abierto')
    await ask(page, 'Hazlo de 120 cm de ancho')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
    await pickShoeRack(page)
    await page.getByRole('dialog', { name: '¿Abrir Zapatera?' }).getByRole('button', { name: 'Guardar y abrir Zapatera' }).click()
    await expect(studioTitle(page)).toHaveText('Zapatera')
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('combobox', { name: 'Buscar un mueble' }).fill('librero abierto')
    await page.getByRole('option', { name: /^Tu versión: «Librero abierto»/ }).click()
    await expect(studioTitle(page)).toHaveText('Librero abierto')

    await page.getByRole('button', { name: 'Inicio' }).click()
    await expect(page.getByRole('heading', { name: 'Encuentra tu próximo mueble.' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('combobox', { name: 'Buscar un mueble' }).fill('librero abierto')
    await page.getByRole('option', { name: /^Tu versión: «Librero abierto»/ }).click()
    await expect(studioTitle(page)).toHaveText('Librero abierto')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
  })

  test('keeping from a ficha\'s «Abrir en el Studio» closes the question, not into the search', async ({ page }) => {
    await openInStudio(page, 'Librero abierto')
    await ask(page, 'Hazlo de 120 cm de ancho')
    await expect(studioMeasures(page)).toContainText('1200 × 290 × 1950 mm')
    await openCatalog(page)
    await page.getByRole('button', { name: /^Zapatera / }).first().click()
    await page.getByRole('button', { name: 'Abrir en el Studio' }).click()

    const dialog = page.getByRole('dialog', { name: '¿Abrir Zapatera?' })
    await dialog.getByRole('button', { name: 'Seguir con Librero abierto' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('combobox', { name: 'Buscar un mueble' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Zapatera', level: 1 })).toBeVisible()
  })
})

test.describe('when the browser refuses downloads', () => {
  test.use({ acceptDownloads: false })

  test('a backup attempt leaves the edited session available after reload', async ({ page }) => {
    await openInStudio(page, 'Librero abierto')
    await ask(page, 'Hazlo de 120 cm de ancho')
    await expect(studioMeasures(page)).toContainText('120 cm de ancho')
    await page.getByRole('button', { name: 'Más opciones' }).click()
    await page.getByRole('button', { name: 'Nuevo diseño' }).click()
    const dialog = page.getByRole('dialog', { name: '¿Empezar un diseño nuevo?' })
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Descargar mi diseño' }).click()
    expect(await (await download).failure()).toBeTruthy()
    await expect(dialog.getByRole('status')).toContainText('Verifica')
    await expect(dialog.getByRole('button', { name: 'Empezar de cero' })).toBeVisible()
    await page.reload()
    await expect(studioMeasures(page)).toContainText('120 cm de ancho')
    await expect(page.getByRole('button', { name: /^Versión 2/ })).toBeVisible()
  })
})
