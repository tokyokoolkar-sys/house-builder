// The New look's sun and fill as numbers (SPEC v21 21c, C4, C5, C6): pure, so the tests can pin them.
import { Box3, Color, InstancedMesh, Matrix4, Vector3, type DirectionalLight, type Mesh, type Object3D, type Texture } from 'three'

const RAD = Math.PI / 180
/** 0 up to `edge0`, 1 from `edge1`, eased between */
export const smooth = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * The sun's strength at 40 degrees up, where Classic's fixed sun stands. v50: 4.2, not Classic's 2.5: beside the sky's
 * light 2.5 left a white wall in full sun lit mostly by the sky, and blue (DECISIONS "v50 phase 1 as built").
 */
export const SUN_STRENGTH = 4.2
const STRENGTH_AT = 40
/** the sun fades out between these elevations (degrees): just above the horizon to just below it */
const FADE_TOP = 2
const FADE_BOTTOM = -4
/** v51: at this height and under it the sun gives no light at all */
export const SUN_GONE = FADE_BOTTOM

/** 1 with the sun up, 0 once it is set, eased between 2 and -4 degrees. */
export const sunFade = (elevation: number): number => smooth(FADE_BOTTOM, FADE_TOP, elevation)

/** The sun's strength: SUN_STRENGTH at 40 degrees, lower toward the horizon (more air), a little more overhead. */
export function sunIntensity(elevation: number): number {
  const height = Math.max(0, Math.sin(elevation * RAD)) / Math.sin(STRENGTH_AT * RAD)
  return SUN_STRENGTH * Math.min(1.2, Math.sqrt(height)) * sunFade(elevation)
}

const LOW_SUN = new Color('#ff9548')
/** Classic's sun colour, at Classic's elevation */
const MID_SUN = new Color('#ffd4a0')
const HIGH_SUN = new Color('#fff1de')

/** Warmer toward the horizon: orange low, Classic's warm white at 40 degrees, near white overhead. */
export function sunColor(elevation: number, into = new Color()): Color {
  if (elevation <= STRENGTH_AT) return into.copy(LOW_SUN).lerp(MID_SUN, smooth(0, STRENGTH_AT, elevation))
  return into.copy(MID_SUN).lerp(HIGH_SUN, smooth(STRENGTH_AT, 90, elevation))
}

/** v50: the fill by day: outdoors half of Classic's, as the sky lights the shade too; in a room (Walk) all of it. */
export const FILL_DAY = 0.7
export const FILL_DAY_ROOM = 1.35
/** the fill at night, indoors and out: dark, never black (SPEC C4) */
export const FILL_NIGHT = 0.405

/** The fill's strength: the day's once the sun is a few degrees up, FILL_NIGHT after dusk. `room` (0..1): how much of a room's light it is. */
export function fillStrength(elevation: number, room: number): number {
  const day = FILL_DAY + (FILL_DAY_ROOM - FILL_DAY) * room
  return FILL_NIGHT + (day - FILL_NIGHT) * smooth(-8, 6, elevation)
}

/** up to this height of the sun (degrees) the sky's light is taken as three's Sky gives it */
const SKY_WHOLE_TO = 18.5

/** the sky's light in a room in Walk: what the eye takes out of its blue; about as bright as the sky untinted */
export const ROOM_SKY = new Color(1.18, 1, 0.72)
/** the same, seen from outside with the sun at 78 degrees, where it only grazes a wall; less of it the lower the sun */
const HIGH_SKY = [1.1, 1, 0.88] as const
const HIGH_AT = 78

/**
 * v50: what of three's Sky lights the house, by channel. Its light grows as the sun climbs (on a wall in the shade 6
 * times from 14 to 78 degrees, measured) while the sun here hardly does, so by day it outshone the sun and turned white
 * walls blue. Outdoors takes a share that keeps the sky's light on a shaded wall about the same all day. In Walk rooms
 * are lit by little else, so there the sky keeps its strength and loses its blue, as the eye adapts (ROOM_SKY).
 */
export function skyLight(elevation: number, into = new Color()): Color {
  if (elevation <= SKY_WHOLE_TO) return into.setScalar(1)
  const high = Math.min(1, (elevation - SKY_WHOLE_TO) / (HIGH_AT - SKY_WHOLE_TO))
  const [r, g, b] = HIGH_SKY.map((c) => (1 + (c - 1) * high) * (SKY_WHOLE_TO / elevation))
  return into.setRGB(r, g, b)
}

/** v50: what an environment map's sky was multiplied by; v54: and what a room takes in its place, the same but in Walk. */
export interface MapSky {
  light: Color
  rooms: Color
  walking: boolean
}

/** Kept on the map itself: Bounced light and traced glass read the map, and must know this one's, not the next one's. */
export const noteSky = (map: Texture, sky: MapSky): void => void (map.userData.sky = sky)
export const skyOf = (map: Texture | null): MapSky | undefined => map?.userData.sky as MapSky | undefined

export interface Bounds {
  min: Vector3
  max: Vector3
}

