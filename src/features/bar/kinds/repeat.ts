// v57 (SPEC v57 rule 19): a repeat in the bar. What it repeats has the pictures and the colours; all it has of its own is in More.
import { houseView } from '../../../core/view'
import { missedCopies } from '../../repeat/expand'
import { isOpeningRepeat } from '../../repeat/members'
import { RepeatMore } from '../RepeatMore'
import type { KindFile } from './record'

export const repeat: KindFile = {
  thing: {
    kind: 'repeat',
    nouns: () => ({ one: 'repeat', many: 'repeats' }),
    More: RepeatMore,
    problem(doc, id) {
      if (!Object.hasOwn(doc.repeats, id)) return null
      const missed = missedCopies(houseView(doc), id)
      if (missed === 0) return null
      const where = isOpeningRepeat(doc.repeats[id]) ? `on ${missed === 1 ? 'its' : 'their'} wall` : 'under the ceiling'
      return `${missed === 1 ? '1 copy' : `${missed} copies`} didn't fit ${where}`
    },
  },
}
