// v36 (SPEC v36 rule 13): the cell editor's typed numbers: the cell's box, and the selected part's place, size, angles,
// material, colour and holes. Each settled value is one undo step of the house.
import { useState } from 'react'
import { FACADE_MATERIAL_KINDS, FACADE_PATTERN as L } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { CellPart, FacadeCell } from '../../../core/types'
import { OptionButton, OptionGroup } from '../../../hud/controls'
import { ColourRow } from '../../../hud/FinishPicker'
import type { FieldRule } from '../../../hud/fieldValue'
import type { CellEditorTarget } from '../editorStore'
import { editCell, editPartColor, setCellSize, setHoles, setMaterialKind, setPart, type PartField } from './cellEdit'
import { cancelOutline, finishOutline, MATERIAL_LABELS, PART_LABELS, startOutline, useEditorView } from './editorView'
import { numberHandlers, shownNumber } from './typedNumber'

interface TypedNumberProps {
  /** the short label shown over the box */
  label: string
  /** the accessible name, e.g. "Part width" */
  name: string
  unit?: string
  value: number
  rule: FieldRule
  onCommit: (value: number) => void
}

/** A number typed in a small box: a draft while typing, settled on Enter or leaving it (typedNumber). */
export function TypedNumber({ label, name, unit, value, rule, onCommit }: TypedNumberProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const handlers = numberHandlers({ value, rule, onCommit, draft, setDraft })
  return (
    <label className="cell-number">
      <span>
        {label}
        {unit ? <em> {unit}</em> : null}
      </span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={name}
        value={draft ?? shownNumber(value, rule)}
        onFocus={(event) => {
          handlers.onFocus()
          const input = event.currentTarget
          requestAnimationFrame(() => input.select())
        }}
        onChange={(event) => handlers.onChange(event.target.value)}
        onKeyDown={handlers.onKeyDown}
        onBlur={handlers.onBlur}
      />
    </label>
  )
}

const LENGTH: FieldRule = { min: L.partOffset.min, max: L.partOffset.max, step: 0.001 }
const SIZE: FieldRule = { min: L.partSize.min, max: L.partSize.max, step: 0.001 }
const ANGLE: FieldRule = { min: -180, max: 180, step: 1 }

const FIELDS: { key: PartField; label: string; name: string; unit: string; rule: FieldRule; undo: string }[][] = [
  [
    { key: 'x', label: 'x', name: 'Part x', unit: 'm', rule: LENGTH, undo: 'Cell: move part' },
    { key: 'y', label: 'y', name: 'Part y', unit: 'm', rule: LENGTH, undo: 'Cell: move part' },
    { key: 'z', label: 'out', name: 'Part out', unit: 'm', rule: LENGTH, undo: 'Cell: move part' },
  ],
  [
    { key: 'sx', label: 'width', name: 'Part width', unit: 'm', rule: SIZE, undo: 'Cell: size part' },
    { key: 'sy', label: 'height', name: 'Part height', unit: 'm', rule: SIZE, undo: 'Cell: size part' },
    { key: 'sz', label: 'depth', name: 'Part depth', unit: 'm', rule: SIZE, undo: 'Cell: size part' },
  ],
  [
    { key: 'yaw', label: 'turn', name: 'Part turn', unit: '°', rule: ANGLE, undo: 'Cell: turn part' },
    { key: 'pitch', label: 'tilt', name: 'Part tilt', unit: '°', rule: ANGLE, undo: 'Cell: turn part' },
    { key: 'roll', label: 'roll', name: 'Part roll', unit: '°', rule: ANGLE, undo: 'Cell: turn part' },
  ],
]

