// The shape tool's card: what the next click places. A selected shape has its bar (SPEC v57 rule 19).
import { SHAPE_MODES } from '../../core/constants'
import type { ShapeMode } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import type { DrawMode } from './knife/outline'
import { SHAPE_TOOL_KINDS, useShapeTool, type ShapeToolKind } from './shapeToolStore'
import { PRESET_MODES, type ShapePreset } from './wallSnap'
import './shapes.css'

/** v17 rule 7: the presets the card offers (a niche and a shelf). */
const PRESET_TOOL_CHOICES: readonly ShapePreset[] = ['niche', 'shelf']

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
