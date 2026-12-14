import { useMemo, useState } from 'react'
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  FileCode2,
  X,
  GitCommitHorizontal,
  ExternalLink,
  Layers3,
} from 'lucide-react'
import {
  changedTogether,
  district,
  language,
  hotspot,
  type Snapshot,
  type FileState,
  type Timeline,
} from '../../../src/model'
import { date, fmt, bytes } from './cityModel'
type Files = ReadonlyMap<string, FileState>
export function FileTree({
  files,
  select,
  selected,
  search,
}: {
  files: Files
  select: (p: string) => void
  selected: string | null
  search: string
}) {
  const [expanded, setExpanded] = useState(new Set<string>()),
    [limit, setLimit] = useState(100)
  const tree = useMemo(() => {
    interface Dir {
      dirs: Map<string, Dir>
      files: string[]
    }
    const make = (): Dir => ({ dirs: new Map(), files: [] }),
      root = make()
    for (const path of [...files.keys()].sort()) {
      let dir = root
      for (const part of path.split('/').slice(0, -1)) {
        if (!dir.dirs.has(part)) dir.dirs.set(part, make())
        dir = dir.dirs.get(part)!
      }
      dir.files.push(path)
    }
    return root
  }, [files])
  const rows: { dir: boolean; path: string; level: number }[] = []
  function walk(node: typeof tree, prefix: string, level: number) {
    for (const [name, child] of node.dirs) {
      if (rows.length > limit) return
      const path = prefix + name
      rows.push({ dir: true, path, level })
      if (expanded.has(path)) walk(child, path + '/', level + 1)
    }
    for (const path of node.files) {
      if (rows.length > limit) return
      rows.push({ dir: false, path, level })
    }
  }
  if (search)
    for (const path of files.keys()) {
      rows.push({ dir: false, path, level: 0 })
      if (rows.length > limit) break
    }
  else walk(tree, '', 0)
  return (
    <div className="tree">
      {rows.slice(0, limit).map((r) => {
        const open = expanded.has(r.path)
        return (
          <button
            title={r.path}
            className={'tree-row ' + (selected === r.path ? 'chosen' : '')}
            style={{ paddingLeft: 8 + r.level * 12 }}
            key={(r.dir ? 'd' : 'f') + r.path}
            onClick={() => {
              if (!r.dir) {
                select(r.path)
                return
              }
              const n = new Set(expanded)
              if (n.has(r.path)) n.delete(r.path)
              else n.add(r.path)
              setExpanded(n)
            }}
          >
            {r.dir ? (
              <>
                {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}{' '}
                {open ? <FolderOpen size={15} /> : <Folder size={15} />}
              </>
            ) : (
              <FileCode2 size={14} className="file-icon" />
            )}
            <span>{search ? r.path : r.path.split('/').at(-1)}</span>
          </button>
        )
      })}
      {rows.length > limit && (
        <button onClick={() => setLimit(limit + 150)}>Show more</button>
      )}
      {!rows.length && (
        <p className="muted">No matching files at this commit.</p>
      )}
    </div>
  )
}
export function Spark({
  values,
  color = '#48d6c5',
}: {
  values: number[]
  color?: string
}) {
  const max = values.reduce((m, v) => Math.max(m, v), 1),
    pts = values
      .map(
        (v, i) =>
          (i * 240) / Math.max(1, values.length - 1) +
          ',' +
          (38 - (33 * v) / max),
      )
      .join(' ')
  return (
    <svg
      className="spark"
      viewBox="0 0 240 40"
      preserveAspectRatio="none"
      aria-label="Trend across the selected history"
    >
      <polyline fill="none" stroke={color} strokeWidth="2" points={pts} />
    </svg>
  )
}
export function Inspector({
  f,
  s,
  close,
  seek,
  index,
  removed,
  current,
  focus,
}: {
  f: FileState
  s: Snapshot
  close: () => void
  seek: (i: number) => void
  index: number
  removed: boolean
  current: Files
  focus: (path: string) => void
}) {
  const related = useMemo(
    () => (removed ? [] : changedTogether(f, current)),
    [f, current, removed],
  )
  const blob = s.blobs[f.blob],
    history: number[] = []
  for (let h = f.history; h; h = h.prior) history.push(h.index)
  const bins = Array<number>(32).fill(0)
  for (const i of history)
    bins[Math.min(31, Math.floor((i * 32) / (index + 1)))]++
  return (
    <aside className="inspector panel">
      <div className="section-title">
        File inspector
        <button aria-label="Close inspector" onClick={close}>
          <X />
        </button>
      </div>
      <div className="panel-scroll">
        <FileCode2 className="file-mark" />
        <h2>{f.path.split('/').at(-1)}</h2>
        <p className="filepath">{f.path}</p>
        <span className="pill">{language(f.path)}</span>
        {removed && <span className="pill">Removed since baseline</span>}
        <dl className="detail">
          {[
            [
              'Physical lines',
              blob.lines === null ? 'Binary' : fmt(blob.lines),
            ],
            ['File size', bytes(blob.bytes)],
            ['Changes', fmt(f.touches)],
            ['Lines added', '+' + fmt(f.added)],
            ['Lines removed', '−' + fmt(f.removed)],
            [
              'Last changed',
              f.last < 0 ? 'Before window' : date(s.commits[f.last].time),
            ],
          ].map(([a, b]) => (
            <div key={a}>
              <dt>{a}</dt>
              <dd>{b}</dd>
            </div>
          ))}
        </dl>
        {!removed && (
          <section className="related-files" aria-label="Changed together">
            <h3>Changed together</h3>
            <p>Files touched in the same commits.</p>
            {related.length ? (
              related.map(({ path, count }) => (
                <button key={path} title={path} onClick={() => focus(path)}>
                  <span>
                    <b>{path.split('/').at(-1)}</b>
                    <small>
                      {path.includes('/')
                        ? path.slice(0, path.lastIndexOf('/'))
                        : 'Repository root'}
                    </small>
                  </span>
                  <span className="shared-count">
                    {count} {count === 1 ? 'commit' : 'commits'}
                  </span>
                </button>
              ))
            ) : (
              <p className="related-empty">
                No shared commits with another current file in this window.
              </p>
            )}
          </section>
        )}
        <h3>Contributors</h3>
        {[...f.authors]
          .sort((a, b) => b[1] - a[1])
          .map(([name, n]) => (
            <div className="owner" key={name}>
              <span>{name}</span>
              <b>{Math.round((n * 100) / f.touches)}%</b>
            </div>
          ))}
        {!f.touches && <p className="muted">No changes in this window.</p>}
        <h3>Activity</h3>
        <Spark values={bins} />
        <h3>Recent commits</h3>
        {history.slice(0, 7).map((i) => (
          <button className="commit-row" onClick={() => seek(i)} key={i}>
            <GitCommitHorizontal size={15} />
            <span>
              {s.commits[i].subject || 'Commit'}
              <small>
                {s.commits[i].hash.slice(0, 7)} · {date(s.commits[i].time)}
              </small>
            </span>
          </button>
        ))}
        {s.github && !removed && (
          <a
            className="text-link"
            href={
              s.github +
              '/blob/' +
              s.commits[index].hash +
              '/' +
              f.path.split('/').map(encodeURIComponent).join('/')
            }
            target="_blank"
            rel="noreferrer"
          >
            View file on GitHub <ExternalLink size={13} />
          </a>
        )}
      </div>
    </aside>
  )
}
export function Analytics({
  s,
  files,
  model,
  index,
  focus,
  seek,
  filter,
  close,
}: {
  s: Snapshot
  files: Files
  model: Timeline
  index: number
  focus: (p: string) => void
  seek: (i: number) => void
  filter: (kind: string, name: string) => void
  close: () => void
}) {
  const [report, setReport] = useState('Maintenance hotspots')
  const all = [...files.values()]
  const group = new Map<string, number>()
  const grouped = [
    'Active directories',
    'Languages',
    'Contributors',
    'Ownership concentration',
  ].includes(report)
  if (report === 'Contributors') {
    for (const c of s.commits.slice(0, index + 1))
      group.set(c.author, (group.get(c.author) ?? 0) + 1)
  } else if (grouped)
    for (const f of all) {
      const name =
        report === 'Languages'
          ? language(f.path)
          : report === 'Active directories'
            ? district(f.path)
            : f.owner || 'Unknown'
      group.set(
        name,
        (group.get(name) ?? 0) +
          (report === 'Active directories' ? f.touches : 1),
      )
    }
  const rows = grouped
    ? [...group]
    : all.map(
        (f) =>
          [
            f.path,
            report === 'Largest files'
              ? (s.blobs[f.blob].lines ?? 0)
              : report === 'Frequent changes'
                ? f.touches
                : hotspot(s, f),
          ] as [string, number],
      )
  rows.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const growth = model.growth.slice(0, index + 1)
  return (
    <section className="analytics panel">
      <div className="section-title">
        <Layers3 size={16} /> Repository analytics
        <button onClick={close} aria-label="Close analytics">
          <X size={15} />
        </button>
      </div>
      <div className="panel-scroll">
        <div className="chart-pair">
          {[
            ['Physical lines', growth.map((v) => v.lines)],
            ['Files', growth.map((v) => v.files)],
            [
              'Files changed per commit',
              s.commits.slice(0, index + 1).map((c) => c.changes.length),
            ],
          ].map(([name, vals]) => (
            <div key={name as string}>
              <span>{name}</span>
              <b>{fmt((vals as number[]).at(-1) ?? 0)}</b>
              <Spark values={vals as number[]} />
            </div>
          ))}
        </div>
        <label className="field">
          Report
          <select value={report} onChange={(e) => setReport(e.target.value)}>
            {[
              'Maintenance hotspots',
              'Frequent changes',
              'Largest files',
              'Active directories',
              'Contributors',
              'Ownership concentration',
              'Languages',
              'Commit activity',
            ].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {report === 'Maintenance hotspots' && (
          <p className="muted">
            Ranked by log(1 + changes) × log(1 + physical lines). Large,
            often-edited files can deserve a closer look. Frequency alone says
            little about quality.
          </p>
        )}
        {report === 'Commit activity'
          ? s.commits
              .slice(0, index + 1)
              .map((c, i) => ({ c, i }))
              .sort((a, b) => b.c.changes.length - a.c.changes.length)
              .slice(0, 30)
              .map(({ c, i }) => (
                <button key={c.hash} className="rank" onClick={() => seek(i)}>
                  <span>{c.subject || c.hash.slice(0, 7)}</span>
                  <b>{c.changes.length} files</b>
                </button>
              ))
          : rows.slice(0, 30).map(([name, value], i) => (
              <button
                key={name}
                className="rank"
                onClick={() => (grouped ? filter(report, name) : focus(name))}
              >
                <small>{String(i + 1).padStart(2, '0')}</small>
                <span>{name}</span>
                <b>
                  {report === 'Maintenance hotspots'
                    ? value.toFixed(1)
                    : fmt(value)}
                </b>
              </button>
            ))}
      </div>
    </section>
  )
}
