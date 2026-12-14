import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Layout } from './layout'

// Draw the street plan once per layout. Both camera views and exported cards
// use the same district boundaries, with no extra mesh per street or parcel.
export function StreetPlan({ layout }: { layout: Layout }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    const scale = 16
    canvas.width = 104 * scale
    canvas.height = 88 * scale
    const g = canvas.getContext('2d')!
    g.scale(scale, scale)
    g.translate(52, 44)
    g.fillStyle = '#1b2734'
    g.fillRect(-52, -44, 104, 88)
    g.strokeStyle = '#a79f81'
    g.lineWidth = 0.09
    g.setLineDash([0.55, 0.8])
    g.strokeRect(-50.7, -42.7, 101.4, 85.4)
    g.setLineDash([])
    for (const { x, z, w, d } of layout.districts) {
      g.fillStyle = '#303e48'
      g.fillRect(x - w / 2, z - d / 2, w, d)
      g.strokeStyle = '#647780'
      g.lineWidth = 0.12
      g.strokeRect(x - w / 2, z - d / 2, w, d)
    }
    if (layout.plots.length < 4000)
      for (const { x, z, w, d } of layout.plots) {
        g.fillStyle = '#44505a'
        g.fillRect(x - w / 2, z - d / 2, w, d)
        g.strokeStyle = '#62717b'
        g.lineWidth = 0.07
        g.strokeRect(x - w / 2, z - d / 2, w, d)
      }
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [layout])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <group>
      <mesh position-y={-0.7} castShadow receiveShadow>
        <boxGeometry args={[104, 1.72, 88]} />
        <meshStandardMaterial color="#233747" roughness={0.8} />
      </mesh>
      <mesh position-y={-0.25}>
        <boxGeometry args={[104.04, 0.075, 88.04]} />
        <meshStandardMaterial color="#78949e" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position-y={0.18} receiveShadow>
        <planeGeometry args={[104, 88]} />
        <meshStandardMaterial map={texture} roughness={0.84} />
      </mesh>
    </group>
  )
}
