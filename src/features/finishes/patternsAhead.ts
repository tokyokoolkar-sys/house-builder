// v57 (SPEC v57 rule 56): the patterns of what is in the hand, drawn while it is held. Each is drawn on first use, and that was the moment
// the thing was placed: the oak floor of a new visitor's first room took 19 to 31 ms of it.
import type { Material, Mesh, Object3D } from 'three'
import type { FinishFamily } from '../../core/finishes'
import { currentLook } from '../../core/look'
import { finishNormalMap } from './normalMaps'
import { finishTexture } from './textures'

/** A pattern as finishTexture is asked for it. */
export interface PatternOf {
  family: FinishFamily
  kind: string
  unit: number
}

/** Marks what wears a pattern of one pixel with the one that it stands for (FinishesAhead). */
export const standsForPattern = (material: Material, pattern: PatternOf): void => void (material.userData.standsFor = pattern)

/** Those that the materials of these and all under them stand for, each once. */
export function patternsIn(root: Object3D): PatternOf[] {
  const found = new Map<string, PatternOf>()
  root.traverse((object) => {
    for (const material of [(object as Mesh).material ?? []].flat()) {
      const pattern = material.userData.standsFor as PatternOf | undefined
      if (pattern) found.set(JSON.stringify(pattern), pattern)
    }
  })
  return [...found.values()]
}

/** The pieces it is drawn in: its colours, then in the New look its relief. They stay where whatever wears it takes them from. */
export const piecesOf = ({ family, kind, unit }: PatternOf): (() => unknown)[] => [
  () => finishTexture(family, kind, unit),
  ...(currentLook() === 'new' ? [() => finishNormalMap(family, kind, unit)] : []),
]
