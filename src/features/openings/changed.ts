// v57 (SPEC v57 rules 9, 25 and 26): the openings a change leaves, of one or of several at once, or why they cannot be that. Pure: the
// handles draw it while they are held, the strip asks it which pictures to grey, and a commit writes it.
import { DEFAULT_FINISH } from '../../core/finishes'
import { lockedIn } from '../../core/lockFlags'
import type { HouseDoc, Id, Opening, OpeningSpec } from '../../core/types'
import { sameFinish } from '../catalog/catalogRules'
import { chainOf, cornerPairs, senseAt } from './corner'
import { specProblem } from './placement'
import { widened, type Placed } from './resize'
import { anchored } from './runs'
import { rounded } from './spec'
import { overLimit } from './stand'

/** An opening's size and place, without the rest of it. */
export function placedOf({ width, height, sill, fill, style, panes, offset, shape, rise }: Opening): Placed {
  const spec: OpeningSpec = { width, height, sill, fill, style, panes }
  // v16: only a shaped opening carries its shape, so a rectangle reads as it did before.
  if (shape !== undefined) spec.shape = shape
  if (rise !== undefined) spec.rise = rise
  return { spec, offset }
}

export function samePlaced(a: Placed, b: Placed): boolean {
  const key = ({ spec: s, offset }: Placed) =>
    [offset, s.width, s.height, s.sill, s.fill, s.style, s.panes.across, s.panes.down, s.shape ?? 'rect', s.rise ?? ''].join()
  return key(a) === key(b)
}

/** What a change asks of an opening. */
export interface Asked extends Placed {
  /** its glazing too, where the key is there */
  glazing?: Opening['glazing']
  /** v57: its glass too, where the key is there: undefined is clear glass */
  glass?: Opening['glass']
  /** the windows it makes a corner window with become the same: filling and panes, not the height alone */
  whole?: true
}

/** What to ask of one, or why it cannot be asked. */
export type Ask = (opening: Opening, doc: HouseDoc) => Asked | string

/**
 * v44 (SPEC v44 E2, E3): the opening a change to `next` leaves: that size, and the place given in its own wall's frame
 * (past that wall's ends onto the walls it runs on into, where a side was dragged there) on the wall under its centre,
 * with the depth side a corner snap gave it. The resize preview draws it and the commit writes it.
 */
export function resizedOpening(doc: HouseDoc, opening: Opening, next: Asked): Opening {
  const asked: Opening = { ...opening, ...next.spec, offset: next.offset }
  if (next.spec.shape === undefined) delete asked.shape
  if (next.spec.rise === undefined) delete asked.rise
  if (next.depth === 'middle') delete asked.depth
  else if (next.depth) asked.depth = next.depth
  if ('glazing' in next) {
    if (next.glazing === undefined) delete asked.glazing
    else asked.glazing = next.glazing
  }
  if ('glass' in next) {
    if (next.glass === undefined) delete asked.glass
    else asked.glass = next.glass
  }
  // A window whose style flips between classic and modern takes the new style's default frame, but only while its frame is still the old
  // style's: a frame the user chose stays (v40: a textured one is chosen, sameFinish compares the texture too).
  if (asked.fill === 'glass' && asked.style !== opening.style && sameFinish(opening.frame, DEFAULT_FINISH.frame(opening.style))) {
    asked.frame = DEFAULT_FINISH.frame(asked.style)
  }
  return anchored(doc, asked)
}

/** The same thing asked of it as it is, a corner snap's depth side and the glazing too. */
const unchanged = (opening: Opening, next: Asked): boolean =>
  samePlaced(placedOf(opening), next) &&
  (next.depth === undefined || next.depth === (opening.depth ?? 'middle')) &&
  (!('glazing' in next) || next.glazing === opening.glazing) &&
  (!('glass' in next) || next.glass === opening.glass)

/**
 * Why this opening cannot become `next` in `doc`, as a toast says it, or null when it can. Red already (a later
 * change put a slab over it): it may be brought down step by step, or edited in place without rising,
 * rather than only in one jump under the limit. In place: the new span holds the old one or lies
 * within it (a side handle moves the centre); a move does not.
 */
function problemOf(doc: HouseDoc, was: HouseDoc, opening: Opening, next: Asked): string | null {
  const span = (offset: number, width: number) => [offset - width / 2, offset + width / 2]
  const [s0, e0] = span(opening.offset, opening.width)
  const [s1, e1] = span(next.offset, next.spec.width)
  const inPlace = (s1 <= s0 + 1e-9 && e1 >= e0 - 1e-9) || (s1 >= s0 - 1e-9 && e1 <= e0 + 1e-9)
  const keptTop = overLimit(was, opening) !== null && inPlace ? opening.sill + opening.height : 0
  // v57: as it will open, too: glass that swings goes up through no floor.
  const { glass, glazing } = { ...opening, ...next }
  return specProblem(doc, opening.wallId, { ...next.spec, glass, glazing }, next.offset, opening.id, keptTop)
}

const withOpenings = (doc: HouseDoc, changed: readonly Opening[]): HouseDoc => ({
  ...doc,
  openings: { ...doc.openings, ...Object.fromEntries(changed.map((opening) => [opening.id, opening])) },
})

type Change = { opening: Opening; next: Asked }

const LOCKED_HALF = 'The rest of its corner window is locked'

