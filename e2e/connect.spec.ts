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
