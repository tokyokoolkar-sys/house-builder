// v57 (SPEC v57 rule 19): "Up to roof" in a wall's bar, where a pitched roof of its level covers it, and kept while on (SPEC v15 rule 17).
import { useMemo } from 'react'
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { HouseDoc, Wall } from '../../core/types'
import { arcOf } from '../walls/arc'
import { CURVED_TO_ROOF_MESSAGE, pitchedRoofsOf, roofCoversWall } from '../walls/toRoof'
import { setToRoof } from '../walls/toRoofEdit'
import { everyOf, type Which } from './kinds/record'
import { MIXED } from './mixed'

const under = (doc: HouseDoc, wall: Wall) => wall.toRoof || roofCoversWall(doc, wall) || (arcOf(wall) !== null && pitchedRoofsOf(doc, wall).length > 0)

export function UpToRoof(which: Which) {
  const doc = useHouse((s) => s.doc)
  const walls = useMemo(() => everyOf(which).flatMap((id) => (Object.hasOwn(doc.walls, id) && under(doc, doc.walls[id]) ? [doc.walls[id]] : [])), [doc, which])
  if (walls.length === 0) return null
  const { value: on, mixed } = shared(walls, (wall) => wall.toRoof === true)
  const never = walls.every((wall) => arcOf(wall) !== null && !wall.toRoof)
  return (
    <button
      type="button"
      className="bar-button"
      aria-pressed={mixed ? 'mixed' : on}
      disabled={never}
      title={never ? CURVED_TO_ROOF_MESSAGE : "The wall's top follows the roof's underside"}
      onClick={() => setToRoof(walls.map(({ id }) => id), mixed || !on)}
    >
      Up to roof{mixed ? `: ${MIXED.toLowerCase()}` : null}
    </button>
  )
}
