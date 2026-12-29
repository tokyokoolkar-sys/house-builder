// v55 (SPEC v55 rules 36 to 40 and 51): what opens and closes the bar's lists, the strip and More (barState). Where the bar stands is
// not here: that never draws anything anew (barLayout, BarTracker).
import { recordsOf } from '../../core/collections'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { closeStrip, setMenu, setMore, useBar } from './barState'
import { barThing, barThingOf } from './barThing'
import { coloursOf } from './colours'
import { partRecord, thingRecord } from './kinds'
import type { ThingKind } from './kinds/record'
import { namesOfTool, type PartId } from './kinds/row'

export * from './barState'

/** The bar's small picture: the pictures for its thing, and pressed again none (rule 38). */
export function toggleChange(kind: ThingKind): void {
  const { strip } = useBar.getState()
  useBar.setState({ menu: null, strip: strip?.mode === 'change' && strip.kind === kind ? null : { mode: 'change', kind } })
}

/** The part whose pictures the strip has for a tool; undefined for one that has a card. */
export const stripPart = (tool: ToolId) => namesOfTool(tool).map(({ id }) => partRecord(id)).find((part) => part?.strip)
export const isStripTool = (tool: ToolId): boolean => stripPart(tool) !== undefined

/** What there was of its kinds when a part was taken: anything else of them was placed since. */
let before: ReadonlyMap<string, ReadonlySet<Id>> = new Map()
const idsOf = (doc: HouseDoc, kind: Selection['kind']) => new Set(Object.keys(recordsOf(doc, kind) ?? {}))
const justPlaced = ({ kind, id }: Selection) => before.get(kind)?.has(id) === false

/** "New stair" or "New railing", as taking the tool opens it, and pressing its button once more after the strip was closed. */
export function openNew(kind: PartId): void {
  const { doc } = useHouse.getState()
  before = new Map(partRecord(kind)?.places.map((placed) => [placed, idsOf(doc, placed)]))
  useBar.setState({ menu: null, more: false, strip: { mode: 'new', kind } })
}

/** A tool as its button and its key take it: one that is in the hand already brings back the strip that was closed (rule 38). */
export function takeTool(tool: ToolId): void {
  useUI.getState().setTool(tool)
  const part = stripPart(tool)
  if (part && !useBar.getState().strip) openNew(part.id)
}

const closeAll = () => useBar.setState({ menu: null, more: false, strip: null })

const sameThings = (a: readonly Selection[], b: readonly Selection[]) => a === b || JSON.stringify(a) === JSON.stringify(b)

// Rules 38 to 40: the tools bring the strip; it stays when the hand is emptied, for what was just placed; another tool, View mode
// or another thing selected closes it.
useUI.subscribe((state, last) => {
  if (state.viewing && !last.viewing) return closeAll()
  if (state.tool !== last.tool) {
    const part = stripPart(state.tool)
    if (part) return openNew(part.id)
    if (state.tool !== 'select') return closeAll()
  }
  if (sameThings(state.selected, last.selected)) return
  const { strip } = useBar.getState()
  const stays = strip?.mode === 'new' && state.selected.every(justPlaced)
  useBar.setState({ menu: null, more: false, strip: stays ? strip : null })
})

/** Whether what is selected was one thing before the house changed and is several now, or the other way round: parts let go, or followed again. */
function partedSince(doc: HouseDoc): boolean {
  const { selection, selected } = useUI.getState()
  return (barThingOf(doc, selection, selected)?.ids === undefined) !== (barThing()?.ids === undefined)
}

// What the bar opened is closed with it, whatever took it away (Unlink, an undo), and a list with its button: both would come
// back open with the next one, and until then Esc would seem to do nothing.
function settle(before?: HouseDoc): void {
  const { menu, more, strip } = useBar.getState()
  if (!menu && !more && strip?.mode !== 'change') return
  const thing = barThing()
  if (!thing || (before && partedSince(before))) useBar.setState({ menu: null, more: false, strip: strip?.mode === 'new' ? strip : null })
  else if (menu && !thingRecord(thing.kind)?.menus?.includes(menu) && !coloursOf(useHouse.getState().doc, thing).some((colour) => colour.menu === menu)) setMenu(null)
}
useUI.subscribe(() => settle())

useHouse.subscribe((state, last) => {
  if (state.doc === last.doc) return
  // Another house was loaded: only that leaves nothing to undo and nothing to do again. Nothing in it was just placed.
  if (state.past.length === 0 && state.future.length === 0) {
    before = new Map()
    closeAll()
  } else settle(last.doc)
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
  const part = stripPart(tool)
  if (menu) setMenu(null)
  else if (more) setMore(false)
  else if (part) {
    if (part.begun?.()) return false
    setTool('select')
  } else if (strip) closeStrip()
  else return false
  return true
}
