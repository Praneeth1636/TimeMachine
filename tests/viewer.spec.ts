import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const shot = (page: Page, name: string) =>
  page.screenshot({
    path: 'docs/screenshots/' + name + '.png',
    animations: 'disabled',
  })
async function ready(page: Page) {
  await expect(page.locator('.viewport canvas')).toBeVisible()
  await page.waitForFunction(() => {
    const c = document.querySelector('.viewport canvas') as HTMLCanvasElement
    return c && c.dataset.ready === 'true' && c.width > 100 && c.height > 100
  })
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  )
}
test('explores real history and saves shareable artifacts', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'See your codebase come alive.' }),
  ).toBeVisible()
  await ready(page)
  await shot(page, 'landing')
  await page.getByRole('button', { name: 'Explore Demo', exact: true }).click()
  await ready(page)
  await shot(page, 'main-city')
  await page.getByLabel('Search repository').fill('devtools.test.tsx')
  await page.locator('.tree-row').first().click()
  await expect(page.getByText('File inspector', { exact: true })).toBeVisible()
  await expect(page.locator('.detail')).toContainText('Physical lines')
  await page.getByLabel('Search repository').fill('')
  await shot(page, 'selected-building')
  await page.getByLabel('Close inspector').click()
  await page.getByLabel('Reset camera').click()
  await page.getByLabel('Visualization mode').selectOption('Hotspot')
  await ready(page)
  await shot(page, 'hotspot')
  await page.getByLabel('Jump to beginning').click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('.timeline-count')).not.toHaveText(/^1 \/ /)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await shot(page, 'historical-playback')
  await page.getByLabel('Jump to present').click()
  await page.getByLabel('Visualization mode').selectOption('Compare')
  await expect(page.getByLabel('Comparison baseline')).toBeVisible()
  await page.getByLabel('Visualization mode').selectOption('Size')
  await page.getByRole('button', { name: 'Analytics', exact: true }).click()
  await expect(page.getByText('Repository analytics')).toBeVisible()
  await shot(page, 'analytics')
  await page.locator('.rank').first().click()
  await expect(page.getByText('File inspector', { exact: true })).toBeVisible()
  await page.getByLabel('Close inspector').click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('button', { name: 'Presentation mode' }).click()
  await ready(page)
  await shot(page, 'presentation')
  const card = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save PNG' }).click()
  await (await card).saveAs('docs/screenshots/repository-card.png')
  await page.getByLabel('Aspect').selectOption('1:1')
  await page.getByLabel('Hide identities').check()
  const png = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save PNG' }).click()
  const bytes = await readFile((await (await png).path())!)
  expect(bytes.readUInt32BE(16)).toBe(2560)
  expect(bytes.readUInt32BE(20)).toBe(2560)
  await page.getByLabel('Exit presentation').click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Anonymous snapshot' }).click()
  const snap = (await (await dl).path())!
  await page.getByLabel('Import snapshot file').setInputFiles(snap)
  await expect(page.locator('.repo')).toHaveText('Anonymous repository')
  expect(errors).toEqual([])
})
test('scrubs the demo and follows files with shared history', async ({
  page,
}) => {
  await page.goto('/')
  const scrubber = page.getByRole('slider', { name: 'Explore the history' })
  await scrubber.focus()
  await scrubber.press('Home')
  await page.getByRole('button', { name: 'Explore Demo', exact: true }).click()
  await expect(
    page.getByRole('slider', { name: 'Commit timeline' }),
  ).toHaveValue('0')
  await page.getByLabel('Jump to present').click()
  await page.getByLabel('Search repository').fill('devtools.test.tsx')
  await page.locator('.tree-row').first().click()
  const related = page
    .getByRole('region', { name: 'Changed together' })
    .getByRole('button')
    .first()
  const path = await related.getAttribute('title')
  await related.click()
  await expect(page.locator('.inspector .filepath')).toHaveText(path!)
  await expect(page.getByLabel('Search repository')).toHaveValue('')
})
test('mobile navigation and keyboard timeline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#explore')
  await ready(page)
  await shot(page, 'mobile')
  await page.getByLabel('Open explorer').click()
  await expect(page.getByLabel('Search repository')).toBeVisible()
  await page.getByLabel('Collapse explorer').click()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.timeline-count')).toContainText('139')
  await page.keyboard.press('/')
  await expect(page.getByLabel('Search repository')).toBeFocused()
})
test('draws a usable fallback without WebGL and rejects malformed imports', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (type: string, ...args: unknown[]) {
        return type.includes('webgl')
          ? null
          : Reflect.apply(original, this, [type, ...args])
      },
    })
  })
  await page.goto('/#explore')
  await expect(page.getByLabel('2D repository map')).toBeVisible()
  await page.getByLabel('Import snapshot file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(page.getByRole('alert')).toContainText('Invalid or unsupported')
})

test('picks a rendered building and focuses it with the camera', async ({
  page,
}) => {
  await page.goto('/#explore')
  await ready(page)
  await page.getByLabel('Top-down view').click()
  const bounds = (await page.locator('.viewport canvas').boundingBox())!
  let found = false
  for (const fy of [0.5, 0.42, 0.58]) {
    for (const fx of [0.5, 0.45, 0.55, 0.38, 0.62]) {
      const x = bounds.x + bounds.width * fx,
        y = bounds.y + bounds.height * fy
      await page.mouse.move(x, y)
      if (await page.locator('.file-tip').isVisible()) {
        await page.mouse.click(x, y)
        found = true
        break
      }
    }
    if (found) break
  }
  expect(found).toBe(true)
  await expect(page.locator('.inspector h2')).toBeVisible()
  await page.keyboard.press('f')
  await page.keyboard.press('Escape')
  await expect(page.locator('.inspector')).toHaveCount(0)
})
