import { useEffect } from 'react'
import { TOOL_IDS } from './constants'
import { stepActiveLevel } from './levels'
import { useHouse } from './store'
import { resetRoom } from '../features/rooms/roomEdit'
import { emitToolKey } from './toolKeys'
import { useUI } from './ui'

type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'repeat' | 'target' | 'preventDefault'
>

const asElement = (target: EventTarget | null) => target as Partial<HTMLElement> | null

function isTypingTarget(target: EventTarget | null): boolean {
  const element = asElement(target)
  return element?.tagName === 'INPUT' || element?.tagName === 'TEXTAREA' || element?.isContentEditable === true
}

/** What Delete does once the active tool has passed on it: hovered node, else selection. */
function deleteTarget(): void {
  const { hoveredNode } = useUI.getState()
  const house = useHouse.getState()
  const { selection } = useUI.getState()
  if (hoveredNode) house.deleteShapeNode(hoveredNode.kind, hoveredNode.id, hoveredNode.index)
  // A room is derived and cannot be removed: Delete puts it back to oak and chalk, or does nothing.
  else if (selection?.kind === 'room') resetRoom(selection)
  else house.deleteSelection()
}

export function handleKeyDown(event: KeyPress): void {
  if (event.altKey || isTypingTarget(event.target)) return
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key

  if (event.ctrlKey || event.metaKey) {
    if (key === 'z' && !event.shiftKey) useHouse.getState().undo()
    else if (key === 'z' || (key === 'y' && !event.shiftKey)) useHouse.getState().redo()
    else return // every other Ctrl combination belongs to the browser
    event.preventDefault()
    return
  }

  // Holding a key down repeats undo and redo only.
  if (event.repeat) return

  const ui = useUI.getState()
  const tool = TOOL_IDS[Number(key) - 1]
  if (tool) {
    ui.setTool(tool)
    return
  }

  switch (key) {
    case 'Escape':
      emitToolKey('Escape')
      break
    case 'Enter':
      // A focused button handles Enter itself.
      if (asElement(event.target)?.tagName !== 'BUTTON') emitToolKey('Enter')
      break
    case 'r':
      emitToolKey('R')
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
      ui.toggleTopDown()
      break
    case 'c':
      ui.cycleCutaway()
      break
    case 'b':
      ui.toggleFocusBlur()
      break
  }
}

/**
 * A right click takes back a point: the last one of a shape being drawn, else the
 * hovered one. Unlike Backspace it never deletes the selection.
 */
export function handleRightClick(): void {
  if (emitToolKey('Backspace')) return
  const { hoveredNode } = useUI.getState()
  if (hoveredNode) useHouse.getState().deleteShapeNode(hoveredNode.kind, hoveredNode.id, hoveredNode.index)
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
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
