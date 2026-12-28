import { useEffect } from 'react'
import { isLotEmpty } from './bulldoze'
import { copyText, duplicate, pasteText, rememberCopy, selectAll } from './clipboard'
import { TOOL_IDS } from './constants'
import { canTurnSelection, cancelPlacing, turnSelection, usePlacing } from './groupActions'
import { stepActiveLevel } from './levels'
import { watchAlt } from './noSnap'
import { useHouse } from './store'
import { resetRoom } from '../features/rooms/roomEdit'
import { emitToolKey, emitTypedKey } from './toolKeys'
import { takeTool } from '../features/bar/barStore'
import { enterBar } from '../features/bar/enterBar'
import { isTypingTarget } from './typing'
import { isEditing, useUI } from './ui'
import { toggleHidden, toggleLocked } from './visibility'
import { stepElevationSide, togglePlan } from '../features/view/cameraMode'
import { enterView, leaveView, stepViewSlice } from '../features/view/view'
import { escapeFreesPointer } from '../scene/walk/pointerLock'
import { tools } from '../hud/tools'

type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'repeat' | 'target' | 'preventDefault'
>

/** The tool a number key picks: 1 to 9 the first nine, 0 the tenth (SPEC v10 Q5). */
const toolForKey = (key: string) => (/^[0-9]$/.test(key) ? TOOL_IDS[(Number(key) + 9) % 10] : undefined)

/** v14: the keys a size is typed with (SPEC v14 rule 11), offered to the drawing tools before anything else. */
const TYPED_KEY = /^[0-9.xcm]$/

/** M picks the measure tool once a feature has registered it (SPEC v14 rule 12). */
const hasMeasure = () => tools.some((tool) => tool.id === 'measure')

const asElement = (target: EventTarget | null) => target as Partial<HTMLElement> | null

/** v55: the inputs one moves or presses and does not type in: Escape is not theirs (SPEC v55 rule 51). */
const UNTYPED = ['color', 'range', 'checkbox', 'radio']
const escapesInput = (event: KeyPress) => event.key === 'Escape' && UNTYPED.includes((event.target as Partial<HTMLInputElement> | null)?.type ?? '')

/** What Delete does once the active tool has passed on it: hovered node, else the node a finger picked, else selection. */
function deleteTarget(): void {
  const { hoveredNode, pickedNode } = useUI.getState()
  const house = useHouse.getState()
  const { selection } = useUI.getState()
  // v20 rule 5: a finger has no hover, so the node it tapped stands in for it.
  const node = hoveredNode ?? (isEditing(useUI.getState()) ? pickedNode : null)
  if (node) house.deleteShapeNode(node.kind, node.id, node.index)
  // A room is derived and cannot be removed: Delete puts it back to oak and chalk, or does nothing.
  else if (selection?.kind === 'room') resetRoom(selection)
  else house.deleteSelection()
}

// The clipboard. It goes through the DOM copy, cut and paste events, which need no permission. By the
// Clipboard API spec they fire on Ctrl+C, X and V with no text selected (not checked in a browser
// here), so keydown leaves those keys alone. Should no event follow the key, navigator.clipboard does
// the job: the timer can only run after the key's own default action, where the event is fired.

type ClipboardAction = 'copy' | 'cut' | 'paste'
type ClipboardPress = Pick<ClipboardEvent, 'clipboardData' | 'target' | 'preventDefault'>

let fallback: ReturnType<typeof setTimeout> | undefined

/** Whether the clipboard keys are the house's: under the select tool, with no text being copied. */
function houseClipboard(action: ClipboardAction): boolean {
  // View mode borrows the select tool but edits nothing.
  const { tool, viewing } = useUI.getState()
  if (tool !== 'select' || viewing) return false
  return action === 'paste' || globalThis.getSelection?.()?.isCollapsed !== false
}

