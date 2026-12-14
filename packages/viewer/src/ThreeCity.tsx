import { useMemo, useRef, useEffect, useLayoutEffect } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as Controls } from 'three-stdlib'
import type { CityProps } from './Viewport'
import { color, height, hash } from './cityModel'
import { StreetPlan } from './StreetPlan'
import { cityRaycast } from './picking'
import { useCity } from './store'

function facade(pulse: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.41, metalness: 0.24 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tmPulse = pulse
    const varyings =
      'varying vec3 vLocal; varying vec3 vDims; varying vec3 vFace; varying float vSeed; varying float vTouched;\n'
    shader.vertexShader =
      'attribute float tmTouched;\n' + varyings + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vLocal=position+0.5; vFace=normal; vTouched=tmTouched;
      vDims=vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vSeed=fract(sin(dot(instanceMatrix[3].xz,vec2(12.73,43.11)))*1073.47);`,
    )
    shader.fragmentShader =
      'uniform float tmPulse;\n' + varyings + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 windowLight=vec3(0.);
      if(abs(vFace.y)<0.5){
        float u=abs(vFace.x)>.5?vLocal.z:vLocal.x;
        float span=abs(vFace.x)>.5?vDims.z:vDims.x;
        vec2 grid=vec2(u*max(2.,floor(span*(.72+.38*vSeed))),vLocal.y*max(2.,floor(vDims.y*.95)));
        vec2 cell=fract(grid), aa=clamp(fwidth(grid)*.55,vec2(.012),vec2(.28));
        vec2 pane=smoothstep(vec2(.09,.12)-aa,vec2(.09,.12)+aa,cell)*
          (1.-smoothstep(vec2(.91,.83)-aa,vec2(.91,.83)+aa,cell));
        float glass=pane.x*pane.y;
        float room=fract(sin(dot(floor(grid),vec2(16.43,78.27))+vSeed*42.)*5137.33);
        float lit=smoothstep(.73,.92,room);
        float reflection=.52+.27*vLocal.y+.18*sin(u*6.+vSeed*7.);
        diffuseColor.rgb*=mix(.35,reflection,glass);
        windowLight=glass*(vec3(.035,.085,.12)*(1.-lit)+vec3(.95,.59,.24)*lit*(.75+.4*vTouched));
        windowLight+=glass*vTouched*tmPulse*vec3(.18,.22,.17);
      }else{
        vec2 edge=min(vLocal.xz,1.-vLocal.xz)*vDims.xz;
        float rim=1.-smoothstep(.08,.19,min(edge.x,edge.y));
        diffuseColor.rgb=mix(diffuseColor.rgb*.66,diffuseColor.rgb*1.16,rim);
      }
    `,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += windowLight;',
    )
  }
  return m
}
function Blocks(p: CityProps) {
  const n = p.layout.plots.length,
    body = useRef<THREE.InstancedMesh>(null),
    base = useRef<THREE.InstancedMesh>(null),
    roof = useRef<THREE.InstancedMesh>(null)
  const selected = useCity((s) => s.selected),
    reduced = useCity((s) => s.reduced),
    view = useCity((s) => s.view)
  const pulse = useMemo(() => ({ value: 0 }), []),
    mat = useMemo(() => facade(pulse), [pulse]),
    scratch = useMemo(() => new THREE.Object3D(), []),
    tone = useMemo(() => new THREE.Color(), [])
  const state = useMemo(
    () => ({
      now: new Float32Array(n),
      target: new Float32Array(n),
      initialized: false,
      frames: 0,
    }),
    [n],
  )
  const { invalidate } = useThree()
  const plotIndex = useMemo(
    () => new Map(p.layout.plots.map((v, i) => [v.path, i])),
    [p.layout],
  )
  const pick = useMemo(
    () =>
      cityRaycast(
        p.layout.plots,
        4 +
          Math.pow(
            Math.log1p(
              p.data.blobs.reduce((m, b) => Math.max(m, b.lines ?? 0), 0),
            ),
            1.65,
          ) *
            Math.min(0.95, 7 / Math.pow(Math.max(10, n), 0.45)),
      ),
    [p.layout, p.data, n],
  )
  const decorate = (i: number, h: number) => {
    const v = p.layout.plots[i],
      seed = hash(v.path),
      taper = 0.59 + (seed % 13) * 0.019
    function part(
      mesh: THREE.InstancedMesh | null,
      x: number,
      y: number,
      z: number,
      w: number,
      ht: number,
      d: number,
    ) {
      if (!mesh) return
      scratch.position.set(x, y, z)
      scratch.scale.set(w, ht, d)
      scratch.updateMatrix()
      mesh.setMatrixAt(i, scratch.matrix)
    }
    const visible = h > 0.015 ? 1 : 0,
      foot = Math.min(h * (0.18 + (seed % 4) * 0.04), 3.2)
    part(
      base.current!,
      v.x,
      foot / 2 + 0.22,
      v.z,
      v.w * visible,
      foot,
      v.d * visible,
    )
    part(
      body.current!,
      v.x,
      h / 2 + 0.22,
      v.z,
      v.w * taper * visible,
      h,
      v.d * taper * visible,
    )
    const tower = seed % 3 === 0 ? 0.15 : Math.min(h * 0.17, 3.4)
    const crown = seed % 3 === 0 ? 1.02 : seed % 3 === 1 ? 0.72 : 0.46
    part(
      roof.current!,
      v.x + (seed % 3 === 2 ? v.w * 0.08 : 0),
      h + tower / 2 + 0.22,
      v.z,
      v.w * taper * crown * visible,
      tower * visible,
      v.d * taper * crown * visible,
    )
  }
  useLayoutEffect(() => {
    const touched = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const v = p.layout.plots[i],
        f = p.files.get(v.path)
      touched[i] = f?.last === p.index ? 1 : 0
      const target = f ? height(p.data, f, n) : 0
      state.target[i] = target
      if (!state.initialized || reduced || n > 10000) state.now[i] = target
      decorate(i, state.now[i])
      if (f) {
        tone.set(color(p.data, f, p.mode, p.index, p.changes?.get(v.path)))
        if (f.last === p.index) tone.multiplyScalar(1.2)
        if (selected === v.path) tone.set('#f9e9ba')
        body.current!.setColorAt(i, tone)
        roof.current?.setColorAt(
          i,
          tone.clone().lerp(new THREE.Color('#95a5ae'), 0.37),
        )
        base.current?.setColorAt(i, tone.clone().multiplyScalar(0.72))
      }
    }
    body.current!.geometry.setAttribute(
      'tmTouched',
      new THREE.InstancedBufferAttribute(touched, 1),
    )
    pulse.value = reduced ? 0 : 1
    state.initialized = true
    state.frames = reduced || n > 10000 ? 0 : 28
    for (const m of [body.current, base.current, roof.current]) {
      if (!m) continue
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 160)
    }
    invalidate()
  }, [p.files, p.layout, p.mode, p.index, p.data, p.changes, selected, reduced])
  useFrame((_, dt) => {
    if (state.frames <= 0) return
    state.frames--
    pulse.value = state.frames / 28
    const alpha = 1 - Math.exp(-Math.min(0.1, dt) * 13)
    for (let i = 0; i < n; i++) {
      let h = state.now[i]
      if (Math.abs(state.target[i] - h) < 0.002) continue
      h =
        state.frames === 0
          ? state.target[i]
          : THREE.MathUtils.lerp(h, state.target[i], alpha)
      state.now[i] = h
      decorate(i, h)
    }
    for (const m of [body.current, base.current, roof.current])
      if (m) m.instanceMatrix.needsUpdate = true
    invalidate()
  })
  useEffect(() => () => mat.dispose(), [mat])
  const active = selected !== null ? plotIndex.get(selected) : undefined
  const parcel = active !== undefined ? p.layout.plots[active] : null
  const focused = selected ? p.files.get(selected) : null
  const h = focused ? height(p.data, focused, n) : 0
  const pathAt = (i: number | undefined) =>
    i !== undefined ? p.layout.plots[i]?.path : undefined
  return (
    <group
      onPointerOut={() => p.hover(null)}
      onPointerMove={(e) => {
        const path = pathAt(e.instanceId)
        if (path && p.files.has(path)) {
          e.stopPropagation()
          p.hover(path)
        }
      }}
      onClick={(e) => {
        const path = pathAt(e.instanceId)
        if (path && p.files.has(path) && e.delta < 5) {
          e.stopPropagation()
          p.onSelect(path)
        }
      }}
      onDoubleClick={(e) => {
        const path = pathAt(e.instanceId)
        if (path) {
          p.onSelect(path)
          view('focus')
        }
      }}
    >
      <instancedMesh
        raycast={pick}
        ref={body}
        args={[undefined, undefined, n]}
        material={n <= 8000 ? mat : undefined}
        castShadow
        receiveShadow
      >
        <boxGeometry />
        {n > 8000 && <meshLambertMaterial />}
      </instancedMesh>
      {n <= 3500 && (
        <instancedMesh
          raycast={pick}
          ref={base}
          args={[undefined, undefined, n]}
          receiveShadow
        >
          <boxGeometry />
          <meshStandardMaterial roughness={0.8} />
        </instancedMesh>
      )}
      {n <= 3500 && (
        <instancedMesh
          raycast={pick}
          ref={roof}
          args={[undefined, undefined, n]}
          castShadow
        >
          <boxGeometry />
          <meshStandardMaterial roughness={0.65} />
        </instancedMesh>
      )}
      {parcel && h > 0 && (
        <lineSegments
          position={[parcel.x, h / 2 + 0.25, parcel.z]}
          scale={[parcel.w, h + 0.3, parcel.d]}
        >
          <edgesGeometry args={[unit]} />
          <lineBasicMaterial color="#ffe4a2" />
        </lineSegments>
      )}
    </group>
  )
}
const unit = new THREE.BoxGeometry(1, 1, 1)
function DistrictLabel({
  name,
  position,
}: {
  name: string
  position: [number, number, number]
}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas'),
      ctx = c.getContext('2d')!
    ctx.font = '600 24px monospace'
    c.width = Math.ceil(ctx.measureText(name).width) + 28
    c.height = 46
    ctx.fillStyle = '#17242e'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = '#81959e'
    ctx.strokeRect(1, 1, c.width - 2, c.height - 2)
    ctx.font = '600 24px monospace'
    ctx.fillStyle = '#dce7e9'
    ctx.fillText(name, 14, 31)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [name])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <sprite
      position={position}
      scale={[texture.image.width / 18, 2.55, 1]}
      renderOrder={2}
    >
      <spriteMaterial
        map={texture}
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  )
}
function Scene(p: CityProps) {
  const { camera, gl, size, invalidate, scene } = useThree(),
    cam = camera as THREE.OrthographicCamera
  useFrame(() => {
    gl.domElement.dataset.ready = 'true'
  })
  const controls = useRef<Controls>(null),
    request = useCity((s) => s.camera),
    selected = useCity((s) => s.selected)
  const labels = useMemo(
    () =>
      p.layout.districts
        .filter((d) => d.w * d.d > 110)
        .sort((a, b) => b.w * b.d - a.w * a.d)
        .slice(0, 7),
    [p.layout],
  )
  const fit = (w: number, h: number) => Math.min(w / 155, h / 108)
  useLayoutEffect(() => {
    const c = controls.current
    if (!c) return
    const v =
      request.type === 'focus'
        ? p.layout.plots.find((v) => v.path === selected)
        : null
    if (request.type === 'zoom-in' || request.type === 'zoom-out')
      cam.zoom = THREE.MathUtils.clamp(
        cam.zoom * (request.type === 'zoom-in' ? 1.3 : 1 / 1.3),
        0.12,
        180,
      )
    else {
      const focused = v ? p.files.get(v.path) : undefined
      const towerHeight = focused
        ? height(p.data, focused, p.layout.plots.length) + 3.5
        : 0
      const at = v
        ? new THREE.Vector3(v.x, towerHeight / 2, v.z)
        : new THREE.Vector3(0, 3, 0)
      cam.position
        .copy(at)
        .add(
          request.type === 'top'
            ? new THREE.Vector3(0, 155, 0.01)
            : request.type === 'reverse'
              ? new THREE.Vector3(-105, 88, 116)
              : new THREE.Vector3(99, 72, 125),
        )
      c.target.copy(at)
      const overview = fit(size.width, size.height)
      // Keep the rooftop and podium visible even for a tall file on a short viewport.
      const diagonal = v ? Math.hypot(v.w, v.d) : 0
      cam.zoom = v
        ? Math.min(
            overview * 2.8,
            (size.width * 0.7) / Math.max(1, diagonal),
            (size.height * 0.7) / (towerHeight + diagonal * 0.5),
          )
        : overview
    }
    cam.updateProjectionMatrix()
    c.update()
    invalidate()
  }, [request, size.width, size.height, p.layout])
  useEffect(() => {
    if (!p.capture) return
    p.capture.current = (w, h) => {
      const out = document.createElement('canvas')
      out.width = w
      out.height = h
      const ctx = out.getContext('2d')!,
        oldSize = gl.getSize(new THREE.Vector2()),
        ratio = gl.getPixelRatio()
      const copy = cam.clone()
      copy.left = -w / 2
      copy.right = w / 2
      copy.top = h / 2
      copy.bottom = -h / 2
      copy.zoom = fit(w, h)
      const at = new THREE.Vector3(0, 3, 0)
      copy.position
        .copy(cam.position)
        .sub(controls.current!.target)
        .normalize()
        .multiplyScalar(175)
        .add(at)
      copy.lookAt(at)
      copy.updateProjectionMatrix()
      copy.updateMatrixWorld()
      try {
        gl.setPixelRatio(1)
        gl.setSize(w, h, false)
        gl.render(scene, copy)
        ctx.drawImage(gl.domElement, 0, 0)
        return out
      } finally {
        gl.setPixelRatio(ratio)
        gl.setSize(oldSize.x, oldSize.y, false)
        invalidate()
      }
    }
    return () => {
      if (p.capture) p.capture.current = null
    }
  }, [p.capture, p.labels, labels, cam, gl, scene, invalidate])
  return (
    <>
      <color attach="background" args={['#101923']} />
      <fog attach="fog" args={['#101923', 180, 350]} />
      <hemisphereLight args={['#c9ddf2', '#415568', 1.12]} />
      <directionalLight
        position={[-54, 63, 24]}
        intensity={2.1}
        color="#ffdfbe"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-85}
        shadow-camera-right={85}
        shadow-camera-top={85}
        shadow-camera-bottom={-85}
        shadow-camera-far={230}
        shadow-normalBias={0.08}
      />
      <directionalLight
        position={[60, 18, -50]}
        intensity={1.6}
        color="#94c7ee"
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position-y={-1.65} receiveShadow>
        <planeGeometry args={[700, 700]} />
        <meshStandardMaterial color="#131d2a" roughness={1} />
      </mesh>
      <gridHelper args={[450, 90, '#253440', '#1c2a38']} position-y={-1.62} />
      <StreetPlan layout={p.layout} />
      <Blocks {...p} />
      {p.labels &&
        labels.map((d) => (
          <DistrictLabel
            key={d.path}
            position={[d.x, 2, d.z + d.d * 0.4]}
            name={d.path}
          />
        ))}
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.14}
        minPolarAngle={0.001}
        maxPolarAngle={Math.PI * 0.475}
        minZoom={0.12}
        maxZoom={180}
      />
    </>
  )
}
export default function ThreeCity(p: CityProps) {
  return (
    <Canvas
      orthographic
      frameloop="demand"
      shadows={p.layout.plots.length < 1500}
      dpr={[1, p.layout.plots.length > 5000 ? 1 : 1.7]}
      camera={{ position: [108, 88, 120], near: 0.1, far: 800 }}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      }}
    >
      <Scene {...p} />
    </Canvas>
  )
}
