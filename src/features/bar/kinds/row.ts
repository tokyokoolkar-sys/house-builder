// v57 (SPEC v57 rules 1 to 4): the names of the row, in its order, each with its key and with the tool its press takes. A name is no
// tool: Door and Window share one.
import type { ToolId } from '../../../core/types'

const NAMES = [
  { id: 'room', name: 'Room', key: '3', tool: 'room' },
  { id: 'wall', name: 'Wall', key: '2', tool: 'wall' },
  { id: 'door', name: 'Door', key: '4', tool: 'opening' },
  { id: 'window', name: 'Window', key: '4', tool: 'opening' },
  { id: 'floor', name: 'Floor', key: '5', tool: 'floor' },
  { id: 'roof', name: 'Roof', key: '6', tool: 'roof' },
  { id: 'stair', name: 'Stair', key: '9', tool: 'stair' },
  { id: 'railing', name: 'Railing', key: 'n', tool: 'railing' },
  { id: 'column', name: 'Column', key: '8', tool: 'column' },
  { id: 'furniture', name: 'Furniture', key: 'f', tool: 'furniture' },
  { id: 'paint', name: 'Paint', key: '7', tool: 'paint' },
  { id: 'garden', name: 'Garden', key: 'o', tool: 'site' },
  { id: 'shape', name: 'Shape', key: '0', tool: 'shape' },
  // It has no key, and is there while this browser has a saved part. What it holds waits under an empty hand's tool.
  { id: 'saved', name: 'Saved', tool: 'select' },
] as const satisfies readonly { id: string; name: string; key?: string; tool: ToolId }[]

/** What the hand can hold: a name of the row, or Measure, which stands in the top bar. */
export type PartId = (typeof NAMES)[number]['id'] | 'measure'

export interface PartName {
  id: PartId
  name: string
  /** the key that takes it, as `event.key` in lower case */
  key?: string
  tool: ToolId
}

export const ROW: readonly PartName[] = NAMES
const ALL: readonly PartName[] = [...NAMES, { id: 'measure', name: 'Measure', key: 'm', tool: 'measure' }]

export const nameOf = (id: PartId): PartName => ALL.find((one) => one.id === id)!
export const namesOfTool = (tool: ToolId): PartName[] => ALL.filter((one) => one.tool === tool)

/** The part a key takes: where two share one, the other of them once the first is in the hand (4 is Door, again Window). */
export function partForKey(key: string, inHand: PartId | null): PartId | undefined {
  const own = ALL.filter((one) => one.key === key)
  return own[(own.findIndex(({ id }) => id === inHand) + 1) % own.length]?.id
}
