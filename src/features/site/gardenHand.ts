// v57 (SPEC v57 rules 4, 8 and 9): Garden lays its things with the tools of others: a ground with the floor's, a fence with the railing's, a
// plant with the furniture's, and a street with its own. While it is in the hand it has their settings on loan, so that each of those parts
// is afterwards as it was used last.
import { create } from 'zustand'
import { GROUND_FINISH_KINDS, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { changedOf, keep, keptText, keptValue, onHandChange } from '../../core/kept'
import { useHouse } from '../../core/store'
import { STREET_STYLES, styleOf } from '../../core/streetStyle'
import type { FloorFinishKind, FurnitureKind, StreetStyle, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { useBar } from '../bar/barState'
import { GARDEN_PICTURES, type GardenLook, type PlantLook } from '../bar/partPictures'
import { isPlantKind } from '../furniture/furnitureKinds'
import { pickFurniture, pickPlantShape, useFurnitureTool } from '../furniture/furnitureToolStore'
import { firstShape, plantShapes } from '../furniture/plantShapes'
import { heldRailingHeight, isFence } from '../railings/railingKinds'
import { readRailingSettings, useRailingSettings, type RailingSettings } from '../railings/railingSettings'

const FENCES = GARDEN_PICTURES.flatMap(({ look }) => (look.startsWith('fence:') ? [look.slice('fence:'.length)] : []))
const fenceOf = ({ look }: RailingSettings) => FENCES.find((kind) => look === `plain-${kind}`)

const plantLook = (kind: FurnitureKind): PlantLook =>
  plantShapes(kind).length === 0 ? 'plant:hedge' : `plant:${kind}:${useFurnitureTool.getState().shapes[kind] ?? firstShape(kind)}`

/**
 * What of Garden's the tool in the hand lays; null where that is another part's. The one place that says so: a floor in the hand with a
 * ground on it is Garden's and with oak it is Floor's, and so are a fence and a plant.
 */
export function gardenLook(): GardenLook | null {
  const { tool, floorMaterial, floorMode } = useUI.getState()
  if (tool === 'floor') return floorMode !== 'void' && GROUND_FINISH_KINDS.includes(floorMaterial) ? `ground:${floorMaterial}` : null
  if (tool === 'railing') {
    const fence = fenceOf(useRailingSettings.getState())
    return fence ? (`fence:${fence}` as GardenLook) : null
  }
  if (tool === 'furniture') {
    const { picked } = useFurnitureTool.getState()
    return picked && isPlantKind(picked) ? plantLook(picked) : null
  }
  return tool === 'site' ? `street:${streetInHand()}` : null
}

interface Garden {
  /** the picture in the hand, or the last that was */
  look: GardenLook
  /** how high the last fence was; null: none yet, and the first is as high as the last railing */
  fence: number | null
}

export const GARDEN_KEY = 'house-builder:garden'

/** What was kept, each by itself: one that says nothing sensible is left out. */
export function readGarden(text: string | null): Garden {
  const kept = keptValue(text)
  const look = GARDEN_PICTURES.find((one) => one.look === kept?.look)?.look ?? GARDEN_PICTURES[0].look
  return { look, fence: typeof kept?.fence === 'number' && Number.isFinite(kept.fence) ? kept.fence : null }
}

export const useGarden = create<Garden>()(() => readGarden(keptText(GARDEN_KEY)))

/** What the other three tools had before Garden came into the hand; null while it is not. */
interface Loan {
  floor: Pick<ReturnType<typeof useUI.getState>, 'floorMaterial' | 'floorSettings' | 'floorMode'>
  railing: RailingSettings
  furniture: FurnitureKind | null
}
let loan: Loan | null = null

const keepGarden = () => keep(GARDEN_KEY, { ...useGarden.getState(), railing: loan?.railing })
useGarden.subscribe(keepGarden)

// The railing's settings are kept in the browser as they are at any time: a page that was left with a fence of Garden's in the hand
// has them back here.
const left = keptValue(keptText(GARDEN_KEY))?.railing
if (left) useRailingSettings.setState(readRailingSettings(JSON.stringify(left)))

const TOOLS = { ground: 'floor', fence: 'railing', plant: 'furniture', street: 'site' } as const satisfies Record<string, ToolId>

/** The tool that lays the last picture. */
export const gardenTool = (): ToolId => TOOLS[useGarden.getState().look.split(':')[0] as keyof typeof TOOLS]

/** The street of the last picture; else, for one that comes into the hand another way, that of the house. */
export function streetInHand(): StreetStyle {
  const { look } = useGarden.getState()
  return STREET_STYLES.find((style) => look === `street:${style}`) ?? styleOf(useHouse.getState().doc.site.context ?? {})
}

/** A pool is as deep as the floor tool allows, which lays it flat above the ground (FloorTool); every other ground is flat. */
const groundHeight = (kind: FloorFinishKind): number => (kind === 'water' ? -SUNKEN_DEPTH_MAX : 0)

/** Makes its tool ready to lay the last picture. */
function arm(): void {
  const { look, fence } = useGarden.getState()
  const [sort, kind] = look.split(':')
  if (sort === 'ground') {
    // At once: with an opening of Floor's still in the hand the pool's depth would be kept as Floor's own.
    useUI.setState(({ floorSettings }) => ({ floorMaterial: kind as FloorFinishKind, floorSettings: { ...floorSettings, height: groundHeight(kind as FloorFinishKind) }, floorMode: 'floor' }))
  } else if (sort === 'fence') {
    const next = `plain-${kind}` as RailingSettings['look']
    useRailingSettings.setState(({ height }) => ({ look: next, height: heldRailingHeight(fence ?? height, kind as Parameters<typeof heldRailingHeight>[1]) }))
  } else if (sort === 'plant') {
    const plant = kind as FurnitureKind
    const shape = plantShapes(plant).find((one) => look.endsWith(`:${one}`))
    if (shape) pickPlantShape(plant, shape)
    pickFurniture(plant)
  }
}

/** Garden is about to be taken: what it lays is ready, and what the others had is put by. */
export function readyGarden(): void {
  const { floorMaterial, floorSettings, floorMode } = useUI.getState()
  loan ??= { floor: { floorMaterial, floorSettings, floorMode }, railing: useRailingSettings.getState(), furniture: useFurnitureTool.getState().picked }
  arm()
}

/** A picture of its strip: that is laid from now on. */
export function armGarden(look: GardenLook): void {
  useGarden.setState({ look })
  arm()
  useUI.getState().setTool(gardenTool())
}

function giveBack({ floor, railing, furniture }: Loan): void {
  loan = null
  useUI.setState(floor)
  useRailingSettings.setState(railing)
  pickFurniture(furniture)
  keepGarden()
}

// However high a fence was made, by its handle too, the next is as high (SPEC v57 rule 9).
useRailingSettings.subscribe((settings) => {
  if (fenceOf(settings) && settings.height !== useGarden.getState().fence) useGarden.setState({ fence: settings.height })
})
onHandChange((doc, last) => {
  const fence = changedOf(doc.railings, last.railings).findLast(([one, was]) => isFence(one.kind) && one.follower === undefined && one.height !== was.height)
  if (fence) useGarden.setState({ fence: fence[0].height })
})

useBar.subscribe(({ part }, last) => {
  if (part === last.part) return
  if (part === 'garden') {
    // It may have come into the hand by its tool, and not by its name.
    const look = gardenLook()
    if (look && look !== useGarden.getState().look) useGarden.setState({ look })
  } else if (loan) {
    // View mode only sets it aside, and has had the furniture's tool put its piece down.
    if (part === null && useUI.getState().viewing) arm()
    else giveBack(loan)
  }
})
