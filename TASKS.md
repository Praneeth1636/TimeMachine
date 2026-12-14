# Release checklist
- [x] Isolate project and query public package registry
- [x] Analyze real repositories and reconstruct history
- [x] Build local CLI and restricted asset server
- [x] Build explorer and static site
- [x] Verify browser interactions and capture screenshots
- [x] Measure fixtures and document limits
- [x] Build, pack, install and exercise the distribution
- [x] Prepare release documentation

## Initial candidate verification · December 14, 2026

- Strict TypeScript checks, ESLint and the production build passed.
- All 10 Vitest tests and all 4 Playwright tests passed. Browser coverage included WebGL picking, the 2D fallback, mobile controls, importing anonymous data and PNG exports.
- Inspected the eight requested UI screenshots and the 2560 × 1440 exported repository card in docs/screenshots/.
- Measured all five real Git fixture sizes with Node and browser rendering measurements in BENCHMARKS.md.
- A fresh source checkout passed npm ci offline, strict type checking and the production build without the parent workspace.
- Inspected all 40 tarball entries. Installed the tarball offline into a temporary project, ran CLI version and help checks, exercised the actual macOS browser opener, and verified the temporary repository's file inspector in Chrome.
- Checked foreign origin and Host handling, disallowed methods and missing asset responses. Verified CLI messages for missing Git, missing directories, non-repositories, empty repositories and invalid numeric options.
- Ran the tarball through npx with an empty offline cache against five real Atlas commits. The anonymous snapshot was validated in a temporary directory.
- npm publish --dry-run passed. Its SHA-1 matched the tested archive: cae097ddbc8b62f2fda552aa651c778c17aab3fd. Candidate size: 1,171,155 bytes.
- Owner release steps are in RELEASE.md. npm publication, remote GitHub release creation and public website deployment remain pending owner approval.

## Visual refinement and shared file history

- Inspected the dusk city, desktop preview and selected-building screenshots. Adjusted focus framing to keep the full tower visible.
- Verified the homepage activity scrubber enters the explorer at the chosen commit and shared-commit navigation focuses the corresponding file.
- All 11 Vitest tests and 5 Playwright tests passed, along with type checking, linting, production build and isolated offline package validation.
- Refreshed the five browser rendering measurements in BENCHMARKS.md.
- The refreshed 0.1.0 candidate is 1,073,005 bytes. Its SHA-1 matches the offline npm publication dry run: 5bcb6c7f303b8ff35a8653614ed3ee47424bf9ce.
