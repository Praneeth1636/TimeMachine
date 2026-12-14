import { useState } from 'react'
import {
  Copy,
  Check,
  Github,
  GitBranch,
  Upload,
  Box,
  Maximize2,
} from 'lucide-react'
import { date } from './cityModel'
import { useCity } from './store'
import { Brand } from './common'
import Viewport, { type CityProps } from './Viewport'
export default function Landing({
  city,
  histogram,
  open,
  importFile,
}: {
  city: Omit<CityProps, 'hover'>
  histogram: number[]
  open: () => void
  importFile: () => void
}) {
  const [copied, setCopied] = useState(false),
    [copyError, setCopyError] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText('npx repo-time-machine')
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopyError(true)
    }
  }
  const set = useCity((s) => s.set)
  const peak = Math.max(1, Math.log1p(Math.max(...histogram)))
  const progress = city.index / Math.max(1, city.data.commits.length - 1)
  const commit = city.data.commits[city.index]
  const github = import.meta.env.VITE_PROJECT_GITHUB
  return (
    <main className="landing">
      <header className="landing-nav">
        <Brand />
        <nav>
          <a href="#guide">Documentation</a>
          <a
            href={github || 'https://github.com/pmndrs/zustand'}
            target="_blank"
            rel="noreferrer"
          >
            <Github size={16} />
            {github ? 'View GitHub' : 'Demo source'}
          </a>
        </nav>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <div className="series">
            <i /> Built by Two <span>/</span> Day 01 of 100
          </div>
          <h1>
            See your codebase
            <br />
            <em>come alive.</em>
          </h1>
          <p>
            Explore your Git history as an interactive 3D city. Discover
            maintenance hotspots and travel through your software's evolution.
          </p>
          <div className="hero-actions">
            <button className="primary" onClick={open}>
              <Box size={17} />
              Explore Demo
            </button>
            <button onClick={copy}>
              {copied ? <Check size={16} /> : <Copy size={16} />}{' '}
              {copied ? 'Copied' : 'Copy npm Command'}
            </button>
          </div>
          {copyError && <code>npx repo-time-machine</code>}
        </div>
        <div className="hero-city">
          <div className="preview-label">
            <GitBranch size={15} />
            <strong>{city.data.name}</strong>
            <span>{city.data.branch}</span>
          </div>
          <Viewport {...city} />
          <div className="demo-history">
            <div className="demo-history-head">
              <label htmlFor="demo-history">Explore the history</label>
              <time>{date(commit.time)}</time>
            </div>
            <div className="demo-scrubber">
              <svg
                viewBox={`0 0 ${histogram.length * 4} 26`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {histogram.map((v, i) => {
                  const h = 2 + (23 * Math.log1p(v)) / peak
                  return (
                    <rect
                      key={i}
                      x={i * 4}
                      y={26 - h}
                      width={3}
                      height={h}
                      fill={
                        i / Math.max(1, histogram.length - 1) <= progress
                          ? '#69aaa5'
                          : '#34434d'
                      }
                    />
                  )
                })}
              </svg>
              <i
                style={{
                  left: `clamp(2px, ${progress * 100}%, calc(100% - 2px))`,
                }}
              />
              <input
                id="demo-history"
                type="range"
                min={0}
                max={city.data.commits.length - 1}
                value={city.index}
                onChange={(e) =>
                  set({ index: Number(e.target.value), playing: false })
                }
              />
            </div>
            <div className="demo-history-foot">
              <span>
                <code>{commit.hash.slice(0, 7)}</code> {city.files.size} files
              </span>
              <button
                title="Open explorer at this commit"
                aria-label="Open explorer"
                onClick={open}
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>
      <section id="guide" className="guide">
        <div>
          <span className="eyebrow">Quick start</span>
          <h2>Explore a repository.</h2>
          <p>
            Open a terminal in a Git working tree on macOS, Linux or Windows.
            Install Node.js 22.12+ and Git 2.31+.
          </p>
          <pre>
            <span>$ </span>npx repo-time-machine
          </pre>
          <a href="./guide.html">Read the CLI guide</a>
        </div>
        <div>
          <h3>Read the skyline</h3>
          <p>
            Inspect a building for line counts and contributor history. Scrub
            commits to watch districts change, or compare two points in time.
          </p>
          <h3>Keep your code local</h3>
          <p>
            Git runs on your machine. The browser receives file metrics and
            commit metadata over loopback. Snapshot imports stay in this tab.
          </p>
          <button onClick={importFile}>
            <Upload size={15} /> Import snapshot
          </button>
        </div>
      </section>
      <footer>
        TimeMachine <span>Built by Two · Day 01/100</span>
      </footer>
    </main>
  )
}
