import { spawnSync } from 'node:child_process'
import { writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { platform, arch, cpus } from 'node:os'
import { fixture } from './fixture.mjs'
import { analyze } from '../dist/git.js'
import { Timeline } from '../dist/model.js'
import { createServer } from 'vite'
const count = Number(process.argv[2])
if (count) {
  const repo = fixture(count)
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
  })
  try {
    const { makeLayout } = await vite.ssrLoadModule(
      '/packages/viewer/src/layout.ts',
    )
    const start = performance.now(),
      data = await analyze(repo),
      parse = performance.now() - start
    const model = new Timeline(data)
    const layoutStart = performance.now(),
      layout = makeLayout(model.weights),
      layoutMs = performance.now() - layoutStart
    if (layout.plots.length !== count)
      throw Error('Fixture did not reconstruct correctly')
    const seeks = []
    for (let i = 0; i < 100; i++) {
      const begin = performance.now()
      model.seek((i * 37) % 65)
      seeks.push(performance.now() - begin)
    }
    seeks.sort((a, b) => a - b)
    const serialized = JSON.stringify(data)
    if (process.env.TM_BENCH_SNAPSHOTS)
      writeFileSync(
        process.env.TM_BENCH_SNAPSHOTS + '/' + count + '.json',
        serialized,
      )
    console.log(
      JSON.stringify({
        count,
        parse,
        layoutMs,
        seek: seeks[94],
        rss: process.resourceUsage().maxRSS / 1024,
        size: Buffer.byteLength(serialized) / 1024,
      }),
    )
  } finally {
    await vite.close()
    rmSync(repo, { recursive: true, force: true })
  }
} else {
  mkdirSync('artifacts', { recursive: true })
  const rows = []
  for (const n of [100, 1000, 5000, 10000, 50000]) {
    const r = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url), String(n)],
      { encoding: 'utf8' },
    )
    if (r.status !== 0) throw Error(r.stderr + ' ' + r.stdout)
    const result = JSON.parse(r.stdout.trim().split('\n').at(-1))
    rows.push(result)
    console.log(result)
  }
  writeFileSync('artifacts/benchmark.json', JSON.stringify(rows, null, 2))
  writeFileSync(
    'BENCHMARKS.md',
    '# Performance measurements\n\n' +
      [platform(), arch(), cpus()[0].model, process.version].join(' · ') +
      '. Each row uses a fresh process and a real Git repository created with fast-import. Each fixture contains 65 first-parent commits, unique small text blobs, 53 districts and up to eight edits per subsequent commit.\n\n| Files | Git analysis (ms) | Layout (ms) | Seek p95 (ms) | Peak process RSS (MiB) | Snapshot (KiB) |\n|---:|---:|---:|---:|---:|---:|\n' +
      rows
        .map(
          (r) =>
            '| ' +
            [
              r.count,
              r.parse.toFixed(1),
              r.layoutMs.toFixed(1),
              r.seek.toFixed(2),
              r.rss.toFixed(1),
              r.size.toFixed(1),
            ].join(' | ') +
            ' |',
        )
        .join('\n') +
      '\n\nGit analysis includes history, raw change statistics and committed blob reads. Layout measures D3 parcel generation. Seek measures 100 deterministic nonsequential model queries, excluding UI rendering. RSS is the Node process high-water mark and includes fixture construction and the TypeScript loader. Snapshot sizes are uncompressed. Larger blobs and longer histories can substantially change these results.\n',
  )
}
