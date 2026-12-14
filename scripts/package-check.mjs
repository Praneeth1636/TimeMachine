import { spawn, spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
  chmodSync,
  statSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { get } from 'node:http'
import { chromium } from '@playwright/test'
const output = resolve('artifacts')
mkdirSync(output, { recursive: true })
function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { encoding: 'utf8', ...options })
  if (result.status !== 0)
    throw Error((result.error?.message ?? '') + result.stderr + result.stdout)
  return result.stdout.trim()
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const manifest = JSON.parse(
  run(npm, [
    'pack',
    '--pack-destination',
    output,
    '--json',
    '--ignore-scripts',
  ]),
)[0]
const tarball = join(output, manifest.filename),
  entries = manifest.files.map((f) => f.path)
for (const file of [
  'dist/cli.js',
  'dist/web/index.html',
  'dist/web/demo.json',
  'README.md',
  'LICENSE',
  'SECURITY.md',
  'node_modules/commander/package.json',
])
  assert(entries.includes(file), 'Missing ' + file)
assert(
  entries.every((f) => !/(^|\/)(\.env|\.git\/|tests\/|artifacts\/)/.test(f)),
)
assert(entries.some((f) => f.startsWith('dist/web/assets/ThreeCity-')))
const temp = mkdtempSync(join(tmpdir(), 'tm-installed-')),
  repo = join(temp, 'unrelated-project')
let child, browser
try {
  writeFileSync(
    join(temp, 'package.json'),
    '{"name":"isolated-install","private":true}',
  )
  run(
    npm,
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      tarball,
    ],
    { cwd: temp },
  )
  const pkg = join(temp, 'node_modules', 'repo-time-machine')
  const bin = join(
    pkg,
    JSON.parse(readFileSync(join(pkg, 'package.json'))).bin[
      'repo-time-machine'
    ],
  )
  if (process.platform !== 'win32') assert(statSync(bin).mode & 0o111)
  assert.equal(
    run(npm, ['exec', '--offline', '--', 'repo-time-machine', '--version'], {
      cwd: temp,
    }),
    '0.1.0',
  )
  assert(
    run(process.execPath, [bin, '--help'], { cwd: temp }).includes('--no-open'),
  )
  mkdirSync(repo)
  run('git', ['init', '-qb', 'main'], { cwd: repo })
  writeFileSync(join(repo, 'hello.ts'), 'export const greeting = "hello"\n')
  run('git', ['add', 'hello.ts'], { cwd: repo })
  run(
    'git',
    [
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'commit.gpgSign=false',
      '-c',
      'user.name=Package Check',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-qm',
      'unrelated fixture',
    ],
    { cwd: repo },
  )
  run(
    process.execPath,
    [bin, '--anonymous', '--export', join(temp, 'city.json')],
    { cwd: repo },
  )
  assert(!readFileSync(join(temp, 'city.json'), 'utf8').includes('hello.ts'))
  // CI substitutes a URL recorder for the OS launcher. Chrome then navigates
  // to that exact URL. TM_NATIVE_OPEN=1 also exercises the real OS launcher.
  const env = { ...process.env }
  const native = process.env.TM_NATIVE_OPEN === '1'
  if (!native && process.platform !== 'win32') {
    const tool = join(temp, process.platform === 'darwin' ? 'open' : 'xdg-open')
    writeFileSync(tool, '#!/bin/sh\nprintf "%s" "$1" > "$TM_CAPTURE_URL"\n')
    chmodSync(tool, 0o755)
    env.PATH = temp + ':' + env.PATH
    env.TM_CAPTURE_URL = join(temp, 'opened-url')
  }
  child = spawn(
    process.execPath,
    [bin, ...(process.platform === 'win32' && !native ? ['--no-open'] : [])],
    { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let launchErrors = ''
  child.stderr.on('data', (chunk) => {
    launchErrors += chunk
  })
  const url = await new Promise((resolve, reject) => {
    let log = ''
    const timeout = setTimeout(
      () => reject(Error('Installed CLI startup timed out')),
      20000,
    )
    child.stdout.on('data', (chunk) => {
      log += chunk
      const hit = log.match(/http:\/\/127\.0\.0\.1:\d+(?=\s)/)
      if (hit) {
        clearTimeout(timeout)
        resolve(hit[0])
      }
    })
    child.once('exit', (code) => {
      clearTimeout(timeout)
      reject(Error('CLI stopped with ' + code))
    })
  })
  if (!native && process.platform !== 'win32') {
    for (let i = 0; i < 50 && !existsSync(env.TM_CAPTURE_URL); i++)
      await new Promise((r) => setTimeout(r, 50))
    assert.equal(readFileSync(env.TM_CAPTURE_URL, 'utf8'), url)
  }
  const data = await (await fetch(url + '/snapshot.json')).json()
  assert.equal(data.name, 'unrelated-project')
  assert.equal(data.commits.length, 1)
  assert.equal(
    (
      await fetch(url + '/snapshot.json', {
        headers: { Origin: 'https://example.invalid' },
      })
    ).status,
    403,
  )
  // fetch normalizes Host. Use the native HTTP client to exercise the header.
  const hostStatus = await new Promise((resolve, reject) => {
    get(
      url + '/snapshot.json',
      { headers: { Host: 'example.invalid' } },
      (response) => {
        response.resume()
        resolve(response.statusCode)
      },
    ).on('error', reject)
  })
  assert.equal(hostStatus, 403)
  assert.equal((await fetch(url + '/package.json')).status, 404)
  assert.equal((await fetch(url + '/demo.json')).status, 404)
  assert.equal(
    (await fetch(url + '/snapshot.json', { method: 'POST' })).status,
    405,
  )
  browser = await chromium.launch({
    channel: process.env.TM_BROWSER_CHANNEL || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  await page.goto(url)
  await page.locator('canvas[data-ready="true"]').waitFor()
  await page.getByRole('button', { name: 'hello.ts', exact: true }).click()
  assert.equal(await page.locator('.inspector h2').textContent(), 'hello.ts')
  assert(
    (await page.locator('.detail').textContent()).includes('Physical lines1'),
  )
  assert(
    !launchErrors.includes('Open the local URL above'),
    'System browser launch failed',
  )
  console.log(
    'Verified tarball, offline isolated install, executable, CLI flags, loopback access controls, browser launcher and actual file inspector.',
  )
  console.log(
    tarball + ' (' + manifest.size + ' bytes; ' + manifest.integrity + ')',
  )
} finally {
  await browser?.close()
  if (child && child.exitCode === null) {
    const closed = once(child, 'close')
    child.kill()
    await closed
  }
  rmSync(temp, { recursive: true, force: true })
}
