import {
  lazy,
  Suspense,
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useCity } from './store'
import { color, fmt, type Mode } from './cityModel'
import type { Snapshot, FileState } from '../../../src/model'
import type { Layout, Plot } from './layout'
const ThreeCity = lazy(() => import('./ThreeCity'))
export type Capture = (width: number, height: number) => HTMLCanvasElement
export interface CityProps {
  data: Snapshot
  layout: Layout
  files: ReadonlyMap<string, FileState>
  index: number
  mode: Mode
  changes?: Map<string, string>
  anonymousView?: boolean
  labels: boolean
  onSelect: (p: string) => void
  hover: (p: string | null) => void
  capture?: { current: Capture | null }
}
class Boundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
function MapCity(p: CityProps) {
  const ref = useRef<HTMLCanvasElement>(null),
    selected = useCity((s) => s.selected)
  const camera = useCity((s) => s.camera),
    view = useCity((s) => s.view)
  const [pose, setPose] = useState({ zoom: 1, x: 0, z: 0 })
  const drag = useRef<{ x: number; y: number; distance: number } | null>(null)
  const blockClick = useRef(false)
  useLayoutEffect(() => {
    if (camera.type === 'zoom-in' || camera.type === 'zoom-out')
      setPose((p) => ({
        ...p,
        zoom: Math.min(
          20,
          Math.max(0.3, p.zoom * (camera.type === 'zoom-in' ? 1.3 : 1 / 1.3)),
        ),
      }))
    else if (camera.type === 'focus') {
      const f = p.layout.plots.find((f) => f.path === selected)
      if (f) setPose({ zoom: 3, x: f.x, z: f.z })
    } else setPose({ zoom: 1, x: 0, z: 0 })
  }, [camera, p.layout])
  useEffect(() => {
    function draw(
      canvas: HTMLCanvasElement,
      width: number,
      height: number,
      full = false,
    ) {
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!,
        scale = Math.min(width / 112, height / 96) * (full ? 1 : pose.zoom),
        x = (n: number) => width / 2 + (n - (full ? 0 : pose.x)) * scale,
        y = (n: number) => height / 2 + (n - (full ? 0 : pose.z)) * scale
      ctx.fillStyle = '#101821'
      ctx.fillRect(0, 0, width, height)
      for (const d of p.layout.districts) {
        ctx.fillStyle = '#263442'
        ctx.fillRect(
          x(d.x - d.w / 2),
          y(d.z - d.d / 2),
          d.w * scale,
          d.d * scale,
        )
      }
      for (const plot of p.layout.plots) {
        const f = p.files.get(plot.path)
        if (!f) continue
        ctx.fillStyle = color(
          p.data,
          f,
          p.mode,
          p.index,
          p.changes?.get(f.path),
        )
        ctx.fillRect(
          x(plot.x - plot.w / 2),
          y(plot.z - plot.d / 2),
          plot.w * scale,
          plot.d * scale,
        )
        if (selected === f.path) {
          ctx.strokeStyle = '#f7f7ee'
          ctx.lineWidth = 3
          ctx.strokeRect(
            x(plot.x - plot.w / 2),
            y(plot.z - plot.d / 2),
            plot.w * scale,
            plot.d * scale,
          )
        }
      }
      if (p.labels) {
        ctx.font = 'bold 13px sans-serif'
        for (const d of p.layout.districts.filter((v) => v.w * scale > 55)) {
          const px = x(d.x),
            py = y(d.z)
          ctx.fillStyle = '#101820'
          ctx.fillRect(px - 3, py - 13, ctx.measureText(d.path).width + 6, 18)
          ctx.fillStyle = '#e1ecf2'
          ctx.fillText(d.path, px, py)
        }
      }
      return canvas
    }
    const c = ref.current!
    const resize = () => draw(c, c.clientWidth, c.clientHeight)
    const obs = new ResizeObserver(resize)
    obs.observe(c)
    resize()
    if (p.capture)
      p.capture.current = (w, h) =>
        draw(document.createElement('canvas'), w, h, true)
    return () => {
      obs.disconnect()
      if (p.capture) p.capture.current = null
    }
  }, [p, selected, pose])
  const hit = (e: React.PointerEvent | React.MouseEvent) => {
    const c = ref.current!,
      r = c.getBoundingClientRect(),
      s = Math.min(r.width / 112, r.height / 96) * pose.zoom
    const x = (e.clientX - r.left - r.width / 2) / s + pose.x,
      z = (e.clientY - r.top - r.height / 2) / s + pose.z
    return p.layout.plots.find(
      (v: Plot) =>
        Math.abs(x - v.x) <= v.w / 2 &&
        Math.abs(z - v.z) <= v.d / 2 &&
        p.files.has(v.path),
    )?.path
  }
  return (
    <>
      <canvas
        aria-label="2D repository map"
        ref={ref}
        style={{ width: '100%', height: '100%' }}
        onClick={(e) => {
          if (blockClick.current) return
          const f = hit(e)
          if (f) p.onSelect(f)
        }}
        onDoubleClick={(e) => {
          const f = hit(e)
          if (f) {
            p.onSelect(f)
            view('focus')
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, distance: 0 }
          blockClick.current = false
        }}
        onPointerUp={() => {
          blockClick.current = (drag.current?.distance ?? 0) > 4
          drag.current = null
        }}
        onPointerMove={(e) => {
          if (!drag.current) {
            p.hover(hit(e) ?? null)
            return
          }
          const dx = e.clientX - drag.current.x,
            dy = e.clientY - drag.current.y
          const c = ref.current!,
            scale =
              Math.min(c.clientWidth / 112, c.clientHeight / 96) * pose.zoom
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            distance: drag.current.distance + Math.abs(dx) + Math.abs(dy),
          }
          setPose((p) => ({ ...p, x: p.x - dx / scale, z: p.z - dy / scale }))
        }}
        onWheel={(e) =>
          setPose((p) => ({
            ...p,
            zoom: Math.min(
              20,
              Math.max(0.3, p.zoom * Math.exp(-e.deltaY * 0.001)),
            ),
          }))
        }
        onPointerLeave={() => p.hover(null)}
      />
      <span className="map-note">2D map · WebGL unavailable</span>
    </>
  )
}
let available: boolean | undefined
function hasWebGL() {
  if (available !== undefined) return available
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    available = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    available = false
  }
  return available
}
export default function Viewport(props: Omit<CityProps, 'hover'>) {
  const [hover, setHover] = useState<string | null>(null)
  const tooltip = useRef<HTMLDivElement>(null)
  const full = { ...props, hover: setHover },
    file = hover ? props.files.get(hover) : undefined
  return (
    <div
      className="viewport"
      onPointerMove={(e) => {
        if (tooltip.current) {
          const r = e.currentTarget.getBoundingClientRect()
          tooltip.current.style.left =
            Math.max(4, Math.min(r.width - 200, e.clientX - r.left + 14)) + 'px'
          tooltip.current.style.top =
            Math.min(r.height - 55, e.clientY - r.top + 16) + 'px'
        }
      }}
      onPointerLeave={() => setHover(null)}
    >
      <Boundary fallback={<MapCity {...full} />}>
        <Suspense fallback={<div className="loading">Preparing the city…</div>}>
          {hasWebGL() ? <ThreeCity {...full} /> : <MapCity {...full} />}
        </Suspense>
      </Boundary>
      {file && !props.anonymousView && (
        <div className="file-tip" ref={tooltip}>
          <b>{file.path.split('/').at(-1)}</b>
          <small>
            {fmt(props.data.blobs[file.blob].lines ?? 0)} lines · {file.touches}{' '}
            changes
          </small>
        </div>
      )}
    </div>
  )
}
