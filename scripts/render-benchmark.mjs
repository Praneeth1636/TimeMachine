import { chromium } from '@playwright/test'
import { preview } from 'vite'
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
const server = await preview({
  configFile: false,
  root: resolve('dist/web'),
  build: { outDir: '.' },
  preview: { host: '127.0.0.1', port: 0 },
})
const browser = await chromium.launch({
  channel: process.env.TM_BROWSER_CHANNEL || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const rows = []
try {
  for (const n of [100, 1000, 5000, 10000, 50000]) {
    const path = resolve('artifacts/bench-fixtures/' + n + '.json')
    if (!existsSync(path))
      throw Error(
        'Generate fixtures with TM_BENCH_SNAPSHOTS=artifacts/bench-fixtures npm run benchmark',
      )
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    })
    await page.goto(
      'http://127.0.0.1:' + server.httpServer.address().port + '/#explore',
    )
    await page.locator('canvas[data-ready="true"]').waitFor()
    const first = performance.now()
    await page.getByLabel('Import snapshot file').setInputFiles(path)
    await page.waitForFunction(
      (n) =>
        document
          .querySelector('.scene-title p')
          ?.textContent.includes(n.toLocaleString('en-US') + ' files') &&
        !!document.querySelector('canvas[data-ready="true"]'),
      n,
    )
    const load = performance.now() - first
    const frame = await page.evaluate(async () => {
      const canvas = document.querySelector('.viewport canvas'),
        r = canvas.getBoundingClientRect()
      const point = {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons: 1,
        bubbles: true,
        clientX: r.x + r.width / 2,
        clientY: r.y + r.height / 2,
      }
      // OrbitControls normally uses captured native pointer events. Wheel input
      // also invalidates the demand-rendered scene for each measured frame.
      const times = []
      let then = performance.now()
      for (let i = 0; i < 45; i++) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', {
            ...point,
            deltaY: i % 2 ? 8 : -8,
            cancelable: true,
          }),
        )
        await new Promise((done) => requestAnimationFrame(done))
        const now = performance.now()
        if (i > 4) times.push(now - then)
        then = now
      }
      times.sort((a, b) => a - b)
      return { median: times[19], p95: times[37] }
    })
    rows.push({ files: n, load, ...frame })
    console.log(rows.at(-1))
    await page.close()
  }
  writeFileSync(
    'artifacts/render-benchmark.json',
    JSON.stringify(rows, null, 2),
  )
  const heading = '\n## Browser rendering\n'
  const body = readFileSync('BENCHMARKS.md', 'utf8').split(heading)[0]
  writeFileSync('BENCHMARKS.md', body)
  appendFileSync(
    'BENCHMARKS.md',
    heading +
      '\nHeadless Chrome ' +
      browser.version() +
      ' at 1280 × 800, SwiftShader software WebGL. Import includes browser file transfer, validation, model construction, layout worker and first scene frame. Frame intervals sample 40 requestAnimationFrame callbacks during alternating wheel input after 5 warm-up frames. These are end-to-end browser intervals and depend on rendering hardware and browser scheduling.\n\n| Files | Import to scene (ms) | Median frame interval (ms) | p95 interval (ms) |\n|---:|---:|---:|---:|\n' +
      rows
        .map(
          (r) =>
            '| ' +
            [
              r.files,
              r.load.toFixed(0),
              r.median.toFixed(1),
              r.p95.toFixed(1),
            ].join(' | ') +
            ' |',
        )
        .join('\n') +
      '\n',
  )
} finally {
  await browser.close()
  await new Promise((done) => server.httpServer.close(done))
}
