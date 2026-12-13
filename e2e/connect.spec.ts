import { expect, openCatalog, test } from './helpers'

test('switching the expert resets the unfinished form', async ({ page }) => {
  await openCatalog(page)
  await page.getByRole('button', { name: 'Conectar experto' }).first().click()
  const dialog = page.getByRole('dialog')
  const field = dialog.getByLabel(/Llave de tu experto/)
  await field.fill('example-only')
  await dialog.getByText('OpenAI', { exact: true }).click()
  await expect(field).toHaveValue('')
  await expect(dialog.getByLabel('Modelo', { exact: true })).toHaveValue('')
})

test('changing the local address clears the key and blocks invalid connections in both dialogs', async ({ page }) => {
  await openCatalog(page)
  await page.getByRole('button', { name: 'Conectar experto' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('SheLLM', { exact: true }).click()
  const key = dialog.getByLabel(/Llave de tu experto/)
  const host = dialog.getByLabel('Dirección', { exact: true })
  await key.fill('example-only')
  await host.clear()
  await expect(host).toHaveValue('')
  await expect(key).toHaveValue('')
  await host.fill('http://other.invalid')
  await expect(host).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog.getByRole('button', { name: 'Revisa la dirección' })).toBeDisabled()
  await host.fill('http://localhost:6200')
  await key.fill('example-only')
  await dialog.getByRole('button', { name: 'Conectar', exact: true }).click()
  await page.getByRole('button', { name: 'Ajustes', exact: true }).first().click()
  const stored = dialog.getByLabel(/^API key/)
  await expect(stored).toHaveValue('example-only')
  await host.fill('http://other.invalid')
  await expect(stored).toHaveValue('')
  await expect(dialog.getByRole('button', { name: 'Cargar lista' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Guardar', exact: true })).toBeDisabled()

  await page.route('http://localhost:6201/v1/models', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { data: [{ id: 'local-example' }] },
  }))
  await host.fill('http://localhost:6201/v1/')
  const models = page.waitForRequest('http://localhost:6201/v1/models')
  await dialog.getByRole('button', { name: 'Cargar lista' }).click()
  expect(await (await models).headerValue('authorization')).toBeNull()
  await expect(dialog.getByRole('option', { name: 'local-example' })).toBeAttached()
})

for (const [provider, api, model] of [
  ['SheLLM', 'https://live.example/instance', 'local-model'],
  ['Claude', 'https://api.anthropic.com', 'claude-test'],
  ['OpenAI', 'https://api.openai.com', 'gpt-test'],
]) {
  test(`uses the user's own key to list models with ${provider}`, async ({ page }) => {
    const endpoint = `${api}/v1/models`
    await page.route(`${endpoint}**`, (route) => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { data: [{ id: model }], has_more: false },
    }))
    await openCatalog(page)
    await page.getByRole('button', { name: 'Ajustes', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText(provider, { exact: true }).click()
    if (provider === 'SheLLM') await dialog.getByLabel('Dirección', { exact: true }).fill(`${api}/v1/`)
    await dialog.getByLabel(/^API key/).fill('test-only')
    const models = page.waitForRequest(`${endpoint}**`)
    await dialog.getByRole('button', { name: 'Cargar lista' }).click()
    expect(await (await models).headerValue('authorization')).toBe('Bearer test-only')
    await expect(dialog.getByRole('option', { name: model })).toBeAttached()
  })
}

test('the built pages reserve provider connections for the catalog', async ({ page }) => {
  const connections = async (path: string) => {
    await page.goto(path)
    const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
    return policy?.split('; ').find((directive) => directive.startsWith('connect-src '))
  }
  for (const path of ['/', '/marca/', '/presentacion/']) {
    expect(await connections(path)).toBe("connect-src 'self'")
  }
  expect(await connections('/catalog/')).toBe("connect-src 'self' https: http://localhost:* http://127.0.0.1:*")
})

test('Chromium enforces the public site connection policy before sending a request', async ({ context }) => {
  // A policy violation intentionally logs a console error, so isolate it from the normal page.
  const probe = await context.newPage()
  let contacted = false
  await probe.route('https://other.invalid/**', async (route) => {
    contacted = true
    await route.fulfill({ status: 200 })
  })
  await probe.goto('/')
  const directive = await probe.evaluate(() => new Promise<string>((resolve) => {
    document.addEventListener('securitypolicyviolation', (event) => {
      if (event.blockedURI.startsWith('https://other.invalid')) resolve(event.effectiveDirective)
    })
    fetch('https://other.invalid/').then(() => resolve('allowed')).catch(() => {})
  }))
  expect(directive).toBe('connect-src')
  expect(contacted).toBe(false)
  await probe.close()
})
