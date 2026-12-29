import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { AUTO_FLOOR_Y, SLAB_THICKNESS } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { levelAbove, wallsOnLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { houseView, useView } from '../../core/view'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { holedFloorGeometry } from './ceilingGeometry'
import { heldAt } from './besideWindows'
import { floorCuts, patchSlabs } from './fit'
import { besideKey, floorsBeside, flushOutline, growing, overWallsBelow } from './flush'
import { heldStairs, useStairDrag, type StairDrag } from '../stairs/stairDrag'
import { segmentToPolygon } from '../stairs/stairRules'
import { freeAtTop } from '../walls/joins'
import { floorWallBodies, floorWallBodiesKey, nearSides, throughWallBodies } from './besideWalls'
import { ownedStairHoles, ownedVoidHoles, restingWalls, slabPieces, slabSolid, type Piece } from './slab'
import type { OwnedHole } from './slabFaces'
import { roundnessOf } from './roundness'
import { blendedOutline, blendKey, followsDrag, type BlendAsked } from './blend'
import { draggedOther, useBlendDrag } from './blendDrag'
import { floorTriangles } from './triangulate'

const NO_BODIES: Vec2[][] = []

export function floorGeometry(nodes: readonly Vec2[], y: number): BufferGeometry {
  const { positions, uvs, indices } = floorTriangles(nodes, y)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  return geometry
}

/** The outline's content, so two arrays with the same coordinates share one key. */
export function floorKey(nodes: readonly Vec2[]): string {
  return nodes.map((node) => `${node.x},${node.z}`).join(';')
}

/** Rebuilt when the outline's coordinates change, not when its array is new; the GPU copy is released when it does. */
export function useFloorGeometry(nodes: readonly Vec2[], y: number): BufferGeometry {
  const key = floorKey(nodes)
  // The first array seen for this content; a new array with the same coordinates keeps it, so the memo below sees no change.
  const [outline, setOutline] = useState(nodes)
  if (floorKey(outline) !== key) setOutline(nodes)
  const geometry = useMemo(() => floorGeometry(outline, y), [outline, y])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

export { drawnFloorTop } from './flush'

/** The walls a flush outline depends on, as a string: the same walls give the same key. v42: the walls under it too (F2). */
const flushKey = (doc: HouseDoc, levelId: Id): string => {
  // v42 (F2b): which ends of the walls below are free depends on every wall at their height, so it is in the key.
  const free = freeAtTop(doc)
  // v56 (SPEC v56 rule 6): and the openings up through it, which a floor on their other side changes too.
  return heldAt(doc, levelId).key + JSON.stringify(
    [wallsOnLevel(doc, levelId), restingWalls(doc, levelId)].map((walls) =>
      walls.map(({ id, a, b, bulge, thickness, offset }) => [id, a.x, a.z, b.x, b.z, bulge, thickness, offset, free.get(id)]),
    ),
  )
}

/** The value made for this key, handed back as the same array until the key changes (derived state, kept in state). */
function useKeyed<T>(key: string, make: () => T): T {
  const [cache, setCache] = useState(() => ({ key, value: make() }))
  if (cache.key === key) return cache.value
  const next = { key, value: make() }
  setCache(next)
  return next.value
}

/**
 * The outline a floor's meshes are built from (SPEC v11 rule 2): its nodes, with each edge that carries on a wall
 * drawn out to the wall's face. The same coordinates and walls give the same array; it is recomputed only when
 * either changes.
 */
export function useFlushedOutline(levelId: Id, nodes: readonly Vec2[], curved = false, height = 0, straight?: readonly [Vec2, Vec2][], id?: Id, live?: BlendAsked): Vec2[] {
  const walls = useHouse((s) => flushKey(s.doc, levelId))
  // v43 (SPEC v43 rule W4): the floors beside it, which what it grows over the walls below leaves alone. Read from the house
  // as shown (a repeat's copies included), as the walker reads drawnOutline.
  const beside = useHouse((s) => besideKey(houseView(s.doc), { id, levelId, height }, nodes))
  // v19: a floor with a curved edge never flushes to its own level's walls (flush `drawnOutline`): its sampled curve is
  // drawn as it is. v42 (F2): either then reaches over the walls below. The walls the key covers are all the result
  // depends on, so the current doc is read when it is made.
  // Raised or not changes what is read (a raised floor never reaches over the walls below), so it is in the key too.
  // v42 (F2b): a curved floor's straight edges (`straight`) take free wall ends' faces; its curves' chords do not.
  const straightKey = curved && straight ? JSON.stringify(straight) : ''
  // v46 (SPEC v46 rules 18-22): rounded last, as drawnOutline is, alone or as its share of the floors it fuses with.
  // The walls it reads (rule 19) are the key's `walls`; the floors of its level, their blend and Roundness, `blended`.
  const blends = !!live?.smoothBlend
  const blended = useView((view) => (blends ? `${roundnessOf(live ?? {})}#${blendKey(view, levelId)}` : ''))
  // Rule 26: another floor of its level dragged this moment that it may fuse with: followed live.
  const dragged = useBlendDrag((s) => {
    const other = blends && id ? draggedOther(s.live, levelId, id) : null
    return other && followsDrag(houseView(useHouse.getState().doc), id!, other) ? other : null
  })
  const drag = dragged ? JSON.stringify([dragged.nodes, dragged.bulges ?? null, dragged.smooth ?? null]) : ''
  return useKeyed(`${floorKey(nodes)}#${curved ? 'curved' : 'straight'}#${height > 0 ? 'raised' : 'flat'}#${straightKey}#${walls}#${beside}#${blended}#${drag}`, () => {
    const doc = useHouse.getState().doc
    const own = curved ? [...nodes] : flushOutline(doc, levelId, nodes)
    const grown = overWallsBelow(doc, levelId, height, own, curved ? (straight ?? []) : undefined, () => floorsBeside(houseView(doc), { id, levelId, height }, nodes))
    if (!live || !blends) return grown
    const view = houseView(doc)
    return blendedOutline(view, live, grown, growing(levelId), dragged)
  })
}

/** The floor as stored, or with the points of a drag or bend in progress (`preview`), so the preview is cut as it will be. */
const live = (doc: HouseDoc, floor: FloorShape, preview?: Pick<FloorShape, 'nodes' | 'bulges'>): FloorShape => {
  const stored = doc.floors[floor.id] ?? floor
  return preview ? { ...stored, nodes: preview.nodes, bulges: preview.bulges } : stored
}

/** v42 (SPEC v42 rule F3): the level's slabs under an upstairs patch (patchSlabs), the same array while they are the same. */
export function usePatchSlabs(floor: FloorShape, preview?: Pick<FloorShape, 'nodes' | 'bulges'>): Vec2[][] {
  const key = useHouse((s) => JSON.stringify(patchSlabs(s.doc, live(s.doc, floor, preview))))
  return useMemo(() => JSON.parse(key) as Vec2[][], [key])
}

/** v42 (SPEC v42 rules F3, F4): what is cut out of a stored floor's meshes (floorCuts), the same array while it is the same. */
export function useFloorCuts(floor: FloorShape, preview?: Pick<FloorShape, 'nodes' | 'bulges'>): Vec2[][] {
  const key = useHouse((s) => JSON.stringify(floorCuts(s.doc, live(s.doc, floor, preview))))
  return useMemo(() => JSON.parse(key) as Vec2[][], [key])
}

/** A flat top with these holes (holedFloorGeometry), or `plain` while there are none; released when it changes. */
export function useHoledTop(outline: readonly Vec2[], holes: readonly Vec2[][], y: number, plain: BufferGeometry): BufferGeometry {
  const key = holes.length ? JSON.stringify([outline, holes, y]) : ''
  const holed = useMemo(() => {
    if (!key) return null
    const [ring, cut, top] = JSON.parse(key) as [Vec2[], Vec2[][], number]
    return holedFloorGeometry(ring, cut, top)
  }, [key])
  useEffect(() => () => holed?.dispose(), [holed])
  return holed ?? plain
}

/** Groups: [0] the top, [1] the edge and underside. With `beside`, null when no side gives way to a wall there. */
export function slabGeometry(pieces: readonly Piece[], top: number, bottom: number): BufferGeometry
export function slabGeometry(pieces: readonly Piece[], top: number, bottom: number, beside: readonly Vec2[][], through: readonly Vec2[][]): BufferGeometry | null
export function slabGeometry(pieces: readonly Piece[], top: number, bottom: number, beside?: readonly Vec2[][], through: readonly Vec2[][] = []): BufferGeometry | null {
  const { positions, uvs, groups, open, sides } = slabSolid(pieces, bottom, top, beside, through)
  if (beside && !open) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  groups.forEach(({ start, count }, materialIndex) => geometry.addGroup(start, count, materialIndex))
  // v56 (SPEC v56 rules 2 and 3): what its upright faces are told apart by (slabFaces.ts).
  geometry.userData.sides = sides
  geometry.computeVertexNormals()
  return geometry
}

/** What of an outline its holes leave, and its text (derived state, as useKeyed's). */
export interface SlabPlan {
  key: string
  pieces: Piece[]
}

/**
 * The outline of a slab less its holes, the same object while what is left is the same. v56: a room beside it that changed at
 * its far side is another hole and the same slab.
 */
export function useSlabPlan(outline: readonly Vec2[], holes: readonly Vec2[][]): SlabPlan {
  const asked = JSON.stringify([outline, holes])
  const key = useMemo(() => {
    const [ring, cut] = JSON.parse(asked) as [Vec2[], Vec2[][]]
    return JSON.stringify(slabPieces(ring, cut))
  }, [asked])
  return useMemo(() => ({ key, pieces: JSON.parse(key) as Piece[] }), [key])
}

/**
 * A slab measured from its level's floor: it hangs SLAB_THICKNESS below and its top stands at `top`,
 * the same hair above the floor as on the ground (AUTO_FLOOR_Y and up). Its underside rests on the wall
 * tops of the level below (v6: levelBase is their top plus the slab). Rebuilt when what is left of its outline changes.
 */
export function useSlabGeometry({ pieces }: SlabPlan, top = AUTO_FLOOR_Y, bottom = -SLAB_THICKNESS): BufferGeometry {
  const geometry = useMemo(() => slabGeometry(pieces, top, bottom), [pieces, top, bottom])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/**
 * v43 (SPEC v43 J3): the same slab with its sides left out above the floor along the faces of these walls (`beside`,
 * floorWallBodies); null while none gives way, when the closed one is drawn.
 */
export function useOpenSlabGeometry(
  { pieces }: SlabPlan,
  beside: readonly Vec2[][],
  top = AUTO_FLOOR_Y,
  bottom = -SLAB_THICKNESS,
  through: readonly Vec2[][] = NO_BODIES,
): BufferGeometry | null {
  const geometry = useMemo(() => {
    if (!beside.length && !through.length) return null
    return slabGeometry(pieces, top, bottom, beside, through)
  }, [pieces, top, bottom, beside, through])
  useEffect(() => () => geometry?.dispose(), [geometry])
  return geometry
}

/** v43 (SPEC v43 J3): floorWallBodies of this level (to `height`), the same array while they are the same; none when left out. */
export function useFloorWallBodies(levelId?: Id, height?: number): Vec2[][] {
  const key = useHouse((s) => (levelId === undefined ? '' : floorWallBodiesKey(s.doc, levelId, height)))
  return useMemo(() => (key ? (JSON.parse(key) as Vec2[][]) : NO_BODIES), [key])
}

const standingNear = nearSides()
const passingNear = nearSides()

/**
 * v43 (SPEC v43 J3): of the walls standing on this level's floor (floorWallBodies) and of those drawn through its slabs
 * (throughWallBodies) the ones a slab with these sides may give way to, each the same array while they are the same; none when the
 * level is left out.
 */
export function useBodiesNear(levelId: Id | undefined, sides: readonly (readonly [Vec2, Vec2])[]): { beside: Vec2[][]; through: Vec2[][] } {
  const beside = useHouse((s) => (levelId === undefined ? NO_BODIES : standingNear(floorWallBodies(s.doc, levelId), sides)))
  const through = useHouse((s) => (levelId === undefined ? NO_BODIES : passingNear(throughWallBodies(s.doc, levelId), sides)))
  return { beside, through }
}

/** a hole this near an outline, in metres, may still meet it: the clipper works in whole millimetres */
const HOLE_REACH = 0.002

/** Whether a hole takes anything out of this outline. */
function touches(outline: readonly Vec2[], hole: readonly Vec2[]): boolean {
  const apart = (axis: 'x' | 'z') => {
    let [least, most, from, to] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const p of outline) [least, most] = [Math.min(least, p[axis]), Math.max(most, p[axis])]
    for (const p of hole) [from, to] = [Math.min(from, p[axis]), Math.max(to, p[axis])]
    return least - to > HOLE_REACH || from - most > HOLE_REACH
  }
  if (!hole.length || apart('x') || apart('z')) return false
  return pointInPolygon(hole[0], outline) || outline.some((p, i) => segmentToPolygon(p, outline[(i + 1) % outline.length], hole) <= HOLE_REACH)
}

/** What is cut out of each level of one house, worked out once for everything drawn on it: its voids do not wait on a held stair. */
let cutOut: { doc: HouseDoc; voids: Map<Id, OwnedHole[]>; stairs: Map<Id, { held: StairDrag | null; holes: OwnedHole[] }> } | null = null

function levelHoles(levelId: Id, withVoids: boolean): OwnedHole[] {
  const { doc } = useHouse.getState()
  if (cutOut?.doc !== doc) cutOut = { doc, voids: new Map(), stairs: new Map() }
  // v55 (SPEC v55 rule 31): the stairs an arrow holds as they are shown, for the level their holes are in; every other stair as it is.
  const { drag } = useStairDrag.getState()
  const shown = heldStairs(drag).filter(({ id }) => doc.stairs[id])
  const held = shown.some((stair) => levelAbove(doc, stair.levelId)?.id === levelId) ? drag : null
  let stairs = cutOut.stairs.get(levelId)
  if (!stairs || stairs.held !== held) {
    stairs = { held, holes: ownedStairHoles(held ? { ...doc, stairs: { ...doc.stairs, ...Object.fromEntries(shown.map((stair) => [stair.id, stair])) } } : doc, levelId) }
    cutOut.stairs.set(levelId, stairs)
  }
  if (!withVoids) return stairs.holes
  let voids = cutOut.voids.get(levelId)
  if (!voids) cutOut.voids.set(levelId, (voids = ownedVoidHoles(doc, levelId)))
  return [...stairs.holes, ...voids]
}

function onHoles(listener: () => void): () => void {
  const stop = [useHouse.subscribe(listener), useStairDrag.subscribe(listener)]
  return () => stop.forEach((each) => each())
}

/**
 * The stair holes in this level's slabs, and with `withVoids` everything cut out of its rooms' slabs; with an outline only those
 * that touch it. The same array while they are the same: the caller is drawn again only when one of them changes. v56: each with
 * what makes it.
 */
export function useLevelHoles(levelId: Id, withVoids: boolean, outline?: readonly Vec2[]): OwnedHole[] {
  const key = useSyncExternalStore(onHoles, () => {
    const holes = levelHoles(levelId, withVoids)
    return JSON.stringify(outline ? holes.filter(({ ring }) => touches(outline, ring)) : holes)
  })
  return useMemo(() => JSON.parse(key) as OwnedHole[], [key])
}

/** Everything cut out of this level's room slabs: stair holes and voids. */
export function useSlabHoles(levelId: Id, outline?: readonly Vec2[]): Vec2[][] {
  const holes = useLevelHoles(levelId, true, outline)
  return useMemo(() => holes.map(({ ring }) => ring), [holes])
}
