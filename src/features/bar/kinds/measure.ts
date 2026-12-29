// v57 (SPEC v57 rule 6): Measure stands in the top bar and places nothing: it has only its line.
import { DRAFT_BUTTONS } from '../../../hud/draftKeys'
import { useMeasureStore } from '../../measure/measureStore'
import type { KindFile } from './record'

const NO_BUTTONS = [] as const

export const measure: KindFile = {
  parts: [
    {
      id: 'measure',
      places: [],
      useLine: () => 'Click two points to measure between them',
      useKeys: () => (useMeasureStore((s) => s.a !== null) ? DRAFT_BUTTONS : NO_BUTTONS),
    },
  ],
}
