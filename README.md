# TimeMachine

Explore committed Git history as an interactive 3D city. A directory becomes a district, a file becomes a building, and the timeline reveals how the skyline changed.

![TimeMachine exploring the Zustand repository](docs/screenshots/main-city.png)

**Built by Two · Day 01/100**

## Run it

After the npm release, open a terminal inside a Git working tree and run:

```sh
npx repo-time-machine
```

For this release candidate, run the packed artifact directly. Replace the paths with the location of the tarball and your working tree.

```sh
npx --yes --package /absolute/path/to/repo-time-machine-0.1.0.tgz repo-time-machine /absolute/path/to/your/repo
```

Use Node.js 22.12 or newer, Git 2.31 or newer and a modern browser. The launcher uses the system browser on macOS, Linux and Windows. Use `--no-open` on headless machines. Browser tests for this candidate ran on macOS with Chrome.

| Invocation | Behavior |
| --- | --- |
| `repo-time-machine [directory]` | Analyze the current working tree or the supplied path and open the explorer |
| `--port 4173` | Request a specific loopback port. The default lets the OS assign one |
| `--limit 500` | Read at most this many first-parent commits, including HEAD. Default 500 |
| `--no-open` | Print the local URL and leave the browser closed |
| `--exclude generated cache/assets` | Add excluded path components or repository-relative directory paths |
| `--export city.json` | Write a new snapshot and exit. Existing files are protected |
| `--anonymous --export anonymous.json` | Replace identifying metadata before writing |
| `--help`, `--version` | Display command help or the installed version |

Stop the server with Ctrl+C. Open a different repository by starting another CLI process. TimeMachine reads the Git objects reachable from the HEAD captured at startup. Uncommitted changes are outside the snapshot.

## Read the city

Drag to orbit, right-drag to pan, and scroll to zoom. Click a building or search the explorer to inspect its path, physical lines, committed size, history, churn and recorded owners. Use **Changed together** in the inspector to see up to five current files with the most shared commits in the visible history. Select one to focus its building. Rankings follow Git-detected renames and count distinct recorded commit touches. Double-click a building to center it. The same parcel stays available throughout the timeline. A rename can move a file between parcels while preserving its recorded activity.

| Mode | What to look for |
| --- | --- |
| Size | Taller buildings contain more physical lines. Parcel area follows log-scaled byte size |
| Activity | Warm colors mark files with more recorded change events |
| Age | Recently modified files appear warmer, with the scale spanning 180 days |
| Ownership | Color groups files by the contributor with the most recorded touches |
| Hotspot | Warm buildings combine size and change frequency |
| Compare | Choose a baseline and use the timeline for the target. Green marks additions, red marks removals, amber marks modifications. Directory byte deltas show growth and shrinkage |

Analytics ranks files, languages, districts and contributors. Growth charts track physical lines and file count. The timeline histogram bins file-change events in commit order. Select a ranking to inspect the corresponding file or filter its district. Use the report selector for contributor commit counts and file ownership concentration.

The hotspot score is `log(1 + recorded changes) × log(1 + physical lines)`, using natural logarithms. It identifies places to investigate. Generated text, lockfiles, renames and mechanical edits can all score highly. Frequency alone is insufficient evidence of a maintenance problem.

| Shortcut | Action |
| --- | --- |
| Space | Play or pause |
| Left / Right | Step one commit |
| F / R | Focus selection / reset camera |
| Escape | Clear selection and dismiss open controls |
| / | Search files |

## Share and import

Export a PNG or a versioned JSON snapshot from the toolbar. Presentation mode provides two camera angles, labels, branding, attribution, and square or 16:9 PNG output. PNG export frames the city at 2560 pixels wide. Hide identities to omit the repository name and district labels from the card.