/** v57 (SPEC v57 rule 49): how it opens and its glass alone, where the change speaks of them: a picture says that of each by its own glass. */
const opensAs = (next: Asked | string): Pick<Asked, 'glazing' | 'glass'> =>
  typeof next === 'string' ? {} : { ...('glazing' in next && { glazing: next.glazing }), ...('glass' in next && { glass: next.glass }) }

/**
 * What the change asks of all the openings of one corner window (v44, SPEC v44 F6: the whole chain round a room), or of one that is in
 * none: they keep one sill and one head, so those not asked move by as much as the first that was.
 */
function chainAsked(doc: HouseDoc, members: readonly Id[], ask: Ask): Change[] | string {
  const changes: Change[] = []
  for (const id of members) {
    const next = ask(doc.openings[id], doc)
    if (typeof next === 'string') return next
    changes.push({ opening: doc.openings[id], next })
  }
  const [{ opening: first, next: led }] = changes
  if (!led.whole && led.spec.sill === first.sill && led.spec.height === first.height) return changes
  const shift = led.spec.sill - first.sill
  for (const id of chainOf(doc, first.id)) {
    const opening = doc.openings[id]
    if (!opening) continue
    const asked = changes.find((change) => change.opening.id === id)
    if (asked === changes[0]) continue
    if (led.whole && !asked && lockedIn(doc, { kind: 'opening', id })) return LOCKED_HALF
    const own = asked?.next ?? { ...placedOf(opening), ...(led.whole && opensAs(ask(opening, doc))) }
    const level = { sill: rounded(opening.sill + shift), height: led.spec.height }
    const { fill, panes } = led.spec
    const next: Asked = led.whole
      ? { ...own, spec: { ...own.spec, ...level, fill, panes } }
      : { ...own, spec: { ...own.spec, ...level } }
    if (asked) asked.next = next
    else changes.push({ opening, next })
  }
  return changes
}

/** What several changes leave of the house, or why one of them cannot be, with all the others as they would be. */
function made(doc: HouseDoc, changes: readonly Change[]): Opening[] | string {
  const real = changes.filter(({ opening, next }) => !unchanged(opening, next))
  const openings = real.map(({ opening, next }) => resizedOpening(doc, opening, next))
  // One alone is read beside the house as it is, whose reading is kept (runs.ts): this is asked at every step of a drag.
  const beside = real.length > 1 ? withOpenings(doc, openings) : doc
  for (const { opening, next } of real) {
    const problem = problemOf(beside, doc, opening, next)
    if (problem) return problem
  }
  return openings
}

export interface Changed {
  /** those that would be another, the rest of their corner windows with them */
  openings: Opening[]
  /** why each of those that cannot stays as it is, by its id; a corner window stays whole */
  refused: ReadonlyMap<Id, string>
}

/** The openings `ask` leaves of those with these ids. */
export function openingsAs(doc: HouseDoc, ids: readonly Id[], ask: Ask): Changed {
  const left = new Set(ids.filter((id) => Object.hasOwn(doc.openings, id)))
  const chains: Id[][] = []
  for (const id of left) {
    const chain = chainOf(doc, id).filter((each) => left.has(each))
    for (const each of chain) left.delete(each)
    chains.push(chain)
  }
  // Mostly all of them can, and then the house is read once for all.
  const asked = chains.map((members) => chainAsked(doc, members, ask))
  const all = asked.some((one) => typeof one === 'string') ? null : made(doc, (asked as Change[][]).flat())
  if (Array.isArray(all)) return { openings: all, refused: new Map() }

  const done: Opening[] = []
  const refused = new Map<Id, string>()
  let now = doc
  let waiting = chains
  // One that made room may stand after one that needed it: again, until none more goes.
  for (let before = Infinity; waiting.length < before; ) {
    before = waiting.length
    waiting = waiting.filter((members) => {
      const changes = chainAsked(now, members, ask)
      const openings = typeof changes === 'string' ? changes : made(now, changes)
      for (const id of members) {
        if (typeof openings === 'string') refused.set(id, openings)
        else refused.delete(id)
      }
      if (typeof openings === 'string') return true
      done.push(...openings)
      if (openings.length > 0) now = withOpenings(now, openings)
      return false
    })
  }
  return { openings: done, refused }
}

/** Which of its sides, as its own wall runs, stand at a corner window's corner. */
export function cornerSides(doc: HouseDoc, id: Id): { start: boolean; end: boolean } {
  const sides = { start: false, end: false }
  for (const { members } of cornerPairs(doc)) {
    for (const member of members) if (member.opening.id === id) sides[senseAt(doc, member).at === 1 ? 'end' : 'start'] = true
  }
  return sides
}

const BETWEEN_CORNERS = 'It runs from corner to corner: pull a side to make it narrower'

/**
 * v57 (SPEC v57 rule 14): the opening `width` wide, as typed at one of its sides: that side goes there and the other stays. A side at
 * the corner of a corner window stays too, or the two would come apart.
 */
export function widenedAt(doc: HouseDoc, opening: Opening, edge: 'start' | 'end', width: number): Placed | string {
  const own = placedOf(opening)
  if (Math.abs(width - opening.width) < 1e-6) return own
  const corner = cornerSides(doc, opening.id)
  if (corner.start && corner.end) return BETWEEN_CORNERS
  return widened(own, corner[edge] ? (edge === 'start' ? 'end' : 'start') : edge, width)
}
