// v51 (SPEC v51 rules 5 and 7): what is hung over three's Sky, which knows clear days only: at night a deep blue with
// stars and a full moon, added as the sky goes dark; under cloud a grey sky in its place. Plain meshes and materials, so
// both renderers draw the same.
import {
  BackSide,
  BufferGeometry,
  CircleGeometry,
  Color,
  DataTexture,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  RepeatWrapping,
  RGBAFormat,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three'
import { ADDED, MARK_ONLY, NO_MARK } from '../atmosphere/glow'
import { TO_MOON } from './nightLight'

/** as they are built; SunSky.tsx sizes them to the camera's far plane, past everything the scene holds */
export const RADIUS = 230
const HORIZON = new Color('#243a63')
const ZENITH = new Color('#070c1c')
const CLOUD_NIGHT = new Color('#30363d')
// Brighter than the white walls under it, as a real one is.
const CLOUD_DAY = new Color('#d3d7da').multiplyScalar(1.7)
const STARS = 1100
/** the moon's half width in the sky, degrees: twice the real one's and a little more, as the eye remembers it */
const MOON_HALF = 1.1
const MOON_GLOW = 1.1

const noRaycast = () => null

/** The same numbers every time (mulberry32), so the stars and the clouds never change place. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Soft noise over `w` by `h`, 0 to 1, the same at both ends of each row, in `octaves` ever finer layers. */
function softNoise(w: number, h: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(w * h)
  const next = seeded(seed)
  let weight = 0
  for (let octave = 0; octave < octaves; octave += 1) {
    const [cols, rows, share] = [cells << octave, Math.max(2, (cells << octave) >> 1), 0.5 ** octave]
    const grid = Float32Array.from({ length: cols * (rows + 1) }, next)
    weight += share
    for (let y = 0; y < h; y += 1) {
      const v = (y / h) * rows
      const j = Math.floor(v)
      const ty = (v - j) ** 2 * (3 - 2 * (v - j))
      for (let x = 0; x < w; x += 1) {
        const u = (x / w) * cols
        const i = Math.floor(u)
        const tx = (u - i) ** 2 * (3 - 2 * (u - i))
        const at = (a: number, b: number) => grid[b * cols + (a % cols)]
        const upper = at(i, j) * (1 - tx) + at(i + 1, j) * tx
        const lower = at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx
        out[y * w + x] += share * (upper * (1 - ty) + lower * ty)
      }
    }
  }
  return out.map((v) => v / weight)
}

function greyTexture(w: number, h: number, value: (i: number) => number): DataTexture {
  const data = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i += 1) {
    const v = Math.round(255 * Math.min(1, Math.max(0, value(i))))
    data.set([v, v, v, 255], i * 4)
  }
  const texture = new DataTexture(data, w, h, RGBAFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.wrapS = RepeatWrapping
  texture.needsUpdate = true
  return texture
}

/** A sphere whose colour goes with the height above the horizon: `shade` gives it for 0 (and below) to 1 overhead. */
function shadedSphere(shade: (height: number, into: Color) => void): BufferGeometry {
  const geometry = new SphereGeometry(RADIUS, 48, 64)
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const color = new Color()
  for (let i = 0; i < position.count; i += 1) {
    shade(Math.max(0, position.getY(i) / RADIUS), color)
    color.toArray(colors, i * 3)
  }
  return geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
}

/** Every star a small square facing the middle, brighter and bluer or warmer than the next; none before the moon. */
function starField(): BufferGeometry {
  const next = seeded(51)
  const positions: number[] = []
  const colors: number[] = []
  const [at, right, up, color] = [new Vector3(), new Vector3(), new Vector3(), new Color()]
  for (let n = 0; n < STARS; ) {
    const turn = next() * Math.PI * 2
    const y = 0.03 + 0.97 * next()
    const level = Math.sqrt(1 - y * y)
    at.set(Math.cos(turn) * level, y, Math.sin(turn) * level)
    const [size, tint, bright] = [next(), next(), next()]
    if (at.angleTo(TO_MOON) < (3 * MOON_HALF * Math.PI) / 180) continue
    n += 1
    right.set(-at.z, 0, at.x).normalize()
    up.crossVectors(right, at)
    const half = RADIUS * (0.0004 + 0.0007 * size ** 4)
    // Many faint ones, few bright, and fainter near the horizon.
    const light = (0.12 + 1.6 * bright ** 6) * Math.min(1, y / 0.35)
    color.set(tint < 0.7 ? '#e6edff' : '#ffeeda').multiplyScalar(light)
    const corner = (a: number, b: number) => {
      const p = at.clone().multiplyScalar(RADIUS - 2).addScaledVector(right, a * half).addScaledVector(up, b * half)
      positions.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
    }
    for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) corner(a, b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

/** half the sun's width as three's sky draws it (sunAngularDiameterCos) */
const SUN_HALF = Math.acos(0.9999566769464484)
/** which way a flat disc faces before it is turned */
const FACING = new Vector3(0, 0, 1)

/** v51 (SPEC v51 rule 9): marks the sun's disc in three's sky to glow while it is low, and draws nothing itself. */
export function createSunMark(): { mesh: Mesh<CircleGeometry, MeshBasicMaterial>; set: (toSun: Vector3, share: number) => void; dispose: () => void } {
  const material = new MeshBasicMaterial({ ...MARK_ONLY, depthWrite: false, fog: false })
  const mesh = new Mesh(new CircleGeometry(RADIUS * Math.tan(SUN_HALF), 32), material)
  mesh.renderOrder = 1
  mesh.frustumCulled = false
  mesh.raycast = noRaycast
  return {
    mesh,
    set: (toSun, share) => {
      mesh.visible = share > 0
      material.opacity = share
      // Facing the middle of the domes, where the camera is.
      mesh.position.copy(toSun).multiplyScalar(RADIUS - 3)
      mesh.quaternion.setFromUnitVectors(FACING, toSun.clone().negate())
    },
    dispose: () => {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

export interface DomeState {
  /** 0 by day to 1 at night */
  night: number
  overcast: boolean
  /** how much of an overcast day is left, 0 to 1 */
  cloudDay: number
}

export interface Domes {
  object: Group
  /** Whether the grey sky stands in for three's now. */
  set: (state: DomeState) => boolean
  dispose: () => void
}

/** The moon's seas and the clouds, worked out once a page: New makes its domes again after every look at the Plan. */
let seas: Float32Array | null = null
let cloud: Float32Array | null = null

/** The night and the clouds, round the point the group stands at; `scale` for a smaller scene than the page's. */
export function createDomes(scale = 1): Domes {
  // Added to what is behind it, yet drawn with the solid things: glass that shows what is solid behind it shows this too.
  const added = { ...ADDED, ...NO_MARK, depthWrite: false, fog: false } as const
  const blue = new Mesh(shadedSphere((h, into) => into.copy(HORIZON).lerp(ZENITH, Math.sqrt(h))), new MeshBasicMaterial({ ...added, vertexColors: true, side: BackSide }))
  const stars = new Mesh(starField(), new MeshBasicMaterial({ ...added, vertexColors: true, side: BackSide }))
  // The moon: a disc with a few soft darker seas.
  seas ??= softNoise(96, 96, 3, 3, 7)
  const moonMap = greyTexture(96, 96, (i) => 1 - 0.55 * Math.min(1, Math.max(0, (seas![i] - 0.47) * 5)))
  const moon = new Mesh(new CircleGeometry(RADIUS * Math.tan((MOON_HALF * Math.PI) / 180), 48), new MeshBasicMaterial({ ...added, ...ADDED, map: moonMap }))
  moon.position.copy(TO_MOON).multiplyScalar(RADIUS - 3)
  moon.lookAt(0, 0, 0)
  // Cloud: brighter overhead than at the horizon, as an overcast sky is, with hardly a shape in it.
  cloud ??= softNoise(512, 256, 6, 5, 3)
  const cloudMap = greyTexture(512, 256, (i) => 0.86 + 0.28 * (cloud![i] - 0.5))
  const grey = new Mesh(
    shadedSphere((h, into) => into.setScalar(0.82 + 0.28 * h)),
    new MeshBasicMaterial({ vertexColors: true, map: cloudMap, side: BackSide, depthWrite: false, fog: false }),
  )

  const meshes = [grey, blue, stars, moon]
  const object = new Group()
  object.scale.setScalar(scale)
  meshes.forEach((mesh, i) => {
    // Over three's own sky, whatever order the solid things come in.
    mesh.renderOrder = i + 1
    mesh.frustumCulled = false
    mesh.raycast = noRaycast
    object.add(mesh)
  })
  return {
    object,
    set: ({ night, overcast, cloudDay }) => {
      grey.visible = overcast
      grey.material.color.copy(CLOUD_NIGHT).lerp(CLOUD_DAY, cloudDay)
      const clear = !overcast && night > 0
      for (const mesh of [blue, stars, moon]) mesh.visible = clear
      blue.material.color.setScalar(night)
      // The stars come out last.
      stars.material.color.setScalar(night ** 3)
      moon.material.color.setRGB(1, 0.97, 0.9).multiplyScalar(MOON_GLOW * night)
      moon.material.opacity = night
      return overcast
    },
    dispose: () => {
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        ;(mesh.material as Material).dispose()
      }
      moonMap.dispose()
      cloudMap.dispose()
    },
  }
}
