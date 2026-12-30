// v57 (SPEC v57 rule 8): the house a waiting group will make: the storeys that are there, and on them the group's walls, openings and roofs
// alone, as insertClip puts them there. The rules that draw a house read it, so what waits is joined, cut and as high as what lands.
import type { Clip } from '../../core/group'
import { bottomOf, levelIndex, wallBaseMax } from '../../core/levels'
import type { HouseDoc, Id, Wall } from '../../core/types'

const byId = <One extends { id: Id }>(all: readonly One[]): Record<Id, One> => Object.fromEntries(all.map((one) => [one.id, one]))

export function heldHouse(doc: HouseDoc, clip: Clip, levels?: Readonly<Record<Id, Id>>): HouseDoc {
  const on = <One extends { levelId: Id }>(one: One): One => ({ ...one, levelId: levels?.[one.levelId] ?? one.levelId })
  // On a storey this house lacks it is refused, and is drawn as on its own.
  const lacking = clip.levels.map((level) => ({ ...level, id: levels?.[level.id] ?? level.id })).filter(({ id }) => levelIndex(doc, id) < 0)
  const own: HouseDoc = { ...doc, levels: lacking.length ? [...doc.levels, ...lacking] : doc.levels, floors: {}, columns: {}, stairs: {}, shapes: {}, railings: {}, furniture: {}, repeats: {}, voids: byId(clip.voids.map(on)), roofs: byId(clip.roofs.map(on)), openings: byId(clip.openings) }
  own.walls = byId(
    clip.walls.map((original): Wall => {
      const wall = on(original)
      const { heightTo, ...rest } = wall
      const placed: Wall = heightTo !== undefined && levelIndex(own, heightTo) < 0 ? { ...rest, height: clip.wallTops[wall.id] } : wall
      const highest = wallBaseMax(own, placed)
      return bottomOf(placed) > highest ? { ...placed, base: highest } : placed
    }),
  )
  return own
}
