import { GROUND_LEVEL_ID, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { HeightField, KindTiles, SideChips } from './FloorControls'

/** The floor tool's card: Floor | Void first; Floor mode shows the settings for the next floor. */
export function FloorOptions() {
  const mode = useUI((s) => s.floorMode)
  const setMode = useUI((s) => s.setFloorMode)
  return (
    <>
      <OptionGroup label="Mode">
        <OptionButton selected={mode === 'floor'} onClick={() => setMode('floor')}>
          Floor
        </OptionButton>
        <OptionButton selected={mode === 'void'} onClick={() => setMode('void')}>
          Void
        </OptionButton>
      </OptionGroup>
      {mode === 'floor' ? <NewFloorOptions /> : <p className="floor-hint">Click points to cut a void in this level&apos;s floor.</p>}
    </>
  )
}

function NewFloorOptions() {
  const material = useUI((s) => s.floorMaterial)
  const setMaterial = useUI((s) => s.setFloorMaterial)
  const { height, sideFinish } = useUI((s) => s.floorSettings)
  const setFloorSettings = useUI((s) => s.setFloorSettings)
  // v13: only the ground may take a sunken floor; on any other level the field shows 0 at most.
  const onGround = useUI((s) => s.activeLevelId === GROUND_LEVEL_ID)
  const min = onGround ? -SUNKEN_DEPTH_MAX : 0
  return (
    <>
      <KindTiles value={material} onChange={setMaterial} />
      <HeightField value={Math.max(height, min)} min={min} onChange={(next) => setFloorSettings({ height: next })} />
      {height !== 0 ? (
        <SideChips value={sideFinish.color} onChange={(color) => setFloorSettings({ sideFinish: { ...sideFinish, color } })} />
      ) : null}
    </>
  )
}
