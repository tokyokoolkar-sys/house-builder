// v15 track R: the points of the railing being drawn (SPEC v15 rule 6). Held here so the keys and the card read the same
// points the tool draws.
import { create } from 'zustand'
import type { Vec2 } from '../../core/types'

export const useRailingDraft = create<{ points: Vec2[] }>()(() => ({ points: [] }))

export const addPoint = (point: Vec2): void => void useRailingDraft.setState((s) => ({ points: [...s.points, point] }))
export const removeLastPoint = (): void => void useRailingDraft.setState((s) => ({ points: s.points.slice(0, -1) }))
export const clearPoints = (): void => void useRailingDraft.setState({ points: [] })
