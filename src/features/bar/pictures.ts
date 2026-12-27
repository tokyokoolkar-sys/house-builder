// v55 (SPEC v55 rules 41 to 43): the pictures of the strip: what each stands for, its name and its file in public/pictures, which a
// script makes from the game's own parts.
import type { Stair, StairStyle } from '../../core/types'
import type { RailingLook } from '../railings/railingLook'
import type { VoidLook } from '../voids/voidEdits'

export type StairLook = StairStyle | 'plain' | 'spiral'

export const stairLookOf = ({ kind, style }: Pick<Stair, 'kind' | 'style'>): StairLook => (kind === 'spiral' ? 'spiral' : (style ?? 'plain'))

export interface Picture<Look extends string> {
  look: Look
  name: string
  /** its file's name without the ending; null: no picture, a sign for "none" */
  file: string | null
}

const STYLES: readonly { look: StairStyle; name: string }[] = [
  { look: 'classic', name: 'White classic' },
  { look: 'steelWood', name: 'Steel and wood' },
  { look: 'glass', name: 'Glass' },
  { look: 'plaster', name: 'Plaster' },
]

export const STAIR_PICTURES: readonly Picture<StairLook>[] = [
  ...STYLES.map((style) => ({ ...style, file: `stair-${style.look}` })),
  { look: 'plain', name: 'Plain', file: 'stair-plain' },
  { look: 'spiral', name: 'Spiral', file: 'stair-spiral' },
]

export const RAILING_PICTURES: readonly Picture<RailingLook>[] = [
  ...STYLES.map((style) => ({ ...style, file: `railing-${style.look}` })),
  ...(
    [
      ['bars', 'Plain bars'],
      ['glass', 'Plain glass'],
      ['solid', 'Plain solid'],
      ['picket', 'Picket'],
      ['slatted', 'Slatted'],
      ['panel', 'Panel'],
      ['wire', 'Wire'],
      ['screen', 'Screen'],
    ] as const
  ).map(([kind, name]) => ({ look: `plain-${kind}` as const, name, file: `railing-plain-${kind}` })),
]

/** The railing round a drawn opening, each on its corner of floor; its Plain one is no kind of railing's. */
export const VOID_PICTURES: readonly Picture<VoidLook>[] = [
  { look: 'none', name: 'None', file: null },
  ...STYLES.map((style) => ({ ...style, file: `opening-${style.look}` })),
  { look: 'plain', name: 'Plain', file: 'opening-plain' },
]

/** The files of the pictures that are not made yet: the strip shows a name in their place, and the script leaves them out. */
export const WAITING: readonly string[] = [STAIR_PICTURES, RAILING_PICTURES, VOID_PICTURES].flatMap((strip) => strip.flatMap(({ file }) => file ?? []))

export const pictureUrl = (file: string): string => `${import.meta.env.BASE_URL}pictures/${file}.webp`
