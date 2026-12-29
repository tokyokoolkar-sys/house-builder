// v57 (letting go in time): the browser takes the first run of any code slowly, and letting go of a wall runs much of it that opening a
// house does not: the first one of a page took half as long again as the next. So a wall's end is moved a few times beforehand, in a
// small house made up for it that nobody sees. The open house is not read, and nothing is written to it, its history or the disk.
import { BufferAttribute, BufferGeometry } from 'three'
import { AUTO_FLOOR_Y, OPENING_PRESETS, SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { levelRuns, runsNear } from '../finishes/levelRuns'
import { uprightFaceUVs } from '../finishes/uv'
import { prismSurfaces, wallPrisms } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
import { moveJunction } from '../walls/junction'
import { roomsFor } from '../walls/useRooms'
import { floorWallBodies, nearSides, throughWallBodies, wallRests } from './besideWalls'
import { levelSlabOutlines, roomSlabCuts } from './fit'
import { slabGeometry } from './floorGeometry'
import { slabPieces } from './slab'
import { facedGeometry, facesIn, LEDGE, linesNear, sideStretches, wallLines, type SlabSide } from './slabFaces'

/** Its storeys have names of their own: a storey's rooms are kept by its name (roomsFor), and the open house's stay as they are. */
const [BELOW, STOREY] = ['ahead-below', 'ahead']
/** how large its rooms are, two by two */
const ROOM = 4
/** where the end that is moved stands, and where it goes: more often than this helped no more (Node, 30 December 2026) */
const FROM: Vec2 = { x: ROOM, z: 2 * ROOM }
const PLACES: readonly Vec2[] = [{ x: 3.7, z: 8.3 }, { x: 4.1, z: 8.4 }, { x: 4.3, z: 8.5 }]

/** Two storeys of four rooms, a door or a window in every wall. */
function smallHouse(): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [BELOW, STOREY].map((id) => ({ ...doc.levels[0], id }))
  for (const { id: levelId } of doc.levels)
    for (const across of [true, false])
      for (let line = 0; line <= 2; line++)
        for (let room = 0; room < 2; room++) {
          const point = (along: number): Vec2 => (across ? { x: along * ROOM, z: line * ROOM } : { x: line * ROOM, z: along * ROOM })
          const id = `${levelId}-${across}-${line}-${room}`
          doc.walls[id] = { id, levelId, a: point(room), b: point(room + 1), bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } } satisfies Wall
          const preset = OPENING_PRESETS[(line + room) % 2 ? 'door' : 'windowSmall']
          doc.openings[id] = { id, wallId: id, offset: 1, flip: false, frame: { kind: 'painted', color: '#ffffff' }, leaf: { kind: 'painted', color: '#ffffff' }, ...structuredClone(preset) } satisfies Opening
        }
  return doc
}

/** A room's slab, drawn as SlabMesh and useSlabFaces do. */
function drawSlab(house: HouseDoc, levelId: Id, outline: readonly Vec2[], cuts: readonly Vec2[][], near: ReturnType<typeof nearSides>[]) {
  const pieces = slabPieces(outline, cuts)
  const sides = slabGeometry(pieces, AUTO_FLOOR_Y, -SLAB_THICKNESS).userData.sides as SlabSide[]
  const [beside, through] = [near[0](floorWallBodies(house, levelId), sides), near[1](throughWallBodies(house, levelId), sides)]
  const { runs } = runsNear(house, levelId, sides, LEDGE)
  const slab = slabGeometry(pieces, AUTO_FLOOR_Y, -SLAB_THICKNESS, beside, through)
  if (!slab) return
  uprightFaceUVs(slab, 1, { runs })
  const stretches = sideStretches(sides, linesNear(wallLines(house, levelId), outline), [])
  const faces = facesIn(slab, stretches)
  facedGeometry(slab, sides, stretches, faces, faces.map((_, i) => 1 + (i % 2)), 0, runs)
}

/** A storey's walls, drawn as WallBody does. */
function drawWalls(house: HouseDoc, levelId: Id) {
  const walls = Object.values(house.walls).filter((wall) => wall.levelId === levelId)
  const [joins, { own }] = [wallJoins(walls), levelRuns(house, levelId)]
  for (const wall of walls) {
    const openings = Object.values(house.openings).filter(({ wallId }) => wallId === wall.id)
    const surfaces = prismSurfaces(wallPrisms(wall, openings, 2.6, joins.get(wall.id)!), wall)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(surfaces.flatMap(({ positions }) => positions)), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(surfaces.flatMap(({ uvs }) => uvs)), 2))
    geometry.computeVertexNormals()
    uprightFaceUVs(geometry, undefined, { runs: own.get(wall.id)?.runs })
  }
}

/** The moves, in bites of some milliseconds each: one is taken by every `next()`, so the page draws on between them. */
export function* movesAhead(): Generator<void> {
  const before = smallHouse()
  const near = [nearSides(), nearSides()]
  for (const to of PLACES) {
    const moved = moveJunction(before, STOREY, FROM, to)
    if (!('doc' in moved)) return
    const house = moved.doc
    yield
    levelRuns(house, BELOW)
    levelRuns(house, STOREY)
    yield
    wallRests(house)
    yield
    const outlines = levelSlabOutlines(house, STOREY)
    const rooms = roomsFor(house, STOREY).map(({ polygon }, i) => ({ polygon, slab: outlines[i] }))
    for (const [i, outline] of outlines.entries()) {
      drawSlab(house, STOREY, outline, roomSlabCuts(rooms, i), near)
      if (i % 2) yield
    }
    drawWalls(house, STOREY)
    yield
  }
}
