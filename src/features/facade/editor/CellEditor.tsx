// v36 (SPEC v36 rule 13): the cell editor. "Edit cell" (the facade card) opens it on a pattern through useCellEditor:
// a full-window view over the house, which is paused and set aside (its canvas stops drawing, its HUD and shortcuts are
// off), with its own canvas, a top bar and a side card. Done or Esc returns; it closes by itself when its pattern goes.
import { _roots } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { cancelPlacing, usePlacing } from '../../../core/groupActions'
import { useHouse } from '../../../core/store'
import type { ColorRef, FacadePattern } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { OptionButton } from '../../../hud/controls'
import { Toasts } from '../../../hud/Toasts'
import { useCellEditor, type CellEditorTarget } from '../editorStore'
import { patternAt } from './cellEdit'
import { EditorCanvas } from './EditorScene'
import { editorClipboard, editorKeyDown, GIZMO_LABELS, partNames, setGizmo, useEditorView, type Gizmo } from './editorView'
import { CellSizeFields, PartFields } from './PartFields'
import { AddParts, PartList, SavedCells } from './PartList'
import './cellEditor.css'

/** The top bar's name for the pattern: its preset's as written ("Sawtooth"; an id like "hitAndMiss" spelled out), or "Custom pattern". */
function patternName(pattern: FacadePattern): string {
  const name = pattern.preset?.trim()
  if (!name) return 'Custom pattern'
  const spaced = name.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

const GIZMO_KEYS: Record<Gizmo, string> = { translate: 'W', rotate: 'E', scale: 'R' }

/**
 * The house set aside while the editor is open: its page inert (no focus, no clicks, its HUD hidden from readers), its
 * canvas no longer drawing, a group being placed dropped and its hovered point let go. All back on close.
 */
function useHouseAside(): void {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>('main.app')
    page?.setAttribute('inert', '')
    const canvas = document.querySelector('.scene-canvas canvas') ?? document.querySelector('canvas.scene-canvas')
    const root = canvas instanceof HTMLCanvasElement ? _roots.get(canvas) : undefined
    const loop = root?.store.getState().frameloop
    root?.store.getState().setFrameloop('never')
    if (usePlacing.getState().placing) cancelPlacing()
    useUI.getState().setHoveredNode(null)
    useUI.getState().setPickedNode(null)
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      page?.removeAttribute('inert')
      if (loop) root?.store.getState().setFrameloop(loop)
      focused?.focus?.()
    }
  }, [])
}

/** The editor's keys first, on the window, so the house never hears them (editorView.editorKeyDown). */
function useEditorKeys(): void {
  useEffect(() => {
    window.addEventListener('keydown', editorKeyDown, true)
    for (const type of ['copy', 'cut', 'paste'] as const) window.addEventListener(type, editorClipboard, true)
    return () => {
      window.removeEventListener('keydown', editorKeyDown, true)
      for (const type of ['copy', 'cut', 'paste'] as const) window.removeEventListener(type, editorClipboard, true)
    }
  }, [])
}

/** Move, Turn and Size (W, E, R), snapping, and the faded repeat, over the view. */
function ViewTools() {
  const gizmo = useEditorView((s) => s.gizmo)
  const snap = useEditorView((s) => s.snap)
  const showRepeat = useEditorView((s) => s.showRepeat)
  return (
    <div className="cell-editor-tools glass" role="toolbar" aria-label="Gizmo">
      {(Object.keys(GIZMO_LABELS) as Gizmo[]).map((mode) => (
        <OptionButton key={mode} selected={gizmo === mode} title={GIZMO_KEYS[mode]} onClick={() => setGizmo(mode)}>
          {GIZMO_LABELS[mode].replace(' part', '')}
        </OptionButton>
      ))}
      <span className="cell-editor-divider" aria-hidden="true" />
      <OptionButton selected={snap} title="5 mm and 5°" onClick={() => useEditorView.setState({ snap: !snap })}>
        Snap
      </OptionButton>
      <OptionButton selected={showRepeat} onClick={() => useEditorView.setState({ showRepeat: !showRepeat })}>
        Repeat
      </OptionButton>
    </div>
  )
}

/** The side card: the cell's box, adding parts, the list, the selected part's numbers, saved cells. */
function EditorCard({ target, pattern }: { target: CellEditorTarget; pattern: FacadePattern }) {
  const selected = useEditorView((s) => s.selected)
  const { cell } = pattern
  const part = selected !== null ? cell.parts[selected] : undefined
  return (
    <aside className="options-card cell-editor-card" aria-label="Cell">
      <CellSizeFields target={target} cell={cell} />
      <AddParts count={cell.parts.length} />
      <PartList cell={cell} />
      {part && selected !== null ? <PartFields key={selected} target={target} index={selected} part={part} name={partNames(cell)[selected]} /> : <p className="cell-hint">Click a part to move, turn or size it.</p>}
      <SavedCells target={target} cell={cell} />
    </aside>
  )
}

/** The editor itself, over the whole window; nothing once its pattern is gone. */
export function CellEditorOverlay({ target }: { target: CellEditorTarget }) {
  const pattern = useHouse((s) => patternAt(s.doc, target))
  const face = useHouse((s): ColorRef | null => (target.kind === 'wall' ? (s.doc.walls[target.wallId]?.finish[target.side]?.color ?? null) : null))
  const root = useRef<HTMLDivElement>(null)
  useHouseAside()
  useEditorKeys()
  // A block body: an effect never returns a DOM call's result (OBSTACLES.md, "Save cell blanked the whole app").
  useEffect(() => {
    root.current?.focus()
  }, [])
  if (!pattern) return null
  return (
    <div ref={root} className="hud cell-editor" role="dialog" aria-modal="true" aria-label="Cell editor" tabIndex={-1}>
      <div className="cell-editor-view" onContextMenu={(event) => event.preventDefault()}>
        <EditorCanvas target={target} pattern={pattern} face={face} />
      </div>
      <header className="cell-editor-bar glass">
        <h2>
          Editing cell <span aria-hidden="true">·</span> {patternName(pattern)}
        </h2>
        <button type="button" className="cell-editor-done" title="Esc" onClick={() => useCellEditor.getState().close()}>
          Done
        </button>
      </header>
      <ViewTools />
      <EditorCard target={target} pattern={pattern} />
      <Toasts />
    </div>
  )
}

/** Mounted once beside the house (App): the editor while a pattern is being edited, over the page. */
export function CellEditor() {
  const target = useCellEditor((s) => s.target)
  const open = useHouse((s) => target !== null && patternAt(s.doc, target) !== null)
  if (!target || !open || typeof document === 'undefined') return null
  return createPortal(<CellEditorOverlay target={target} />, document.body)
}
