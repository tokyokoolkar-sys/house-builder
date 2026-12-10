// A stair fitted between walls (SPEC v11 Q11). Pure.
// A side that comes within reach of a wall face running the same way as the climb snaps onto that face.
// Then, across the stair: a face 0.6–2.0 m away (v12; 0.9–1.2 m before) makes the stair exactly that wide, centred
// in the gap; nearer than 0.6 m nothing is fitted and the stair keeps its width; further than 2.0 m it keeps its
// width against the first wall.
import { STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import { stairDirection } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { straightFaces } from '../../core/wallFaces'

const EPSILON = 1e-6
const tidy = (v: number) => Math.round(v * 1e6) / 1e6 + 0

interface Face {
  /** across the stair, from its foot's middle, positive to its right */
  side: number
  /** +1 when the face looks to the stair's right (its wall lies to the left), -1 the other way */
  looks: 1 | -1
}

/** The wall faces parallel to the climb that run alongside the stair's length, measured across the stair. */
function facesAlongside(doc: HouseDoc, stair: Pick<Stair, 'levelId' | 'at' | 'dir'>, length: number): Face[] {
  const along = stairDirection(stair.dir)
  const right = { x: -along.z, z: along.x }
  const across = (p: Vec2) => (p.x - stair.at.x) * right.x + (p.z - stair.at.z) * right.z
  const forward = (p: Vec2) => (p.x - stair.at.x) * along.x + (p.z - stair.at.z) * along.z
  const faces: Face[] = []
  for (const wall of wallsOnLevel(doc, stair.levelId)) {
    const pair = straightFaces(wall)
    if (!pair) continue
    const centre = across(wall.a)
    for (const [a, b] of pair) {
      // Parallel to the climb: both ends the same distance across.
      if (Math.abs(across(a) - across(b)) > EPSILON) continue
      const from = Math.min(forward(a), forward(b))
      const to = Math.max(forward(a), forward(b))
      if (Math.min(to, length) - Math.max(from, 0) <= EPSILON) continue
      const side = across(a)
      faces.push({ side, looks: side > centre ? 1 : -1 })
    }
  }
  return faces
}

/**
 * Where the stair stands once fitted: its new foot and width, or null when no face is within `radius` metres of
 * either side, or the gap is narrower than any stair (the stair stays as it is).
 * `length` is the stair's run (stairLength of its level height).
 */
export function fitStair(
  doc: HouseDoc,
  stair: Pick<Stair, 'levelId' | 'at' | 'dir' | 'width'>,
  length: number,
  radius: number,
): Pick<Stair, 'at' | 'width'> | null {
  const faces = facesAlongside(doc, stair, length)
  const half = stair.width / 2
  // A right side meets a face looking left (its wall further right); a left side, one looking right.
  const catches = faces
    .map((face) => ({ face, gap: face.looks === -1 ? Math.abs(face.side - half) : Math.abs(face.side + half) }))
    .filter(({ gap }) => gap <= radius)
    .sort((p, q) => p.gap - q.gap)
  if (catches.length === 0) return null
  const first = catches[0].face
  // Into the stair from the first face: toward its left when the face is on the right, and back.
  const inward = first.looks === -1 ? -1 : 1
  const opposite = faces
    .filter((face) => face.looks === -first.looks && (face.side - first.side) * inward > EPSILON)
    .map((face) => Math.abs(face.side - first.side))
    .sort((p, q) => p - q)[0]
  let width = stair.width
  // v12: no refusal; a gap no stair fits leaves it as it was.
  if (opposite !== undefined && opposite < STAIR_WIDTH_MIN - EPSILON) return null
  if (opposite !== undefined && opposite <= STAIR_WIDTH_MAX + EPSILON) width = tidy(opposite)
  const middle = first.side + (inward * width) / 2
  const along = stairDirection(stair.dir)
  const right = { x: -along.z, z: along.x }
  return { width, at: { x: tidy(stair.at.x + right.x * middle), z: tidy(stair.at.z + right.z * middle) } }
}
