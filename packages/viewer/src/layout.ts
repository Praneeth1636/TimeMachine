import { hierarchy, treemap, treemapBinary } from 'd3-hierarchy'
interface Node {
  name: string
  path?: string
  weight?: number
  children?: Node[]
}
export interface Plot {
  path: string
  x: number
  z: number
  w: number
  d: number
}
export interface Layout {
  plots: Plot[]
  districts: Plot[]
}
export function makeLayout(weights: Iterable<[string, number]>): Layout {
  const root: Node = { name: '', children: [] },
    dirs = new Map<string, Node>([['', root]])
  for (const [path, weight] of [...weights].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    const parts = path.split('/')
    let parent = root,
      key = ''
    for (const part of parts.slice(0, -1)) {
      key += '/' + part
      if (!dirs.has(key)) {
        const dir: Node = { name: part, children: [] }
        parent.children!.push(dir)
        dirs.set(key, dir)
      }
      parent = dirs.get(key)!
    }
    parent.children!.push({ name: parts.at(-1)!, path, weight })
  }
  const tree = hierarchy(root)
    .sum((n) => n.weight ?? 0)
    .sort((a, b) => b.value! - a.value! || (a.data.name < b.data.name ? -1 : 1))
  const packed = treemap<Node>()
    .tile(treemapBinary)
    .size([100, 84])
    .paddingInner((n) =>
      Math.min(
        n.depth === 0 ? 1.25 : 0.65,
        12 / Math.sqrt(n.value ?? 1),
        (Math.min(n.x1 - n.x0, n.y1 - n.y0) * 0.08) /
          Math.sqrt(n.children?.length ?? 1),
      ),
    )
    .paddingOuter((n) =>
      Math.min(
        0.75,
        6 / Math.sqrt(n.value ?? 1),
        Math.min(n.x1 - n.x0, n.y1 - n.y0) * 0.025,
      ),
    )(tree)
  const plots: Plot[] = [],
    districts: Plot[] = []
  packed.each((n) => {
    const w = n.x1 - n.x0,
      d = n.y1 - n.y0
    const p = {
      path: n.data.path ?? n.data.name,
      x: (n.x1 + n.x0) / 2 - 50,
      z: (n.y1 + n.y0) / 2 - 42,
      w,
      d,
    }
    if (n.data.path) plots.push({ ...p, w: w * 0.91, d: d * 0.91 })
    else if (n.depth === 1) districts.push(p)
  })
  return { plots, districts }
}
