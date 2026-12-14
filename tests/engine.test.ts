import { exportSnapshot } from '../src/export'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { analyze } from '../src/git'
import {
  Timeline,
  changedTogether,
  hotspot,
  compare,
  anonymous,
  validateSnapshot,
} from '../src/model'
import { makeLayout } from '../packages/viewer/src/layout'
let repo: string
const git = (...args: string[]) =>
  execFileSync(
    'git',
    [
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'commit.gpgSign=false',
      '-C',
      repo,
      ...args,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim()
const file = (name: string, value: string | Buffer) =>
  writeFile(join(repo, name), value)
const commit = (message: string) => {
  git('add', '-A')
  git('commit', '-qm', message)
}
beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tm-engine-'))
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Local Tester')
  git('config', 'user.email', 'test@example.invalid')
})
afterEach(() => rm(repo, { recursive: true, force: true }))
it('reports empty repositories and invalid directories', async () => {
  await expect(analyze(repo)).rejects.toThrow('no commits')
  await expect(analyze(join(repo, 'missing'))).rejects.toThrow('does not exist')
})
it('reads exact text and binary metrics and NUL-delimited paths', async () => {
  await file('中 文\nfile.ts', 'one\ntwo')
  await file('TM', '')
  await file('image', Buffer.from([0, 5, 10]))
  await mkdir(join(repo, 'dist'))
  await file('dist/build', 'ignored')
  commit('initial')
  const s = await analyze(repo),
    t = new Timeline(s),
    files = t.seek(0)
  expect(files.size).toBe(3)
  expect(s.blobs[files.get('中 文\nfile.ts')!.blob]).toEqual({
    bytes: 7,
    lines: 2,
  })
  expect(s.blobs[files.get('image')!.blob].lines).toBeNull()
  expect(s.blobs[files.get('TM')!.blob].lines).toBe(0)
})
it('replays renames, changes and deletions and retains author attribution', async () => {
  await file('source.ts', 'a\nb\nc\n')
  commit('add')
  await rename(join(repo, 'source.ts'), join(repo, 'new name.ts'))
  commit('rename')
  await file('new name.ts', 'a\nb\nc\nd\n')
  commit('append')
  await rm(join(repo, 'new name.ts'))
  commit('delete')
  const s = await analyze(repo),
    t = new Timeline(s)
  expect(s.commits.map((c) => c.changes[0].kind)).toEqual(['A', 'R', 'M', 'D'])
  expect(t.seek(3).size).toBe(0)
  const original = new Map(t.seek(0))
  const f = t.seek(2).get('new name.ts')!
  expect([f.touches, f.added, f.removed]).toEqual([3, 4, 0])
  expect(hotspot(s, f)).toBeCloseTo(Math.log(4) * Math.log(5))
  expect(compare(original, t.seek(2)).get('source.ts')).toBe('Removed')
  expect(t.growth.map((v) => v.lines)).toEqual([3, 3, 4, 0])
  expect(t.seek(1).get('new name.ts')!.owner).toBe('Local Tester')
})
it('seeds limited windows from the parent tree and handles custom exclusions', async () => {
  await mkdir(join(repo, 'cache'))
  await file('cache/a', 'exclude')
  await file('old', 'one')
  commit('baseline')
  await file('new', 'two')
  commit('recent')
  const s = await analyze(repo, { limit: 1, exclude: ['cache'] })
  expect(s.limited).toBe(true)
  expect(s.base.map((f) => f.path)).toEqual(['old'])
  expect(new Timeline(s).seek(0).get('old')!.last).toBe(-1)
})
it('diffs merges against the first parent', async () => {
  await file('base', 'base')
  commit('root')
  git('checkout', '-qb', 'side')
  await file('side', 'side')
  commit('side')
  git('checkout', '-q', 'main')
  await file('main', 'main')
  commit('main')
  git('merge', '--no-ff', '-qm', 'merge side', 'side')
  const s = await analyze(repo)
  expect(s.commits.map((c) => c.subject)).toEqual([
    'root',
    'main',
    'merge side',
  ])
  expect(s.commits.at(-1)!.changes.map((c) => c.path)).toEqual(['side'])
  expect(new Timeline(s).seek(2).size).toBe(3)
})
it('treats the shallow boundary as a baseline', async () => {
  await file('a', 'a')
  commit('first')
  await file('b', 'b')
  commit('second')
  const dest = join(repo, 'copy')
  git('clone', '-q', '--depth', '1', 'file://' + repo, dest)
  const s = await analyze(dest)
  expect(s.shallow).toBe(true)
  expect(s.commits[0].changes).toHaveLength(0)
  expect(new Timeline(s).seek(0).size).toBe(2)
})
it('sanitizes remote metadata, validates imports and anonymizes identifiers', async () => {
  git(
    'remote',
    'add',
    'origin',
    'https://fixture-user:fixture-password@github.com/example/project.git',
  )
  await file('secret.ts', 'private content')
  commit('sensitive message')
  const s = await analyze(repo)
  expect(s.github).toBe('https://github.com/example/project')
  expect(JSON.stringify(s)).not.toMatch(
    /fixture-password|private content|test@example/,
  )
  const a = validateSnapshot(JSON.parse(JSON.stringify(anonymous(s))))
  expect(JSON.stringify(a)).not.toMatch(
    /secret.ts|Local Tester|sensitive message|github.com/,
  )
  expect(new Timeline(a).seek(0).size).toBe(1)
  expect(() => validateSnapshot({ ...s, blobs: [] })).toThrow()
  expect(() => validateSnapshot({})).toThrow()
})
it('reserves deterministic nonoverlapping parcels across a 5000-file tree', () => {
  const weights = Array.from(
    { length: 5000 },
    (_, i) =>
      ['pkg/' + (i % 30) + '/file' + i + '.ts', 1 + Math.log1p(i)] as [
        string,
        number,
      ],
  )
  const a = makeLayout(weights).plots,
    b = makeLayout([...weights].reverse()).plots
  expect(a).toEqual(b)
  const sorted = a.sort((p, q) => p.x - p.w / 2 - (q.x - q.w / 2))
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]
    expect(p.w * p.d).toBeGreaterThan(0)
    for (let j = i + 1; j < sorted.length; j++) {
      const q = sorted[j]
      if (q.x - q.w / 2 >= p.x + p.w / 2) break
      if (Math.abs(q.z - p.z) < (q.d + p.d) / 2)
        throw Error('Overlapping parcels')
    }
  }
})

