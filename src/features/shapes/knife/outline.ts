// The knife's outline rules (SPEC v10 Q15, v50 rule 6) and the prism a pushed outline makes (Q16). Points are (along, up)
// on one face, as face.ts measures them. Pure.
import { SHAPE_SIZE_MIN } from '../../../core/constants'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { isSimplePolygon, segmentsIntersect } from '../../../core/geometry'
import { levelBase } from '../../../core/levels'
import type { FreeShape, HouseDoc, Id, Vec2, WallFinish } from '../../../core/types'
import { followWall } from '../attach'
import { faceScale } from '../bend'
import { rectangleTo, rolled, type Sheet } from '../cone'
import { FLAT_PITCH, placeAbout, yawAlong } from '../flat'
import type { Pushed } from '../push'
import { wrapAngle } from '../rings'
import { newShape } from '../shapeRules'
import { faceWorld, onFace, onWall, type Face, type FlatFaceRef, type WallFaceRef } from './face'
import { outlineWithin, segmentWithin } from './inside'

/** closer than this, two points of the grid are the same point */
const SAME = 1e-9

export const samePoint = (p: Vec2, q: Vec2): boolean => Math.abs(p.x - q.x) < SAME && Math.abs(p.z - q.z) < SAME

/**
 * Whether `p` may be the next point of an open outline: on the face, not a point it already has, and its edge from
 * the last point staying on the face and meeting no other edge.
 */
export function canAdd(face: Face, points: readonly Vec2[], p: Vec2): boolean {
  if (!onFace(face, p) || points.some((q) => samePoint(q, p))) return false
  const last = points.at(-1)
  if (!last) return true
  if (!segmentWithin(face.rim, last, p)) return false
  // An edge that does not end at the last point must not meet the new edge at all.
  for (let i = 0; i + 2 < points.length; i++) if (segmentsIntersect(points[i], points[i + 1], last, p)) return false
  // The edge that does end there overlaps it only when the outline turns straight back.
  const before = points.at(-2)
  if (!before) return true
  const cross = (last.x - before.x) * (p.z - before.z) - (last.z - before.z) * (p.x - before.x)
  const back = (before.x - last.x) * (p.x - last.x) + (before.z - last.z) * (p.z - last.z)
  return !(Math.abs(cross) < SAME && back > 0)
}

/** Whether the outline may close: 3 points or more, some area, no edge crossing another, all of it on the face. */
export const canClose = (points: readonly Vec2[], face?: Face): boolean => isSimplePolygon(points) && (!face || outlineWithin(face.rim, points))

/** How the knife draws (SPEC v50 rule 6): point by point, or a rectangle or a circle in two clicks. */
export type DrawMode = 'points' | 'rectangle' | 'circle'

/** a drawn circle's points: enough that a 2 m hatch overhead still looks round (32 showed its corners) */
export const CIRCLE_POINTS = 64

/** The rectangle between two opposite corners, along the face; null when it has no width. */
function rectangleBetween(p: Vec2, q: Vec2): Vec2[] | null {
  if (Math.abs(p.x - q.x) < SHAPE_SIZE_MIN || Math.abs(p.z - q.z) < SHAPE_SIZE_MIN) return null
  return [p, { x: q.x, z: p.z }, q, { x: p.x, z: q.z }]
}

const tidy = (metres: number) => Math.round(metres * 1e9) / 1e9 + 0

/** A circle's outline about a centre. */
export const circleOutline = (centre: Vec2, radius: number): Vec2[] =>
  Array.from({ length: CIRCLE_POINTS }, (_, i) => {
    const angle = (i / CIRCLE_POINTS) * Math.PI * 2
    return { x: tidy(centre.x + radius * Math.cos(angle)), z: tidy(centre.z + radius * Math.sin(angle)) }
  })

/** The outline the second click of a rectangle (its far corner) or a circle (its rim, `step` apart) makes; null when too small. */
export function drawnFrom(mode: Exclude<DrawMode, 'points'>, first: Vec2, second: Vec2, step: number, face?: Face): Vec2[] | null {
  // On a cone it stands square to the line up to the tip through its own middle.
  if (mode === 'rectangle' && face?.cone) return rectangleTo(face.cone.sheet.tip, first, second, step)?.map(({ x, z }) => ({ x: tidy(x), z: tidy(z) })) ?? null
  if (mode === 'rectangle') return rectangleBetween(first, second)
  const radius = Math.round(Math.hypot(second.x - first.x, second.z - first.z) / step) * step
  return radius < SHAPE_SIZE_MIN ? null : circleOutline(first, radius)
}

/** What an outline is, told from its points: a rectangle square to its own frame, a circle, or any other. */
export function outlineForm(outline: readonly Vec2[]): 'rectangle' | 'circle' | null {
  const { x, z } = outlineCentre(outline)
  const [w, h] = [Math.abs(outline[0].x - x), Math.abs(outline[0].z - z)]
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-6
  if (outline.length === 4) {
    const square = outline.every((p, i) => {
      const q = outline[(i + 1) % 4]
      return close(Math.abs(p.x - x), w) && close(Math.abs(p.z - z), h) && close(p.x, q.x) !== close(p.z, q.z)
    })
    return square ? 'rectangle' : null
  }
  const radius = Math.hypot(w, h)
  return outline.length === CIRCLE_POINTS && outline.every((p) => close(Math.hypot(p.x - x, p.z - z), radius)) ? 'circle' : null
}

/** The middle of the outline's extent: where the prism is attached, and where the push arrow stands. */
export function outlineCentre(points: readonly Vec2[]): Vec2 {
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
}

