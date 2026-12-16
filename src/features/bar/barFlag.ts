// v37 prototype: the bar at the selected object (DECISIONS v37 rounds 1 and 2). Only with `?bar` in the address;
// without it the app is as it was. Read once, when the module loads, as the renderer choice is.
import type { SelectionKind } from '../../core/types'

export const BAR_ON = new URLSearchParams(globalThis.location?.search ?? '').has('bar')

/** The kinds the prototype gives a bar; every other kind keeps today's card. */
export const BAR_KINDS: ReadonlySet<SelectionKind> = new Set<SelectionKind>(['opening', 'wall'])

/** The sizes a kind's arrows show and take typed, which the More card leaves out (by their group's label). */
export const HANDLED_SIZES: Partial<Record<SelectionKind, ReadonlySet<string>>> = {
  opening: new Set(['Width', 'Height', 'Sill']),
  wall: new Set(['Height', 'Thickness']),
}
