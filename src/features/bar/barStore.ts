// v55 (SPEC v55 rules 36 to 40 and 51): what opens and closes the bar's lists, the strip and More (barState). Where the bar stands is
// not here: that never draws anything anew (barLayout, BarTracker).
import { isLotEmpty } from '../../core/bulldoze'
import { recordsOf } from '../../core/collections'
import { cancelPlacing, usePlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { closeStrip, setMenu, setMore, setWide, useBar } from './barState'
import { barThing, barThingOf } from './barThing'
import { coloursOf } from './colours'
import { heldNow, letGoHeld, subscribeHeld } from './held'
import { KINDS, partRecord, thingRecord } from './kinds'
import type { ThingKind } from './kinds/record'
import { nameOf, namesOfTool, type PartId } from './kinds/row'

export * from './barState'

/** The bar's small picture: the pictures for its thing, and pressed again none (rule 38). */
export function toggleChange(kind: ThingKind): void {
  const { strip } = useBar.getState()
  useBar.setState({ menu: null, wide: null, strip: strip?.mode === 'change' && strip.kind === kind ? null : { mode: 'change', kind } })
}

/** Whether this part is what a tool lays now: its own, or one that draws its things too. */
const lays = (id: PartId, tool: ToolId): boolean => {
  const { tools, holds } = partRecord(id) ?? {}
  return (nameOf(id).tool === tool || tools?.includes(tool) === true) && holds?.() !== false
}

/** The part in the hand while a tool is (SPEC v57 rule 4): the one that was taken, as long as the tool is one of its; else the tool's own. */
function partOf(tool: ToolId): PartId | null {
  const { part } = useBar.getState()
  if (part && lays(part, tool)) return part
  // One that says of another's tool that what it lays now is its own goes before that tool's own.
  const guest = KINDS.flatMap(({ parts }) => parts ?? []).find(({ tools, holds }) => tools?.includes(tool) && holds?.())
  if (guest) return guest.id
  const own = namesOfTool(tool).map(({ id }) => id)
  // The empty hand's tool is nobody's but while something waits under it.
  return own.find((id) => lays(id, tool)) ?? (tool === 'select' ? null : (own[0] ?? null))
}

/** What there was of its kinds when a part was taken: anything else of them was placed since. */
let before: ReadonlyMap<string, ReadonlySet<Id>> = new Map()
const idsOf = (doc: HouseDoc, kind: Selection['kind']) => new Set(Object.keys(recordsOf(doc, kind) ?? {}))
const justPlaced = ({ kind, id }: Selection) => before.get(kind)?.has(id) === false

/** Its strip under "New ...", for a part that has one. */
function openNew(id: PartId): void {
  const { doc } = useHouse.getState()
  const record = partRecord(id)
  before = new Map(record?.places.map((placed) => [placed, idsOf(doc, placed)]))
  useBar.setState({ menu: null, more: false, wide: null, strip: record?.strip ? { mode: 'new', kind: id } : null })
}

/** Taken anew: the first of its small buttons is lit (SPEC v57 rule 11). */
function hold(id: PartId): void {
  useBar.setState({ part: id, choice: partRecord(id)?.strip?.choices?.[0].value ?? null })
  openNew(id)
}

/** A part as its name and its key take it: one that is in the hand already brings back the strip that was closed (SPEC v55 rule 38). */
export function takePart(id: PartId): void {
  const record = partRecord(id)
  record?.ready?.()
  if (useBar.getState().part === id) {
    // The tool that is in the hand with it stays: it may be another than its own.
    if (!useBar.getState().strip) openNew(id)
    return
  }
  hold(id)
  useUI.getState().setTool(record?.tool?.() ?? nameOf(id).tool)
  // Nothing of it could be taken: its strip is there to say so, and the hand is empty.
  if (partOf(useUI.getState().tool) !== id) useBar.setState({ part: null, choice: null })
}

/** What the game itself put in the hand, until a name of the row is pressed or the hand is emptied. */
let given: PartId | null = null

/** Puts a part in the hand that nobody asked for (SPEC v57 rule 38). */
export function givePart(id: PartId): void {
  takePart(id)
  given = id
}

/** The keys 1 and Esc, and a press on the lit name: from then on the mouse selects (SPEC v57 rules 3 and 5). */
export const emptyHand = (): void => {
  given = null
  // What waits to be placed is in the hand too.
  cancelPlacing()
  useUI.getState().setTool('select')
}

/**
 * A press on a name of the row. On the one in the hand it brings back a strip that was closed; with nothing to bring back it empties
 * the hand, for a finger has no Esc and the row no Select. `clicks` is the event's own count: 0 for a key, which has Esc; the
 * second of a quick double press is not another one. What the game put there itself, on an empty lot, stays at the first press:
 * whoever wants to build presses the name before anything else.
 */
export function pressName(id: PartId, clicks: number): void {
  const { part, strip } = useBar.getState()
  const first = given === id && isLotEmpty(useHouse.getState().doc)
  given = null
  if (part !== id || clicks === 0 || first || (partRecord(id)?.strip && !strip)) takePart(id)
  else if (clicks === 1) {
    emptyHand()
    closeStrip()
  }
}

/** What View mode took out of the hand, while it is on. */
let beforeView: { part: PartId | null; choice: string | null } | null = null

const closeAll = () => useBar.setState({ menu: null, more: false, wide: null, strip: null })

const sameThings = (a: readonly Selection[], b: readonly Selection[]) => a === b || JSON.stringify(a) === JSON.stringify(b)

// Rules 38 to 40: a part brings its strip; that stays when the hand is emptied, for what was just placed; another part, View mode
// or another thing selected closes it.
useUI.subscribe((state, last) => {
  // Not by `last`: another that hears of a change may answer with one of its own, and that is then told here first.
  const entering = state.viewing !== null && beforeView === null
  const back = state.viewing === null && beforeView?.part && lays(beforeView.part, state.tool) ? beforeView : null
  if (state.viewing === null) beforeView = null
  const part = back?.part ?? partOf(state.tool)
  // Before anything else hears of it: what is held stands beside a selection, under an empty hand.
  if (entering || state.tool !== last.tool || !sameThings(state.selected, last.selected)) letGoHeld()
  if (entering) {
    const { part: held, choice } = useBar.getState()
    beforeView = { part: held, choice }
    useBar.setState({ part })
    return closeAll()
  }
  if (part !== useBar.getState().part) {
    if (part) {
      hold(part)
      if (back) useBar.setState({ choice: back.choice })
      return
    }
    useBar.setState({ part, choice: null })
  }
  if (sameThings(state.selected, last.selected)) return
  const { strip } = useBar.getState()
  const stays = strip?.mode === 'new' && state.selected.every(justPlaced)
  useBar.setState({ menu: null, more: false, wide: null, strip: stays ? strip : null })
})

/** Whether what is selected was one thing before the house changed and is several now, or the other way round: parts let go, or followed again. */
function partedSince(doc: HouseDoc): boolean {
  if (heldNow()) return false
  const { selection, selected } = useUI.getState()
  return (barThingOf(doc, selection, selected)?.ids === undefined) !== (barThing()?.ids === undefined)
}

// A saved part is in the hand while it waits, under the tool the hand had before.
usePlacing.subscribe(() => {
  const { tool, viewing } = useUI.getState()
  const part = partOf(tool)
  if (viewing !== null || part === useBar.getState().part) return
  if (part) hold(part)
  else useBar.setState({ part, choice: null })
})

// What the bar opened is closed with it, whatever took it away (Unlink, an undo), and a list with its button: both would come
// back open with the next one, and until then Esc would seem to do nothing.
function settle(before?: HouseDoc): void {
  const { menu, more, wide, strip, part } = useBar.getState()
  // A picker in the strip's head is its part's, and goes with that (openNew).
  if (menu && strip?.mode === 'new' && strip.kind === part && partRecord(part)?.strip?.menus?.includes(menu)) return
  if (!menu && !more && wide === null && strip?.mode !== 'change') return
  const thing = barThing()
  if (!thing || (before && partedSince(before))) useBar.setState({ menu: null, more: false, wide: null, strip: strip?.mode === 'new' ? strip : null })
  else if (menu && !thingRecord(thing.kind)?.menus?.includes(menu) && !coloursOf(useHouse.getState().doc, thing, useBar.getState().sides).some((colour) => colour.menu === menu)) setMenu(null)
}
useUI.subscribe(() => settle())

// Another thing held, or none any more, is another thing in the bar: what was open belonged to the one before.
let held = heldNow()
function heldMoved(): void {
  const now = heldNow()
  if (now === held) return
  held = now
  const { strip } = useBar.getState()
  useBar.setState({ menu: null, more: false, wide: null, strip: strip?.mode === 'new' ? strip : null })
}
/** Hears the kinds of the list that are held; what it gives back ends that. */
export const watchHeld = (): (() => void) => subscribeHeld(heldMoved)
watchHeld()

useHouse.subscribe((state, last) => {
  if (state.doc === last.doc) return
  // Another house was loaded: only that leaves nothing to undo and nothing to do again. Nothing in it was just placed.
  if (state.past.length === 0 && state.future.length === 0) {
    before = new Map()
    letGoHeld()
    closeAll()
  } else settle(last.doc)
  // It may have gone with the house's last change.
  heldMoved()
})

/**
 * Esc closes one thing at a time (rules 40 and 51): a list or picker, the wide panel, More, then with a tool in the hand what is begun, which is the
 * tool's own, or the hand is emptied; then the strip, and what is held. False when it is for others to use: the selection's, a part's that has no
 * strip (keyboard.ts empties the hand then), or, while the scene is pressed, whatever that press began.
 */
export function pressEscape(scenePressed: boolean): boolean {
  if (scenePressed) return false
  const { menu, more, wide, strip, part } = useBar.getState()
  const record = partRecord(part)
  if (menu) setMenu(null)
  else if (wide !== null) setWide(null)
  else if (more) setMore(false)
  else if (record?.strip) {
    if (record.begun?.()) return false
    emptyHand()
  } else if (strip) closeStrip()
  // Back to what is selected (SPEC v57 rule 18).
  else if (heldNow()) letGoHeld()
  else return false
  return true
}
