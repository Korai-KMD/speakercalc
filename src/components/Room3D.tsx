import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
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
import { levelText, type Selection } from './RoomView'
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

/* ---------- Realistic speakers (drawing only) ---------- */

/** Colours of a speaker's parts. The role colour is only the thin strip around the front. */
interface Finish {
  strip: string
  muted: boolean
}

const CABINET = '#2e3035'
const GRILLE = '#17181b'
const CONE = '#5a5f68'
const SURROUND = '#1a1b1e'
const METAL = '#8a8f98'
/** Shiny trim: driver rings, corners, handles, badge. */
const TRIM = '#c4c9d1'
/** Cable sockets on the back panel. */
const SOCKET = '#2b3a55'
const CABLE = '#111214'

/** A material; muted speakers are see-through. */
function paint(color: string, f: Finish, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    transparent: f.muted,
    opacity: f.muted ? 0.3 : 1,
  })
}

/** A round bar from a to b (stand legs, poles, rigging). */
function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const length = a.distanceTo(b)
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material)
  bar.position.copy(a).add(b).multiplyScalar(0.5)
  bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return bar
}

/**
 * The front of a speaker, facing +z: a round woofer cone in the lower part
 * and a square horn (tweeter) above it, on a baffle w wide and h tall.
 */
function drivers(w: number, h: number, f: Finish): THREE.Group {
  const g = new THREE.Group()
  const r = Math.min(w * 0.4, h * 0.28)
  // Woofer: a shallow open cone, a rubber surround ring and a dust cap.
  const woofer = new THREE.Group()
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.92, r * 0.25, r * 0.35, 32, 1, true),
    paint(CONE, f, 0.9),
  )
  cone.rotation.x = Math.PI / 2 // axis along z, wide end at the front
  cone.position.z = -r * 0.17
  cone.material.side = THREE.DoubleSide
  const surround = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, r * 0.07, 10, 36), paint(SURROUND, f, 1))
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    paint(CONE, f, 0.6),
  )
  cap.rotation.x = Math.PI / 2
  cap.position.z = -r * 0.3
  // A shiny metal ring around the woofer, so it stands out from the dark front.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.04, r * 0.05, 8, 40), paint(TRIM, f, 0.3, 0.9))
  ring.position.z = r * 0.02
  woofer.add(cone, surround, cap, ring)
  woofer.position.y = -h * 0.2
  // Horn: a square flare narrowing into the cabinet, with the tweeter at its throat.
  const mouth = Math.min(w * 0.36, h * 0.2)
  const horn = new THREE.Mesh(
    new THREE.CylinderGeometry(mouth, mouth * 0.25, mouth * 0.8, 4, 1, true),
    paint(SURROUND, f, 0.5),
  )
  horn.material.side = THREE.DoubleSide
  horn.rotation.set(Math.PI / 2, Math.PI / 4, 0)
  horn.position.set(0, h * 0.27, -mouth * 0.4)
  const tweeter = new THREE.Mesh(new THREE.CircleGeometry(mouth * 0.22, 16), paint(METAL, f, 0.3, 0.8))
  tweeter.position.set(0, h * 0.27, -mouth * 0.79)
  // A metal rim around the horn's square mouth.
  const rim = new THREE.Mesh(new THREE.TorusGeometry(mouth, mouth * 0.06, 6, 4), paint(TRIM, f, 0.3, 0.9))
  rim.rotation.z = Math.PI / 4
  rim.position.set(0, h * 0.27, 0.002)
  g.add(woofer, horn, tweeter, rim)
  return g
}

