// v57: what HandsAhead makes the shaders of.
import type { FC } from 'react'
import { MarksAhead } from '../../scene/MarksAhead'
import { FinishesAhead } from '../finishes/FinishesAhead'
import { partRecord } from './kinds'
import { ROW } from './kinds/row'

/** What most of the row's parts have in common, and all a wall, a room and a floor need; then what each has of its own, in the row's order. */
export const PARTS: readonly FC[] = [MarksAhead, FinishesAhead, ...ROW.flatMap(({ id }) => partRecord(id)?.ahead ?? [])]
