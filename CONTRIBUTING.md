# Contributing

Use Node.js 22.12+ and Git 2.31+. Run `npm ci` and `npm run build` in the project root. Use `npm run dev` for the public demo and `node dist/cli.js /path/to/repo --no-open` for local Git data.

Keep Git execution, snapshot reconstruction, layout and rendering independently testable. Changes to the snapshot contract need compatibility handling and import tests. Add fixtures in temporary repositories and keep private repository data out of issues and screenshots.

Before submitting a patch, run typecheck, lint, Vitest, the production build and Playwright. For CLI, package or asset changes also run `npm run package:check`. Install Chromium once with `npx playwright install chromium` or set `TM_BROWSER_CHANNEL=chrome` to use installed Chrome. Include reproduction steps and the measured impact of performance changes.

