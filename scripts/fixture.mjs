import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
// fast-import creates genuine commits, trees and blobs without populating a worktree.
export function fixture(count) {
  const repo = mkdtempSync(join(tmpdir(), 'tm-fixture-'))
  function git(args, input) {
    const r = spawnSync('git', ['-C', repo, ...args], {
      input,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    })
    if (r.status !== 0) throw Error(r.stderr)
  }
  git(['init', '-qb', 'main'])
  const records = [],
    timestamp = 1700000000
  function start(i) {
    records.push(
      'commit refs/heads/main',
      'committer Fixture <benchmark@example.invalid> ' +
        (timestamp + i * 86400) +
        ' +0000',
      'data ' + ('Revision ' + i).length,
      'Revision ' + i,
    )
  }
  const path = (i) =>
    'packages/district-' +
    (i % 53) +
    '/module-' +
    Math.floor(i / 500) +
    '/file-' +
    i +
    '.ts'
  function write(i, revision) {
    const lines = 1 + (i % 24),
      body =
        '// ' + i + ' revision ' + revision + '\n' + 'export {}\n'.repeat(lines)
    records.push(
      'M 100644 inline ' + path(i),
      'data ' + Buffer.byteLength(body),
      body,
    )
  }
  start(0)
  for (let i = 0; i < count; i++) write(i, 0)
  records.push('')
  for (let rev = 1; rev < 65; rev++) {
    start(rev)
    for (let i = 0; i < Math.min(count, 8); i++)
      write((rev * 17 + i) % count, rev)
    records.push('')
  }
  records.push('done', '')
  git(['fast-import', '--quiet'], records.join('\n'))
  return repo
}
