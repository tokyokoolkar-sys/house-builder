// v57 (SPEC v57 rules 8, 9, 12, 19 and 21): a wall in the bar, More, the wide panel and the strip.
import { useMemo } from 'react'
import { wallSidePart } from '../../../core/finishEdit'
import { useActiveLevel } from '../../../core/levels'
import { useHouse } from '../../../core/store'
import type { HouseDoc, Id, Side } from '../../../core/types'
import type { Point3 } from '../../../scene/arrowMath'
import { WallPattern } from '../../facade/card/WallPattern'
import { hasFreeEnd } from '../../walls/drawing'
import { WallAhead } from '../../walls/WallAhead'
import { wallClosestAlong, wallLeftNormalAt, wallPointAt } from '../../walls/wallMath'
import { lookOfWall, lookProblem, setWallLook, type StandingLook } from '../../walls/wallLook'
import { useWallSettings } from '../../walls/wallSettings'
import { DrawnOn } from '../DrawnOn'
import { WALL_PICTURES, type WallLook } from '../partPictures'
import type { Picture } from '../pictures'
import { namedSides } from '../sideNames'
import { UpToRoof } from '../UpToRoof'
import { WallMore } from '../WallMore'
import type { ColourSide, KindFile } from './record'
import { refusals } from './refusals'

/** One that stands is bent at its handle: Curve is a way to draw one. */
const STANDING = WALL_PICTURES.filter((picture): picture is typeof picture & { look: StandingLook } => picture.look !== 'curve') satisfies readonly Picture<StandingLook>[]

/** this near to a wall's line the eye is on neither side of it, metres */
const ON_THE_LINE = 0.05

/** The side the eye is on, at the point of the wall that is nearest to it. */
function sideOf(doc: HouseDoc, id: Id, eye: Point3, last: string | undefined): Side {
  const was: Side = last === 'right' ? 'right' : 'left'
  if (!Object.hasOwn(doc.walls, id)) return was
  const wall = doc.walls[id]
  const along = wallClosestAlong(wall, eye)
  const [at, normal] = [wallPointAt(wall, along), wallLeftNormalAt(wall, along)]
  const off = (eye.x - at.x) * normal.x + (eye.z - at.z) * normal.z
  if (last !== undefined && Math.abs(off) < ON_THE_LINE) return was
  return off < 0 ? 'right' : 'left'
}

const HOW = 'Drag to draw a wall. Its ends snap to the grid and to other walls; hold Alt and nothing snaps.'
const CURVE = "Drag from a wall's free end: the curve carries on from it."
const NO_END = 'No wall here has a free end to carry on from; a drag draws a straight wall.'

function useHow(): string {
  const curve = useWallSettings((s) => s.look === 'curve')
  const doc = useHouse((s) => s.doc)
  const { id } = useActiveLevel()
  const free = useMemo(() => curve && hasFreeEnd(doc, id), [doc, id, curve])
  return !curve ? HOW : free ? CURVE : NO_END
}

export const wall: KindFile = {
  thing: {
    kind: 'wall',
    nouns: () => ({ one: 'wall', many: 'walls' }),
    pictures: {
      all: () => STANDING,
      of: lookOfWall,
      pick: (ids, look) => setWallLook(ids, look as StandingLook),
      refused: (doc, id) => (Object.hasOwn(doc.walls, id) ? refusals(STANDING, (look) => lookProblem(doc, id, look)) : null),
    },
    sideOf,
    colours(doc, id, side) {
      if (!Object.hasOwn(doc.walls, id)) return []
      const seen: Side = side === 'right' ? 'right' : 'left'
      const [one, other] = namedSides(doc, [id], { [id]: seen }).map(({ label, of }): ColourSide => ({ label, part: wallSidePart(id, of(id)), seen: of(id) === seen }))
      return [{ menu: 'wall', label: 'Wall', part: wallSidePart(id, seen), sides: [one, other] }]
    },
    Also: UpToRoof,
    More: WallMore,
    wide: {
      title: (doc, id, side, seen) =>
        Object.hasOwn(doc.walls, id) ? `Pattern, ${namedSides(doc, [id], { [id]: seen ?? 'left' }).find(({ of }) => of(id) === side)!.label.toLowerCase()}` : 'Pattern',
      Body: ({ id, what }) => <WallPattern wallId={id} side={what as Side} />,
    },
  },
  parts: [
    {
      id: 'wall',
      places: ['wall'],
      First: WallAhead,
      strip: {
        noun: 'wall',
        how: HOW,
        useHow,
        pictures: WALL_PICTURES,
        useLook: () => useWallSettings((s) => s.look),
        pick: (look) => useWallSettings.setState({ look: look as WallLook }),
        Before: DrawnOn,
      },
    },
  ],
}
