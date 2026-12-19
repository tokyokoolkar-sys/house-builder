// The finish picker every card shares: a part switch when the object has several parts, a Finish row of
// small tiles (one per kind), and a Colour row (the palette, the house's recent customs, "Custom…"). v40: and a
// Texture row (SPEC v40 rule 3), which stands in place of the Finish and Colour rows while a texture is on.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PALETTE_COLORS, PALETTE_HEX } from '../core/constants'
import { setPartColor, setPartKind, type AnyFinish, type FinishPart } from '../core/finishEdit'
import { isPaletteColor, resolveColor, type FinishFamily } from '../core/finishes'
import { useHouse } from '../core/store'
import type { ColorRef } from '../core/types'
import { untextured } from '../features/catalog/catalogRules'
import { TextureRow } from '../features/catalog/TextureRow'
import { finishThumbnail } from '../features/finishes/thumbnails'
import { customChipKey } from './chipKey'
import { OptionButton, OptionGroup } from './controls'
import { kindLabel } from './finishLabels'
import './finish.css'

const colorName = (color: ColorRef) => (isPaletteColor(color) ? kindLabel(color) : color)

interface TilesProps {
  family: FinishFamily
  kinds: readonly string[]
  /** the kind now pressed */
  kind: string
  /** the colour the tiles are shown in */
  color: ColorRef
  /** a tile's own colour, where each should show its natural look (the floor tool) */
  colorFor?: (kind: string) => ColorRef
  onKind: (kind: string) => void
  /** the row's heading; absent = "Finish" (v19: the floor tool's ground finishes have their own, "Ground") */
  label?: string
}

/** The Finish row. A tile is the kind's pattern multiplied over the colour; a plain kind shows the colour alone. */
export function FinishTiles({ family, kinds, kind, color, colorFor, onKind, label = 'Finish' }: TilesProps) {
  return (
    <OptionGroup label={label}>
      <div className="finish-tiles">
        {kinds.map((option) => {
          const thumbnail = finishThumbnail(family, option)
          return (
            <button
              key={option}
              type="button"
              className="finish-tile"
              aria-pressed={option === kind}
              title={kindLabel(option)}
              onClick={() => onKind(option)}
            >
              <span className="finish-tile-face" style={{ background: resolveColor(colorFor ? colorFor(option) : color) }}>
                {thumbnail ? <img src={thumbnail} alt="" /> : null}
              </span>
              <span>{kindLabel(option)}</span>
            </button>
          )
        })}
      </div>
    </OptionGroup>
  )
}

interface ColourRowProps {
  color: ColorRef
  /** the house's recent custom colours; omitted for a palette-only row */
  customs?: readonly string[]
  onColor: (color: ColorRef) => void
}

/** "Custom…" opens the native colour picker and commits only when it closes (`change`, not `input`). */
function CustomButton({ color, onColor }: { color: ColorRef; onColor: (color: ColorRef) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(onColor)
  useEffect(() => {
    latest.current = onColor
  })
  useEffect(() => {
    const element = input.current
    if (!element) return
    // React's onChange is the `input` event, which fires while the picker is still open.
    const commit = () => latest.current(element.value as ColorRef)
    element.addEventListener('change', commit)
    return () => element.removeEventListener('change', commit)
  }, [])
  return (
    <label className="finish-custom">
      Custom…
      <input ref={input} type="color" className="visually-hidden" aria-label="Custom colour" defaultValue={resolveColor(color)} />
    </label>
  )
}

export function ColourRow({ color, customs, onColor }: ColourRowProps) {
  // A colour in neither list (a migrated cream frame) is shown as one more chip, first among the customs.
  const extra = customs && !isPaletteColor(color) && !customs.includes(color) ? [color] : []
  const custom = [...extra, ...(customs ?? [])]
  const chip = (key: string, value: ColorRef, hex: string) => (
    <button
      key={key}
      type="button"
      className="finish-chip"
      style={{ background: hex }}
      aria-pressed={value === color}
      aria-label={colorName(value)}
      title={colorName(value)}
      onClick={() => onColor(value)}
    />
  )
  return (
    <OptionGroup label="Colour">
      <div className="finish-chips">
        {PALETTE_COLORS.map((name) => chip(name, name, PALETTE_HEX[name]))}
        {custom.map((hex, index) => chip(customChipKey(hex, index), hex as ColorRef, hex))}
        {customs ? <CustomButton color={color} onColor={onColor} /> : null}
      </div>
    </OptionGroup>
  )
}

interface ControlsProps {
  family: FinishFamily
  kinds: readonly string[]
  finish: AnyFinish
  onKind: (kind: string) => void
  onColor: (color: ColorRef) => void
  customs?: readonly string[]
}

/** The Finish and Colour rows for one finish, with the edits left to the caller (the paint card, the floor tool). */
export function FinishControls({ family, kinds, finish, onKind, onColor, customs }: ControlsProps) {
  return (
    <>
      <FinishTiles family={family} kinds={kinds} kind={finish.kind} color={finish.color} onKind={onKind} />
      <ColourRow color={finish.color} customs={customs} onColor={onColor} />
    </>
  )
}

export interface PickerPart {
  key: string
  /** the switch's label */
  label: string
  /** undefined while there is nothing to edit (a lower band that is off) */
  part?: FinishPart
  /** controls above the finish rows, such as the lower band's switch and height */
  header?: ReactNode
  /** v40: no Texture row (a facade screen or pattern, which draws its kind); a texture it has is not shown */
  noTexture?: boolean
}

interface PickerProps {
  parts: readonly PickerPart[]
  /** told when the user picks another part, e.g. so a lower band knows which side was last chosen */
  onPart?: (key: string) => void
}

/** The part switch (only when there are several parts) and the finish rows of the chosen part, edited in place. */
export function FinishPicker({ parts, onPart }: PickerProps) {
  const [chosen, setChosen] = useState(parts[0]?.key)
  const customs = useHouse((s) => s.doc.customColors)
  const active = parts.find((p) => p.key === chosen) ?? parts[0]
  const read = useHouse((s) => (active?.part ? active.part.read(s.doc) : undefined))
  // An unset part (a slab edge as the ceiling below) shows its stand-in untextured, as a pick on it starts from (v40);
  // v42: one drawn whole (a wall's ends as its outside face) shows it whole.
  const unset = useHouse((s) => active?.part?.unset?.(s.doc) === true && !active.part.standInWhole)
  const finish = useMemo(() => (read && unset ? untextured(read) : read), [read, unset])
  if (!active) return null
  const part = active.part
  return (
    <div className="finish-picker">
      {parts.length > 1 ? (
        <OptionGroup label="Part">
          {parts.map((p) => (
            <OptionButton
              key={p.key}
              selected={p.key === active.key}
              onClick={() => {
                setChosen(p.key)
                onPart?.(p.key)
              }}
            >
              {p.label}
            </OptionButton>
          ))}
        </OptionGroup>
      ) : null}
      {active.header}
      {part && finish ? (
        <>
          {finish.texture && !active.noTexture ? null : (
            <FinishControls
              family={part.family}
              kinds={part.kinds}
              finish={finish}
              customs={customs}
              onKind={(kind) => setPartKind(part, kind)}
              onColor={(color) => setPartColor(part, color)}
            />
          )}
          {/* Keyed by part: switching parts is another row, which closes a panel the last one opened. */}
          {active.noTexture ? null : <TextureRow key={active.key} part={part} finish={finish} />}
        </>
      ) : null}
    </div>
  )
}
