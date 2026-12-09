// The shape cards: the tool's card picks what a click places; a selected shape's card edits that shape.
import { useMemo } from 'react'
import { SHAPE_MODES, SHAPE_SIZE_MAX, SHAPE_SIZE_MIN } from '../../core/constants'
import { shapePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { FreeShape, ShapeMode } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { METRE_STEPS } from '../../scene/arrowMath'
import { detachShape } from './attach'
import { reachesRoofOrSlab } from './cutReach'
import { liftMax, ROUND_KINDS, setShapeDiameter, setShapeLift, setShapeMode, setShapeSize } from './shapeRules'
import { SHAPE_TOOL_KINDS, useShapeTool, type ShapeToolKind } from './shapeToolStore'
import './shapes.css'

const KIND_LABELS: Record<ShapeToolKind, string> = {
  box: 'Box',
  cylinder: 'Cylinder',
  wedge: 'Wedge',
  cone: 'Cone',
  sphere: 'Sphere',
  knife: 'Knife',
}
const MODE_LABELS: Record<ShapeMode, string> = { solid: 'Solid', cut: 'Cut' }

const KNIFE_HINT = 'Click points on a straight wall; Enter or the first point closes. Then pull the arrow in or out.'

const metres = (value: number) => `${value.toFixed(2)} m`

function ModeButtons({ mode, onChange }: { mode: ShapeMode; onChange: (mode: ShapeMode) => void }) {
  return (
    <OptionGroup label="Makes">
      {SHAPE_MODES.map((one) => (
        <OptionButton key={one} selected={mode === one} onClick={() => onChange(one)}>
          {MODE_LABELS[one]}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}

/** The tool's card: what the next click places. */
export function ShapeOptions() {
  const kind = useShapeTool((s) => s.kind)
  const mode = useShapeTool((s) => s.mode)
  return (
    <>
      <OptionGroup label="Shape">
        {SHAPE_TOOL_KINDS.map((one) => (
          <OptionButton key={one} selected={kind === one} onClick={() => useShapeTool.getState().setKind(one)}>
            {KIND_LABELS[one]}
          </OptionButton>
        ))}
      </OptionGroup>
      <ModeButtons mode={mode} onChange={(next) => useShapeTool.getState().setMode(next)} />
      <p className="shape-hint">{kind === 'knife' ? KNIFE_HINT : 'Click to place a 1 m shape. Snaps to the points grid.'}</p>
    </>
  )
}

const SIZE_RULE = { min: SHAPE_SIZE_MIN, max: SHAPE_SIZE_MAX, step: METRE_STEPS.step }

function SizeField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  return (
    <OptionGroup label={label}>
      <NumberField label={label} value={value} rule={SIZE_RULE} format={metres} onCommit={onCommit} />
    </OptionGroup>
  )
}

/** Width, depth and height; one diameter for a round shape; a prism's outline is drawn, so only its depth. */
function SizeFields({ shape }: { shape: FreeShape }) {
  const { id, kind, size } = shape
  if (kind === 'prism') return <SizeField label="Depth" value={size.z} onCommit={(z) => setShapeSize(id, { z })} />
  return (
    <>
      {ROUND_KINDS.includes(kind) ? (
        <SizeField label="Diameter" value={size.x} onCommit={(diameter) => setShapeDiameter(id, diameter)} />
      ) : (
        <>
          <SizeField label="Width" value={size.x} onCommit={(x) => setShapeSize(id, { x })} />
          <SizeField label="Depth" value={size.z} onCommit={(z) => setShapeSize(id, { z })} />
        </>
      )}
      {kind === 'sphere' ? null : <SizeField label="Height" value={size.y} onCommit={(y) => setShapeSize(id, { y })} />}
    </>
  )
}

/**
 * The card of a selected shape (SPEC v10 Card): Solid / Cut, its sizes, Lift, On wall with Detach while attached,
 * and a solid's finish. One commit per change. The card row above it comes with every card.
 */
export function SelectedShapeOptions() {
  const id = useUI((s) => (s.selection?.kind === 'shape' ? s.selection.id : undefined))
  const shape = useHouse((s) => (id ? s.doc.shapes[id] : undefined))
  const top = useHouse((s) => (shape ? liftMax(s.doc, shape) : 0))
  const doc = useHouse((s) => s.doc)
  // A cut leaves roofs and slabs whole for now (SPEC v10 Q17): the card says so where one would reach them.
  const leavesWhole = useMemo(() => shape !== undefined && reachesRoofOrSlab(doc, shape), [doc, shape])
  if (!shape) return null
  return (
    <>
      <ModeButtons mode={shape.mode} onChange={(mode) => setShapeMode(shape.id, mode)} />
      {leavesWhole ? <p className="shape-hint">Doesn't cut roofs or slabs yet</p> : null}
      <SizeFields shape={shape} />
      <OptionGroup label="Lift">
        <NumberField
          label="Lift"
          value={shape.lift}
          rule={{ min: 0, max: top, step: METRE_STEPS.step }}
          format={metres}
          onCommit={(lift) => setShapeLift(shape.id, lift)}
        />
      </OptionGroup>
      {shape.attach ? (
        <OptionGroup label="On wall">
          {/* An action, not a choice: a plain button in the options' look, as the card row's are. */}
          <button type="button" className="option-button" onClick={() => detachShape(shape.id)}>
            Detach
          </button>
        </OptionGroup>
      ) : null}
      {shape.mode === 'solid' ? <FinishPicker key={shape.id} parts={[{ key: 'shape', label: 'Shape', part: shapePart(shape.id) }]} /> : null}
    </>
  )
}
