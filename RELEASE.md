# Release 0.1.0

## Owner decisions

1. Confirm the proposed MIT license and “Built by Two” copyright attribution.
2. Select the public GitHub repository, use this project directory as its root, and set package repository, homepage and issue tracker metadata. Set VITE_PROJECT_GITHUB to that repository's HTTPS URL for the website build.
3. Confirm access to the npm name. The public registry returned 404 for repo-time-machine on December 14, 2026. Name availability is subject to npm policy and can change before publication.
4. Confirm the release, authenticate to the chosen services, and enable private vulnerability reporting. Publication and deployment require a separate owner action.

## Verify the candidate

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
npm run package:check
npm publish --dry-run
```

The package check packs into artifacts/, inspects the manifest, installs the archive offline into a fresh temporary project, runs the installed binary against an unrelated Git repository, checks loopback responses and opens the resulting inspector in Chrome. On Unix the default check records the URL passed to the platform opener. TM_NATIVE_OPEN=1 runs the actual system opener as well.

Keep the tested tarball with the release. Use the matching archive when publishing to preserve the verified bytes. Rebuild and repeat package checks after modifying package metadata. Use the entry for 0.1.0 in CHANGELOG.md as the GitHub release notes.

## Static deployment

For Vercel, import this project root and use the checked-in vercel.json. For Cloudflare Pages use npm ci followed by npm run build and select dist/web as the output directory. No API keys or server functions are required. Preview the artifact locally with npm run preview. Open the homepage, launch the demo and import a snapshot before promoting the deployment.

## Reproduce measurements

```sh
npm run build
mkdir -p artifacts/bench-fixtures
TM_BENCH_SNAPSHOTS=artifacts/bench-fixtures npm run benchmark
node scripts/render-benchmark.mjs
```

Both benchmark scripts write actual measurements to BENCHMARKS.md. The browser benchmark requires Chromium or the TM_BROWSER_CHANNEL override. Each core benchmark uses a fresh process and temporary Git repository. Keep hardware, OS, runtime, browser and software-rendering details with the results.