/** A thin coloured frame around a w × h front, so the role shows at a glance. */
function frontStrip(w: number, h: number, f: Finish): THREE.Group {
  const g = new THREE.Group()
  const t = Math.min(w, h) * 0.05
  const m = paint(f.strip, f, 0.5)
  const bars: [number, number, number, number][] = [
    [w, t, 0, h / 2 - t / 2],
    [w, t, 0, -h / 2 + t / 2],
    [t, h, -w / 2 + t / 2, 0],
    [t, h, w / 2 - t / 2, 0],
  ]
  for (const [bw, bh, x, y] of bars) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, t * 0.4), m)
    bar.position.set(x, y, 0)
    g.add(bar)
  }
  // A small blank silver badge on the bottom of the frame (no brand).
  const badge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, t * 0.8, t * 0.5), paint(TRIM, f, 0.3, 0.9))
  badge.position.set(0, -h / 2 + t / 2, t * 0.2)
  g.add(badge)
  return g
}

/** Metal corner protectors on the given corners; each is a small cube of side c. */
function corners(points: readonly THREE.Vector3[], c: number, f: Finish): THREE.Group {
  const g = new THREE.Group()
  const m = paint(TRIM, f, 0.4, 0.8)
  for (const p of points) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(c, c, c), m)
    cap.position.copy(p)
    g.add(cap)
  }
  return g
}

/** A carry handle set into a side wall: a dark recess with a metal bar. x is the wall, facing ±x. */
function sideHandle(x: number, y: number, length: number, s: number, f: Finish): THREE.Group {
  const g = new THREE.Group()
  const side = Math.sign(x)
  const recess = new THREE.Mesh(new THREE.BoxGeometry(s * 0.01, s * 0.14, length), paint(GRILLE, f, 1))
  recess.position.set(x + side * s * 0.005, y, 0)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(s * 0.03, s * 0.035, length * 0.85), paint(TRIM, f, 0.4, 0.8))
  bar.position.set(x + side * s * 0.02, y, 0)
  g.add(recess, bar)
  return g
}

/**
 * A metal input plate with two round cable sockets, on a back wall at z
 * (facing -z). Returns the plate and where the cable plugs in.
 */
function backPanel(z: number, y: number, W: number, H: number, s: number, f: Finish) {
  const g = new THREE.Group()
  const plate = new THREE.Mesh(new THREE.BoxGeometry(W * 0.42, H * 0.3, s * 0.02), paint('#6d727a', f, 0.5, 0.6))
  plate.position.set(0, y, z - s * 0.01)
  g.add(plate)
  for (const x of [-W * 0.09, W * 0.09]) {
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.05, s * 0.05, s * 0.04, 16), paint(SOCKET, f, 0.6))
    socket.rotation.x = Math.PI / 2
    socket.position.set(x, y, z - s * 0.03)
    g.add(socket)
  }
  return { group: g, plug: new THREE.Vector3(W * 0.09, y, z - s * 0.06) }
}

/** A speaker cable: a soft tube through the given points. */
function cable(points: readonly THREE.Vector3[], k: number, f: Finish): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3([...points])
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.009 * k, 6), paint(CABLE, f, 0.9))
  tube.userData.cable = true // left out of the selection outline
  return tube
}

/** The 8 corners of a W × H × D box centred on the origin, pulled in so a cube of side c sits on each. */
function boxCorners(W: number, H: number, D: number, c: number): THREE.Vector3[] {
  const e = c * 0.4 // how far the cube sticks out past the walls
  const out: THREE.Vector3[] = []
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    out.push(new THREE.Vector3(x * (W / 2 - c / 2 + e), y * (H / 2 - c / 2 + e), z * (D / 2 - c / 2 + e)))
  }
  return out
}

/**
 * A box speaker W wide, H tall, D deep, centred on the origin, its front
 * facing +z: rounded edges, metal corners, a handle in each side and an input
 * panel on the back. Also returns where the cable plugs in (local).
 */
