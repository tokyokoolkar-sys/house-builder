// v57 (SPEC v57 rules 8 to 10 and 19): furniture and plants in the bar, the strip and More. A plant's pictures are its shapes; a piece has none,
// for another piece is another thing. New plants are Garden's.
import { furniturePart } from '../../../core/finishEdit'
import type { FurnitureKind, HouseDoc, Id, PlantShape } from '../../../core/types'
import { TURN_BUTTON } from '../../../hud/draftKeys'
import { FurnitureAhead, PieceAhead } from '../../furniture/FurnitureAhead'
import { setPlantShape } from '../../furniture/furnitureEdit'
import { readyFurniture } from '../../furniture/furnitureHand'
import { hangsFromCeiling, isPlantKind, kindInfo } from '../../furniture/furnitureKinds'
import { pickFurniture, useFurnitureTool } from '../../furniture/furnitureToolStore'
import { plantForm, plantShapes, SHAPE_LABELS } from '../../furniture/plantShapes'
import { gardenLook } from '../../site/gardenHand'
import { FurnitureMore } from '../FurnitureMore'
import { FURNITURE_PICTURES, GARDEN_PICTURES } from '../partPictures'
import type { Picture } from '../pictures'
import type { KindFile, Nouns } from './record'

const pieceOf = (doc: HouseDoc, id: Id) => (Object.hasOwn(doc.furniture, id) ? doc.furniture[id] : undefined)

/** Garden's own pictures of it. They go by the shape alone, so that a tree and a small tree can be given one together. */
const SHAPES: ReadonlyMap<string, readonly Picture<PlantShape>[]> = new Map(
  (['tree', 'small-tree', 'shrub', 'planter'] as const).map((kind) => [
    kind,
    plantShapes(kind).map((shape) => ({ look: shape, name: SHAPE_LABELS[shape], file: GARDEN_PICTURES.find(({ look }) => look === `plant:${kind}:${shape}`)!.file })),
  ]),
)

/** As inside a sentence: "wardrobe", but "WC", "TV unit" and "L-sofa". */
const inside = (label: string) => label.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())

function nouns(doc: HouseDoc, ids: readonly Id[]): Nouns {
  const kinds = ids.map((id) => pieceOf(doc, id)?.kind ?? '')
  const plants = kinds.filter(isPlantKind).length
  return {
    one: kinds.length === 1 && kinds[0] ? inside(kindInfo(kinds[0]).label) : 'piece',
    many: plants === 0 ? 'pieces of furniture' : plants === kinds.length ? 'plants' : 'things',
  }
}

const HOW = 'Click where it goes. It catches walls and corners; R turns it.'
const HOW_CEILING = 'Click the spot under it: it hangs from the ceiling.'
const TURN = [TURN_BUTTON] as const

export const furniture: KindFile = {
  thing: {
    kind: 'furniture',
    nouns,
    pictures: {
      all: (doc, id) => SHAPES.get(pieceOf(doc, id)?.kind ?? '') ?? [],
      of(doc, id) {
        const own = pieceOf(doc, id)
        return own && SHAPES.has(own.kind) ? plantForm(own) : null
      },
      pick: (ids, look) => setPlantShape(ids, look as PlantShape),
    },
    // A plant's colours are its own.
    colours(doc, id) {
      const own = pieceOf(doc, id)
      return own && !isPlantKind(own.kind) ? [{ menu: 'furniture', label: 'Furniture', part: furniturePart(id) }] : []
    },
    More: FurnitureMore,
  },
  parts: [
    {
      id: 'furniture',
      places: ['furniture'],
      ready: readyFurniture,
      holds: () => gardenLook() === null,
      First: PieceAhead,
      ahead: [FurnitureAhead],
      strip: {
        noun: 'furniture',
        how: HOW,
        useHow: () => useFurnitureTool(({ picked }) => (picked && hangsFromCeiling(picked) ? HOW_CEILING : HOW)),
        pictures: FURNITURE_PICTURES,
        useLook: () => useFurnitureTool(({ picked }) => picked),
        pick: (look) => pickFurniture(look as FurnitureKind),
      },
      useKeys: () => TURN,
    },
  ],
}
