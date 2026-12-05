// What the stair tool places next.
import { create } from 'zustand'
import { STAIR_WIDTH_DEFAULT } from '../../core/constants'

export const useStairSettings = create<{ width: number }>()(() => ({ width: STAIR_WIDTH_DEFAULT }))
