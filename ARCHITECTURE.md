# Architecture

## Boundary between Git and the browser

The executable in `src/cli.ts` parses arguments with Commander. The analyzer resolves the repository root and pins HEAD, reads branch and shallow status, and streams a single first-parent Git log with NUL-separated raw records and numstat. It reads names as separate records, including rename pairs. It resolves an optional GitHub origin to an allowlisted HTTPS owner/repository URL.

A limited window loads its parent tree once. A shallow root is a baseline with unknown earlier activity. New file versions receive numeric blob IDs. One cat-file batch reads unique blobs in input order, counting bytes, LF bytes and final unterminated lines while streaming. A NUL byte marks the blob as binary. Local Git may read large packed objects, but Node never buffers the whole working tree's contents. Missing objects produce an error.

## Snapshot version 1

`src/model.ts` defines the contract. A snapshot contains the baseline, a metric table and ordered commits with path events. Modify and rename events point to the new blob. Deletions remove a path. Byte sizes and physical lines come directly from blobs. Additions and removals come from Git numstat. Churn for binary changes is unreported by Git and contributes zero text lines.

The browser validates imported fields, numeric ranges, blob indices, relative paths and remote links. Anonymous export consistently maps directories, paths, commit IDs and contributors onto local aliases. Snapshots do not include source code. The CLI server exposes exact asset paths, rejects foreign origins and Host values, and streams static files. It never maps incoming path fragments into the repository.

## Reconstruction and layout

`Timeline` resolves changes against the parent tree before applying removals and writes. This preserves simultaneous rename sources. Immutable file states carry author counts and a linked list of recorded touches. Forward seeks mutate a live map incrementally. Backward seeks copy a preceding checkpoint and replay subsequent events. Checkpoint spacing is at least 32 commits and grows with history length to bound checkpoint count. Growth totals update only affected paths. The UI takes independent maps when comparing two positions. The inspector intersects the selected file’s recorded commits with other currently present file histories. This follows rename lineage and naturally excludes future changes.

A Web Worker lays out the union of historical paths with D3's recursive binary treemap. The layout sorts paths before summation for deterministic floating-point accumulation. Each leaf has a parcel weighted by its maximum log-transformed byte size. A reduced weight for archived paths keeps space available during playback. Directory padding and inset footprints create streets. Heights grow sublinearly with text length.

## Rendering

React Three Fiber owns an orthographic Three.js scene. Drei supplies damped orbit controls. The renderer batches building shafts, podiums and roofs into instanced meshes, with a facade shader and a change pulse. A spatial grid narrows picking to parcels along the ray's projection. Large cities use fewer mesh layers, simpler materials, smaller pixel ratios and fewer shadows. Frames render on demand during input and transitions. The dusk shader lights individual window panes. A cached street-plan texture draws district boundaries and parcel curbs onto a shared plinth. District names are local canvas textures.

A 2D canvas shares the same parcels and metrics. The screenshot renderer draws an offscreen composition at the requested dimensions and restores the interactive renderer state. Zustand stores timeline and camera controls. The static site, CLI and snapshot importer use one viewer build. The packaged CLI includes Commander and prebuilt assets, so the installed application needs no build step.

