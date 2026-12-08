// The object (and part) under the pointer, under the select and paint tools.
import { create } from 'zustand'
import type { PartName, PickTag } from '../../core/pick'
import type { Selection, Vec2 } from '../../core/types'

export interface Hover {
  selection: Selection
  tag: PickTag
  part: PartName | undefined
  /** where the pointer first met this part */
  point: Vec2
}

export const useHover = create<{ hover: Hover | null }>()(() => ({ hover: null }))

const keyOf = (hover: Hover | null) => {
  if (!hover) return ''
  const { tag, part } = hover
  const object = 'room' in tag ? `${tag.room.levelId}/${tag.room.id}` : `${tag.selection.kind}/${tag.selection.id}`
  return `${object}/${part ?? ''}`
}

/** Publishes only a change of object or part, so a pointer moving over one face re-renders nothing. */
export function setHover(hover: Hover | null): void {
  if (keyOf(hover) !== keyOf(useHover.getState().hover)) useHover.setState({ hover })
}
