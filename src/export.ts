import { anonymous, type Snapshot, type Entry } from './model.js'

// Git's path, author and subject fields are free-form. Strip recognizable
// credentials even in named JSON exports. Anonymous exports omit these fields.
function redact(text: string) {
  return text
    .replace(/\b([a-z][a-z\d+.-]*:\/\/)[^\s/]+@/gi, '$1[redacted]@')
    .replace(
      /\b(password|passwd|access[_-]?token|api[_-]?key|client[_-]?secret|authorization)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|(?:bearer\s+|basic\s+)?[^\s&,;]+)/gi,
      '$1$2[redacted]',
    )
    .replace(
      /\b(?:gh[pousr]_[A-Za-z\d]{20,}|github_pat_[A-Za-z\d_]{20,}|sk-[A-Za-z\d_-]{20,}|xox[baprs]-[A-Za-z\d-]{12,}|AKIA[A-Z\d]{16})\b/g,
      '[redacted]',
    )
}

export function exportSnapshot(data: Snapshot, anonymize = false): Snapshot {
  if (anonymize) return anonymous(data)
  const paths = new Map<string, string>()
  const occupied = new Set<string>()
  for (const file of data.base) occupied.add(file.path)
  for (const commit of data.commits)
    for (const change of commit.changes) {
      occupied.add(change.path)
      if (change.previous) occupied.add(change.previous)
    }
  function path(original: string) {
    if (redact(original) === original) return original
    if (!paths.has(original)) {
      let index = paths.size + 1
      while (occupied.has('redacted-path-' + index)) index++
      const alias = 'redacted-path-' + index
      paths.set(original, alias)
      occupied.add(alias)
    }
    return paths.get(original)!
  }
  const entry = <T extends Entry>(file: T): T => ({
    ...file,
    path: path(file.path),
  })
  return {
    ...data,
    name: redact(data.name),
    branch: redact(data.branch),
    github:
      data.github && redact(data.github) === data.github
        ? data.github
        : undefined,
    base: data.base.map(entry),
    commits: data.commits.map((commit) => ({
      ...commit,
      author: redact(commit.author),
      subject: redact(commit.subject),
      changes: commit.changes.map((change) => ({
        ...entry(change),
        previous: change.previous ? path(change.previous) : undefined,
      })),
    })),
  }
}
