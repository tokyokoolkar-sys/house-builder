// The changes made to voids, each one commit. Deleting a void or one of its points is the store's own.
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { DEFAULT_FINISH } from '../../core/finishes'

export const GROUND_REFUSAL = 'Voids cut the floor of an upper level'

/** A new void on an upper level, railed. */
export function addVoid(levelId: Id, nodes: readonly Vec2[]): void {
  const id = crypto.randomUUID()
  useHouse.getState().commit('Add void', (draft) => {
    draft.voids[id] = {
      id,
      levelId,
      nodes: nodes.map(({ x, z }) => ({ x, z })),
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
