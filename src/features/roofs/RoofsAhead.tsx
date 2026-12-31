// v57: the roofs a hand can hold and put down, for their shaders to be made before the first one shows (bar/HandsAhead): by the parts
// that draw them, with a wall's finish for its ends and without, and with a dormer. It stands in no scene. A piece at a time, as the
// first of each takes a while to work out.
import { useState, type FC } from 'react'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, RoofShape } from '../../core/types'
import type { Piece } from '../bar/kinds/record'
import { HeldPattern } from '../finishes/FinishesAhead'
import { newDormer } from './dormerEdit'
import { newRoof } from './room'
import { Lit } from './RoofTool'
import { RoofMesh } from './RoofMeshes'
import { toolChoices } from './toolChoices'

/** Off the lot, where nothing of the house meets it. */
const AWAY = 1000
/** Deep enough for a dormer of the sizes a new one has: on a roof 4 m deep none fits, and one that does not fit is not drawn. */
const SIZE = 8
const outline = { nodes: [[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]].map(([x, z]) => ({ x: AWAY + x, z: AWAY + z })), bulges: [0, 0, 0, 0] }
/** without a pattern, which would have to be drawn: what is tiled has its shader from FinishesAhead */
const PLAIN = { kind: 'membrane', color: '#cccccc' } as const

const ahead = (style: 'gable' | 'flat', drawn: (roof: RoofShape, doc: HouseDoc) => RoofShape, held: boolean): FC =>
  function Ahead() {
    // A house with nothing in it: what stands there would only have to be asked.
    const [doc] = useState(emptyDoc)
    const [roof] = useState(() => drawn({ ...newRoof('ahead', outline, { ...toolChoices(), levelId: doc.levels[0].id, style }), slopes: PLAIN }, doc))
    return held ? <Lit roof={roof} top={0} doc={doc} /> : <RoofMesh roof={roof} top={0} underLevel={false} inert />
  }
const bare = (roof: RoofShape) => roof
/** its pitch and ridge its own, not the tool's: on a flat pitch, or with the ridge the other way, the dormer would not fit */
const dormered = (roof: RoofShape, doc: HouseDoc) => ({ ...roof, pitchDeg: 45, pitchDegB: 45, ridgeAlongFirstEdge: true, dormers: [newDormer(doc, roof, { x: AWAY + SIZE / 2, z: AWAY + 1 }, 'ahead')] })

/** By its picture (v57): the framed one goes first, with the finish that a roof wears until it is placed. */
const pictured = (style: 'gable' | 'flat'): readonly Piece[] => [ahead(style, bare, true), () => <HeldPattern />, ahead(style, bare, false)].map((piece: Piece) => Object.assign(piece, { look: style }))

export const ROOFS_AHEAD: readonly Piece[] = [...pictured('gable'), ...pictured('flat'), ahead('gable', dormered, true), ahead('gable', dormered, false)]
