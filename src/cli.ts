#!/usr/bin/env node
import { Command, InvalidArgumentError } from 'commander'
import { writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { analyze } from './git.js'
import { exportSnapshot } from './export.js'
import { serve } from './server.js'
function integer(value: string) {
  const n = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < 1)
    throw new InvalidArgumentError('Enter a positive integer.')
  return n
}
const program = new Command()
  .name('repo-time-machine')
  .description('Explore committed Git history as a local 3D city.')
  .version('0.1.0')
  .argument('[directory]', 'Git working tree', '.')
  .option(
    '--port <number>',
    'loopback port (default: automatically assigned)',
    integer,
  )
  .option('--limit <count>', 'maximum first-parent commits', integer, 500)
  .option(
    '--exclude <directory...>',
    'additional directory names or repository-relative paths',
  )
  .option('--no-open', 'keep the browser closed')
  .option('--export <file>', 'write a snapshot to a new file and exit')
  .option(
    '--anonymous',
    'anonymize paths, repository and contributor identities in exports',
  )
  .action(async (directory, opts) => {
    if (opts.port > 65535) throw new Error('Port must be between 1 and 65535.')
    if (opts.anonymous && !opts.export)
      throw new Error('Use --anonymous together with --export <file>.')
    console.log('TimeMachine\nAnalyzing repository…')
    const data = await analyze(directory, {
      limit: opts.limit,
      exclude: opts.exclude,
      progress: console.log,
    })
    if (opts.export) {
      await writeFile(
        opts.export,
        JSON.stringify(exportSnapshot(data, opts.anonymous)),
        { flag: 'wx', mode: 0o600 },
      )
      console.log('Snapshot saved.')
      return
    }
    console.log('Generating city layout in the viewer…')
    const { url, server } = await serve(data, opts.port ?? 0)
    console.log(url)
    if (opts.open) {
      console.log('Opening visualization…')
      const [command, args] =
        process.platform === 'darwin'
          ? (['open', [url]] as const)
          : process.platform === 'win32'
            ? (['rundll32', ['url.dll,FileProtocolHandler', url]] as const)
            : (['xdg-open', [url]] as const)
      const child = spawn(command, [...args], {
        detached: true,
        stdio: 'ignore',
      })
      const fallback = () =>
        console.error('Open the local URL above in your browser.')
      child.once('error', fallback).once('exit', (code) => {
        if (code) fallback()
      })
      child.unref()
    }
    for (const signal of ['SIGINT', 'SIGTERM'])
      process.once(signal, () => {
        server.close()
        server.closeAllConnections()
      })
  })
program.parseAsync().catch((e) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? 'Port is already in use. Omit --port to select an available port.'
      : e.code === 'EEXIST'
        ? 'The export file already exists. Choose a new filename.'
        : e.message,
  )
  process.exitCode = 1
})
