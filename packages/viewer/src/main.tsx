import { useEffect, useState, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  GitBranch,
  GitCommitHorizontal,
  FolderTree,
  Search,
  Settings2,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Box,
  ChartNoAxesCombined,
  SlidersHorizontal,
  Crosshair,
  Maximize2,
  RotateCcw,
  Plus,
  Minus,
  X,
  PanelLeftClose,
  Layers3,
  Upload,
  Image,
  Monitor,
  Compass,
  Map as MapIcon,
  ShieldCheck,
} from 'lucide-react'
import { motion } from 'motion/react'
import {
  Timeline,
  compare,
  language,
  district,
  hotspot,
  validateSnapshot,
  type Snapshot,
} from '../../../src/model'
import { exportSnapshot } from '../../../src/export'
import { type Layout } from './layout'
import {
  fmt,
  date,
  modes,
  legends,
  palette,
  ownerColor,
  type Mode,
} from './cityModel'
import { useCity } from './store'
import Viewport, { type Capture } from './Viewport'
import { Inspector, Analytics, FileTree } from './panels'
import { Brand, IconButton, download } from './common'
import Landing from './Landing'

import './style.css'
const local = !!document.querySelector('meta[name="timemachine-local"]')
function App() {
  const [data, setData] = useState<Snapshot>(),
    [error, setError] = useState(''),
    [explore, setExplore] = useState(local || location.hash === '#explore')
  const input = useRef<HTMLInputElement>(null)
  function load(s: Snapshot) {
    useCity.getState().set({
      index: s.commits.length - 1,
      selected: null,
      playing: false,
      mode: 'Size',
    })
    useCity.getState().view('iso')
    setData(s)
    setError('')
  }
  useEffect(() => {
    fetch(local ? './snapshot.json' : './demo.json')
      .then((r) => {
        if (!r.ok) throw new Error('Could not open repository data.')
        return r.json()
      })
      .then((v) => load(validateSnapshot(v)))
      .catch((e) => setError(e.message))
    const nav = () => setExplore(local || location.hash === '#explore')
    window.addEventListener('hashchange', nav)
    return () => window.removeEventListener('hashchange', nav)
  }, [])
  const open = () => {
    setExplore(true)
    location.hash = 'explore'
  }
  return (
    <>
      <input
        ref={input}
        className="hidden-input"
        aria-label="Import snapshot file"
        type="file"
        accept=".json,application/json"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            if (f.size > 100 * 1024 * 1024)
              throw new Error(
                'Snapshot exceeds the 100 MiB browser import limit.',
              )
            load(validateSnapshot(JSON.parse(await f.text())))
            open()
          } catch (err) {
            setError(
              err instanceof SyntaxError
                ? 'This file is not valid JSON.'
                : (err as Error).message,
            )
          }
        }}
      />
      {error && (
        <div className="notice" role="alert">
          {error}
          <button onClick={() => input.current?.click()}>
            Import snapshot
          </button>
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {data ? (
        <Repository
          key={data.commits.at(-1)!.hash + data.name + data.commits.length}
          data={data}
          explore={explore}
          open={open}
          importFile={() => input.current?.click()}
          notify={setError}
        />
      ) : (
        <div className="loading">
          <Brand />
          <p>Reading repository snapshot…</p>
        </div>
      )}
    </>
  )
}
function Repository({
  data,
  explore,
  open,
  importFile,
  notify,
}: {
  data: Snapshot
  explore: boolean
  open: () => void
  importFile: () => void
  notify: (m: string) => void
}) {
  const city = useCity(),
    { index, set, view, selected, mode, playing, speed, labels, reduced } = city
  const model = useMemo(() => new Timeline(data), [data]),
    [layout, setLayout] = useState<Layout>()
  const [sidebar, showSidebar] = useState(innerWidth > 900),
    [analytics, showAnalytics] = useState(false),
    [settings, showSettings] = useState(false),
    [exports, showExports] = useState(false),
    [filters, showFilters] = useState(false),
    [present, showPresent] = useState(false)
  const [search, searchFor] = useState(''),
    [lang, setLang] = useState(''),
    [author, setAuthor] = useState(''),
    [owner, setOwner] = useState(''),
    [warm, setWarm] = useState(false),
    [hidden, hide] = useState(new Set<string>()),
    [baseline, setBaseline] = useState(0)
  const [square, setSquare] = useState(false),
    [privateCard, setPrivate] = useState(false),
    [brand, setBrand] = useState(true),
    [credit, setCredit] = useState(true)
  const searchRef = useRef<HTMLInputElement>(null),
    capture = useRef<Capture | null>(null)
  const end = data.commits.length - 1,
    at = Math.min(index, end),
    commit = data.commits[at]
  useEffect(() => {
    const worker = new Worker(new URL('./layout.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = (e) => setLayout(e.data)
    worker.onerror = () => notify('City layout could not be generated.')
    worker.postMessage([...model.weights])
    return () => worker.terminate()
  }, [model, notify])
  const current = useMemo(() => new Map(model.seek(at)), [model, at])
  const prior = useMemo(
    () => (mode === 'Compare' ? new Map(model.seek(baseline)) : undefined),
    [mode, baseline, model],
  )
  const changes = useMemo(
    () => (prior ? compare(prior, current) : undefined),
    [prior, current],
  )
  const visible = useMemo(() => {
    const files = new Map(current)
    if (prior && changes)
      for (const [p, type] of changes)
        if (type === 'Removed') files.set(p, prior.get(p)!)
    for (const [p, f] of files)
      if (
        (search && !p.toLowerCase().includes(search.toLowerCase())) ||
        (lang && language(p) !== lang) ||
        (author && !f.authors.has(author)) ||
        (owner && (f.owner || 'Unknown') !== owner) ||
        (warm && hotspot(data, f) < 10) ||
        hidden.has(district(p))
      )
        files.delete(p)
    return files
  }, [current, search, lang, author, owner, warm, hidden, data, prior, changes])
  const languages = useMemo(
    () => [...new Set([...current.keys()].map(language))].sort(),
    [current],
  )
  const districts = useMemo(
    () => [...new Set([...model.weights.keys()].map(district))].sort(),
    [model],
  )
  const people = useMemo(
    () => [...new Set(data.commits.map((c) => c.author))].sort(),
    [data],
  )
  const seek = (i: number) =>
    set({ index: Math.min(end, Math.max(0, i)), playing: false })
  const toggle = () => {
    if (end > 0)
      set({ playing: !playing, index: !playing && at === end ? 0 : at })
  }
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      const i = useCity.getState().index
      if (i >= end) set({ playing: false })
      else set({ index: i + 1, playing: i + 1 < end })
    }, 850 / speed)
    return () => clearInterval(timer)
  }, [playing, speed, end, set])
  useEffect(() => {
    if (!explore) return
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'Escape') {
        set({ selected: null })
        showSettings(false)
        showExports(false)
        showPresent(false)
        showAnalytics(false)
        if (innerWidth < 900) showSidebar(false)
        ;(document.activeElement as HTMLElement)?.blur()
        return
      }
      if ((e.target as HTMLElement)?.matches('input,select,textarea')) return
      if (e.key === ' ') {
        if ((e.target as HTMLElement)?.closest('button')) return
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        seek(at + 1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        seek(at - 1)
      } else if (e.key.toLowerCase() === 'r') view('iso')
      else if (e.key.toLowerCase() === 'f' && selected) view('focus')
      else if (e.key === '/') {
        e.preventDefault()
        showSidebar(true)
        setTimeout(() => searchRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const focus = (path: string) => {
    set({ selected: path })
    view('focus')
    showAnalytics(false)
    if (innerWidth < 900) showSidebar(false)
  }
  const clear = () => {
    searchFor('')
    setLang('')
    setAuthor('')
    setOwner('')
    setWarm(false)
    hide(new Set())
  }
  const [capturing, setCapturing] = useState(false)
  async function png() {
    if (!capture.current) return
    setCapturing(true)
    try {
      const w = 2560,
        h = square ? w : 1440,
        out = document.createElement('canvas')
      out.width = w
      out.height = h
      const ctx = out.getContext('2d')!
      const header = 144,
        footer = 110,
        img = capture.current(w, h - header - footer)
      ctx.fillStyle = '#101923'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, header)
      ctx.fillStyle = '#f4f6fa'
      ctx.font = '600 54px sans-serif'
      ctx.fillText(privateCard ? 'Repository city' : data.name, 66, 94)
      ctx.fillStyle = '#70d5c6'
      ctx.font = '500 31px sans-serif'
      ctx.textAlign = 'right'
      if (brand) ctx.fillText('TimeMachine', w - 66, 88)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#dbe5e8'
      ctx.font = '31px sans-serif'
      const days = Math.abs(
        Math.round((commit.time - data.commits[0].time) / 86400),
      )
      const count = new Set(data.commits.slice(0, at + 1).map((c) => c.author))
        .size
      ctx.fillText(
        [
          fmt(at + 1) + ' commits',
          fmt(current.size) + ' files',
          count + ' contributors',
          languages.length + ' languages',
          days + ' days in view',
        ].join('    /    '),
        66,
        h - 48,
      )
      if (credit) {
        ctx.font = '24px sans-serif'
        ctx.textAlign = 'right'
        ctx.fillText('Built by Two · Day 01/100', w - 66, h - 48)
      }
      const blob = await new Promise<Blob>((resolve, reject) =>
        out.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('PNG export failed.'))),
          'image/png',
        ),
      )
      download(blob, 'timemachine-city.png')
    } catch (e) {
      notify((e as Error).message)
    } finally {
      setCapturing(false)
    }
  }
  const snapshot = (anon: boolean) =>
    download(
      new Blob([JSON.stringify(exportSnapshot(data, anon))], {
        type: 'application/json',
      }),
      anon ? 'anonymous-city.json' : 'repository-city.json',
    )
  const histogram = useMemo(() => {
    const values = Array<number>(Math.min(120, end + 1)).fill(0)
    data.commits.forEach(
      (c, i) =>
        (values[Math.floor((i * values.length) / (end + 1))] +=
          c.changes.length),
    )
    return values
  }, [data, end])
  const counts = useMemo(() => {
    const result = new Map<string, number>()
    if (prior) {
      for (const [p, f] of prior)
        result.set(
          district(p),
          (result.get(district(p)) ?? 0) - data.blobs[f.blob].bytes,
        )
      for (const [p, f] of current)
        result.set(
          district(p),
          (result.get(district(p)) ?? 0) + data.blobs[f.blob].bytes,
        )
    }
    return [...result]
      .filter(([, v]) => v !== 0)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  }, [prior, current, data])
  if (!layout)
    return (
      <div className="loading">
        <Brand />
        <p>Mapping repository districts…</p>
      </div>
    )
  const cityProps = {
    anonymousView: present && privateCard,
    data,
    layout,
    files: visible,
    index: at,
    mode,
    changes,
    labels: labels && !(present && privateCard),
    onSelect: (p: string) => {
      if (!explore) open()
      if (!present) set({ selected: p })
      showAnalytics(false)
    },
    capture,
  }
  if (!explore)
    return (
      <Landing
        city={cityProps}
        histogram={histogram}
        open={open}
        importFile={importFile}
      />
    )
  const file = selected ? visible.get(selected) : undefined
  const filtered = !!(search || lang || author || owner || warm || hidden.size)
  const settingsMenu = (
    <div className="popover">
      <div className="section-title">View settings</div>
      <label>
        <input
          type="checkbox"
          checked={labels}
          onChange={(e) => set({ labels: e.target.checked })}
        />{' '}
        District labels
      </label>
      <label>
        <input
          type="checkbox"
          checked={reduced}
          onChange={(e) => set({ reduced: e.target.checked })}
        />{' '}
        Reduced motion
      </label>
      <button
        onClick={() => {
          importFile()
          showSettings(false)
        }}
      >
        <Upload /> Import snapshot
      </button>
      <a href="./guide.html" target="_blank" rel="noreferrer">
        Open documentation
      </a>
    </div>
  )
  const exportMenu = (
    <div className="popover export-menu">
      <div className="section-title">Export repository</div>
      <button
        onClick={() => {
          showPresent(true)
          showExports(false)
          view('iso')
        }}
      >
        <Monitor /> Presentation mode
      </button>
      <button
        onClick={() => {
          void png()
          showExports(false)
        }}
      >
        <Image /> Save city PNG
      </button>
      <button onClick={() => snapshot(false)}>
        <Download /> Snapshot JSON
      </button>
      <button onClick={() => snapshot(true)}>
        <ShieldCheck /> Anonymous snapshot
      </button>
    </div>
  )
  return (
    <main className={'workspace ' + (present ? 'present' : '')}>
      {!present && (
        <header className="appbar">
          <Brand />
          <div className="nav-divider" />
          <span className="repo">{data.name}</span>
          <span className="branch">
            <GitBranch size={13} />
            {data.branch}
          </span>
          <span className="nav-count">{fmt(end + 1)} commits</span>
          <div className="grow" />
          <label className="mode-select">
            <Layers3 size={15} />
            <select
              aria-label="Visualization mode"
              value={mode}
              onChange={(e) => set({ mode: e.target.value as Mode })}
            >
              {modes.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <div className="menu-anchor">
            <button
              className="export-button"
              onClick={() => {
                showExports(!exports)
                showSettings(false)
              }}
            >
              <Download size={15} />
              <span>Export</span>
            </button>
            {exports && exportMenu}
          </div>
          <div className="menu-anchor">
            <IconButton
              label="Settings"
              active={settings}
              onClick={() => {
                showSettings(!settings)
                showExports(false)
              }}
            >
              <Settings2 />
            </IconButton>
            {settings && settingsMenu}
          </div>
        </header>
      )}
      <div className="workarea">
        {!present && sidebar && (
          <aside className="sidebar panel">
            <div className="section-title">
              <FolderTree size={15} />
              Explorer
              <IconButton
                label="Collapse explorer"
                onClick={() => showSidebar(false)}
              >
                <PanelLeftClose />
              </IconButton>
            </div>
            <div className="search">
              <Search size={15} />
              <input
                ref={searchRef}
                placeholder="Find a file…"
                aria-label="Search repository"
                value={search}
                onChange={(e) => searchFor(e.target.value)}
              />
              <kbd>/</kbd>
            </div>
            <div className="side-tools">
              <button
                className={filters ? 'active' : ''}
                onClick={() => showFilters(!filters)}
              >
                <SlidersHorizontal size={14} /> Filters
              </button>
              {filtered && <button onClick={clear}>Clear</button>}
              <span>{fmt(visible.size)} files</span>
            </div>
            {filters && (
              <div className="filters">
                <label>
                  Language
                  <select
                    value={lang}
                    onChange={(e) => setLang(e.target.value)}
                  >
                    <option value="">All languages</option>
                    {languages.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Contributor
                  <select
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                  >
                    <option value="">All contributors</option>
                    {people.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={warm}
                    onChange={(e) => setWarm(e.target.checked)}
                  />{' '}
                  Hotspots (score ≥ 10)
                </label>
                <details>
                  <summary>Visible districts</summary>
                  {districts.map((d) => (
                    <label key={d}>
                      <input
                        type="checkbox"
                        checked={!hidden.has(d)}
                        onChange={() => {
                          const n = new Set(hidden)
                          if (n.has(d)) n.delete(d)
                          else n.add(d)
                          hide(n)
                        }}
                      />
                      {d}
                    </label>
                  ))}
                </details>
              </div>
            )}
            <FileTree
              files={visible}
              search={search}
              selected={selected}
              select={focus}
            />
            <div className="side-footer">
              <ShieldCheck size={14} />
              {local ? 'Local repository' : 'Browser-local snapshot'}
            </div>
          </aside>
        )}
        <section className="scene">
          <Viewport {...cityProps} />
          <div className="scene-title">
            {!present && !sidebar && (
              <IconButton
                label="Open explorer"
                onClick={() => showSidebar(true)}
              >
                <FolderTree />
              </IconButton>
            )}
            <div>
              <span className="eyebrow">
                <i />
                {present ? 'Presentation' : 'Repository city'}
              </span>
              <h1>{present && privateCard ? 'Repository' : data.name}</h1>
              <p>
                {fmt(current.size)} files <b>·</b> {districts.length} districts{' '}
                <b>·</b> {languages.length} languages
              </p>
            </div>
          </div>
          {!visible.size && (
            <p className="empty-map">
              {current.size
                ? 'No files match the active filters.'
                : 'No tracked files at this commit.'}
            </p>
          )}
          {present ? (
            <div className="presentation-tools">
              <IconButton
                label="Exit presentation"
                onClick={() => showPresent(false)}
              >
                <X />
              </IconButton>
              <label>
                Aspect
                <select
                  value={square ? '1:1' : '16:9'}
                  onChange={(e) => setSquare(e.target.value === '1:1')}
                >
                  <option>16:9</option>
                  <option>1:1</option>
                </select>
              </label>
              {[
                ['Hide identities', privateCard, setPrivate],
                ['Branding', brand, setBrand],
                ['Attribution', credit, setCredit],
                ['Labels', labels, (v: boolean) => set({ labels: v })],
              ].map(([label, value, fn]) => (
                <label key={String(label)}>
                  <input
                    type="checkbox"
                    checked={value as boolean}
                    onChange={(e) =>
                      (fn as (v: boolean) => void)(e.target.checked)
                    }
                  />
                  {String(label)}
                </label>
              ))}
              <button
                onClick={() =>
                  view(city.camera.type === 'reverse' ? 'iso' : 'reverse')
                }
              >
                Change angle
              </button>
              <button className="primary" onClick={png} disabled={capturing}>
                <Download size={15} /> Save PNG
              </button>
            </div>
          ) : (
            <>
              <div className="scene-switch">
                <button
                  className={!analytics ? 'active' : ''}
                  onClick={() => showAnalytics(false)}
                >
                  <Box size={15} /> City
                </button>
                <button
                  className={analytics ? 'active' : ''}
                  onClick={() => {
                    showAnalytics(!analytics)
                    set({ selected: null })
                  }}
                >
                  <ChartNoAxesCombined size={15} /> Analytics
                </button>
              </div>
              <div className="camera-tools">
                {[
                  ['Zoom in', 'zoom-in', Plus],
                  ['Zoom out', 'zoom-out', Minus],
                  ['Top-down view', 'top', MapIcon],
                  ['Isometric view', 'iso', Compass],
                  ['Reset camera', 'iso', RotateCcw],
                  ['Focus selection', 'focus', Crosshair],
                ].map(([title, type, Icon]) => {
                  const I = Icon as typeof Plus
                  return (
                    <IconButton
                      key={String(title)}
                      label={String(title)}
                      disabled={type === 'focus' && !selected}
                      onClick={() => view(String(type))}
                    >
                      <I />
                    </IconButton>
                  )
                })}
                <IconButton
                  label="Toggle fullscreen"
                  onClick={() => {
                    ;(document.fullscreenElement
                      ? document.exitFullscreen()
                      : document.documentElement.requestFullscreen()
                    ).catch(() =>
                      notify('Fullscreen is unavailable in this browser.'),
                    )
                  }}
                >
                  <Maximize2 />
                </IconButton>
              </div>
              <div className="legend">
                <div>
                  {mode === 'Compare'
                    ? ['#62d6a3', '#ffb454', '#dc7581'].map((c) => (
                        <i key={c} style={{ background: c }} />
                      ))
                    : mode === 'Ownership'
                      ? people
                          .slice(0, 8)
                          .map((n) => (
                            <i
                              key={n}
                              title={n}
                              style={{ background: ownerColor(n) }}
                            />
                          ))
                      : palette.map((c) => (
                          <i key={c} style={{ background: c }} />
                        ))}
                </div>
                {legends[mode]}
              </div>
              {mode === 'Compare' && (
                <div className="compare-panel">
                  <label>
                    Compare against
                    <select
                      aria-label="Comparison baseline"
                      value={baseline}
                      onChange={(e) => setBaseline(+e.target.value)}
                    >
                      {data.commits.map((c, i) => (
                        <option key={c.hash} value={i}>
                          {c.hash.slice(0, 7)} · {date(c.time)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    {['Added', 'Modified', 'Removed']
                      .map(
                        (x) =>
                          [...changes!.values()].filter((v) => v === x).length +
                          ' ' +
                          x.toLowerCase(),
                      )
                      .join(' · ')}
                  </small>
                  {counts.slice(0, 3).map(([d, n]) => (
                    <small key={d}>
                      {d} {n > 0 ? '+' : ''}
                      {fmt(n)} B
                    </small>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
        {present && (
          <div className="presentation-caption">
            <strong>{brand ? 'TimeMachine' : ''}</strong>
            <span>
              {fmt(at + 1)} commits ·{' '}
              {new Set(data.commits.slice(0, at + 1).map((c) => c.author)).size}{' '}
              contributors ·{' '}
              {Math.abs(
                Math.round((commit.time - data.commits[0].time) / 86400),
              )}{' '}
              days in view
            </span>
            {credit && <small>Built by Two · Day 01/100</small>}
          </div>
        )}
        {!present && analytics && (
          <Analytics
            close={() => showAnalytics(false)}
            s={data}
            files={current}
            model={model}
            index={at}
            focus={(p) => {
              clear()
              focus(p)
            }}
            seek={seek}
            filter={(kind, name) => {
              clear()
              const match = [...current.values()].find((f) =>
                kind === 'Languages'
                  ? language(f.path) === name
                  : kind === 'Active directories'
                    ? district(f.path) === name
                    : kind === 'Contributors'
                      ? f.authors.has(name)
                      : (f.owner || 'Unknown') === name,
              )
              if (kind === 'Languages') setLang(name)
              else if (kind === 'Contributors') setAuthor(name)
              else if (kind === 'Ownership concentration') setOwner(name)
              else hide(new Set(districts.filter((v) => v !== name)))
              if (match) focus(match.path)
              else showAnalytics(false)
            }}
          />
        )}
        {!present && file && (
          <Inspector
            current={current}
            focus={(p) => {
              clear()
              focus(p)
            }}
            f={file}
            s={data}
            index={at}
            close={() => set({ selected: null })}
            seek={seek}
            removed={!current.has(file.path)}
          />
        )}
      </div>
      {!present && (
        <footer className="timeline">
          <div className="timeline-head">
            <span className="eyebrow">
              <GitCommitHorizontal size={15} /> Commit timeline
            </span>
            <span className="timeline-count">
              {fmt(at + 1)} <b>/</b> {fmt(end + 1)}
            </span>
            <div className="grow" />
            <span className="current-date">{date(commit.time)}</span>
          </div>
          <div className="track">
            <div className="histogram">
              {histogram.map((n, i) => (
                <i
                  key={i}
                  style={{
                    height:
                      10 +
                      (90 * Math.log1p(n)) /
                        Math.max(1, Math.log1p(Math.max(...histogram))) +
                      '%',
                    background:
                      i / (histogram.length - 1 || 1) <= at / (end || 1)
                        ? '#478d90'
                        : '#34424e',
                  }}
                />
              ))}
            </div>
            <input
              aria-label="Commit timeline"
              type="range"
              min={0}
              max={end}
              value={at}
              onChange={(e) => seek(+e.target.value)}
            />
          </div>
          <div className="timeline-controls">
            <IconButton
              label="Jump to beginning"
              disabled={!at}
              onClick={() => seek(0)}
            >
              <SkipBack />
            </IconButton>
            <IconButton
              label="Previous commit"
              disabled={!at}
              onClick={() => seek(at - 1)}
            >
              <ChevronLeft />
            </IconButton>
            <button
              className="play"
              aria-label={playing ? 'Pause' : 'Play'}
              disabled={!end}
              onClick={toggle}
            >
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <IconButton
              label="Next commit"
              disabled={at === end}
              onClick={() => seek(at + 1)}
            >
              <ChevronRight />
            </IconButton>
            <IconButton
              label="Jump to present"
              disabled={at === end}
              onClick={() => seek(end)}
            >
              <SkipForward />
            </IconButton>
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => set({ speed: +e.target.value })}
            >
              {[0.5, 1, 2, 4].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
            <div className="nav-divider" />
            <code>{commit.hash.slice(0, 7)}</code>
            <motion.span
              key={commit.hash}
              initial={reduced ? false : { opacity: 0.5 }}
              animate={{ opacity: 1 }}
              className="subject"
            >
              {commit.subject || 'Commit'}
            </motion.span>
          </div>
        </footer>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
