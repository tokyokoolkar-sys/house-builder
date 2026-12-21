import { GROUND_LEVEL_ID, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { commitFloorLinks, floorChoices, levelUnder, useFloorMode, wholeLevelFloors } from './roomFloors'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { HeightField, KindTiles, SideChips } from './FloorControls'

/** The floor tool's card: Floor | Void first; Floor mode shows the settings for the next floor, Void mode its shape. */
export function FloorOptions() {
  const setMode = useUI((s) => s.setFloorMode)
  // v49 (round 2 Q3): Room needs a level directly below, whose rooms it floors over; on the ground it is greyed.
  const levelId = useUI((s) => s.activeLevelId)
  const roomless = useHouse((s) => {
    const under = levelUnder(s.doc, levelId)
    return typeof under === 'string' ? under : null
  })
  const shown = useFloorMode()
  return (
    <>
      <OptionGroup label="Mode">
        <OptionButton selected={shown === 'floor'} onClick={() => setMode('floor')}>
          Floor
        </OptionButton>
        <OptionButton selected={shown === 'room'} disabled={roomless !== null} title={roomless ?? undefined} onClick={() => setMode('room')}>
          Room
        </OptionButton>
        <OptionButton selected={shown === 'void'} onClick={() => setMode('void')}>
          Void
        </OptionButton>
      </OptionGroup>
      {shown === 'floor' ? <NewFloorOptions /> : shown === 'room' ? <RoomFloorOptions /> : <NewVoidOptions />}
    </>
  )
}

/** v49 (round 2 Q3, Q4): the finish of the floors Room mode makes, and Whole level. */
function RoomFloorOptions() {
  const material = useUI((s) => s.floorMaterial)
  const setMaterial = useUI((s) => s.setFloorMaterial)
  const wholeLevel = () => {
    const made = wholeLevelFloors(useHouse.getState().doc, useUI.getState().activeLevelId, floorChoices())
    if (typeof made === 'string') useUI.getState().toast(made)
    else commitFloorLinks('Floor whole level', made)
  }
  return (
    <>
      <KindTiles value={material} onChange={setMaterial} />
      <OptionGroup label="Rooms below">
        <OptionButton selected={false} onClick={wholeLevel}>
          Whole level
        </OptionButton>
      </OptionGroup>
      <p className="floor-hint">Click a room on the level below to floor it here. The floor follows its walls.</p>
    </>
  )
}

/** v39 (SPEC v39 rule 10): Points, as before, or Circle; the choice is kept for the page. */
function NewVoidOptions() {
  const shape = useUI((s) => s.voidShape)
  const setShape = useUI((s) => s.setVoidShape)
  return (
    <>
      <OptionGroup label="Shape">
        <OptionButton selected={shape === 'points'} onClick={() => setShape('points')}>
          Points
        </OptionButton>
        <OptionButton selected={shape === 'circle'} onClick={() => setShape('circle')}>
          Circle
        </OptionButton>
      </OptionGroup>
      <p className="floor-hint">
        {shape === 'points' ? "Click points to cut a void in this level's floor." : 'Click the centre, then a point on the edge, to cut a round void.'}
      </p>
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
  // v46 (SPEC v46 rule 16): every point drawn Smooth, the curve flowing through them.
  const smooth = useUI((s) => s.floorDrawSmooth)
  const setSmooth = useUI((s) => s.setFloorDrawSmooth)
  return (
    <>
      <OptionGroup label="Points">
        <OptionButton selected={!smooth} onClick={() => setSmooth(false)}>
          Sharp
        </OptionButton>
        <OptionButton selected={smooth} onClick={() => setSmooth(true)}>
          Smooth
        </OptionButton>
      </OptionGroup>
      <KindTiles value={material} onChange={setMaterial} />
      <HeightField value={Math.max(height, min)} min={min} onChange={(next) => setFloorSettings({ height: next })} />
      {height !== 0 ? (
        <SideChips value={sideFinish.color} onChange={(color) => setFloorSettings({ sideFinish: { ...sideFinish, color } })} />
      ) : null}
    </>
  )
}
