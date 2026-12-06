import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { HeightStepper, KindTiles, SideChips } from './FloorControls'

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
  return (
    <>
      <KindTiles value={material} onChange={setMaterial} />
      <HeightStepper value={height} onChange={(next) => setFloorSettings({ height: next })} />
      {height > 0 ? (
        <SideChips value={sideFinish.color} onChange={(color) => setFloorSettings({ sideFinish: { ...sideFinish, color } })} />
      ) : null}
    </>
  )
}
