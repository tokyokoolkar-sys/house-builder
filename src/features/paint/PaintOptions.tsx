// The brush's card: every finish kind, grouped by what takes it, the colour, (v41) the texture, and "Colour only". With a
// texture loaded, the texture stands in place of the finishes and the colour, and "Colour only" is hidden (SPEC v41).
import { FLOOR_FINISH_KINDS, ROOF_FINISH_KINDS, STAIR_FINISH_KINDS, TRIM_FINISH_KINDS, WALL_FINISH_KINDS } from '../../core/constants'
import { NATURAL, resolveColor, type FinishFamily } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { ColorRef } from '../../core/types'
import { OptionGroup } from '../../hud/controls'
import { PickToggle } from '../../hud/StickyToggles'
import { ColourRow } from '../../hud/FinishPicker'
import { kindLabel } from '../../hud/finishLabels'
import { finishThumbnail } from '../finishes/thumbnails'
import { BrushTextureRow } from './BrushTextureRow'
import { setBrushKind, useBrush } from './brushStore'
import './paint.css'

const GROUPS: readonly { family: FinishFamily; label: string; kinds: readonly string[] }[] = [
  { family: 'wall', label: 'Walls', kinds: WALL_FINISH_KINDS },
  { family: 'floor', label: 'Floors', kinds: FLOOR_FINISH_KINDS },
  { family: 'roof', label: 'Roofs', kinds: ROOF_FINISH_KINDS },
  { family: 'trim', label: 'Trim', kinds: TRIM_FINISH_KINDS },
  { family: 'stair', label: 'Stairs', kinds: STAIR_FINISH_KINDS },
]

export function PaintOptions() {
  // Each by its own selector: a stroke being collected must not re-render the card.
  const family = useBrush((s) => s.family)
  const picked = useBrush((s) => s.kind)
  const color = useBrush((s) => s.color)
  const colourOnly = useBrush((s) => s.colourOnly)
  const textured = useBrush((s) => s.texture !== undefined)
  const customs = useHouse((s) => s.doc.customColors)
  // The Texture row keeps its place whether a texture is loaded or not, so loading one (which closes the panel) does
  // not remount it and focus can go back to its button.
  return (
    <div className="finish-picker">
      {textured ? null : (
        <OptionGroup label="Finish">
          <div className="paint-groups">
            {GROUPS.map(({ family: group, label, kinds }) => (
              <div key={group} className="paint-group" role="group" aria-label={label}>
                <p className="paint-group-name">{label}</p>
                <div className="finish-tiles">
                  {kinds.map((kind) => {
                    const thumbnail = finishThumbnail(group, kind)
                    const own = (NATURAL[group] as Record<string, ColorRef>)[kind]
                    const pressed = !colourOnly && family === group && picked === kind
                    return (
                      <button
                        key={kind}
                        type="button"
                        className="finish-tile"
                        aria-pressed={pressed}
                        title={kindLabel(kind)}
                        onClick={() => {
                          setBrushKind(group, kind)
                          useBrush.setState({ colourOnly: false })
                        }}
                      >
                        <span className="finish-tile-face" style={{ background: resolveColor(own) }}>
                          {thumbnail ? <img src={thumbnail} alt="" /> : null}
                        </span>
                        <span>{kindLabel(kind)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </OptionGroup>
      )}
      {textured ? null : <ColourRow color={color} customs={customs} onColor={(next) => useBrush.setState({ color: next })} />}
      <BrushTextureRow />
      {textured ? null : (
        <label className="paint-only">
          <input type="checkbox" checked={colourOnly} onChange={(event) => useBrush.setState({ colourOnly: event.target.checked })} />
          Colour only
        </label>
      )}
      <PickToggle />
    </div>
  )
}
