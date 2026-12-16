// v37 prototype (?bar): the bar at the selected object (DECISIONS v37 round 2 Q1): its name, six icons, at most two
// lists, the finish swatch (the picker opens at it, Q4) and More, which opens today's card (Q2). A door or window and a
// wall only; the tracker in the canvas moves it beside the object (Q7).
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { OPENING_PRESETS, OPENING_PRESETS_LIST, OPENING_SHAPES } from '../../core/constants'
import { duplicate } from '../../core/clipboard'
import { openingFramePart, openingLeafPart, wallSidePart } from '../../core/finishEdit'
import { resolveColor } from '../../core/finishes'
import { canTurn, turnSelection } from '../../core/groupActions'
import { openingShape } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { HouseDoc, OpeningShape, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { selectionHidden, selectionLocked, toggleHidden, toggleLocked } from '../../core/visibility'
import { EyeOffIcon, LockIcon } from '../../hud/CardRow'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { setFacadeKind, setHostPreset } from '../facade/facadeEdit'
import { hostLayer, hostPresetGroups, hostTakesNone, wallHost } from '../facade/card/patternHost'
import { PRESETS, presetOf as facadePresetOf } from '../facade/card/presets'
import { editOpening, placedOf } from '../openings/edit'
import { FILL_LABELS, OPENING_LABELS } from '../openings/placement'
import { cardPatch, presetOf } from '../openings/spec'
import { arcOf } from '../walls/arc'
import { outsideSide } from '../walls/thickness'
import { pitchedRoofsOf, roofCoversWall } from '../walls/toRoof'
import { setToRoof } from '../walls/toRoofEdit'
import { BAR_KINDS, BAR_ON } from './barFlag'
import { closeTopmost, setBarElement, useBar, type BarMenu } from './barStore'
import './bar.css'

const SVG = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

const ICONS = {
  left: (
    <svg {...SVG}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
      <path d="M3.5 3.5v5h5" />
    </svg>
  ),
  right: (
    <svg {...SVG}>
      <path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1l2.6 2.6" />
      <path d="M20.5 3.5v5h-5" />
    </svg>
  ),
  duplicate: (
    <svg {...SVG}>
      <rect x="9" y="9" width="11.5" height="11.5" rx="2" />
      <path d="M5.5 15h-1a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5v1" />
    </svg>
  ),
  delete: (
    <svg {...SVG}>
      <path d="M4 6.5h16M9.5 6.5V4h5v2.5M18 6.5l-.9 13.5H6.9L6 6.5M10 10.5v6M14 10.5v6" />
    </svg>
  ),
  more: (
    <svg {...SVG}>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </svg>
  ),
}

const SHAPE_LABELS: Record<OpeningShape, string> = { rect: 'Rect', arch: 'Arch', round: 'Round' }

/** The screen's room above and below the bar, between the top bar and the tool bar. */
function roomAround(bar: Element | null): { above: number; below: number } {
  const rect = bar?.getBoundingClientRect()
  if (!rect) return { above: 0, below: 0 }
  const ceiling = document.querySelector('.cluster')?.getBoundingClientRect().bottom ?? 0
  const floor = document.querySelector('.toolbar')?.getBoundingClientRect().top ?? window.innerHeight
  return { above: rect.top - ceiling, below: floor - rect.bottom }
}

function IconButton({ label, keys, pressed, disabled, onClick, children }: { label: string; keys: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="sel-bar-icon" aria-label={label} title={`${label} (${keys})`} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

/** Turn left and right, Duplicate, Delete, Hide and Lock: today's card rows, as icons. */
function Actions() {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  // A door or window turns with its wall, so it cannot turn alone.
  const turnable = useMemo(() => canTurn(doc, selected), [doc, selected])
  const hidden = selected.length > 0 && selected.every((one) => selectionHidden(one))
  const locked = selected.length > 0 && selected.every((one) => selectionLocked(one))
  return (
    <div className="sel-bar-group">
      <IconButton label="Turn left" keys="Shift+R" disabled={!turnable} onClick={() => void turnSelection('left')}>
        {ICONS.left}
      </IconButton>
      <IconButton label="Turn right" keys="R" disabled={!turnable} onClick={() => void turnSelection('right')}>
        {ICONS.right}
      </IconButton>
      <IconButton label="Duplicate" keys="Ctrl+D" onClick={duplicate}>
        {ICONS.duplicate}
      </IconButton>
      <IconButton label="Delete" keys="Del" onClick={() => useHouse.getState().deleteSelection()}>
        {ICONS.delete}
      </IconButton>
      <IconButton label="Hide" keys="H" pressed={hidden} onClick={() => toggleHidden()}>
        <EyeOffIcon />
      </IconButton>
      <IconButton label="Lock" keys="L" pressed={locked} onClick={() => toggleLocked()}>
        <LockIcon />
      </IconButton>
    </div>
  )
}

interface SlotProps {
  menu: BarMenu
  /** the button that opens the slot's panel, given whether it is open and how to toggle it */
  trigger: (open: boolean, toggle: (event: MouseEvent<HTMLButtonElement>) => void) => ReactNode
  /** a picker (the finishes) rather than a short list */
  wide?: boolean
  /** the panel's right edge on the button's, for the bar's last buttons */
  alignEnd?: boolean
  children: ReactNode
}

/** A button with a panel under it or over it, whichever side of the bar has more room; one panel open at a time. */
function Slot({ menu, trigger, wide = false, alignEnd = false, children }: SlotProps) {
  const open = useBar((s) => s.menu === menu)
  const [room, setRoom] = useState({ up: true, height: 320 })
  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    if (!open) {
      const { above, below } = roomAround(event.currentTarget.closest('.sel-bar'))
      // Over the bar while there is fair room there, so the panel does not cover the object the bar belongs to.
      const up = above >= 260 || above >= below
      setRoom({ up, height: Math.max(160, (up ? above : below) - 20) })
    }
    useBar.getState().setMenu(open ? null : menu)
  }
  return (
    <div className="sel-bar-slot">
      {trigger(open, toggle)}
      {open ? (
        <div className={wide ? 'sel-bar-pop wide' : 'sel-bar-pop'} data-dir={room.up ? 'up' : 'down'} data-align={alignEnd ? 'end' : 'start'} style={{ maxHeight: room.height }}>
          {children}
        </div>
      ) : null}
    </div>
  )
}

/** A short list under a labelled button: "Type · Small window ▾". */
function Drop({ menu, label, value, children }: { menu: BarMenu; label: string; value: string; children: ReactNode }) {
  return (
    <Slot
      menu={menu}
      trigger={(open, toggle) => (
        <button type="button" className="sel-bar-drop" aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${value}`} onClick={toggle}>
          <span className="sel-bar-drop-label">{label}</span>
          <span className="sel-bar-drop-value">{value}</span>
          <span className="sel-bar-chevron" aria-hidden="true">
            ▾
          </span>
        </button>
      )}
    >
      <div className="sel-bar-menu" role="menu" aria-label={label}>
        {children}
      </div>
    </Slot>
  )
}

function Choice({ checked, onPick, children }: { checked: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className="sel-bar-choice"
      onClick={() => {
        useBar.getState().setMenu(null)
        onPick()
      }}
    >
      {children}
    </button>
  )
}

/** The finish swatch: the part's colours side by side; the picker opens at it (DECISIONS v37 round 2 Q4). */
function Swatch({ parts, colors, pickerKey }: { parts: PickerPart[]; colors: string[]; pickerKey: string }) {
  return (
    <Slot
      menu="finish"
      wide
      alignEnd
      trigger={(open, toggle) => (
        <button type="button" className="sel-bar-swatch" aria-haspopup="dialog" aria-expanded={open} aria-label="Finish and colour" title="Finish and colour" onClick={toggle}>
          <span className="sel-bar-swatch-face" style={{ background: colors.length > 1 ? `linear-gradient(90deg, ${colors[0]} 50%, ${colors[1]} 50%)` : colors[0] }} />
        </button>
      )}
    >
      <FinishPicker key={pickerKey} parts={parts} />
    </Slot>
  )
}

function MoreButton() {
  const more = useBar((s) => s.more)
  return (
    <button type="button" className="sel-bar-more" aria-pressed={more} title="More: everything else on today's card" onClick={() => useBar.getState().setMore(!more)}>
      {ICONS.more}
      <span>More</span>
    </button>
  )
}

const finishColor = (doc: HouseDoc, part: PickerPart['part']) => {
  const finish = part?.read(doc)
  return finish ? resolveColor(finish.color) : 'transparent'
}

function OpeningBar({ id }: { id: string }) {
  const doc = useHouse((s) => s.doc)
  const opening = doc.openings[id]
  if (!opening) return null
  const { spec } = placedOf(opening)
  const preset = presetOf(spec)
  const shape = openingShape(spec)
  // The card's own path: a door fill makes a round opening a rectangle and says so.
  const change = (patch: Partial<OpeningSpec>) => {
    const asked = cardPatch(spec, patch)
    if (asked.toast) useUI.getState().toast(asked.toast)
    if (asked.spec !== spec) editOpening(id, asked.spec)
  }
  const frame: PickerPart = { key: 'frame', label: 'Frame', part: openingFramePart(id) }
  const isDoor = opening.fill === 'door' || opening.fill === 'doubleDoor'
  const parts = isDoor ? [{ key: 'door', label: 'Door', part: openingLeafPart(id) }, frame] : [frame]
  return (
    <>
      <span className="sel-bar-name">{preset ? OPENING_LABELS[preset] : FILL_LABELS[spec.fill]}</span>
      <Actions />
      <span className="sel-bar-sep" aria-hidden="true" />
      <Drop menu="type" label="Type" value={preset ? OPENING_LABELS[preset] : 'Custom'}>
        {OPENING_PRESETS_LIST.map((option) => (
          <Choice key={option} checked={option === preset} onPick={() => editOpening(id, structuredClone(OPENING_PRESETS[option]))}>
            {OPENING_LABELS[option]}
          </Choice>
        ))}
      </Drop>
      <Drop menu="shape" label="Shape" value={SHAPE_LABELS[shape]}>
        {OPENING_SHAPES.map((option) => (
          <Choice key={option} checked={option === shape} onPick={() => option !== shape && change({ shape: option })}>
            {SHAPE_LABELS[option]}
          </Choice>
        ))}
      </Drop>
      {opening.fill === 'none' ? null : <Swatch parts={parts} colors={parts.map(({ part }) => finishColor(doc, part))} pickerKey={id} />}
      <MoreButton />
    </>
  )
}

function WallBar({ id }: { id: string }) {
  const doc = useHouse((s) => s.doc)
  const wall = doc.walls[id]
  if (!wall) return null
  // The facade list is for the outside face (the side with no room), Side A when that cannot be told.
  const side = outsideSide(doc, wall) ?? 'left'
  const host = wallHost(id, side)
  const facade = hostLayer(doc, host)
  const current = facadePresetOf(facade)
  const facadeName = !facade ? 'None' : (current?.name ?? 'Pattern')
  const pickFacade = (preset: string | null) => {
    if (preset !== null) setHostPreset(host, preset)
    else setFacadeKind(id, side, null)
  }
  // Offered where the card offers it (SPEC v15 rule 17).
  const roofOffered = Boolean(wall.toRoof) || roofCoversWall(doc, wall) || (arcOf(wall) !== null && pitchedRoofsOf(doc, wall).length > 0)
  const parts: PickerPart[] = [
    { key: 'left', label: 'Side A', part: wallSidePart(id, 'left') },
    { key: 'right', label: 'Side B', part: wallSidePart(id, 'right') },
  ]
  return (
    <>
      <span className="sel-bar-name">Wall</span>
      <Actions />
      <span className="sel-bar-sep" aria-hidden="true" />
      <Drop menu="facade" label={side === 'left' ? 'Facade A' : 'Facade B'} value={facadeName}>
        {hostTakesNone(host) ? (
          <Choice checked={!facade} onPick={() => pickFacade(null)}>
            None
          </Choice>
        ) : null}
        {hostPresetGroups(host).map((group) => (
          <div key={group} className="sel-bar-menu-group" role="group" aria-label={group}>
            <span className="sel-bar-menu-heading">{group}</span>
            {PRESETS.filter((preset) => preset.group === group).map((preset) => (
              <Choice key={preset.name} checked={preset === current} onPick={() => pickFacade(preset.name)}>
                {preset.name}
              </Choice>
            ))}
          </div>
        ))}
      </Drop>
      {roofOffered ? (
        <button type="button" className="sel-bar-drop" aria-pressed={Boolean(wall.toRoof)} title="The wall's top follows the roof's underside" onClick={() => setToRoof(id, !wall.toRoof)}>
          Up to roof
        </button>
      ) : null}
      <Swatch parts={parts} colors={parts.map(({ part }) => finishColor(doc, part))} pickerKey={id} />
      <MoreButton />
    </>
  )
}

function Bar() {
  const selection = useUI((s) => s.selection)
  // A selection whose object is gone (an undo took it) shows no bar rather than an empty one.
  const exists = useHouse((s) => (selection?.kind === 'opening' ? selection.id in s.doc.openings : selection?.kind === 'wall' ? selection.id in s.doc.walls : false))
  // Esc closes an open list, then More, before it drops the selection.
  useToolKey('Escape', closeTopmost, true)
  // A press anywhere off the bar closes its open list, as a click away closes any popover.
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!useBar.getState().menu) return
      if (event.target instanceof Node && document.querySelector('.sel-bar')?.contains(event.target)) return
      useBar.getState().setMenu(null)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [])
  if (!selection || selection.kind === 'room' || !exists) return null
  return (
    <div ref={setBarElement} className="sel-bar" role="toolbar" aria-label="Selected object">
      {selection.kind === 'opening' ? <OpeningBar id={selection.id} /> : <WallBar id={selection.id} />}
    </div>
  )
}

/** Shown under the select tool, out of edit mode, for one selected door, window or wall, and only with `?bar`. */
export function SelectionBar() {
  const shown = useUI(
    (s) => BAR_ON && s.tool === 'select' && !s.editing && s.viewing === null && s.selected.length === 1 && s.selection !== null && BAR_KINDS.has(s.selection.kind),
  )
  return shown ? <Bar /> : null
}
