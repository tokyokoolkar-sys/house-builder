// v57 (SPEC v57 rule 24): several things of different kinds in the bar: "5 things", and what can be done with any of them.
import type { KindFile } from './record'

export const several: KindFile = { thing: { kind: 'several', nouns: () => ({ one: 'thing', many: 'things' }) } }
