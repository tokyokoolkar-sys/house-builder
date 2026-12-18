// The changes made to voids, each one commit. Deleting a void or one of its points is the store's own.
import { distance } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { DEFAULT_FINISH } from '../../core/finishes'

export const GROUND_REFUSAL = 'Voids cut the floor of an upper level'

/** a round void's least radius, metres (SPEC v39 rule 10) */
export const MIN_VOID_RADIUS = 0.25
export const SMALL_CIRCLE = 'A round void needs a radius of at least 0.25 m'

/** The round void a centre and a point on its edge make: 2 points, the centre less and plus the radius towards it. */
export function circleVoid(centre: Vec2, edge: Vec2): { nodes: Vec2[]; bulges: number[]; radius: number } {
  const radius = distance(centre, edge)
  return { nodes: [{ x: 2 * centre.x - edge.x, z: 2 * centre.z - edge.z }, { x: edge.x, z: edge.z }], bulges: [radius, radius], radius }
}

/** A new void on an upper level, railed; v39 with its edges' bulges when it has curved ones (a round void). */
export function addVoid(levelId: Id, nodes: readonly Vec2[], bulges?: readonly number[]): void {
  const id = crypto.randomUUID()
  useHouse.getState().commit('Add void', (draft) => {
    draft.voids[id] = {
      id,
      levelId,
      nodes: nodes.map(({ x, z }) => ({ x, z })),
      ...(bulges ? { bulges: [...bulges] } : {}),
      railing: true,
      railingFinish: DEFAULT_FINISH.steel(),
    }
  })
}

/** v39: with the bulges the move left (absent = all straight), as a floor's point move. */
export function moveVoidPoint(id: Id, nodes: Vec2[], bulges?: number[]): void {
  const { doc, commit } = useHouse.getState()
  if (!Object.hasOwn(doc.voids, id)) return
  commit('Move void point', (draft) => {
    const target = draft.voids[id]
    target.nodes = nodes
    if (bulges) target.bulges = bulges
    else delete target.bulges
  })
}

/** No commit when the railing is already so. */
export function setRailing(id: Id, railing: boolean): void {
  const { doc, commit } = useHouse.getState()
  if (!Object.hasOwn(doc.voids, id) || doc.voids[id].railing === railing) return
  commit(railing ? 'Railing on' : 'Railing off', (draft) => void (draft.voids[id].railing = railing))
}
