import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import type { Point3, Room } from '../acoustics/geometry'
import { bandIndex } from '../model/levelMap'
import { linkedMain } from '../model/links'
import type { Listener } from '../model/listeners'
import type { RoomObject } from '../model/objects'
import { SEAT_EAR_HEIGHT_M, type SeatBlock, type SeatLevel } from '../model/seats'
import type { PlacedSpeaker } from '../model/speakers'
import {
  defaultCamera,
  gridStepFor,
  markerScale,
  roomCentre,
  roomClipPlanes,
  toWorld,
} from '../model/view3d'
import { flashingAt, ringsAt } from '../model/waves'
import { levelText, shortLevelText, type Selection } from './RoomView'
import { clockText, useWaveClock } from './useWaveClock'
import type { WavesProps } from './WavesLayer'

interface Props {
  room: Room
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  objects: readonly RoomObject[]
  seatBlocks: readonly SeatBlock[]
  /** The level at every seat, by block id. */
  seatLevels: ReadonlyMap<string, readonly SeatLevel[]>
  /** The level each person hears, by person id. */
  personLevels: ReadonlyMap<string, number | null>
  selection: Selection | null
  activeListenerId: string | null
  onSelect: (selection: Selection | null) => void
  /** Sound-wave settings when the Sound waves button is on, else null. */
  waves: WavesProps | null
}

/** Everything that lives as long as the view: set up once, torn down on close. */
interface Stage {
  renderer: THREE.WebGLRenderer
  labels: CSS2DRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  render: () => void
}

/** A pointer that moved less than this (pixels) between press and release was a click, not a spin. */
const CLICK_SLOP_PX = 4

/** The app's colours, read from the CSS variables so light and dark mode match the flat view. */
function readColours() {
  const css = getComputedStyle(document.documentElement)
  const get = (name: string) => css.getPropertyValue(name).trim()
  return {
    background: get('--panel'),
    floor: get('--floor'),
    grid: get('--grid'),
    wall: get('--wall'),
    main: get('--main'),
    delay: get('--delay'),
    foldback: get('--foldback'),
    listener: get('--listener'),
    object: get('--muted'),
    accent: get('--accent'),
    text: get('--text'),
    /** The level-band colours, quietest first (same as the level map). */
    bands: [0, 1, 2, 3, 4].map((i) => get(`--band-${i}`)),
  }
}

const v = (p: Point3) => {
  const w = toWorld(p)
  return new THREE.Vector3(w.x, w.y, w.z)
}

function line(points: THREE.Vector3[], colour: string, opacity = 1, dashM = 0): THREE.Line {
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material =
    dashM > 0
      ? new THREE.LineDashedMaterial({ color: colour, dashSize: dashM, gapSize: dashM, transparent: true, opacity })
      : new THREE.LineBasicMaterial({ color: colour, transparent: opacity < 1, opacity })
  const l = new THREE.Line(geometry, material)
  if (dashM > 0) l.computeLineDistances()
  return l
}

function label(
  text: string,
  at: THREE.Vector3,
  className = 'label-3d',
  /** A level band (0 to 4) to show as a colour swatch before the text. */
  band?: number,
): CSS2DObject {
  const div = document.createElement('div')
  div.className = className
  if (band !== undefined) {
    const swatch = document.createElement('span')
    swatch.className = `label-swatch band-${band}`
    div.append(swatch)
  }
  div.append(text)
  const obj = new CSS2DObject(div)
  obj.position.copy(at)
  return obj
}

/** An outline around a box, for the selected item. */
function outline(geometry: THREE.BufferGeometry, colour: string): THREE.LineSegments {
  return new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: colour }),
  )
}

/** Bubbles are this see-through at their faintest (70 dB) … */
const BUBBLE_FAINTEST = 0.05
/** … and this solid at their strongest (120 dB). */
const BUBBLE_STRONGEST = 0.45