it('replays from periodic checkpoints across repeated forward and backward seeks', async () => {
  for (let i = 0; i < 67; i++) {
    await file('series.ts', 'a\n'.repeat(i + 1))
    commit('revision ' + i)
  }
  const s = await analyze(repo),
    timeline = new Timeline(s)
  for (const i of [66, 0, 32, 16, 64, 1, 63, 65, 33]) {
    const f = timeline.seek(i).get('series.ts')!
    expect(s.blobs[f.blob].lines).toBe(i + 1)
    expect(f.touches).toBe(i + 1)
    expect(timeline.growth[i].lines).toBe(i + 1)
  }
})

it('redacts recognized credentials in ordinary snapshot metadata', async () => {
  await file('api_key=fixture-example.ts', 'content')
  commit(
    'connection https://name:fixture-password@example.invalid api_key=fixture-example',
  )
  const safe = validateSnapshot(exportSnapshot(await analyze(repo)))
  expect(JSON.stringify(safe)).not.toMatch(/fixture-example|fixture-password/)
  expect(new Timeline(safe).seek(0).size).toBe(1)
})

it('ranks shared commits at the cursor and follows the surviving file through a rename', async () => {
  await file('editor.ts', 'editor')
  await file('draft.ts', 'draft')
  commit('start both')
  await rename(join(repo, 'draft.ts'), join(repo, 'saved.ts'))
  await file('editor.ts', 'updated')
  commit('move draft')
  await file('editor.ts', 'updated again')
  await file('format.ts', 'format')
  commit('add formatter')
  await rm(join(repo, 'saved.ts'))
  commit('remove saved')
  const timeline = new Timeline(await analyze(repo))
  const rank = (i: number) => {
    const current = timeline.seek(i)
    return changedTogether(current.get('editor.ts')!, current)
  }
  expect(rank(0)).toEqual([{ path: 'draft.ts', count: 1 }])
  expect(rank(2)).toEqual([
    { path: 'saved.ts', count: 2 },
    { path: 'format.ts', count: 1 },
  ])
  expect(rank(3)).toEqual([{ path: 'format.ts', count: 1 }])
})