/** Copies the group; `write` puts the text on the clipboard, and a cut deletes only once it is there. */
function copyGroup(cut: boolean, write: (text: string) => void | Promise<void>): void {
  const copy = copyText(useHouse.getState().doc, useUI.getState().selected)
  if (!copy) return
  const done = () => {
    rememberCopy(copy)
    if (!cut) return
    // Doors and windows left out of the copy stay: a paste could not bring them back.
    const { doc } = useHouse.getState()
    const ui = useUI.getState()
    const walls = new Set(ui.selected.flatMap((one) => (one.kind === 'wall' ? [one.id] : [])))
    const lone = ui.selected.length === 1
    ui.setSelected(ui.selected.filter((one) => one.kind !== 'opening' || lone || walls.has(doc.openings[one.id]?.wallId)))
    // A cut takes the objects, never a node a finger picked (which deleteSelection would take first).
    ui.setPickedNode(null)
    useHouse.getState().deleteSelection()
  }
  const written = write(copy.text)
  if (written) void written.then(done, () => useUI.getState().toast('The browser did not allow copying'))
  else done()
}

export function handleClipboard(action: ClipboardAction, event: ClipboardPress): void {
  clearTimeout(fallback)
  const data = event.clipboardData
  if (!data || isTypingTarget(event.target) || !houseClipboard(action)) return
  if (action === 'paste') {
    event.preventDefault()
    pasteText(data.getData('text/plain'))
    return
  }
  // Written inside the event, as clipboardData must be.
  copyGroup(action === 'cut', (text) => {
    data.setData('text/plain', text)
    event.preventDefault()
  })
}

function clipboardWithoutEvent(action: ClipboardAction): void {
  const clipboard = globalThis.navigator?.clipboard
  if (!clipboard || !houseClipboard(action)) return
  if (action === 'paste') {
    void clipboard.readText().then(
      // The browser may answer after V was pressed; view mode places nothing.
      (text) => void (useUI.getState().viewing || pasteText(text)),
      () => useUI.getState().toast('The browser did not allow pasting'),
    )
  } else copyGroup(action === 'cut', (text) => clipboard.writeText(text))
}

const CLIPBOARD_KEYS: Record<string, ClipboardAction> = { c: 'copy', x: 'cut', v: 'paste' }

/** Ctrl or Cmd with C, X, V, D or A, under the select tool; false when the key is not one of these. */
function groupShortcut(key: string, event: KeyPress): boolean {
  if (event.shiftKey || useUI.getState().tool !== 'select') return false
  if (key === 'd' || key === 'a') {
    // The browser's own bookmark and select all, taken over only when there is something to act on.
    if (key === 'd' ? useUI.getState().selected.length === 0 : isLotEmpty(useHouse.getState().doc)) return false
    event.preventDefault()
    if (!event.repeat) (key === 'd' ? duplicate : selectAll)()
    return true
  }
  const action = CLIPBOARD_KEYS[key]
  if (!action) return false
  clearTimeout(fallback)
  if (!event.repeat) fallback = setTimeout(() => clipboardWithoutEvent(action))
  return true
}

/** Whether a key was pressed with nothing focused, or on the 3D view or its wrapper. One with no target at all (a test's) counts as that. */
function onThePage(target: EventTarget | null): boolean {
  const element = asElement(target)
  if (!element || element.tagName === 'BODY' || element.tagName === 'HTML' || element.tagName === 'CANVAS') return true
  // The view's wrappers hold the canvas; no control of the HUD does.
  return element.tagName === 'DIV' && !!element.querySelector?.('canvas')
}

/**
 * Whether a Tab pressed here is edit mode's: on the page, or on the Edit button itself, so that a click on it does not take
 * Tab away. On any other control of the HUD, Tab is the browser's, to move the focus on.
 */
const tabIsEditMode = (target: EventTarget | null) => onThePage(target) || asElement(target)?.dataset?.editModeSwitch !== undefined

/**
 * Tab switches edit mode under the select tool (SPEC v9 Q2, Q14), except while a group is being placed or
 * the focus is on a HUD control other than the Edit button. Anywhere else Tab is the browser's, to move the focus.
 */
