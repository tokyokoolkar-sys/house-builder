// The changes made to voids, each one commit. Deleting a void or one of its points is the store's own.
import { distance } from '../../core/geometry'
import { useHouse } from '../../core/store'
import { styledVoid } from '../../core/stairStyles'
import type { Id, StairStyle, Vec2, Void } from '../../core/types'
import { DEFAULT_FINISH } from '../../core/finishes'
import { isStyle } from '../railings/railingLook'
import { useRailingSettings } from '../railings/railingSettings'

export const GROUND_REFUSAL = 'Voids cut the floor of an upper level'

/** a round void's least radius, metres (SPEC v39 rule 10) */
export const MIN_VOID_RADIUS = 0.25
export const SMALL_CIRCLE = 'A round void needs a radius of at least 0.25 m'

/** The round void a centre and a point on its edge make: 2 points, the centre less and plus the radius towards it. */
export function circleVoid(centre: Vec2, edge: Vec2): { nodes: Vec2[]; bulges: number[]; radius: number } {
  const radius = distance(centre, edge)
  return { nodes: [{ x: 2 * centre.x - edge.x, z: 2 * centre.z - edge.z }, { x: edge.x, z: edge.z }], bulges: [radius, radius], radius }
}

/**
 * A new void on an upper level, railed; v39 with its edges' bulges when it has curved ones (a round void). v55 (SPEC v55
 * rule 49): in the style the Railing tool used last, Plain when that was none of the four.
 */
export function addVoid(levelId: Id, nodes: readonly Vec2[], bulges?: readonly number[]): void {
  const id = crypto.randomUUID()
  const shape: Void = {
    id,
    levelId,
    nodes: nodes.map(({ x, z }) => ({ x, z })),
    ...(bulges ? { bulges: [...bulges] } : {}),
    railing: true,
    railingFinish: DEFAULT_FINISH.steel(),
  }
  const { look } = useRailingSettings.getState()
  useHouse.getState().commit('Add void', (draft) => void (draft.voids[id] = styledVoid(shape, isStyle(look) ? look : undefined)))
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

/** v55 (SPEC v55 rule 42): how the railing round an opening looks. */
export type VoidLook = StairStyle | 'plain' | 'none'

export const voidLookOf = ({ railing, railingStyle }: Pick<Void, 'railing' | 'railingStyle'>): VoidLook => (railing ? (railingStyle ?? 'plain') : 'none')

/** v55 (SPEC v55 rule 39): another picture picked for it: one commit. Switched off, it keeps its style for when it comes back. */
export function setVoidLook(id: Id, look: VoidLook): void {
  if (look === 'none') return setRailing(id, false)
  const { doc, commit } = useHouse.getState()
  const current = doc.voids[id]
  if (!current || voidLookOf(current) === look) return
  commit('Style', (draft) => void (draft.voids[id] = { ...styledVoid(current, look === 'plain' ? undefined : look), railing: true }))
}
