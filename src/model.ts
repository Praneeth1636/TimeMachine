export interface BlobMetric {
  bytes: number
  lines: number | null
}
export interface Entry {
  path: string
  blob: number
  mode: string
}
export interface Change extends Entry {
  previous?: string
  kind: 'A' | 'M' | 'R' | 'D'
  added: number
  removed: number
}
export interface Commit {
  hash: string
  time: number
  author: string
  subject: string
  changes: Change[]
}
export interface Snapshot {
  version: 1
  name: string
  branch: string
  github?: string
  shallow: boolean
  limited: boolean
  blobs: BlobMetric[]
  base: Entry[]
  commits: Commit[]
}
export interface FileState extends Entry {
  touches: number
  added: number
  removed: number
  last: number
  owner: string
  authors: ReadonlyMap<string, number>
  history?: { index: number; prior?: FileState['history'] }
}
export const district = (path: string) =>
  path.includes('/') ? path.split('/')[0] : '(root)'
export function language(path: string) {
  const ext = path.split('/').at(-1)!.split('.').at(-1)!.toLowerCase()
  const types: Record<string, string> = {
    ts: 'TypeScript',
    tsx: 'TypeScript',
    js: 'JavaScript',
    jsx: 'JavaScript',
    mjs: 'JavaScript',
    cjs: 'JavaScript',
    mts: 'TypeScript',
    py: 'Python',
    rs: 'Rust',
    go: 'Go',
    c: 'C',
    cpp: 'C++',
    h: 'C/C++',
    java: 'Java',
    kt: 'Kotlin',
    cs: 'C#',
    rb: 'Ruby',
    php: 'PHP',
    swift: 'Swift',
    vue: 'Vue',
    svelte: 'Svelte',
    md: 'Markdown',
    mdx: 'MDX',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    css: 'CSS',
    scss: 'SCSS',
    html: 'HTML',
    sh: 'Shell',
    toml: 'TOML',
    svg: 'SVG',
    txt: 'Text',
  }
  return Object.hasOwn(types, ext) ? types[ext] : 'Other'
}
export const hotspot = (s: Snapshot, f: FileState) =>
  Math.log1p(f.touches) * Math.log1p(s.blobs[f.blob].lines ?? 0)
export function changedTogether(
  file: FileState,
  current: ReadonlyMap<string, FileState>,
) {
  const revisions = new Set<number>()
  for (let event = file.history; event; event = event.prior)
    revisions.add(event.index)
  if (!revisions.size) return []
  const matches: { path: string; count: number }[] = []
  for (const candidate of current.values()) {
    if (candidate.path === file.path) continue
    let count = 0
    for (let event = candidate.history; event; event = event.prior)
      if (revisions.has(event.index)) count++
    if (count) matches.push({ path: candidate.path, count })
  }
  return matches
    .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path))
    .slice(0, 5)
}

