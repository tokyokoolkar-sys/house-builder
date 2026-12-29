// v57 (SPEC v57 rules 8 and 9): the floor in the hand: the picture taken last, a finish or an opening, and the height, the sides and the round
// corners as they were used last, kept in this browser. Garden lays its grounds with this tool too: nothing of those is kept here.
import { FLOOR_FINISH_KINDS, GROUND_FINISH_KINDS, PLATFORM_HEIGHT_MAX, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { asInHouse, changedOf, keep, keptText, keptValue, onHandChange } from '../../core/kept'
import type { FloorFinishKind, FloorShape } from '../../core/types'
import { useUI, type FloorSettings } from '../../core/ui'
import { FLOOR_PICTURES, type FloorLook } from '../bar/partPictures'
import { sameFinish } from '../catalog/catalogRules'

export const FLOOR_KEY = 'house-builder:floor'
type State = ReturnType<typeof useUI.getState>

const ofGarden = (kind: FloorFinishKind) => GROUND_FINISH_KINDS.includes(kind)

/** The picture that says what the tool has now; null for a ground, which is Garden's. */
export function floorLookOf({ floorMode, voidShape, floorMaterial }: Pick<State, 'floorMode' | 'voidShape' | 'floorMaterial'>): FloorLook | null {
  if (floorMode === 'void') return voidShape === 'circle' ? 'opening:round' : 'opening:corners'
  return ofGarden(floorMaterial) ? null : floorMaterial
}

/** A picture under "New floor": the next one is that. */
export function pickFloor(look: FloorLook): void {
  const ui = useUI.getState()
  if (look === 'opening:round' || look === 'opening:corners') {
    ui.setVoidShape(look === 'opening:round' ? 'circle' : 'points')
    ui.setFloorMode('void')
  } else {
    ui.setFloorMaterial(look)
    ui.setFloorMode('floor')
  }
}

export interface KeptFloor {
  look: FloorLook
  height: number
  sideFinish: FloorSettings['sideFinish']
  /** round at every corner that is clicked */
  smooth: boolean
}

const SQUARE = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }]

/** What was kept, field by field: one that says nothing sensible is as at the very first. */
export function readFloorSettings(text: string | null): KeptFloor {
  const kept = keptValue(text)
  const { height, sideFinish } = useUI.getInitialState().floorSettings
  const first = { id: 'f', nodes: SQUARE, finish: DEFAULT_FINISH.floor('oak'), height, sideFinish }
  const read = <Key extends 'height' | 'sideFinish'>(field: Key): FloorShape[Key] | undefined =>
    kept?.[field] === undefined ? undefined : asInHouse((doc) => void (doc.floors.f = { ...first, [field]: kept[field], levelId: doc.levels[0].id } as FloorShape), (doc) => doc.floors.f?.[field])
  const tall = read('height')
  return {
    look: FLOOR_PICTURES.find((one) => one.look === kept?.look)?.look ?? 'oak',
    height: tall !== undefined && tall >= -SUNKEN_DEPTH_MAX && tall <= PLATFORM_HEIGHT_MAX ? tall : height,
    sideFinish: read('sideFinish') ?? sideFinish,
    smooth: kept?.smooth === true,
  }
}

{
  const { look, height, sideFinish, smooth } = readFloorSettings(keptText(FLOOR_KEY))
  pickFloor(look)
  useUI.setState({ floorSettings: { height, sideFinish }, floorDrawSmooth: smooth })
}

useUI.subscribe((now, was) => {
  if (now.floorMaterial === was.floorMaterial && now.floorMode === was.floorMode && now.voidShape === was.voidShape && now.floorSettings === was.floorSettings && now.floorDrawSmooth === was.floorDrawSmooth) return
  const look = floorLookOf(now)
  if (look) keep(FLOOR_KEY, { look, ...now.floorSettings, smooth: now.floorDrawSmooth } satisfies KeptFloor)
})

const roundOf = ({ nodes, smooth }: FloorShape): 'all' | 'none' | 'some' => (!smooth?.some(Boolean) ? 'none' : nodes.every((_, i) => smooth[i]) ? 'all' : 'some')

// Its finish is the picture's to say. A ground's height is Garden's, and what follows another part is as that has it.
onHandChange((doc, last) => {
  const heard: Partial<FloorSettings> = {}
  let round: boolean | null = null
  for (const [floor, was] of changedOf(doc.floors, last.floors)) {
    if (ofGarden(floor.finish.kind)) continue
    if (floor.height !== was.height && !floor.follower) heard.height = floor.height
    if (!sameFinish(floor.sideFinish, was.sideFinish)) heard.sideFinish = structuredClone(floor.sideFinish)
    if (floor.nodes.length === was.nodes.length && roundOf(floor) !== roundOf(was) && roundOf(floor) !== 'some') round = roundOf(floor) === 'all'
  }
  if (Object.keys(heard).length > 0) useUI.getState().setFloorSettings(heard)
  if (round !== null) useUI.getState().setFloorDrawSmooth(round)
})

/** What a room's own floor can wear: glass and the grounds cannot be that. */
export const isRoomFinish = (kind: FloorFinishKind): boolean => FLOOR_FINISH_KINDS.includes(kind)
