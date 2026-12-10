// The repeat card's directions (SPEC v12 rule 3): a step is a direction and a spacing. Pure.
import type { Step3 } from '../../core/types'
import { stepLength } from './caps'

export type DirectionId = 'east' | 'west' | 'south' | 'north' | 'up' | 'wall'

export interface Direction {
  id: DirectionId
  label: string
  /** the unit step; a lone opening's steps run along its wall, kept on x */
  unit: Step3
}

export const DIRECTIONS: readonly Direction[] = [
  { id: 'east', label: '→ x', unit: { x: 1, y: 0, z: 0 } },
  { id: 'west', label: '← x', unit: { x: -1, y: 0, z: 0 } },
  { id: 'south', label: '↓ z', unit: { x: 0, y: 0, z: 1 } },
  { id: 'north', label: '↑ z', unit: { x: 0, y: 0, z: -1 } },
  { id: 'up', label: 'Up', unit: { x: 0, y: 1, z: 0 } },
]
export const ALONG_WALL: Direction = { id: 'wall', label: 'Along wall', unit: { x: 1, y: 0, z: 0 } }

/** The direction a step points nearest to. */
export function directionOf(step: Step3, alongWall: boolean): DirectionId {
  if (alongWall) return 'wall'
  const length = stepLength(step) || 1
  let best = DIRECTIONS[0]
  let score = -Infinity
  for (const one of DIRECTIONS) {
    const dot = (step.x * one.unit.x + step.y * one.unit.y + step.z * one.unit.z) / length
    if (dot > score) [best, score] = [one, dot]
  }
  return best.id
}

/** The step `spacing` metres the given way. */
export function stepOf(id: DirectionId, spacing: number): Step3 {
  const { unit } = id === 'wall' ? ALONG_WALL : DIRECTIONS.find((one) => one.id === id)!
  const at = (v: number) => Math.round(v * spacing * 1e6) / 1e6 + 0
  return { x: at(unit.x), y: at(unit.y), z: at(unit.z) }
}

/** A row's first direction offers a second one across it: x gives z, anything else gives x. */
export const acrossFor = (id: DirectionId): DirectionId => (id === 'east' || id === 'west' ? 'south' : 'east')
