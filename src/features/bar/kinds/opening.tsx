// v57 (SPEC v57 rules 3, 4, 8 to 10 and 19): doors and windows in the bar, More and the strip: one kind of thing, and two names on one tool.
import { openingFramePart, openingLeafPart } from '../../../core/finishEdit'
import type { HouseDoc, Id } from '../../../core/types'
import { TURN_BUTTON } from '../../../hud/draftKeys'
import { openingsAs } from '../../openings/changed'
import { pictureOpenings } from '../../openings/edit'
import { lookOfOpening, partOfLook, pictured, picturesFor, picturesOf, type OpeningLook, type OpeningPart } from '../../openings/openingLook'
import { partInHand, pickOpening, takeOpening, useLookInHand } from '../../openings/openingSettings'
import { standingProblem } from '../../openings/stand'
import { OpeningMore } from '../OpeningMore'
import type { Colour, KindFile, Nouns, PartRecord } from './record'

const NOUNS: Record<OpeningPart, Nouns> = { door: { one: 'door', many: 'doors' }, window: { one: 'window', many: 'windows' } }
const EITHER: Nouns = { one: 'opening', many: 'doors and windows' }

const partOf = (doc: HouseDoc, id: Id): OpeningPart | null => {
  const look = lookOfOpening(doc, id)
  return look && partOfLook(look)
}

/** Those it cannot be where it stands, and why; each reason says of which, where they have different ones. */
function refusedLooks(doc: HouseDoc, id: Id): { looks: readonly string[]; says: string } | null {
  const now = lookOfOpening(doc, id)
  if (!now) return null
  const reasons = new Map<string, { look: OpeningLook; name: string }[]>()
  for (const { look, name } of picturesFor(partOfLook(now))) {
    const reason = look === now ? undefined : openingsAs(doc, [id], (own) => pictured(doc, own, look)).refused.get(id)
    if (reason) reasons.set(reason, [...(reasons.get(reason) ?? []), { look, name }])
  }
  if (reasons.size === 0) return null
  const says = [...reasons].map(([reason, those]) => (reasons.size === 1 ? reason : `${those.map(({ name }) => name).join(', ')}: ${reason}`))
  return { looks: [...reasons.values()].flat().map(({ look }) => look), says: says.join('. ') }
}

const HOW = 'Click a wall where it goes. R turns it round.'

const part = (id: OpeningPart): PartRecord => ({
  id,
  places: ['opening'],
  ready: () => takeOpening(id),
  holds: () => partInHand() === id,
  strip: {
    noun: id,
    how: HOW,
    // Its own sort alone: the other has a name of its own in the row.
    pictures: picturesOf(id),
    useLook: useLookInHand,
    pick: (look) => pickOpening(look as OpeningLook),
  },
  useKeys: () => [TURN_BUTTON],
})

export const opening: KindFile = {
  thing: {
    kind: 'opening',
    nouns(doc, ids) {
      const parts = new Set(ids.map((id) => partOf(doc, id)))
      const [only] = parts
      return parts.size === 1 && only ? NOUNS[only] : EITHER
    },
    pictures: {
      all: (doc, id) => picturesFor(partOf(doc, id) ?? 'door'),
      of: lookOfOpening,
      pick: (ids, look) => pictureOpenings(ids, look as OpeningLook),
      refused: refusedLooks,
    },
    // A door has a leaf and a frame, a window only a frame, and a bare hole nothing to finish.
    colours(doc, id): Colour[] {
      const own = Object.hasOwn(doc.openings, id) ? doc.openings[id] : undefined
      if (!own || own.fill === 'none') return []
      const frame: Colour = { menu: 'frame', label: 'Frame', part: openingFramePart(id) }
      return own.fill === 'glass' ? [frame] : [{ menu: 'wood', label: 'Door', part: openingLeafPart(id) }, frame]
    },
    // v44 (SPEC v44 rule 4): why a later change left it where it may not stand, too tall included.
    problem: (doc, id) => (Object.hasOwn(doc.openings, id) ? standingProblem(doc, doc.openings[id]) : null),
    More: OpeningMore,
  },
  parts: [part('door'), part('window')],
}
