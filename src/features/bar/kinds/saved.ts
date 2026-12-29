// v57 (SPEC v57 rules 5, 8 and 12): Saved in the hand: the parts this browser keeps, each drawn from above from its own data. It waits as a
// copy does; a door or window by itself waits under the opening tool, and is Saved's all the same.
import { useMemo } from 'react'
import { usePlacing } from '../../../core/groupActions'
import { useHouse } from '../../../core/store'
import type { SelectionKind } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { TURN_BUTTON } from '../../../hud/draftKeys'
import { PartPicture } from '../../repeat/PartPicture'
import { deletePart, heldPart, partProblem, placeLastPart, placePart, restorePart, useHeldPart, useParts, type Part } from '../../repeat/parts'
import { closeStrip, useBar } from '../barState'
import type { Picture } from '../pictures'
import type { KeyFor, KindFile } from './record'

const HOW = 'Click where it is to stand; R turns it.'
const ON_A_WALL = 'Click a wall to place it; R flips it.'

const EVERY: readonly SelectionKind[] = ['wall', 'floor', 'void', 'roof', 'opening', 'column', 'railing', 'stair', 'room', 'shape', 'furniture', 'repeat']
const TURN: readonly KeyFor[] = [TURN_BUTTON]
const TURN_OR_CANCEL: readonly KeyFor[] = [TURN_BUTTON, { key: 'Escape', label: 'Cancel', title: 'Cancel placing (Esc)' }]

const pictureOf = ({ id, name }: Part): Picture<string> => ({ look: id, name, file: null })
let shown: { of: readonly Part[]; pictures: readonly Picture<string>[] } = { of: [], pictures: [] }
/** The same list for as long as the parts are the same. */
const now = () => {
  const { parts } = useParts.getState()
  if (parts !== shown.of) shown = { of: parts, pictures: parts.map(pictureOf) }
  return shown.pictures
}

/** Those that cannot stand on this storey, each reason with the parts it is of. */
function useRefused() {
  const doc = useHouse((s) => s.doc)
  const storey = useUI((s) => s.activeLevelId)
  const parts = useParts((s) => s.parts)
  return useMemo(() => {
    const why = new Map<string, Part[]>()
    for (const part of parts) {
      const problem = partProblem(part, doc, storey)
      if (problem) why.set(problem, [...(why.get(problem) ?? []), part])
    }
    if (why.size === 0) return null
    return { looks: [...why.values()].flat().map(({ id }) => id), says: [...why].map(([problem, of]) => `${of.map(({ name }) => name).join(', ')}: ${problem}.`).join(' ') }
  }, [doc, storey, parts])
}

function remove(id: string): void {
  if (heldPart() === id) {
    usePlacing.setState({ placing: null, opening: null })
    useUI.getState().setTool('select')
  }
  const { parts } = useParts.getState()
  const at = parts.findIndex((part) => part.id === id)
  if (at < 0) return
  deletePart(id)
  // One press deletes it, so one brings it back.
  useUI.getState().toast(`Deleted ${parts[at].name}`, { label: 'Bring it back', run: () => restorePart(parts[at], at) })
  // Its name goes from the row with the last of them.
  if (useParts.getState().parts.length === 0) closeStrip()
}

export const saved: KindFile = {
  parts: [
    {
      id: 'saved',
      places: EVERY,
      tools: ['opening'],
      ready: placeLastPart,
      tool: () => (usePlacing.getState().opening === null ? 'select' : 'opening'),
      holds: () => heldPart() !== null,
      strip: {
        title: 'Saved',
        noun: 'saved part',
        how: HOW,
        useHow: () => (usePlacing((s) => s.opening !== null) ? ON_A_WALL : HOW),
        none: 'Save as part, in More of what is selected, keeps it here for any house.',
        pictures: { now, subscribe: useParts.subscribe },
        Drawn: PartPicture,
        useLook: useHeldPart,
        useRefused,
        pick: placePart,
        remove,
      },
      useKeys: () => (usePlacing((s) => s.opening !== null) ? TURN : TURN_OR_CANCEL),
    },
  ],
}

// Another name was pressed while its door or window was in the hand: from then on that is the other's.
useBar.subscribe(({ part }, last) => {
  if (last.part === 'saved' && part !== 'saved' && usePlacing.getState().opening !== null) usePlacing.setState({ opening: null })
})
