// The size a dragged resize handle is showing, before it is committed. Kept apart from
// the ghost store, whose moving ghost the opening's own pointer moves would overwrite.
import { create } from 'zustand'
import type { Id } from '../../core/types'
import type { Placed } from './resize'

export const useResizePreview = create<{ preview: { id: Id; placed: Placed } | null }>()(() => ({ preview: null }))