function tabKey(event: KeyPress): void {
  const ui = useUI.getState()
  if (ui.tool !== 'select' || usePlacing.getState().placing || !tabIsEditMode(event.target)) return
  event.preventDefault()
  // Held down, it stays where the first press put it.
  if (!event.repeat) ui.setEditing(!ui.editing)
}

/** Escape in edit mode: a drag in progress is given up first; otherwise edit mode is left and the selection kept. */
function editEscape(): void {
  if (!emitToolKey('Escape')) useUI.getState().setEditing(false)
}

/** R turns the selection right a quarter, Shift+R left (SPEC v9 Q8); nothing when it cannot turn. */
function turnKey(shift: boolean): void {
  if (usePlacing.getState().placing || !canTurnSelection()) return
  turnSelection(shift ? 'left' : 'right')
}

/** View mode's keys: leave, pick the slice, or look around. Every other key does nothing. */
function viewKey(key: string, event: KeyPress): void {
  if (event.ctrlKey || event.metaKey || event.repeat) return
  const ui = useUI.getState()
  const tool = toolForKey(key)
  if (tool) {
    leaveView()
    takeTool(tool)
    return
  }
  switch (key) {
    case 'v':
      leaveView()
      break
    case 'Escape':
      // v14: in Walk, the Esc that freed the pointer only frees it; the next one leaves (SPEC v14 rule 9).
      if (ui.cameraMode === 'walk' && escapeFreesPointer()) break
      leaveView()
      break
    case 'PageUp':
      event.preventDefault()
      stepViewSlice(1)
      break
    case 'PageDown':
      event.preventDefault()
      stepViewSlice(-1)
      break
    case 't':
      togglePlan()
      break
    case 'b':
      ui.toggleFocusBlur()
      break
    // v14: Elevation turns to the next side round the house; in Walk the arrows walk (the rig's own keys).
    case 'ArrowLeft':
    case 'ArrowRight':
      if (ui.cameraMode !== 'elevation') break
      event.preventDefault()
      stepElevationSide(key === 'ArrowLeft' ? -1 : 1)
      break
  }
}

/**
 * v56 (SPEC v56 rule 11): a key with Alt held. Alt goes with what is placed or dragged, so the keys that serve it are heard as ever:
 * a typed size, Enter, Backspace, Escape and R; in Elevation the arrows. True for one that is no concern of the game's, or is done with.
 */
function altKey(key: string, event: KeyPress): boolean {
  if (event.ctrlKey || event.metaKey) return true
  if (useUI.getState().viewing) return !key.startsWith('Arrow')
  if (key === 'Escape' || key === 'r') return false
  if (event.repeat) return true
  if (TYPED_KEY.test(key)) emitTypedKey(key)
  // A focused button handles Enter itself, with Alt as without.
  else if (key === 'Backspace' || (key === 'Enter' && asElement(event.target)?.tagName !== 'BUTTON')) emitToolKey(key)
  return true
}

