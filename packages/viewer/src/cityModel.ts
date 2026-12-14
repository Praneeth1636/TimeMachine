import { hotspot, type Snapshot, type FileState } from '../../../src/model'
export const modes = [
  'Size',
  'Activity',
  'Age',
  'Ownership',
  'Hotspot',
  'Compare',
] as const
export type Mode = (typeof modes)[number]
export const legends: Record<Mode, string> = {
  Size: 'Physical lines · low to high',
  Activity: 'Recorded changes · low to high',
  Age: 'Last changed · older to newer',
  Ownership: 'Color by leading contributor',
  Hotspot: 'Size × change frequency · low to high',
  Compare: 'Green added · amber modified · red removed',
}
export const palette = [
  '#657fb1',
  '#6598b9',
  '#75b9c0',
  '#78d2c0',
  '#edbf81',
  '#ffa954',
]
export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
export const owners = [
  '#76c6cc',
  '#ecb17a',
  '#a29ae0',
  '#7cb9e4',
  '#dc97b3',
  '#9fc882',
  '#d7cb81',
  '#b79ea3',
]
export const ownerColor = (s: string) =>
  s ? owners[hash(s) % owners.length] : '#627687'
export function color(
  data: Snapshot,
  f: FileState,
  mode: Mode,
  index: number,
  change?: string,
) {
  const lines = data.blobs[f.blob].lines ?? 0
  if (mode === 'Compare')
    return change === 'Added'
      ? '#62d6a3'
      : change === 'Removed'
        ? '#dc7581'
        : change === 'Modified'
          ? '#ffb454'
          : '#52677c'
  if (mode === 'Ownership') return ownerColor(f.owner)
  const ratio =
    mode === 'Activity'
      ? Math.log1p(f.touches) / 3.5
      : mode === 'Age'
        ? f.last < 0
          ? 0
          : 1 -
            Math.min(
              1,
              Math.max(
                0,
                data.commits[index].time - data.commits[f.last].time,
              ) /
                (3600 * 24 * 180),
            )
        : mode === 'Hotspot'
          ? hotspot(data, f) / 23
          : Math.log1p(lines) / 8
  return palette[Math.min(5, Math.max(0, Math.floor(ratio * 6)))]
}
export const height = (s: Snapshot, f: FileState, count: number) =>
  1 +
  Math.pow(Math.log1p(s.blobs[f.blob].lines ?? 0), 1.65) *
    Math.min(0.95, 7 / Math.pow(Math.max(10, count), 0.45))
export const fmt = (n: number) => n.toLocaleString('en-US')
export const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
export function bytes(n: number) {
  return n >= 1048576
    ? (n / 1048576).toFixed(1) + ' MB'
    : n >= 1024
      ? (n / 1024).toFixed(1) + ' KB'
      : n + ' B'
}
