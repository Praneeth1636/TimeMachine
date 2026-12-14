import * as THREE from 'three'
import type { Plot } from './layout'
// Each parcel appears in every grid cell it intersects. A ray only needs
// candidates inside its horizontal projection through the occupied height.
export function cityRaycast(
  plots: Plot[],
  ceiling: number,
): THREE.InstancedMesh['raycast'] {
  const cell = 5,
    bins = new Map<number, number[]>()
  const key = (x: number, z: number) => (x + 15) * 64 + z + 15
  plots.forEach((p, i) => {
    for (
      let x = Math.floor((p.x - p.w / 2) / cell);
      x <= Math.floor((p.x + p.w / 2) / cell);
      x++
    )
      for (
        let z = Math.floor((p.z - p.d / 2) / cell);
        z <= Math.floor((p.z + p.d / 2) / cell);
        z++
      ) {
        const k = key(x, z),
          ids = bins.get(k) ?? []
        ids.push(i)
        bins.set(k, ids)
      }
  })
  const proxy = new THREE.Mesh(),
    matrix = new THREE.Matrix4(),
    lo = new THREE.Vector3(),
    hi = new THREE.Vector3()
  return function (this: THREE.InstancedMesh, raycaster, hits) {
    const r = raycaster.ray
    if (Math.abs(r.direction.y) < 0.0001)
      return THREE.InstancedMesh.prototype.raycast.call(this, raycaster, hits)
    r.at((ceiling - r.origin.y) / r.direction.y, hi)
    r.at(-r.origin.y / r.direction.y, lo)
    const candidates = new Set<number>()
    for (
      let x = Math.max(-10, Math.floor(Math.min(lo.x, hi.x) / cell));
      x <= Math.min(10, Math.floor(Math.max(lo.x, hi.x) / cell));
      x++
    )
      for (
        let z = Math.max(-9, Math.floor(Math.min(lo.z, hi.z) / cell));
        z <= Math.min(9, Math.floor(Math.max(lo.z, hi.z) / cell));
        z++
      )
        for (const i of bins.get(key(x, z)) ?? []) candidates.add(i)
    proxy.geometry = this.geometry
    proxy.material = this.material
    for (const i of candidates) {
      this.getMatrixAt(i, matrix)
      if (matrix.elements[0] === 0) continue
      proxy.matrixWorld.multiplyMatrices(this.matrixWorld, matrix)
      const start = hits.length
      proxy.raycast(raycaster, hits)
      for (let j = start; j < hits.length; j++) {
        hits[j].object = this
        hits[j].instanceId = i
      }
    }
  }
}
