# Performance measurements

darwin · arm64 · Apple M4 · v24.10.0. Each row uses a fresh process and a real Git repository created with fast-import. Each fixture contains 65 first-parent commits, unique small text blobs, 53 districts and up to eight edits per subsequent commit.

| Files | Git analysis (ms) | Layout (ms) | Seek p95 (ms) | Peak process RSS (MiB) | Snapshot (KiB) |
|---:|---:|---:|---:|---:|---:|
| 100 | 62.8 | 0.9 | 0.06 | 101.6 | 89.3 |
| 1000 | 78.8 | 3.7 | 0.50 | 143.6 | 211.4 |
| 5000 | 114.6 | 8.7 | 2.33 | 238.1 | 757.6 |
| 10000 | 150.6 | 14.5 | 4.53 | 320.2 | 1445.7 |
| 50000 | 487.1 | 46.7 | 14.08 | 649.2 | 7025.9 |

Git analysis includes history, raw change statistics and committed blob reads. Layout measures D3 parcel generation. Seek measures 100 deterministic nonsequential model queries, excluding UI rendering. RSS is the Node process high-water mark and includes fixture construction and the TypeScript loader. Snapshot sizes are uncompressed. Larger blobs and longer histories can substantially change these results.

## Browser rendering

Headless Chrome 158.0.8127.108 at 1280 × 800, SwiftShader software WebGL. Import includes browser file transfer, validation, model construction, layout worker and first scene frame. Frame intervals sample 40 requestAnimationFrame callbacks during alternating wheel input after 5 warm-up frames. These are end-to-end browser intervals and depend on rendering hardware and browser scheduling.

| Files | Import to scene (ms) | Median frame interval (ms) | p95 interval (ms) |
|---:|---:|---:|---:|
| 100 | 1029 | 33.5 | 45.5 |
| 1000 | 1145 | 74.3 | 77.8 |
| 5000 | 802 | 66.6 | 68.2 |
| 10000 | 774 | 112.8 | 115.1 |
| 50000 | 730 | 493.8 | 507.5 |