const blank = (e: Entry): FileState => ({
  ...e,
  touches: 0,
  added: 0,
  removed: 0,
  last: -1,
  owner: '',
  authors: new Map(),
})
function apply(files: Map<string, FileState>, commit: Commit, index: number) {
  // Resolve every source against the parent tree, including simultaneous renames.
  const parents = commit.changes.map((c) =>
    c.kind === 'A' ? undefined : files.get(c.previous ?? c.path),
  )
  for (const c of commit.changes)
    if (c.previous || c.kind === 'D') files.delete(c.previous ?? c.path)
  commit.changes.forEach((c, i) => {
    if (c.kind === 'D') return
    const prev = parents[i] ?? blank(c)
    const authors = new Map(prev.authors)
    const count = (authors.get(commit.author) ?? 0) + 1
    authors.set(commit.author, count)
    const owner =
      !prev.owner || count > (authors.get(prev.owner) ?? 0)
        ? commit.author
        : prev.owner
    files.set(c.path, {
      path: c.path,
      mode: c.mode,
      blob: c.blob,
      touches: prev.touches + 1,
      added: prev.added + c.added,
      removed: prev.removed + c.removed,
      last: index,
      authors,
      owner,
      history: { index, prior: prev.history },
    })
  })
}
export class Timeline {
  private checkpoints = new Map<number, Map<string, FileState>>()
  private cursor = -1
  private live: Map<string, FileState>
  readonly growth: { files: number; lines: number }[] = []
  readonly weights = new Map<string, number>()
  constructor(readonly data: Snapshot) {
    this.live = new Map(data.base.map((e) => [e.path, blank(e)]))
    this.checkpoints.set(-1, new Map(this.live))
    const register = (e: Entry) =>
      this.weights.set(
        e.path,
        Math.max(
          this.weights.get(e.path) ?? 1,
          1 + Math.log1p(data.blobs[e.blob].bytes),
        ),
      )
    let lines = 0
    for (const e of data.base) {
      register(e)
      lines += data.blobs[e.blob].lines ?? 0
    }
    const stride = Math.max(32, Math.ceil(data.commits.length / 12))
    data.commits.forEach((c, i) => {
      const affected = new Set(
        c.changes.flatMap((f) =>
          f.previous ? [f.path, f.previous] : [f.path],
        ),
      )
      for (const path of affected) {
        const old = this.live.get(path)
        if (old) lines -= data.blobs[old.blob].lines ?? 0
      }
      apply(this.live, c, i)
      for (const path of affected) {
        const e = this.live.get(path)
        if (e) {
          lines += data.blobs[e.blob].lines ?? 0
          register(e)
        }
      }
      this.growth.push({ files: this.live.size, lines })
      if ((i + 1) % stride === 0) this.checkpoints.set(i, new Map(this.live))
    })
    // Reserve smaller parcels for paths that only exist in earlier revisions.
    for (const [path, weight] of this.weights)
      if (!this.live.has(path)) this.weights.set(path, weight * 0.16)
    this.cursor = data.commits.length - 1
  }
  seek(target: number): ReadonlyMap<string, FileState> {
    target = Math.max(
      -1,
      Math.min(this.data.commits.length - 1, Math.trunc(target)),
    )
    let from = this.cursor <= target ? this.cursor : -Infinity
    for (const key of this.checkpoints.keys())
      if (key <= target && key > from) from = key
    if (from !== this.cursor) this.live = new Map(this.checkpoints.get(from))
    for (let i = from + 1; i <= target; i++)
      apply(this.live, this.data.commits[i], i)
    this.cursor = target
    return this.live
  }
}
export function compare(
  a: ReadonlyMap<string, FileState>,
  b: ReadonlyMap<string, FileState>,
) {
  const changes = new Map<string, 'Added' | 'Removed' | 'Modified'>()
  for (const [p, f] of a) {
    const next = b.get(p)
    if (!next) changes.set(p, 'Removed')
    else if (next.blob !== f.blob || next.mode !== f.mode)
      changes.set(p, 'Modified')
  }
  for (const p of b.keys()) if (!a.has(p)) changes.set(p, 'Added')
  return changes
}
export function anonymous(s: Snapshot): Snapshot {
  const dirs = new Map<string, string>(),
    files = new Map<string, string>(),
    people = new Map<string, string>()
  const alias = (map: Map<string, string>, key: string, label: string) => {
    if (!map.has(key)) map.set(key, label + '-' + (map.size + 1))
    return map.get(key)!
  }
  const path = (p: string) => {
    const parts = p.split('/')
    return [
      ...parts
        .slice(0, -1)
        .map((_, i) =>
          alias(dirs, parts.slice(0, i + 1).join('/'), 'district'),
        ),
      alias(files, p, 'file'),
    ].join('/')
  }
  return {
    version: 1,
    name: 'Anonymous repository',
    branch: 'timeline',
    shallow: s.shallow,
    limited: s.limited,
    blobs: s.blobs.map(({ bytes, lines }) => ({ bytes, lines })),
    base: s.base.map((e) => ({ ...e, path: path(e.path) })),
    commits: s.commits.map((c, i) => ({
      ...c,
      hash: (i + 1).toString(16).padStart(40, '0'),
      author: alias(people, c.author, 'Contributor'),
      subject: '',
      changes: c.changes.map((e) => ({
        ...e,
        path: path(e.path),
        previous: e.previous ? path(e.previous) : undefined,
      })),
    })),
  }
}
export function safeGithub(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(value) &&
    !value.split('/').some((p) => p === '..' || p === '.')
  )
}
export function validateSnapshot(value: unknown): Snapshot {
  const fail = (): never => {
    throw new Error('Invalid or unsupported TimeMachine snapshot.')
  }
  const obj = (x: unknown): Record<string, unknown> =>
    x !== null && typeof x === 'object' && !Array.isArray(x)
      ? (x as Record<string, unknown>)
      : fail()
  const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : fail())
  const str = (x: unknown, max = 16384) =>
    typeof x === 'string' && x.length <= max ? x : fail()
  const num = (x: unknown) =>
    typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : fail()
  const s = obj(value)
  if (
    s.version !== 1 ||
    typeof s.shallow !== 'boolean' ||
    typeof s.limited !== 'boolean'
  )
    fail()
  const blobs = arr(s.blobs).map((v) => {
    const b = obj(v)
    return {
      bytes: num(b.bytes),
      lines: b.lines === null ? null : num(b.lines),
    }
  })
  const path = (v: unknown) => {
    const p = str(v, 4096)
    return p &&
      !p.includes('\0') &&
      p.split('/').length <= 256 &&
      !p.split('/').some((x) => !x || x === '.' || x === '..')
      ? p
      : fail()
  }
  function entry(v: unknown, deleted = false): Entry {
    const e = obj(v),
      blob = num(e.blob),
      mode = str(e.mode, 6)
    if ((!deleted && blob >= blobs.length) || !/^([0-7]{6})$/.test(mode)) fail()
    return { path: path(e.path), mode, blob }
  }
  const commits = arr(s.commits).map((v) => {
    const c = obj(v)
    const hash = str(c.hash, 64)
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash)) fail()
    const time = num(c.time)
    if (time > 253402300799) fail()
    return {
      hash,
      time,
      author: str(c.author),
      subject: str(c.subject, 65536),
      changes: arr(c.changes).map((v) => {
        const e = obj(v),
          kind = e.kind
        if (kind !== 'A' && kind !== 'M' && kind !== 'R' && kind !== 'D')
          return fail()
        return {
          ...entry(e, kind === 'D'),
          kind: kind as Change['kind'],
          previous: e.previous === undefined ? undefined : path(e.previous),
          added: num(e.added),
          removed: num(e.removed),
        }
      }),
    }
  })
  if (!commits.length) fail()
  return {
    version: 1,
    blobs,
    commits,
    base: arr(s.base).map((e) => entry(e)),
    name: str(s.name),
    branch: str(s.branch),
    github: safeGithub(s.github) ? s.github : undefined,
    shallow: s.shallow === true,
    limited: s.limited === true,
  }
}