export function handleKeyDown(event: KeyPress): void {
  if (isTypingTarget(event.target) && !escapesInput(event)) return
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (event.altKey && altKey(key, event)) return
  if (useUI.getState().viewing) return viewKey(key, event)

  if (event.ctrlKey || event.metaKey) {
    if (groupShortcut(key, event)) return
    if (key === 'z' && !event.shiftKey) useHouse.getState().undo()
    else if (key === 'z' || (key === 'y' && !event.shiftKey)) useHouse.getState().redo()
    else return // every other Ctrl combination belongs to the browser
    event.preventDefault()
    return
  }

  if (key === 'Tab') return tabKey(event)

  // Holding a key down repeats undo and redo only.
  if (event.repeat) return

  // A drawing with points takes the keys of a typed size first (SPEC v14 rule 11): then they do nothing else.
  if (TYPED_KEY.test(key) && emitTypedKey(key)) return

  const ui = useUI.getState()
  const tool = toolForKey(key)
  if (tool) {
    takeTool(tool)
    return
  }

  switch (key) {
    case 'Escape':
      // Escape drops a group being placed, and nothing else.
      if (usePlacing.getState().placing) cancelPlacing()
      else if (isEditing(ui)) editEscape()
      else emitToolKey('Escape')
      break
    case 'Enter':
      // A focused button handles Enter itself. v55: one that nothing had a use for takes the focus to the bar or the strip
      // (SPEC v55 rule 52), but not away from something of the HUD that has it.
      if (asElement(event.target)?.tagName !== 'BUTTON' && !emitToolKey('Enter') && onThePage(event.target)) enterBar()
      break
    case 'r':
      // The select tool's R is its own; the other tools hear theirs (the opening tool's flip, the roof tool's ridge).
      if (ui.tool === 'select' && ui.selected.length > 0) turnKey(event.shiftKey)
      else emitToolKey('R')
      break
    // v15: N picks the railing tool (every number is taken); R is the select tool's turn and the roof's ridge.
    case 'n':
      if (tools.some((tool) => tool.id === 'railing')) takeTool('railing')
      break
    // v18: F picks the furniture tool (SPEC v18 rule 4).
    case 'f':
      if (tools.some((tool) => tool.id === 'furniture')) ui.setTool('furniture')
      break
    // v19: O picks the site tool (SPEC v19 rule 9).
    case 'o':
      if (tools.some((tool) => tool.id === 'site')) ui.setTool('site')
      break
    case 'Backspace':
      event.preventDefault()
      if (!emitToolKey('Backspace')) deleteTarget()
      break
    case 'Delete':
      event.preventDefault()
      deleteTarget()
      break
    case 'PageUp':
      event.preventDefault()
      stepActiveLevel(1)
      break
    case 'PageDown':
      event.preventDefault()
      stepActiveLevel(-1)
      break
    case 't':
      togglePlan()
      break
    case 'h':
      if (ui.selected.length > 0) toggleHidden()
      break
    case 'l':
      if (ui.selected.length > 0) toggleLocked()
      break
    case 'm':
      if (hasMeasure()) ui.setTool('measure')
      break
    case 'c':
      ui.cycleCutaway()
      break
    case 'b':
      ui.toggleFocusBlur()
      break
    case 'g':
      ui.toggleGrid()
      break
    case 'v':
      enterView()
      break
  }
}

/**
 * A right click takes back a point: the last one of a shape being drawn, else the
 * hovered one in edit mode, where points show. Unlike Backspace it never deletes the selection.
 */
export function handleRightClick(): void {
  if (useUI.getState().viewing) return
  if (usePlacing.getState().placing) return cancelPlacing()
  if (emitToolKey('Backspace')) return
  const { hoveredNode } = useUI.getState()
  if (hoveredNode && isEditing(useUI.getState())) useHouse.getState().deleteShapeNode(hoveredNode.kind, hoveredNode.id, hoveredNode.index)
}

/** A right press that travelled further than this was a camera orbit, not a click. */
const RIGHT_CLICK_SLOP_PX = 4

/** Right clicks on the 3D view. Captured on the window, so the camera controls cannot swallow them. */
export function useRightClick(): void {
  useEffect(() => {
    let start: { x: number; y: number } | null = null
    const down = (event: PointerEvent) => {
      start = event.button === 2 && event.target instanceof HTMLCanvasElement ? { x: event.clientX, y: event.clientY } : null
    }
    const up = (event: PointerEvent) => {
      if (event.button !== 2 || !start) return
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
      start = null
      if (moved <= RIGHT_CLICK_SLOP_PX) handleRightClick()
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
    }
  }, [])
}

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const copy = (event: ClipboardEvent) => handleClipboard('copy', event)
    const cut = (event: ClipboardEvent) => handleClipboard('cut', event)
    const paste = (event: ClipboardEvent) => handleClipboard('paste', event)
    const unwatchAlt = watchAlt()
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('copy', copy)
    document.addEventListener('cut', cut)
    document.addEventListener('paste', paste)
    return () => {
      unwatchAlt()
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('copy', copy)
      document.removeEventListener('cut', cut)
      document.removeEventListener('paste', paste)
    }
  }, [])
}