/** An outline's width and height, metres. */
export function outlineSize(points: readonly Vec2[]): { x: number; z: number } {
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { x: tidy(Math.max(...xs) - Math.min(...xs)), z: tidy(Math.max(...zs) - Math.min(...zs)) }
}

/**
 * The prism a closed outline on `face` makes when pushed (SPEC v10 Q16): `size` x and y the outline's extent and z the
 * depth, its outline stored about its centre in the prism's own frame. It takes the finish of what it is on, and keeps
 * it as a cut too, for the day it is pushed out into a solid.
 */
export function knifePrism(doc: HouseDoc, face: Face, points: readonly Vec2[], push: Pushed, id: Id): FreeShape {
  const { ref } = face
  const size = outlineSize(points)
  const prism = { ...newShape(id, face.levelId, 'prism', push.mode, { x: 0, z: 0 }), size: { x: size.x, y: size.z, z: push.depth } }
  return onWall(ref) ? wallPrism(doc, ref, points, prism) : topPrism(doc, face, ref, points, prism, push.through)
}

/**
 * On a wall: attached at the outline's centre and lifted to its lowest point. The prism's own x runs a → b on a wall's
 * right face and b → a on its left (that face looks the other way).
 */
function wallPrism(doc: HouseDoc, ref: WallFaceRef, points: readonly Vec2[], prism: FreeShape): FreeShape {
  const centre = outlineCentre(points)
  const sense = ref.side === 'right' ? 1 : -1
  return followWall(doc, {
    ...prism,
    lift: tidy(Math.min(...points.map((p) => p.z))),
    finish: structuredClone(doc.walls[ref.wallId].finish[ref.side]),
    outline: points.map((p) => ({ x: tidy(sense * (p.x - centre.x)), z: tidy(p.z - centre.z) })),
    // Along the wall's line, which is not as long as a curved wall's face (v50).
    attach: { wallId: ref.wallId, offset: tidy(centre.x / faceScale(doc.walls[ref.wallId], ref.side)), side: ref.side },
  })
}

/** v50: on a top: lying on it, belonging to the floor or roof it is of (rules 7, 11); on a room's floor, to nothing. */
function topPrism(doc: HouseDoc, face: Face, ref: FlatFaceRef, points: readonly Vec2[], prism: FreeShape, through: Pushed['through']): FreeShape {
  if (face.cone) return conePrism(doc, face, face.cone.sheet, ref, points, prism, through)
  const centre = outlineCentre(points)
  const { origin, along, up } = face
  // As on a wall, it stands at the middle of its lowest line.
  const lowest = Math.min(...points.map((p) => p.z))
  return {
    ...prism,
    at: { x: tidy(origin.x + along.x * centre.x + up.x * lowest), z: tidy(origin.z + along.z * centre.x + up.z * lowest) },
    lift: tidy(origin.y + up.y * lowest - levelBase(doc, face.levelId)),
    rotation: { yaw: yawAlong(along), pitch: FLAT_PITCH + Math.asin(up.y), roll: 0 },
    finish: finishOn(doc, ref),
    outline: points.map((p) => ({ x: tidy(p.x - centre.x), z: tidy(p.z - centre.z) })),
    ...(ref.on === 'room' ? {} : { host: { kind: ref.on, id: ref.id }, ...(through ? { through } : {}) }),
  }
}

/** On a cone roof: its outline square to the line from its middle up to the tip, where the sheet it is wrapped by touches (shapes/cone). */
function conePrism(doc: HouseDoc, face: Face, { tip, cos }: Sheet, ref: FlatFaceRef, points: readonly Vec2[], prism: FreeShape, through: Pushed['through']): FreeShape {
  const rough = outlineCentre(points)
  const off = Math.hypot(tip.x - rough.x, tip.z - rough.z)
  const way = { x: (tip.x - rough.x) / off, z: (tip.z - rough.z) / off }
  // About the tip: across the way up to it, and along that.
  const own = points.map((p) => ({ x: (p.x - tip.x) * way.z - (p.z - tip.z) * way.x, z: (p.x - tip.x) * way.x + (p.z - tip.z) * way.z }))
  const centre = outlineCentre(own)
  const middle = { x: tip.x + way.z * centre.x + way.x * centre.z, z: tip.z - way.x * centre.x + way.z * centre.z }
  const extent = outlineSize(own)
  const size = { ...prism.size, x: extent.x, y: extent.z }
  const { turn } = rolled(face.cone!.sheet, middle)
  const [x, y, z] = faceWorld(face, middle)
  const eave = Math.atan2(-face.along.z, face.along.x)
  // Its middle is a little to the side of the way it was squared to when it is lopsided: it lies turned by that.
  const rotation = { yaw: wrapAngle(eave + turn), pitch: FLAT_PITCH + Math.acos(cos), roll: tidy(Math.atan2(-centre.x, -centre.z)) }
  const { at, lift } = placeAbout({ rotation, size }, { x, y: y - levelBase(doc, face.levelId), z })
  return {
    ...prism,
    size,
    at: { x: tidy(at.x), z: tidy(at.z) },
    lift: tidy(lift),
    rotation,
    finish: finishOn(doc, ref),
    outline: own.map((p) => ({ x: tidy(p.x - centre.x), z: tidy(p.z - centre.z) })),
    host: { kind: 'roof', id: ref.id },
    tip: tidy(Math.hypot(centre.x, centre.z)),
    ...(through ? { through } : {}),
  }
}

/** What a solid pushed up out of a floor or roof is finished in: a platform's sides, else plain plaster. */
function finishOn(doc: HouseDoc, ref: FlatFaceRef): WallFinish {
  const floor = ref.on === 'floor' ? doc.floors[ref.id] : undefined
  return floor && floor.height > 0 ? structuredClone(floor.sideFinish) : DEFAULT_FINISH.wall()
}
