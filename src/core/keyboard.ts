import { useEffect } from 'react'
import { TOOL_IDS } from './constants'
import { useHouse } from './store'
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
  if (hoveredNode) house.deleteShapeNode(hoveredNode.kind, hoveredNode.id, hoveredNode.index)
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

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