export interface ShadowFit {
  /** where the light stands and what it looks at */
  position: Vector3
  target: Vector3
  left: number
  right: number
  top: number
  bottom: number
  near: number
  far: number
}

/** how soft the sun's shadows are, and how far a surface is held clear of its own */
export const SHADOW_EDGE = { radius: 5, bias: -0.0004, normalBias: 0.03 } as const

/** the house's bounds grow by this on every side, and are at least SHADOW_MIN across */
export const SHADOW_MARGIN = 1
export const SHADOW_MIN = 6
/** how low the sun is taken to be for the shadow's length, and the longest shadow drawn (metres) */
const LOW_SUN_SIN = Math.sin(3 * RAD)
const LONGEST_SHADOW = 150

const UP = new Vector3(0, 1, 0)

/**
 * The shadow camera for these bounds, the sun along `toSun` (a unit vector toward it): the light looks at the bounds'
 * centre from outside them, and the box holds every corner in its view space, at least SHADOW_MIN across. The far plane
 * reaches past the bounds to where a ray from their top meets the ground under them, so the shadow the house casts is
 * not cut off on the lawn. The light's camera turns with three's lookAt (up +y), as DirectionalLightShadow's does.
 */
export function fitShadow(bounds: Bounds, toSun: Vector3): ShadowFit {
  const min = bounds.min.clone().subScalar(SHADOW_MARGIN)
  const max = bounds.max.clone().addScalar(SHADOW_MARGIN)
  for (const axis of ['x', 'y', 'z'] as const) {
    const short = SHADOW_MIN - (max[axis] - min[axis])
    if (short > 0) {
      min[axis] -= short / 2
      max[axis] += short / 2
    }
  }
  const target = min.clone().add(max).multiplyScalar(0.5)
  const reach = max.distanceTo(min) / 2
  const position = target.clone().addScaledVector(toSun, reach + 1)
  const view = new Matrix4().lookAt(position, target, UP).setPosition(position).invert()
  const ground = Math.min(bounds.min.y, 0)
  const rise = Math.max(LOW_SUN_SIN, toSun.y)
  let left = Infinity
  let right = -Infinity
  let bottom = Infinity
  let top = -Infinity
  let near = Infinity
  let far = -Infinity
  const corner = new Vector3()
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
    const down = Math.min(LONGEST_SHADOW, Math.max(0, corner.y - ground) / rise)
    corner.applyMatrix4(view)
    left = Math.min(left, corner.x)
    right = Math.max(right, corner.x)
    bottom = Math.min(bottom, corner.y)
    top = Math.max(top, corner.y)
    near = Math.min(near, -corner.z)
    far = Math.max(far, -corner.z + down)
  }
  // Seen along the sun the box can still come out narrow (a thin wall edge on); keep it SHADOW_MIN across there too.
  const widen = (low: number, high: number): [number, number] => {
    const short = SHADOW_MIN - (high - low)
    return short > 0 ? [low - short / 2, high + short / 2] : [low, high]
  }
  ;[left, right] = widen(left, right)
  ;[bottom, top] = widen(bottom, top)
  return { position, target, left, right, top, bottom, near: Math.max(0.1, near), far }
}

/** Stands `light` where `fit` says and has its shadow cover that much. The target is in no scene, so its matrix is brought up to date here. */
export function aimShadow(light: DirectionalLight, fit: ShadowFit): void {
  light.position.copy(fit.position)
  light.updateMatrixWorld()
  light.target.position.copy(fit.target)
  light.target.updateMatrixWorld()
  const { camera } = light.shadow
  Object.assign(camera, { left: fit.left, right: fit.right, top: fit.top, bottom: fit.bottom, near: fit.near, far: fit.far })
  camera.updateProjectionMatrix()
}

/** Environment light is not blocked by walls (SPEC C5): held low, and lower in a room (Walk). */
export const ENV_INTENSITY = 0.6
export const ENV_INTENSITY_ROOM = 0.3

/** A mesh's box in its own space: an instanced mesh's covers its instances, a plain one's its geometry. */
function meshBox(mesh: Mesh): Box3 | null {
  if (mesh instanceof InstancedMesh) {
    mesh.computeBoundingBox()
    return mesh.boundingBox
  }
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  return mesh.geometry.boundingBox
}

/** The visible meshes' world bounds under `root`, leaving out what is marked scenery (the ground, the pegs) and any mesh `leftOut` names. */
export function houseBounds(root: Object3D, leftOut?: (mesh: Mesh) => boolean): Box3 {
  root.updateWorldMatrix(true, true)
  const box = new Box3()
  const piece = new Box3()
  const visit = (object: Object3D) => {
    if (!object.visible || object.userData.scenery) return
    const mesh = object as Mesh
    if (mesh.isMesh && !leftOut?.(mesh)) {
      const local = meshBox(mesh)
      if (local && !local.isEmpty()) box.union(piece.copy(local).applyMatrix4(mesh.matrixWorld))
    }
    object.children.forEach(visit)
  }
  visit(root)
  return box
}