/** The cell's box: its width, height and depth; changing them never moves a part. */
export function CellSizeFields({ target, cell }: { target: CellEditorTarget; cell: FacadeCell }) {
  const sizes = [
    { key: 'w', label: 'width', name: 'Cell width', rule: { min: L.cellW.min, max: L.cellW.max, step: 0.001 } },
    { key: 'h', label: 'height', name: 'Cell height', rule: { min: L.cellH.min, max: L.cellH.max, step: 0.001 } },
    { key: 'd', label: 'depth', name: 'Cell depth', rule: { min: L.cellD.min, max: L.cellD.max, step: 0.001 } },
  ] as const
  return (
    <OptionGroup label="Cell">
      <div className="cell-numbers">
        {sizes.map(({ key, label, name, rule }) => (
          <TypedNumber
            key={key}
            label={label}
            name={name}
            unit="m"
            value={cell[key]}
            rule={rule}
            onCommit={(value) => editCell(target, 'Cell: cell size', (one) => setCellSize(one, { [key]: value }))}
          />
        ))}
      </div>
    </OptionGroup>
  )
}

function HolesFields({ target, index, part }: { target: CellEditorTarget; index: number; part: CellPart }) {
  const holes = part.holes ?? { shape: 'round', pitch: L.holePitch.default, open: L.holeOpen.default }
  const edit = (patch: Parameters<typeof setHoles>[2]) => editCell(target, 'Cell: holes', (cell) => setHoles(cell, index, patch))
  return (
    <OptionGroup label="Holes">
      <OptionButton selected={holes.shape === 'round'} onClick={() => edit({ shape: 'round' })}>
        Round
      </OptionButton>
      <OptionButton selected={holes.shape === 'square'} onClick={() => edit({ shape: 'square' })}>
        Square
      </OptionButton>
      <div className="cell-numbers">
        <TypedNumber
          label="pitch"
          name="Hole pitch"
          unit="m"
          value={holes.pitch}
          rule={{ min: L.holePitch.min, max: L.holePitch.max, step: 0.001 }}
          onCommit={(pitch) => edit({ pitch })}
        />
        <TypedNumber
          label="open"
          name="Open share"
          value={holes.open}
          rule={{ min: L.holeOpen.min, max: L.holeOpen.max, step: 0.01 }}
          onCommit={(open) => edit({ open })}
        />
      </div>
    </OptionGroup>
  )
}

/** A prism's outline: Draw outline, and while drawing, Close and Cancel. */
function OutlineButtons() {
  const drawing = useEditorView((s) => s.drawing)
  if (!drawing) {
    return (
      <OptionGroup label="Outline">
        <OptionButton selected={false} onClick={startOutline}>
          Draw outline
        </OptionButton>
      </OptionGroup>
    )
  }
  return (
    <OptionGroup label="Drawing the outline">
      <p className="cell-hint">Click points on the grid. The first point or Enter closes it; Esc cancels.</p>
      <OptionButton selected={false} disabled={drawing.length < 3} onClick={finishOutline}>
        Close
      </OptionButton>
      <OptionButton selected={false} onClick={cancelOutline}>
        Cancel
      </OptionButton>
    </OptionGroup>
  )
}

/** The selected part's numbers, material and colour. */
export function PartFields({ target, index, part }: { target: CellEditorTarget; index: number; part: CellPart }) {
  const customs = useHouse((s) => s.doc.customColors)
  return (
    <>
      <OptionGroup label={`${PART_LABELS[part.kind]} ${index + 1}`}>
        {FIELDS.map((row) => (
          <div key={row[0].key} className="cell-numbers">
            {row.map(({ key, label, name, unit, rule, undo }) => (
              <TypedNumber
                key={key}
                label={label}
                name={name}
                unit={unit}
                value={part[key]}
                rule={rule}
                onCommit={(value) => editCell(target, undo, (cell) => setPart(cell, index, { [key]: value }))}
              />
            ))}
          </div>
        ))}
      </OptionGroup>
      {part.kind === 'prism' ? <OutlineButtons /> : null}
      {part.kind === 'panel' ? <HolesFields target={target} index={index} part={part} /> : null}
      <OptionGroup label="Material">
        {FACADE_MATERIAL_KINDS.map((kind) => (
          <OptionButton
            key={kind}
            selected={part.material.kind === kind}
            onClick={() => editCell(target, 'Cell: material', (cell) => setMaterialKind(cell, index, kind))}
          >
            {MATERIAL_LABELS[kind]}
          </OptionButton>
        ))}
      </OptionGroup>
      <ColourRow color={part.material.color} customs={customs} onColor={(color) => editPartColor(target, index, color)} />
    </>
  )
}