/**
 * Sound waves in 3D: each clap is a see-through bubble growing from its
 * speaker in every direction, cut off at the walls, floor and ceiling. Fainter
 * as it gets quieter. Has its own clock, so only the bubbles redraw each frame.
 */
function Waves3D({ stage, waves }: { stage: Stage; waves: WavesProps }) {
  const { room, speakers, listeners, models, emit, speedMps, slowdown } = waves
  const { tMs, cycleMs } = useWaveClock(waves)
  const bubbles = useRef(new Map<string, THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>>())
  const flashGroup = useRef<THREE.Group | null>(null)
  const [colours] = useState(readColours)
  const planes = useMemo(
    () =>
      roomClipPlanes(room).map(
        (p) => new THREE.Plane(new THREE.Vector3(p.normal.x, p.normal.y, p.normal.z), p.constant),
      ),
    [room],
  )

  // Remove every bubble when the waves are switched off or the view closes.
  useEffect(() => {
    stage.renderer.localClippingEnabled = true
    const all = bubbles.current
    return () => {
      for (const mesh of all.values()) {
        stage.scene.remove(mesh)
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      all.clear()
      if (flashGroup.current) removeGroup(stage.scene, flashGroup.current)
      flashGroup.current = null
      stage.render()
    }
  }, [stage])

  // Every frame: grow, fade and place each bubble, and light up listeners a clap reaches.
  useEffect(() => {
    const rings = ringsAt(tMs, speakers, models, emit, speedMps)
    const live = new Set<string>()
    for (const ring of rings) {
      live.add(ring.speaker.id)
      let mesh = bubbles.current.get(ring.speaker.id)
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, 48, 32),
          new THREE.MeshStandardMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        )
        bubbles.current.set(ring.speaker.id, mesh)
        stage.scene.add(mesh)
      }
      mesh.material.color.set(ring.speaker.role === 'main' ? colours.main : colours.delay)
      mesh.material.opacity = BUBBLE_FAINTEST + (BUBBLE_STRONGEST - BUBBLE_FAINTEST) * ring.strength
      mesh.material.clippingPlanes = planes
      mesh.position.copy(v(ring.speaker))
      mesh.scale.setScalar(ring.radiusM)
      mesh.visible = true
    }
    for (const [id, mesh] of bubbles.current) {
      if (!live.has(id)) mesh.visible = false
    }

    if (flashGroup.current) removeGroup(stage.scene, flashGroup.current)
    flashGroup.current = null
    const flashes = flashingAt(tMs, listeners, speakers, models, emit, speedMps)
    if (flashes.length > 0) {
      const k = markerScale(room)
      const group = new THREE.Group()
      for (const { listener, arrival } of flashes) {
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(0.6 * k, 16, 12),
          new THREE.MeshBasicMaterial({ color: colours.listener, wireframe: true }),
        )
        glow.position.copy(v(listener))
        group.add(glow)
        const level = arrival.levelDb === null ? '' : ` ${arrival.levelDb.toFixed(1)} dB`
        group.add(
          label(
            `${arrival.speaker.label} reaches ${listener.label}${level}`,
            v({ ...listener, z: listener.z - 0.6 * k }),
            'label-3d flash',
          ),
        )
      }
      stage.scene.add(group)
      flashGroup.current = group
    }
    stage.render()
  })

  return <p className="wave-clock-3d">{clockText(tMs, cycleMs, slowdown)}</p>
}

/** Take a group out of the scene and free its memory and labels. */
function removeGroup(scene: THREE.Scene, group: THREE.Group) {
  scene.remove(group)
  group.traverse((obj) => {
    if (obj instanceof CSS2DObject) obj.element.remove()
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose()
      const material = obj.material as THREE.Material | THREE.Material[]
      for (const m of Array.isArray(material) ? material : [material]) m.dispose()
    }
  })
}

/**
 * The room in 3D: spin it with the mouse to look from any side. Drawing only;
 * every number comes from the same plan as the flat view.
 */