function cabinet(W: number, H: number, D: number, f: Finish): { group: THREE.Group; plug: THREE.Vector3 } {
  const g = new THREE.Group()
  const s = Math.min(W, H, D)
  g.add(new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 3, s * 0.06), paint(CABINET, f, 0.7)))
  g.add(corners(boxCorners(W, H, D, s * 0.13), s * 0.13, f))
  for (const x of [-W / 2, W / 2]) g.add(sideHandle(x, H * 0.22, D * 0.4, s, f))
  const back = backPanel(-D / 2, -H * 0.15, W, H, s, f)
  g.add(back.group)
  const grille = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.94, H * 0.94), paint(GRILLE, f, 1))
  grille.position.z = D / 2 + 0.002
  const front = drivers(W, H, f)
  front.position.z = D / 2 + 0.004
  const strip = frontStrip(W, H, f)
  strip.position.z = D / 2 + 0.006
  g.add(grille, front, strip)
  return { group: g, plug: back.plug }
}

/**
 * A foldback wedge: low at the front, higher at the back, with the sloped
 * front (cone and horn) facing +z and up, at the performer. Sits on y = 0.
 */
function wedge(W: number, H: number, D: number, f: Finish): { group: THREE.Group; plug: THREE.Vector3 } {
  const outer = new THREE.Group()
  const s = Math.min(W, H, D)
  // Four small rubber feet; the cabinet sits on top of them.
  const footH = s * 0.06
  for (const x of [-W * 0.4, W * 0.4]) for (const z of [-D * 0.4, D * 0.4]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.07, s * 0.08, footH, 12), paint(SURROUND, f, 1))
    foot.position.set(x, footH / 2, z)
    outer.add(foot)
  }
  const g = new THREE.Group()
  g.position.y = footH
  outer.add(g)
  const low = H * 0.2
  const high = H - footH
  // Side profile in (z, y), pulled out sideways into a solid.
  const profile = new THREE.Shape([
    new THREE.Vector2(-D / 2, 0),
    new THREE.Vector2(D / 2, 0),
    new THREE.Vector2(D / 2, low),
    new THREE.Vector2(-D / 2, high),
  ])
  const body = new THREE.ExtrudeGeometry(profile, { depth: W, bevelEnabled: false })
  body.rotateY(-Math.PI / 2) // profile x becomes z; the extrusion runs across x
  body.translate(W / 2, 0, 0)
  g.add(new THREE.Mesh(body, paint(CABINET, f)))
  // The sloped front: where it is, which way it faces, and how long it is.
  const faceLength = Math.hypot(D, high - low)
  const tilt = Math.atan2(D, high - low) // from straight up, towards +z
  const front = new THREE.Group()
  const grille = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.94, faceLength * 0.9), paint(GRILLE, f, 1))
  const face = drivers(W, faceLength, f)
  face.position.z = 0.002
  const strip = frontStrip(W, faceLength, f)
  strip.position.z = 0.004
  front.add(grille, face, strip)
  front.position.set(0, (low + high) / 2, 0)
  front.rotation.x = -tilt // lie flat on the slope, facing +z and up
  front.translateZ(0.002)
  g.add(front)
  // Metal caps on the corners of the wedge's side profile.
  const c = s * 0.13
  const inX = W / 2 - c * 0.1
  const tips: [number, number][] = [
    [D / 2 - c * 0.1, c * 0.4], // front, bottom
    [-D / 2 + c * 0.1, c * 0.4], // back, bottom
    [D / 2 - c * 0.1, low - c * 0.4], // front, top
    [-D / 2 + c * 0.1, high - c * 0.4], // back, top
  ]
  g.add(corners(tips.flatMap(([z, y]) => [new THREE.Vector3(-inX, y, z), new THREE.Vector3(inX, y, z)]), c, f))
  // A carry handle along the top back edge.
  const trim = paint(TRIM, f, 0.4, 0.8)
  const zh = -D / 2 + s * 0.08
  const lift = s * 0.12
  for (const x of [-W * 0.2, W * 0.2]) {
    g.add(rod(new THREE.Vector3(x, high - s * 0.05, zh), new THREE.Vector3(x, high + lift, zh), s * 0.02, trim))
  }
  g.add(rod(new THREE.Vector3(-W * 0.2, high + lift, zh), new THREE.Vector3(W * 0.2, high + lift, zh), s * 0.02, trim))
  // Input panel on the back.
  const back = backPanel(-D / 2, high * 0.45, W, high, s, f)
  g.add(back.group)
  return { group: outer, plug: back.plug.clone().add(new THREE.Vector3(0, footH, 0)) }
}

