// v55 (SPEC v55 rule 46): how near a point of the screen lies to what is drawn of a railing, in pixels. A railing is the edges of
// its parts, laid in bundles with a ball round each, so that of a long one only the bundles by the pointer are looked at.
import { Box3, Matrix4, Ray, Vector3, Vector4, type Camera } from 'three'

/** so many edges to a bundle: about four bars */
const BUNDLE = 48

interface Ball {
  x: number
  y: number
  z: number
  r: number
}

interface Bundle extends Ball {
  /** its first edge and the one after its last */
  from: number
  to: number
}

export interface Edges {
  /** each edge's two ends, six numbers */
  ends: Float32Array
  round: Ball
  bundles: Bundle[]
}

/** A point of the canvas seen by a camera, in pixels from its top left corner. */
export interface Sight {
  camera: Camera
  width: number
  height: number
  x: number
  y: number
}

export interface Near {
  /** how far from the point the edge is drawn */
  pixels: number
  /** where on the edge, in the world */
  point: Vector3
}

function ballRound(ends: Float32Array, from: number, to: number): Ball {
  const least = [Infinity, Infinity, Infinity]
  const most = [-Infinity, -Infinity, -Infinity]
  for (let i = from * 6; i < to * 6; i++) {
    least[i % 3] = Math.min(least[i % 3], ends[i])
    most[i % 3] = Math.max(most[i % 3], ends[i])
  }
  const [x, y, z] = least.map((low, i) => (low + most[i]) / 2)
  return { x, y, z, r: Math.hypot(most[0] - x, most[1] - y, most[2] - z) }
}

export function bundled(ends: Float32Array): Edges {
  const count = ends.length / 6
  const bundles: Bundle[] = []
  for (let from = 0; from < count; from += BUNDLE) {
    const to = Math.min(count, from + BUNDLE)
    bundles.push({ from, to, ...ballRound(ends, from, to) })
  }
  return { ends, round: ballRound(ends, 0, count), bundles }
}

const toView = new Matrix4()
const toScreen = new Matrix4()
const inverse = new Matrix4()
const ray = new Vector3()
const middle = new Vector3()
const a = new Vector4()
const b = new Vector4()
const line = new Ray()
const wide = new Box3()

/** Sets `toView`, and `ray` the way the point is seen, in the camera's own frame: a line through its eye, or on the flat one straight ahead. */
function look(place: Matrix4, { camera, width, height, x, y }: Sight): { flat: boolean; eyeX: number; eyeY: number; pixel: number } {
  toView.multiplyMatrices(camera.matrixWorldInverse, place)
  const flat = (camera as Camera & { isOrthographicCamera?: boolean }).isOrthographicCamera === true
  ray.set((x / width) * 2 - 1, 1 - (y / height) * 2, 0).applyMatrix4(inverse.copy(camera.projectionMatrix).invert())
  const [eyeX, eyeY] = flat ? [ray.x, ray.y] : [0, 0]
  if (flat) ray.set(0, 0, -1)
  else ray.normalize()
  // What one pixel covers: metres, or metres for each metre away.
  return { flat, eyeX, eyeY, pixel: 2 / (camera.projectionMatrix.elements[5] * height) }
}

/** farther than any camera stands from the house */
const FAR = 1e4

/**
 * Whether anything in the box, in the frame that `place` puts in the world, may be drawn within `reach` pixels of the point: what
 * nearEdges finds is never in a box this says no to. For whoever has a box long before the edges.
 */
export function mayBeNear(box: Box3, place: Matrix4, sight: Sight, reach: number): boolean {
  const { flat, eyeX, eyeY, pixel } = look(place, sight)
  const size = box.getSize(middle).length() / 2
  const away = size - box.getCenter(middle).applyMatrix4(toView).z
  if (away <= 0) return false
  // The pointer's line in the box's own frame, all of it: it is asked how near it passes, not what stands before the camera.
  line.set(middle.set(eyeX, eyeY, 0), ray).applyMatrix4(inverse.copy(toView).invert())
  line.origin.addScaledVector(line.direction, -FAR)
  return line.intersectsBox(wide.copy(box).expandByScalar(reach * pixel * (flat ? 1 : away)))
}

/** Moves `end` along to `other` until it lies in front of the camera's near plane; false when both lie behind it. */
function inFront(end: Vector4, other: Vector4): boolean {
  const [behind, before] = [end.z + end.w, other.z + other.w]
  if (behind >= 0) return true
  if (before <= 0) return false
  end.lerp(other, behind / (behind - before))
  return true
}

/**
 * What is drawn within `reach` pixels of the point, the nearest first: of each bundle its nearest edge, as the very nearest may
 * lie under the floor. `place`: from the edges' own frame to the world, a turn and a move only.
 */
export function nearEdges({ ends, round, bundles }: Edges, place: Matrix4, sight: Sight, reach: number): Near[] {
  if (bundles.length === 0) return []
  const { camera, width, height, x, y } = sight
  const { flat, eyeX, eyeY, pixel } = look(place, sight)
  toScreen.multiplyMatrices(camera.projectionMatrix, toView)

  /** Whether anything in the ball may be drawn within reach: how far the line passes it, against its size and the reach there. */
  const mayReach = (ball: Ball) => {
    middle.set(ball.x, ball.y, ball.z).applyMatrix4(toView)
    middle.x -= eyeX
    middle.y -= eyeY
    const away = -middle.z + ball.r
    if (away <= 0) return false
    const off = middle.addScaledVector(ray, -middle.dot(ray)).length()
    return off <= ball.r + reach * pixel * (flat ? 1 : away)
  }
  if (!mayReach(round)) return []

  const found: Near[] = []
  for (const bundle of bundles) {
    if (!mayReach(bundle)) continue
    let best = { pixels: reach, edge: -1, share: 0 }
    for (let i = bundle.from; i < bundle.to; i++) {
      a.set(ends[i * 6], ends[i * 6 + 1], ends[i * 6 + 2], 1).applyMatrix4(toScreen)
      b.set(ends[i * 6 + 3], ends[i * 6 + 4], ends[i * 6 + 5], 1).applyMatrix4(toScreen)
      const whole = [a.w, a.z, b.w, b.z]
      if (!inFront(a, b) || !inFront(b, a)) continue
      const [ax, ay] = [((a.x / a.w + 1) / 2) * width, ((1 - a.y / a.w) / 2) * height]
      const [bx, by] = [((b.x / b.w + 1) / 2) * width, ((1 - b.y / b.w) / 2) * height]
      const [dx, dy] = [bx - ax, by - ay]
      const long = dx * dx + dy * dy
      const t = long === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long))
      const pixels = Math.hypot(ax + dx * t - x, ay + dy * t - y)
      if (pixels > best.pixels || (pixels === best.pixels && best.edge >= 0)) continue
      // Halfway on the screen is not halfway along: the far half is drawn shorter. Then from the part in front to the whole edge.
      const share = (t * a.w) / (t * a.w + (1 - t) * b.w)
      const depth = a.z + (b.z - a.z) * share
      const along = whole[3] !== whole[1] ? (depth - whole[1]) / (whole[3] - whole[1]) : share
      best = { pixels, edge: i, share: along }
    }
    if (best.edge < 0) continue
    const at = best.edge * 6
    const point = new Vector3(ends[at], ends[at + 1], ends[at + 2]).lerp(middle.set(ends[at + 3], ends[at + 4], ends[at + 5]), best.share)
    found.push({ pixels: best.pixels, point: point.applyMatrix4(place) })
  }
  return found.sort((p, q) => p.pixels - q.pixels)
}
