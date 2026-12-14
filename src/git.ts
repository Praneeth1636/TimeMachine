import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { realpath, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  safeGithub,
  type Snapshot,
  type Entry,
  type Commit,
  type Change,
  type BlobMetric,
} from './model.js'

const defaults = [
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  'vendor',
  'target',
  '__pycache__',
]
export interface Options {
  limit?: number
  exclude?: string[]
  progress?: (message: string) => void
}
function start(cwd: string, args: string[], input?: Iterable<string>) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
  )
  const child = spawn(
    'git',
    [
      '--no-pager',
      '--no-replace-objects',
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'log.showSignature=false',
      ...args,
    ],
    {
      cwd,
      env: {
        ...env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_NO_LAZY_FETCH: '1',
        GIT_ALLOW_PROTOCOL: '',
        GIT_OPTIONAL_LOCKS: '0',
        LC_ALL: 'C',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  child.stderr.resume()
  const done = once(child, 'close')
    .then(([code]) => {
      if (code !== 0)
        throw new Error('Git could not read the requested repository objects.')
    })
    .catch((e) => {
      if (e.code === 'ENOENT')
        throw new Error(
          'Git is missing. Install Git and ensure git is on PATH.',
        )
      throw e
    })
  void done.catch(() => {})
  const sent = input
    ? pipeline(Readable.from(input), child.stdin)
    : Promise.resolve(child.stdin.end())
  void sent.catch(() => {})
  const completion = Promise.all([done, sent])
  void completion.catch(() => {})
  return { out: child.stdout, done: completion, child }
}
async function small(cwd: string, args: string[]) {
  const p = start(cwd, args)
  const chunks: Buffer[] = []
  for await (const chunk of p.out) chunks.push(chunk)
  await p.done
  return Buffer.concat(chunks)
    .toString('utf8')
    .replace(/\r?\n$/, '')
}
async function* tokens(cwd: string, args: string[]) {
  const p = start(cwd, args)
  let pending: Buffer[] = []
  try {
    for await (const buf of p.out) {
      let offset = 0,
        next
      while ((next = buf.indexOf(0, offset)) >= 0) {
        pending.push(buf.subarray(offset, next))
        yield Buffer.concat(pending).toString('utf8')
        pending = []
        offset = next + 1
      }
      if (offset < buf.length) pending.push(buf.subarray(offset))
    }
    await p.done
  } finally {
    if (p.child.exitCode === null) p.child.kill()
  }
}
async function blobMetrics(cwd: string, ids: string[]) {
  const metrics: BlobMetric[] = []
  const p = start(
    cwd,
    ['cat-file', '--batch'],
    ids.map((x) => x + '\n'),
  )
  let header = '',
    remaining = -1,
    bytes = 0,
    lines = 0,
    last = -1,
    binary = false
  for await (const buf of p.out) {
    let i = 0
    while (i < buf.length) {
      if (remaining < 0) {
        const end = buf.indexOf(10, i)
        if (end < 0) {
          header += buf.toString('ascii', i)
          break
        }
        header += buf.toString('ascii', i, end)
        const parts = header.split(' ')
        if (parts[0] !== ids[metrics.length] || parts[1] !== 'blob')
          throw new Error(
            'A Git blob is missing. Fetch the repository objects locally and retry.',
          )
        bytes = remaining = Number(parts[2])
        lines = 0
        last = -1
        binary = false
        header = ''
        i = end + 1
      } else if (remaining === 0) {
        if (buf[i++] !== 10) throw new Error('Invalid cat-file response.')
        metrics.push({
          bytes,
          lines: binary ? null : lines + (last >= 0 && last !== 10 ? 1 : 0),
        })
        remaining = -1
      } else {
        const n = Math.min(remaining, buf.length - i),
          part = buf.subarray(i, i + n)
        if (!binary) {
          binary = part.includes(0)
          if (!binary) {
            let pos = -1
            while ((pos = part.indexOf(10, pos + 1)) >= 0) lines++
          }
        }
        last = part[n - 1]
        remaining -= n
        i += n
      }
    }
  }
  await p.done
  if (metrics.length !== ids.length)
    throw new Error('Incomplete Git blob response.')
  return metrics
}
function githubUrl(raw: string) {
  const m = raw.match(
    /^(?:git@github\.com:|(?:https?|ssh):\/\/(?:[^/@]+@)?github\.com[/:])([\w.-]+)\/([\w.-]+?)\/?$/i,
  )
  const url = m
    ? 'https://github.com/' + m[1] + '/' + m[2].replace(/\.git$/, '')
    : ''
  return safeGithub(url) ? url : undefined
}
export async function analyze(
  directory: string,
  options: Options = {},
): Promise<Snapshot> {
  const cwd = await realpath(directory).catch(() => {
    throw new Error('Repository directory does not exist.')
  })
  if (!(await stat(cwd)).isDirectory())
    throw new Error('Expected a repository directory.')
  const root = await small(cwd, ['rev-parse', '--show-toplevel']).catch(
    (error) => {
      if (error.message.startsWith('Git is missing')) throw error
      throw new Error('This directory is outside a Git working tree.')
    },
  )
  const head = await small(root, [
    'rev-parse',
    '--verify',
    'HEAD^{commit}',
  ]).catch(() => {
    throw new Error(
      'This repository has no commits. Create its first commit and retry.',
    )
  })
  const limit = options.limit ?? 500
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error('Commit limit must be a positive integer.')
  const excludes = new Set([...defaults, ...(options.exclude ?? [])])
  const included = (path: string) =>
    !path.split('/').some((part) => excludes.has(part)) &&
    ![...(options.exclude ?? [])].some(
      (p) => path === p || path.startsWith(p + '/'),
    )
  const blobIds = new Map<string, number>()
  const blob = (hash: string) => {
    let i = blobIds.get(hash)
    if (i === undefined) {
      i = blobIds.size
      blobIds.set(hash, i)
    }
    return i
  }
  const [branch, shallow, remote] = await Promise.all([
    small(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(
      () => '(detached)',
    ),
    small(root, ['rev-parse', '--is-shallow-repository']),
    small(root, ['config', '--get', 'remote.origin.url']).catch(() => ''),
  ])
  options.progress?.('Reading commit history…')
  const stream = tokens(root, [
    'log',
    '--first-parent',
    '--diff-merges=first-parent',
    '--root',
    '--raw',
    '--numstat',
    '--no-abbrev',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    '--no-notes',
    '--no-decorate',
    '--encoding=UTF-8',
    '-M',
    '-z',
    '-n',
    String(limit),
    '--format=%x00TM%x00%H%x00%P%x00%ct%x00%an%x00%s',
    head,
    '--',
  ])
  const next = async () => {
    const t = await stream.next()
    if (t.done) throw new Error('Incomplete Git record.')
    return t.value
  }
  const commits: Commit[] = []
  let parent = '',
    current: Commit | undefined,
    byPath = new Map<string, Change>()
  for await (const token of stream) {
    if (!token) continue
    if (token === 'TM') {
      const hash = await next()
      parent = (await next()).split(' ')[0]
      current = {
        hash,
        time: Number(await next()),
        author: await next(),
        subject: await next(),
        changes: [],
      }
      commits.push(current)
      byPath = new Map()
      continue
    }
    if (!current) throw new Error('Unexpected Git record.')
    const t = token.replace(/^\n/, '')
    if (t.startsWith(':')) {
      const [oldMode, mode, , oid, status] = t.slice(1).split(' ')
      const old = await next(),
        dest =
          status.startsWith('R') || status.startsWith('C') ? await next() : old
      const was = oldMode !== '000000' && oldMode !== '160000' && included(old)
      const now = mode !== '000000' && mode !== '160000' && included(dest)
      if (!was && !now) continue
      const kind: Change['kind'] = !now
        ? 'D'
        : !was
          ? 'A'
          : status.startsWith('R')
            ? 'R'
            : 'M'
      const change: Change = {
        path: now ? dest : old,
        previous: kind === 'R' ? old : undefined,
        kind,
        mode,
        blob: now ? blob(oid) : 0,
        added: 0,
        removed: 0,
      }
      byPath.set(dest, change)
      current.changes.push(change)
    } else {
      const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(t)
      if (!match) throw new Error('Unexpected Git statistics record.')
      let path = match[3]
      if (!path) {
        await next()
        path = await next()
      }
      const change = byPath.get(path)
      if (change) {
        change.added = Number(match[1]) || 0
        change.removed = Number(match[2]) || 0
      }
    }
  }
  commits.reverse()
  options.progress?.('Reconstructing file changes…')
  let baseRef = parent
  if (!parent && shallow === 'true') {
    const raw = await small(root, ['cat-file', '-p', commits[0].hash])
    if (/^parent /m.test(raw.split('\n\n')[0])) {
      baseRef = commits[0].hash
      commits[0].changes = []
    }
  }
  const base: Entry[] = []
  if (baseRef)
    for await (const record of tokens(root, ['ls-tree', '-rz', baseRef])) {
      const sep = record.indexOf('\t'),
        [mode, type, oid] = record.slice(0, sep).split(' '),
        path = record.slice(sep + 1)
      if (type === 'blob' && included(path))
        base.push({ path, mode, blob: blob(oid) })
    }
  const blobs = await blobMetrics(root, Array.from(blobIds.keys()))
  return {
    version: 1,
    name: basename(root),
    branch,
    github: githubUrl(remote),
    shallow: shallow === 'true',
    limited: Boolean(parent),
    commits,
    base,
    blobs,
  }
}