/** A tripod stand from the floor up to a speaker's bottom at the given point. */
function tripod(top: THREE.Vector3, k: number, f: Finish): THREE.Group {
  const g = new THREE.Group()
  const m = paint('#1c1d20', f, 0.6, 0.4)
  const hubHeight = Math.min(0.7 * k, top.y * 0.45)
  const hub = new THREE.Vector3(top.x, hubHeight, top.z)
  g.add(rod(new THREE.Vector3(top.x, hubHeight * 0.8, top.z), top, 0.025 * k, m))
  // A collar where the legs meet, a clamp knob halfway up the pole and a cup the speaker sits in.
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * k, 0.045 * k, 0.1 * k, 14), m)
  collar.position.copy(hub)
  const clampY = hubHeight * 0.8 + (top.y - hubHeight * 0.8) * 0.45
  const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.038 * k, 0.038 * k, 0.07 * k, 14), m)
  clamp.position.set(top.x, clampY, top.z)
  const trim = paint(TRIM, f, 0.4, 0.8)
  const knobEnd = new THREE.Vector3(top.x + 0.1 * k, clampY, top.z)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025 * k, 12, 8), trim)
  knob.position.copy(knobEnd)
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * k, 0.04 * k, 0.08 * k, 16), m)
  cup.position.set(top.x, top.y - 0.04 * k, top.z)
  g.add(collar, clamp, knob, cup, rod(new THREE.Vector3(top.x, clampY, top.z), knobEnd, 0.008 * k, trim))
  const spread = Math.max(0.35 * k, hubHeight * 0.8)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const foot = new THREE.Vector3(top.x + Math.cos(a) * spread, 0, top.z + Math.sin(a) * spread)
    g.add(rod(hub, foot, 0.018 * k, m))
  }
  return g
}

/** A U-shaped rigging bracket around a W × H × D cabinet (centred on the origin), and its top point. */
function yoke(W: number, H: number, D: number, k: number, f: Finish): { group: THREE.Group; top: number } {
  const g = new THREE.Group()
  const m = paint(METAL, f, 0.4, 0.7)
  const t = 0.03 * k
  const top = H / 2 + 0.15 * k
  const sideH = top + t / 2
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(t, sideH, D * 0.35), m)
    plate.position.set(side * (W / 2 + t / 2), top - sideH / 2 + t / 2, 0)
    g.add(plate)
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(W + t * 2, t, D * 0.35), m)
  bar.position.y = top
  g.add(bar)
  return { group: g, top }
}

/**
 * Sound waves in 3D: each clap is a see-through bubble growing from its
 * speaker in every direction, cut off at the walls, floor and ceiling. Fainter
 * as it gets quieter. Has its own clock, so only the bubbles redraw each frame.
 */
