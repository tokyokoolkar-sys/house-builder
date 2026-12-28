// The shape cards: the tool's card picks what a click places; a selected shape's card edits that shape.
import { useMemo } from 'react'
import { carrierOf } from '../../core/carrier'
import { SHAPE_MODES, SHAPE_SIZE_MAX, SHAPE_SIZE_MIN } from '../../core/constants'
import { shapePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { FreeShape, ShapeLean, ShapeMode } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { METRE_STEPS } from '../../scene/arrowMath'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { GlassUnitControls } from '../openings/GlassUnitControls'
import { detachShape } from './attach'
import { isLaid, isSloped, leanOf } from './flat'
import { setOutlineSize, sizedForm } from './knife/sizes'
import type { DrawMode } from './knife/outline'
import { liftRange, ROUND_KINDS, setShapeDiameter, setShapeLean, setShapeLift, setShapeMode, setShapeSize } from './shapeRules'
import { isGlazed, isRoofHole, SKYLIGHT_DEPTH, skylightUnit } from './skylight/skylight'
import { setGlazed, setSkylightGlass, setSkylightUnit } from './skylight/skylightEdit'
import { SHAPE_TOOL_KINDS, useShapeTool, type ShapeToolKind } from './shapeToolStore'
import { PRESET_MODES, type ShapePreset } from './wallSnap'

/** v17 rule 7: the presets the card offers (a niche and a shelf). */
const PRESET_TOOL_CHOICES: readonly ShapePreset[] = ['niche', 'shelf']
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

const DRAW_LABELS: Record<DrawMode, string> = { points: 'Points', rectangle: 'Rectangle', circle: 'Circle' }
const DRAW_MODES = Object.keys(DRAW_LABELS) as DrawMode[]
const PULL = 'Then pull the arrow in or out.'
const KNIFE_HINTS: Record<DrawMode, string> = {
  points: `Click points on a wall, a floor or a roof; Enter or the first point closes. ${PULL}`,
  rectangle: `Click two opposite corners on a wall, a floor or a roof. ${PULL}`,
  circle: `Click the middle, then the edge, on a wall, a floor or a roof. ${PULL}`,
}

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

const PRESET_LABELS: Record<ShapePreset, string> = { niche: 'Niche', shelf: 'Shelf' }
const PRESET_HINTS: Record<ShapePreset, string> = {
  niche: 'Click a wall face: a niche 0.6 m wide, its sill 0.9 m up, cut into the wall.',
  shelf: 'Click a wall face: a shelf 0.8 m wide, 1.2 m up, standing out from it.',
}

/** The tool's card: what the next click places. */
export function ShapeOptions() {
  const kind = useShapeTool((s) => s.kind)
  const mode = useShapeTool((s) => s.mode)
  const preset = useShapeTool((s) => s.preset)
  const draw = useShapeTool((s) => s.draw)
  return (
    <>
      <OptionGroup label="Preset">
        {PRESET_TOOL_CHOICES.map((one) => (
          <OptionButton
            key={one}
            selected={preset === one}
            onClick={() => useShapeTool.getState().setPreset(preset === one ? null : one)}
          >
            {PRESET_LABELS[one]}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Shape">
        {SHAPE_TOOL_KINDS.map((one) => (
          <OptionButton key={one} selected={!preset && kind === one} onClick={() => useShapeTool.getState().setKind(one)}>
            {KIND_LABELS[one]}
          </OptionButton>
        ))}
      </OptionGroup>
      {!preset && kind === 'knife' ? (
        <OptionGroup label="Draw">
          {DRAW_MODES.map((one) => (
            <OptionButton key={one} selected={draw === one} onClick={() => useShapeTool.getState().setDraw(one)}>
              {DRAW_LABELS[one]}
            </OptionButton>
          ))}
        </OptionGroup>
      ) : null}
      {/* An armed preset makes what it makes (a niche is a cut): the chips show that, and picking one goes back to the kind. */}
      <ModeButtons mode={preset ? PRESET_MODES[preset] : mode} onChange={(next) => useShapeTool.getState().setMode(next)} />
      <p className="shape-hint">
        {preset ? PRESET_HINTS[preset] : kind === 'knife' ? KNIFE_HINTS[draw] : 'Click to place a 1 m shape. Snaps to the points grid; hold Alt and nothing snaps.'}
      </p>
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

/**
 * Width, depth and height; one diameter for a round shape; a prism's outline is drawn, so only its depth, v50: and a
 * rectangle's two sides or a circle's diameter (SPEC v50 rule 9).
 */
function SizeFields({ shape }: { shape: FreeShape }) {
  const { id, kind, size } = shape
  if (kind === 'prism') {
    const form = sizedForm(shape)
    return (
      <>
        {form === 'circle' ? <SizeField label="Diameter" value={size.x} onCommit={(d) => setOutlineSize(id, { x: d, y: d })} /> : null}
        {form === 'rectangle' ? (
          <>
            <SizeField label="Width" value={size.x} onCommit={(x) => setOutlineSize(id, { x })} />
            <SizeField label={isLaid(shape) ? 'Length' : 'Height'} value={size.y} onCommit={(y) => setOutlineSize(id, { y })} />
          </>
        ) : null}
        <SizeField label="Depth" value={size.z} onCommit={(z) => setShapeSize(id, { z })} />
      </>
    )
  }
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

const LEANS: readonly [ShapeLean, string][] = [
  ['square', 'Square to roof'],
  ['upright', 'Upright'],
]

/** v50: how a shape on a slope stands out of it or goes into it (SPEC v50 rule 12). */
function LeanButtons({ shape }: { shape: FreeShape }) {
  return (
    <OptionGroup label={shape.mode === 'cut' ? 'Goes in' : 'Stands'}>
      {LEANS.map(([lean, label]) => (
        <OptionButton key={lean} selected={leanOf(shape) === lean} onClick={() => setShapeLean(shape.id, lean)}>
          {label}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}

/** v50: whether a hole through a roof has glass, and which (SPEC v50 rule 15). */
function SkylightControls({ shape }: { shape: FreeShape }) {
  const { id } = shape
  const glazed = isGlazed(shape)
  return (
    <>
      <OptionGroup label="Glass">
        <OptionButton selected={glazed} onClick={() => setGlazed(id, true)}>
          Glazed
        </OptionButton>
        <OptionButton selected={!glazed} onClick={() => setGlazed(id, false)}>
          Open
        </OptionButton>
      </OptionGroup>
      {glazed ? (
        <>
          <GlassControls glass={glassOfItem(shape)} onChange={(glass) => setSkylightGlass(id, glass)} />
          <GlassUnitControls unit={skylightUnit(shape)} frameDepth={SKYLIGHT_DEPTH} onPick={(unit) => setSkylightUnit(id, unit)} />
        </>
      ) : null}
    </>
  )
}

/**
 * The card of a selected shape (SPEC v10 Card): Solid / Cut, its sizes, Lift (v50: on a floor or a roof, that is its
 * height), On wall, floor or roof with Detach while it belongs to one,
 * and a solid's finish. One commit per change. The card row above it comes with every card.
 */
export function SelectedShapeOptions() {
  const id = useUI((s) => (s.selection?.kind === 'shape' ? s.selection.id : undefined))
  const shape = useHouse((s) => (id ? s.doc.shapes[id] : undefined))
  const doc = useHouse((s) => s.doc)
  const range = useMemo(() => (shape ? liftRange(doc, shape) : null), [doc, shape])
  if (!shape || !range) return null
  const carrier = carrierOf(shape)
  return (
    <>
      <ModeButtons mode={shape.mode} onChange={(mode) => setShapeMode(shape.id, mode)} />
      <SizeFields shape={shape} />
      {isSloped(shape) && shape.tip === undefined ? <LeanButtons shape={shape} /> : null}
      {shape.host ? null : (
        <OptionGroup label="Lift">
          <NumberField
            label="Lift"
            value={shape.lift}
            rule={{ ...range, step: METRE_STEPS.step }}
            format={metres}
            onCommit={(lift) => setShapeLift(shape.id, lift)}
          />
        </OptionGroup>
      )}
      {carrier ? (
        <OptionGroup label={`On ${carrier.kind}`}>
          {/* An action, not a choice: a plain button in the options' look, as the card row's are. */}
          <button type="button" className="option-button" onClick={() => detachShape(shape.id)}>
            Detach
          </button>
        </OptionGroup>
      ) : null}
      {isRoofHole(shape) ? <SkylightControls shape={shape} /> : null}
      {shape.mode === 'solid' ? <FinishPicker key={shape.id} parts={[{ key: 'shape', label: 'Shape', part: shapePart(shape.id) }]} /> : null}
    </>
  )
}
