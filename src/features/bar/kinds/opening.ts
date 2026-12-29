// v57 (SPEC v57 rules 3, 4 and 9): Door and Window, two names on one tool.
import type { OpeningPreset, OpeningSpec } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { OPENING_PRESETS } from '../../../core/constants'
import { holdGlass } from '../../openings/heldGlass'
import type { KindFile } from './record'

/** A hole without a door in it is a doorway, and so a door's. */
const isWindow = ({ fill }: OpeningSpec) => fill === 'glass'

interface Held {
  openingPreset: OpeningPreset
  openingSpec: OpeningSpec
}
const first = (openingPreset: OpeningPreset): Held => ({ openingPreset, openingSpec: OPENING_PRESETS[openingPreset] })
/** what each of the two placed last, for when it is taken again */
const last = { door: first('door'), window: first('windowSmall') }

const holds = (part: keyof typeof last) => isWindow(useUI.getState().openingSpec) === (part === 'window')

function ready(part: keyof typeof last): void {
  if (holds(part)) return
  const { openingPreset, openingSpec } = useUI.getState()
  last[part === 'door' ? 'window' : 'door'] = { openingPreset, openingSpec }
  // A pasted window's glass is that window's.
  holdGlass(null)
  useUI.setState({ ...structuredClone(last[part]), openingDepth: undefined })
}

export const opening: KindFile = {
  parts: (['door', 'window'] as const).map((id) => ({ id, places: ['opening'], ready: () => ready(id), holds: () => holds(id) })),
}
