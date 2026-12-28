// v41 (SPEC v41 rule 3, "Right when"): one texture stroke over every part the brush can paint, in every reference house,
// puts the texture on each of them (each keeping its kind) except a facade screen or pattern, which it leaves as it was.
import { describe, expect, it } from 'vitest'
import type { PartName } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { paintStroke, takesTexture, targetAt, type Brush, type Target } from './brush'
import { roomsFor } from '../walls/useRooms'

const PARTS: PartName[] = ['sideA', 'sideB', 'bandA', 'bandB', 'facadeA', 'facadeB', 'slopes', 'ends', 'door', 'frame', 'top', 'sides', 'body', 'slabEdge']
const KINDS = ['walls', 'openings', 'floors', 'roofs', 'columns', 'stairs', 'voids', 'shapes', 'railings', 'furniture'] as const
const SELECTION: Record<(typeof KINDS)[number], Exclude<Selection['kind'], 'room'>> = {
  walls: 'wall',
  openings: 'opening',
  floors: 'floor',
  roofs: 'roof',
  columns: 'column',
  stairs: 'stair',
  voids: 'void',
  shapes: 'shape',
  railings: 'railing',
  furniture: 'furniture',
}
const brush: Brush = { family: 'wall', kind: 'brick', color: 'sage', colourOnly: false, texture: { id: 'red_brick', scale: 1.5, turn: 2, color: '#8f6853' } }

/** Every part of every stored object the brush can name, with its kind (slab edges through the floors that carry them). */
function everyTarget(doc: HouseDoc): Target[] {
  const out: Target[] = []
  for (const collection of KINDS) {
    for (const id of Object.keys(doc[collection] as Record<string, unknown>)) {
      for (const part of PARTS) {
        const target = targetAt(doc, { selection: { kind: SELECTION[collection], id } }, part, { x: 0, z: 0 })
        if (target) out.push(target)
      }
    }
  }
  // The slabs of the rooms upstairs, each edge one part.
  for (const level of doc.levels.slice(1)) {
    for (const room of roomsFor(doc, level.id)) {
      const target = targetAt(doc, { room: { levelId: level.id, id: room.id } }, 'slabEdge', { x: 0, z: 0 })
      if (target) out.push(target)
    }
  }
  return out
}

describe('a texture stroke over every part of the reference houses', () => {
  const covered = new Set<string>()

  for (const [name, house] of Object.entries(referenceHouses())) {
    it(`textures every part of ${name} that takes one, and leaves the rest`, () => {
      // No reference house has a lower band: the first wall gets one on side A.
      const first = Object.values(house.walls)[0]
      if (first && !first.band?.left) first.band = { ...first.band, left: { height: 1, finish: { kind: 'plaster', color: 'chalk' } } }
      useHouse.getState().load(house)
      const before = useHouse.getState().doc
      const targets = everyTarget(before)
      // A house may hold old ids of its own (none do today); the brush's must fit under the cap alongside them.
      expect(paintStroke(targets, brush)).not.toBe('full')
      const after = useHouse.getState().doc
      for (const target of targets) {
        const was = target.finish.read(before)!
        const now = target.finish.read(after)!
        const where = `${name} ${target.key}`
        if (!takesTexture(target)) {
          expect(now, where).toEqual(was)
          continue
        }
        expect(now.texture, where).toEqual({ id: 'red_brick', scale: 1.5, turn: 2 })
        expect(now.color, where).toBe('#8f6853')
        expect(now.kind, where).toBe(was.kind)
        covered.add(`${target.selection.kind}:${target.part}`)
      }
    })
  }

  it('reaches walls, bands, facades, doors and frames, floors, platforms, slab edges, roofs, columns, stairs, railings and shapes', () => {
    for (const part of ['wall:sideA', 'wall:sideB', 'wall:bandA', 'opening:door', 'opening:frame', 'floor:top', 'floor:sides', 'room:slabEdge', 'roof:slopes', 'roof:ends', 'column:body', 'stair:body', 'void:body', 'shape:body']) {
      expect(covered, part).toContain(part)
    }
  })
})