Import a snapshot from the demo homepage or Settings. Import happens in the browser and supports files up to 100 MiB. JSON includes metadata, blob sizes, physical line counts and events. A standard export preserves commit subjects, author display names and filenames. Recognizable URL credentials, secret assignments and common token formats are redacted. Treat those fields as private free-form text. Use anonymous export before sharing a sensitive repository. It removes subjects, original paths, repository and branch names, remote links, names and real commit hashes. File extensions are removed too, so language classification becomes “Other”. Times, numerical metrics and the directory structure remain visible.

## History and privacy

- The timeline follows first parents. A merge is one event containing its net diff against its first parent. Authors on merged side branches may be absent.
- The parent of the oldest included commit supplies the starting tree. A shallow boundary supplies its own tree. Pre-window changes, ownership and last-change dates are unknown.
- File byte sizes and physical lines are exact for analyzed Git blobs. Empty text has zero lines. An unterminated last line counts. Blobs containing a NUL byte have no line count. This binary heuristic can classify UTF-16 text as binary. Physical lines include comments and blank lines.
- Touches, churn, owner and activity dates describe the selected first-parent window. Git supplies rename similarity and line diffs. Ownership and hotspot coloring are interpretations of those events.
- Symlinks are measured as Git link blobs. Submodules are skipped. Common dependency and generated directories are excluded. Git LFS pointers are measured as their committed pointer text.
- The CLI uses native Git with argument arrays and reads object contents locally. It never runs project scripts, installs the target's dependencies or uploads the repository. The local server binds to IPv4 loopback and serves an allowlist of viewer assets plus the in-memory snapshot. GitHub links are user-initiated.
- The viewer ships its scripts, font and renderer locally. There are no analytics beacons, external backend calls, accounts or API keys. Export excludes file contents, credential stores, raw remote URLs, email fields and environment variables.

## Implementation

```mermaid
flowchart LR
  G[Native Git] --> A[Streamed history and batched blob analysis]
  A --> S[Versioned snapshot]
  S --> L[Loopback CLI server]
  S --> D[Static demo or file import]
  L --> V[React viewer]
  D --> V
  V --> T[Checkpointed timeline]
  T --> W[Worker treemap layout]
  W --> C[Instanced Three.js city or 2D map]
```

## Performance and limits

On the measured Apple M4 run, analysis of the 50,000-file, 65-commit fixture took 487 ms. Layout took 47 ms. The model's p95 seek took 14 ms. The peak benchmark process RSS was 649 MiB, and its uncompressed snapshot was 6.86 MiB. These fixtures contain small blobs. Large binaries, deep history, browser drawing and hardware can dominate the overall cost. The browser keeps the complete snapshot in memory. The renderer reduces geometry detail and shadows for larger cities. [Full method and rendering measurements](BENCHMARKS.md)

Git detects renames heuristically. Path identity determines the stable parcel, and files that disappeared before the tip receive smaller parcels. Non-UTF-8 Git paths are decoded as UTF-8. Unsupported WebGL falls back to an interactive plan view. The public demo loads a pinned snapshot. Live GitHub analysis and dependency edges are outside this release.

## Develop

```sh
npm ci
npm run build
npm run dev
# Open the Vite URL for the static site, or launch the actual CLI:
node dist/cli.js /absolute/path/to/your/repo
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run e2e
npm run package:check
```

Build output for static hosting is `dist/web`. Configure the project root as this directory's source checkout, run `npm ci && npm run build`, and publish `dist/web` with Vercel or Cloudflare Pages. Set `VITE_PROJECT_GITHUB` to the final public project URL before building. Until configured, the homepage links to the public demo source. The homepage scrubber lets you preview a revision and open it directly in the explorer. The included demo uses 140 first-parent commits ending at [Zustand 5d66d53](https://github.com/pmndrs/zustand/commit/5d66d53be80363b94491868b41325ea058fd16bb).

[Architecture](ARCHITECTURE.md) · [Contribution guide](CONTRIBUTING.md) · [Release checklist](RELEASE.md) · [Security](SECURITY.md) · [Screenshots](docs/screenshots)