function Waves3D({ stage, waves }: { stage: Stage; waves: WavesProps }) {
  const { room, speakers, listeners, models, emit, speedMps, slowdown, showFlash } = waves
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
    const flashes = showFlash ? flashingAt(tMs, listeners, speakers, models, emit, speedMps) : []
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

    // Speakers drawn like real ones: a black cabinet with a woofer cone and a horn on the
    // front, a thin role-coloured frame (red main, grey delay, purple foldback), on a tripod
    // stand or hung in a bracket. Mains and delays face the audience (the back wall);
    // foldback wedges lie on the stage facing the performers. Drawing only: the maths still
    // treats every speaker as sending sound equally in all directions.
    for (const sp of speakers) {
      const main = sp.role === 'main'
      const foldback = sp.role === 'foldback'
      const finish: Finish = {
        strip: main ? colours.main : foldback ? colours.foldback : colours.delay,
        muted: sp.muted,
      }
      const size = (main ? 0.6 : 0.45) * k
      const at = v(sp)
      const body = new THREE.Group()
      let topY: number // height of the top of the drawing, for the label
      if (foldback) {
        const W = size * 1.4
        const H = size * 0.75
        const D = size * 1.1
        const w = wedge(W, H, D, finish)
        const base = Math.max(0, at.y - H / 2) // centred on its height, never below the floor
        w.group.position.set(at.x, base, at.z)
        body.add(w.group)
        // Its cable drops off the back and trails away behind it.
        const plug = w.plug.clone().add(w.group.position)
        body.add(cable([plug, new THREE.Vector3(plug.x, base + 0.02 * k, plug.z - 0.12 * k),
          new THREE.Vector3(plug.x + 0.2 * k, base + 0.01 * k, plug.z - 0.7 * k)], k, finish))
        topY = base + H
      } else {
        const W = size
        const H = size * 1.5
        const D = size * 0.9
        const box = cabinet(W, H, D, finish)
        box.group.position.copy(at)
        box.group.rotation.y = Math.PI // front (+z) turned to face the audience (towards the back wall)
        body.add(box.group)
        // Where the cable plugs into the back panel, turned the same way as the cabinet.
        const plug = box.plug.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI).add(at)
        const behind = plug.z - at.z // the back's side of the speaker
        if (sp.mount === 'hung') {
          const { group: bracket, top } = yoke(W, H, D, k, finish)
          bracket.position.copy(at)
          body.add(bracket)
          const ceiling = new THREE.Vector3(at.x, room.heightM, at.z)
          const hook = new THREE.Vector3(at.x, at.y + top, at.z)
          if (ceiling.y > hook.y) {
            body.add(rod(hook, ceiling, 0.012 * k, paint(METAL, finish, 0.4, 0.7)))
            // The cable loops up behind the speaker and runs along the rigging to the ceiling.
            body.add(cable([plug, new THREE.Vector3(plug.x, at.y, at.z + behind * 1.4),
              new THREE.Vector3(at.x + 0.05 * k, hook.y, at.z + behind * 0.3),
              new THREE.Vector3(at.x + 0.05 * k, ceiling.y - 0.01, at.z)], k, finish))
          }
          topY = at.y + top
        } else {
          const bottom = new THREE.Vector3(at.x, at.y - H / 2, at.z)
          if (bottom.y > 0.05) {
            body.add(tripod(bottom, k, finish))
            // The cable hangs down behind, runs down the pole and trails across the floor.
            const pole = 0.04 * k
            body.add(cable([plug, new THREE.Vector3(plug.x, bottom.y - 0.05 * k, at.z + behind * 0.6),
              new THREE.Vector3(at.x + pole, bottom.y * 0.5, at.z + Math.sign(behind) * pole),
              new THREE.Vector3(at.x + pole, 0.15 * k, at.z + Math.sign(behind) * pole),
              new THREE.Vector3(at.x + 0.15 * k, 0.01, at.z + behind + Math.sign(behind) * 0.6 * k)], k, finish))
          }
          topY = at.y + H / 2
        }
      }
      // Every part can be clicked to select the speaker.
      body.traverse((part) => {
        if (part instanceof THREE.Mesh) {
          part.userData.selection = { kind: 'speaker', id: sp.id } satisfies Selection
          picks.push(part)
        }
      })
      group.add(body)
      if (isSelected('speaker', sp.id)) {
        // Outline the speaker and its stand or bracket, not the cable trailing away.
        const bounds = new THREE.Box3()
        body.updateMatrixWorld(true)
        body.traverse((part) => {
          if (part instanceof THREE.Mesh && !part.userData.cable) bounds.expandByObject(part)
        })
        const extent = bounds.getSize(new THREE.Vector3()).multiplyScalar(1.1)
        const ring = outline(new THREE.BoxGeometry(extent.x, extent.y, extent.z), colours.accent)
        bounds.getCenter(ring.position)
        group.add(ring)
      }
      const hung = sp.mount === 'hung' && !foldback
      group.add(
        label(
          `${sp.label}${foldback ? ' foldback' : ''}${hung ? ' (hung)' : ''}${sp.muted ? ' (muted)' : ''} · ${sp.z.toFixed(1)} m`,
          new THREE.Vector3(at.x, topY + 0.35 * k, at.z),
        ),
      )
      const linked = linkedMain(sp, speakers)
      if (linked) group.add(line([v(linked), v(sp)], colours.delay, 0.8, 0.3 * k))
    }

    // Seats: an event chair per seat, facing the stage: a seat cushion and a backrest (on the
    // side away from the stage) coloured by the level there (grey with no level), on four
    // thin metal legs. Each part is one shape repeated for every chair, so even a big
    // block draws quickly.
    const chairGeometry = new THREE.BoxGeometry(1, 1, 1)
    const legGeometry = new THREE.CylinderGeometry(1, 1, 1, 8)
    const legMaterial = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.5, metalness: 0.6 })
    for (const b of seatBlocks) {
      const levels = seatLevels.get(b.id) ?? []
      if (levels.length === 0) continue
      const chairW = b.seatSpacingM * 0.8
      const chairL = Math.min(b.rowSpacingM * 0.6, chairW)
      const seatTopM = 0.45
      const cushionM = 0.06
      const backH = 0.42
      const backT = 0.05
      const legR = 0.012
      const legH = seatTopM - cushionM
      const n = levels.length
      const tinted = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 })
      const cushions = new THREE.InstancedMesh(chairGeometry.clone(), tinted(), n)
      const backs = new THREE.InstancedMesh(chairGeometry.clone(), tinted(), n)
      const legs = new THREE.InstancedMesh(legGeometry.clone(), legMaterial.clone(), n * 4)
      const place = new THREE.Matrix4()
      const tint = new THREE.Color()
      levels.forEach(({ seat, levelDb }, i) => {
        tint.set(levelDb === null ? colours.grid : colours.bands[bandIndex(levelDb)])
        // Cushion: the top at seat height.
        place.makeScale(chairW, cushionM, chairL).setPosition(v({ x: seat.x, y: seat.y, z: seatTopM - cushionM / 2 }))
        cushions.setMatrixAt(i, place)
        cushions.setColorAt(i, tint)
        // Backrest: along the back edge (further from the stage, so larger y), above the seat.
        const backY = seat.y + chairL / 2 - backT / 2
        place.makeScale(chairW, backH, backT).setPosition(v({ x: seat.x, y: backY, z: seatTopM + backH / 2 }))
        backs.setMatrixAt(i, place)
        backs.setColorAt(i, tint)
        // Legs: one near each corner, from the floor up to the cushion.
        const inX = chairW / 2 - legR * 3
        const inY = chairL / 2 - legR * 3
        ;[
          [-inX, -inY],
          [inX, -inY],
          [-inX, inY],
          [inX, inY],
        ].forEach(([dx, dy], j) => {
          place.makeScale(legR, legH, legR).setPosition(v({ x: seat.x + dx, y: seat.y + dy, z: legH / 2 }))
          legs.setMatrixAt(i * 4 + j, place)
        })
      })
      for (const part of [cushions, backs, legs]) {
        part.userData.selection = { kind: 'seats', id: b.id } satisfies Selection
        picks.push(part)
        group.add(part)
      }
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
    legGeometry.dispose()
    legMaterial.dispose()

    // People: a simple figure (body and head) with ears at their height; the selected one has
    // a label with the level they hear. Lines to the speakers for the active one.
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
      // Only the selected person has a label (name, exact level and ear height); the People
      // by row panel sums up everyone else.
      if (isSelected('listener', l.id)) {
        group.add(
          label(
            `${l.label} · ${levelText(level)} · ears ${l.z.toFixed(1)} m`,
            v({ ...l, z: l.z + 0.45 * k }),
            'label-3d',
            level === null ? undefined : bandIndex(level),
          ),
        )
      }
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
