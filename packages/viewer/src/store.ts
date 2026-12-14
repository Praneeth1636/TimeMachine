import { create } from 'zustand'
import type { Mode } from './cityModel'
interface State {
  index: number
  selected: string | null
  mode: Mode
  playing: boolean
  speed: number
  labels: boolean
  reduced: boolean
  camera: { type: string; stamp: number }
  set: (patch: Partial<Omit<State, 'set' | 'view'>>) => void
  view: (type: string) => void
}
export const useCity = create<State>((set) => ({
  index: 0,
  selected: null,
  mode: 'Size',
  playing: false,
  speed: 1,
  labels: true,
  reduced:
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  camera: { type: 'iso', stamp: 0 },
  set: (patch) => set(patch),
  view: (type) => set((s) => ({ camera: { type, stamp: s.camera.stamp + 1 } })),
}))
