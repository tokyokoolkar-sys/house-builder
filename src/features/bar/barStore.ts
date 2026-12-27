// v55 (SPEC v55 rules 36 to 40 and 51): what of the bar and the strip is open, and what closes it. Where the bar stands is not
// here: that never draws anything anew (barLayout, BarTracker).
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { useRailingDraft } from '../railings/railingDraft'
import type { BarKind } from './barThing'

/** The bar's own lists and pickers, each under its button. */
export type BarMenu = 'handrail' | 'wood' | 'frame'

export interface Strip {
  /** pictures for the next one, or for the one selected */
  mode: 'new' | 'change'
  kind: BarKind
}

interface BarState {
  /** the one list or picker open */
  menu: BarMenu | null
  strip: Strip | null
  /** the card with the rest of what can be set */
  more: boolean
  /** what was changed last, for a screen reader: said again only when `count` moves on */
  said: { words: string; count: number }
}

export const useBar = create<BarState>()(() => ({ menu: null, strip: null, more: false, said: { words: '', count: 0 } }))

export const setMenu = (menu: BarMenu | null): void => useBar.setState({ menu })
export const setMore = (more: boolean): void => useBar.setState({ menu: null, more })
export const closeStrip = (): void => useBar.setState({ strip: null })
export const say = (words: string): void => useBar.setState(({ said }) => ({ said: { words, count: said.count + 1 } }))

/** The bar's small picture: the pictures for its thing, and pressed again none (rule 38). */
export function toggleChange(kind: BarKind): void {
  const { strip } = useBar.getState()
  useBar.setState({ menu: null, strip: strip?.mode === 'change' && strip.kind === kind ? null : { mode: 'change', kind } })
}

/** The tools whose pictures are the strip's. */
export const isStripTool = (tool: string): tool is 'stair' | 'railing' => tool === 'stair' || tool === 'railing'

/** What there was of its kind when the tool was taken: anything else of it was placed since. */
let before: { kind: 'stair' | 'railing'; ids: ReadonlySet<Id> } | null = null
const idsOf = (doc: HouseDoc, kind: 'stair' | 'railing') => Object.keys(kind === 'stair' ? doc.stairs : doc.railings)
const justPlaced = ({ kind, id }: Selection) => before?.kind === kind && !before.ids.has(id)

/** "New stair" or "New railing", as taking the tool opens it, and pressing its button once more after the strip was closed. */
export function openNew(kind: 'stair' | 'railing'): void {
  before = { kind, ids: new Set(idsOf(useHouse.getState().doc, kind)) }
  useBar.setState({ menu: null, more: false, strip: { mode: 'new', kind } })
}

const closeAll = () => useBar.setState({ menu: null, more: false, strip: null })

const sameThings = (a: readonly Selection[], b: readonly Selection[]) => a === b || JSON.stringify(a) === JSON.stringify(b)

// Rules 38 to 40: the tools bring the strip; it stays when the hand is emptied, for what was just placed; another tool, View mode
// or another thing selected closes it.
useUI.subscribe((state, last) => {
  if (state.viewing && !last.viewing) return closeAll()
  if (state.tool !== last.tool) {
    if (isStripTool(state.tool)) return openNew(state.tool)
    if (state.tool !== 'select') return closeAll()
  }
  if (sameThings(state.selected, last.selected)) return
  const { strip } = useBar.getState()
  const stays = strip?.mode === 'new' && state.selected.every(justPlaced)
  useBar.setState({ menu: null, more: false, strip: stays ? strip : null })
})

/**
 * Esc closes one thing at a time (rules 40 and 51): a list or picker, More, then with a tool in the hand what is begun, which is the
 * tool's own, or the hand is emptied; then the strip. False when it is for others to use: the selection's, or, while the scene is
 * pressed, whatever that press began.
 */
export function pressEscape(scenePressed: boolean): boolean {
  if (scenePressed) return false
  const { menu, more, strip } = useBar.getState()
  const { tool, setTool } = useUI.getState()
  if (menu) setMenu(null)
  else if (more) setMore(false)
  else if (isStripTool(tool)) {
    if (tool === 'railing' && useRailingDraft.getState().points.length > 0) return false
    setTool('select')
  } else if (strip) closeStrip()
  else return false
  return true
}