export default function Room3D({
  room,
  speakers,
  listeners,
  objects,
  seatBlocks,
  seatLevels,
  personLevels,
  selection,
  activeListenerId,
  onSelect,
  waves,
}: Props) {
  const holder = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const pickable = useRef<THREE.Object3D[]>([])
  const onSelectRef = useRef(onSelect)
  const roomRef = useRef(room)
  const [failed, setFailed] = useState(false)
  // The scene, once it is set up (the sound waves draw into it).
  const [ready, setReady] = useState<Stage | null>(null)
  // Bumped when the system switches between light and dark, to redraw in the new colours.
  const [scheme, setScheme] = useState(0)

  useEffect(() => {
    onSelectRef.current = onSelect
    roomRef.current = room
  })

  function resetView() {
    const s = stage.current
    if (!s) return
    const view = defaultCamera(roomRef.current)
    s.camera.position.set(view.position.x, view.position.y, view.position.z)
    s.controls.target.set(view.target.x, view.target.y, view.target.z)
    s.controls.update()
    s.render()
  }

  // Set up the 3D scene, camera, controls and labels once.
  useEffect(() => {
    const el = holder.current
    if (!el) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch {
      setFailed(true)
      return
    }
    renderer.setPixelRatio(window.devicePixelRatio)
    el.appendChild(renderer.domElement)

    const labels = new CSS2DRenderer()
    labels.domElement.className = 'labels-3d'
    el.appendChild(labels.domElement)

    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2))
    const sun = new THREE.DirectionalLight(0xffffff, 1.5)
    sun.position.set(-1, 3, 2)
    scene.add(sun)

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000)
    const controls = new OrbitControls(camera, renderer.domElement)
    // Don't let the camera go under the floor.
    controls.maxPolarAngle = Math.PI / 2 - 0.02

    const render = () => {
      renderer.render(scene, camera)
      labels.render(scene, camera)
    }
    controls.addEventListener('change', render)
    stage.current = { renderer, labels, scene, camera, controls, render }
    setReady(stage.current)
    resetView()

    const resize = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (width === 0 || height === 0) return
      renderer.setSize(width, height)
      labels.setSize(width, height)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      render()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    // Click (without spinning) to select what is under the pointer.
    let down: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP_PX) return
      const rect = renderer.domElement.getBoundingClientRect()
      const pointer = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const ray = new THREE.Raycaster()
      ray.setFromCamera(pointer, camera)
      const hit = ray.intersectObjects(pickable.current, false)[0]
      onSelectRef.current((hit?.object.userData.selection as Selection | undefined) ?? null)
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

    const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onScheme = () => setScheme((n) => n + 1)
    darkQuery?.addEventListener('change', onScheme)

    return () => {
      darkQuery?.removeEventListener('change', onScheme)
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      el.replaceChildren()
      stage.current = null
      setReady(null)
    }
    // Set up once; resetView only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Build what is in the room. Redrawn whenever the plan or the selection changes.
  useEffect(() => {
    const s = stage.current
    if (!s) return
    const colours = readColours()
    s.scene.background = new THREE.Color(colours.background)
    const group = new THREE.Group()
    const picks: THREE.Object3D[] = []
    const k = markerScale(room)
    const { widthM, lengthM, heightM } = room
    const isSelected = (kind: Selection['kind'], id: string) =>
      selection?.kind === kind && selection.id === id

    // Floor, grid and the outline of the walls and ceiling.
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(widthM, lengthM),
      new THREE.MeshStandardMaterial({ color: colours.floor, side: THREE.DoubleSide }),
    )
    floor.rotation.x = -Math.PI / 2
    const centre = roomCentre(room)
    floor.position.set(centre.x, 0, centre.z)
    group.add(floor)

    const step = gridStepFor(room)
    const gridPoints: THREE.Vector3[] = []
    for (let x = step; x < widthM; x += step) {
      gridPoints.push(v({ x, y: 0, z: 0.001 }), v({ x, y: lengthM, z: 0.001 }))
    }
    for (let y = step; y < lengthM; y += step) {
      gridPoints.push(v({ x: 0, y, z: 0.001 }), v({ x: widthM, y, z: 0.001 }))
    }
    group.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(gridPoints),
        new THREE.LineBasicMaterial({ color: colours.grid }),
      ),
    )

    const walls = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(widthM, heightM, lengthM)),
      new THREE.LineBasicMaterial({ color: colours.wall, transparent: true, opacity: 0.6 }),
    )
    walls.position.set(centre.x, centre.y, centre.z)
    group.add(walls)
    group.add(label('Stage end (y = 0)', v({ x: widthM / 2, y: 0, z: heightM }), 'label-3d faint'))

    // Objects: grey blocks standing on the floor.
    for (const o of objects) {
      const geometry = new THREE.BoxGeometry(o.widthM, o.heightM, o.lengthM)
      const block = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: colours.object, transparent: true, opacity: 0.55 }),
      )
      block.position.copy(v({ x: o.x, y: o.y, z: o.heightM / 2 }))
      block.userData.selection = { kind: 'object', id: o.id } satisfies Selection
      picks.push(block)
      group.add(block)
      const edges = outline(geometry, isSelected('object', o.id) ? colours.accent : colours.object)
      edges.position.copy(block.position)
      group.add(edges)
      if (o.label) group.add(label(o.label, v({ x: o.x, y: o.y, z: o.heightM + 0.3 * k })))
    }

    // Speakers: boxes at their real height, on a thin pole down to the floor, or hanging on
    // a line from the ceiling. Foldback wedges are low, wide and tilted back at the stage.
    for (const sp of speakers) {
      const main = sp.role === 'main'
      const foldback = sp.role === 'foldback'
      const size = (main ? 0.6 : 0.45) * k
      const geometry = foldback
        ? new THREE.BoxGeometry(size * 1.4, size * 0.6, size)
        : new THREE.BoxGeometry(size, size * 1.5, size)
      const box = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          color: main ? colours.main : foldback ? colours.foldback : colours.delay,
          transparent: sp.muted,
          opacity: sp.muted ? 0.3 : 1,
        }),
      )
      box.position.copy(v(sp))
      // A wedge leans back towards the stage wall (y = 0), where the performers are.
      if (foldback) box.rotation.x = -0.5
      box.userData.selection = { kind: 'speaker', id: sp.id } satisfies Selection
      picks.push(box)
      group.add(box)
      if (isSelected('speaker', sp.id)) {
        const ring = outline(new THREE.BoxGeometry(size * 1.3, size * 1.8, size * 1.3), colours.accent)
        ring.position.copy(box.position)
        group.add(ring)
      }
      const hung = sp.mount === 'hung' && !foldback
      if (hung) group.add(line([v(sp), v({ ...sp, z: room.heightM })], colours.wall, 0.8))
      else if (!foldback) group.add(line([v({ ...sp, z: 0 }), v(sp)], colours.wall, 0.35))
      group.add(
        label(
          `${sp.label}${foldback ? ' foldback' : ''}${hung ? ' (hung)' : ''}${sp.muted ? ' (muted)' : ''} · ${sp.z.toFixed(1)} m`,
          v({ ...sp, z: sp.z + size * 1.2 }),
        ),
      )
      const linked = linkedMain(sp, speakers)
      if (linked) group.add(line([v(linked), v(sp)], colours.delay, 0.8, 0.3 * k))
    }

    // Seats: one small chair per seat, coloured by the level there (grey with no level).
    const chairGeometry = new THREE.BoxGeometry(1, 1, 1)
    for (const b of seatBlocks) {
      const levels = seatLevels.get(b.id) ?? []
      if (levels.length === 0) continue
      const chairW = b.seatSpacingM * 0.8
      const chairL = Math.min(b.rowSpacingM * 0.6, chairW)
      const seatHeightM = 0.45
      const chairs = new THREE.InstancedMesh(
        chairGeometry.clone(),
        new THREE.MeshStandardMaterial({ color: 0xffffff }),
        levels.length,
      )
      const place = new THREE.Matrix4()
      const tint = new THREE.Color()
      levels.forEach(({ seat, levelDb }, i) => {
        const at = v({ x: seat.x, y: seat.y, z: seatHeightM / 2 })
        place.makeScale(chairW, seatHeightM, chairL).setPosition(at)
        chairs.setMatrixAt(i, place)
        chairs.setColorAt(i, tint.set(levelDb === null ? colours.grid : colours.bands[bandIndex(levelDb)]))
      })
      chairs.userData.selection = { kind: 'seats', id: b.id } satisfies Selection
      picks.push(chairs)
      group.add(chairs)
      const front = Math.min(...levels.map((l) => l.seat.y))
      group.add(
        label(
          b.label,
          v({ x: b.x, y: front - b.rowSpacingM, z: SEAT_EAR_HEIGHT_M }),
          isSelected('seats', b.id) ? 'label-3d selected' : 'label-3d',
        ),
      )
    }
    chairGeometry.dispose()

    // People: a simple figure (body and head) with ears at their height, and a label with
    // the level they hear. Lines to the speakers for the active one.
    for (const l of listeners) {
      const material = new THREE.MeshStandardMaterial({ color: colours.listener })
      const headR = 0.13 * k
      const bodyTop = Math.max(l.z - headR * 1.2, 0.1)
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * k, 0.2 * k, bodyTop, 16), material)
      body.position.copy(v({ ...l, z: bodyTop / 2 }))
      const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 24, 16), material.clone())
      head.position.copy(v(l))
      for (const part of [body, head]) {
        part.userData.selection = { kind: 'listener', id: l.id } satisfies Selection
        picks.push(part)
        group.add(part)
      }
      if (isSelected('listener', l.id)) {
        const ring = outline(new THREE.BoxGeometry(0.7 * k, l.z + 0.4 * k, 0.7 * k), colours.accent)
        ring.position.copy(v({ ...l, z: (l.z + 0.4 * k) / 2 }))
        group.add(ring)
      }
      const level = personLevels.get(l.id) ?? null
      // Short label ("94"); the selected person gets their name, exact level and ear height.
      group.add(
        label(
          isSelected('listener', l.id)
            ? `${l.label} · ${levelText(level)} · ears ${l.z.toFixed(1)} m`
            : shortLevelText(level),
          v({ ...l, z: l.z + 0.45 * k }),
          'label-3d',
          level === null ? undefined : bandIndex(level),
        ),
      )
      if (l.id === activeListenerId) {
        for (const sp of speakers) {
          if (!sp.muted) group.add(line([v(l), v(sp)], colours.text, 0.5, 0.25 * k))
        }
      }
    }

    s.scene.add(group)
    pickable.current = picks
    s.render()

    return () => removeGroup(s.scene, group)
  }, [room, speakers, listeners, objects, seatBlocks, seatLevels, personLevels, selection, activeListenerId, scheme])

  if (failed) {
    return (
      <p className="result-problem" role="alert">
        This browser can't show 3D (WebGL is turned off or not supported). Use the flat view
        instead.
      </p>
    )
  }

  return (
    <figure className="room-3d-figure">
      <div
        ref={holder}
        className="room-3d"
        role="img"
        aria-label={`3D view of the room, ${room.widthM} m wide, ${room.lengthM} m long and ${room.heightM} m high, with ${speakers.length} speakers and ${listeners.length} listeners`}
      />
      {ready && waves && <Waves3D stage={ready} waves={waves} />}
      <button type="button" className="button small reset-3d" onClick={resetView}>
        <RotateCcw size={14} aria-hidden="true" /> Reset view
      </button>
      <figcaption className="hint">
        Drag to spin, right-drag to slide, scroll to zoom. Click a speaker, listener or object to
        select it. Move things in the flat view or with the number boxes.
      </figcaption>
    </figure>
  )
}
