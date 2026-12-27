// Tells the two outline effects which meshes to glow, once per change of what is selected, hovered or drawn.
import { useThree } from '@react-three/fiber'
import type { Object3D } from 'three'
import { useEffect } from 'react'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { followedSources } from '../../features/follow/group'
import { useCutStore } from '../../features/walls/cutStore'
import { useGhostMeshes } from './ghostMeshes'
import { useHover } from './hoverStore'
import { meshesOf } from './pickMeshes'

/** What an outline takes: postprocessing's OutlineEffect, or the WebGPU trial's stand-in round three's OutlineNode. */
export interface OutlineTarget {
  selection: { set(objects: Object3D[]): unknown; clear(): unknown }
}

export function OutlineSelection({ strong, soft }: { strong: OutlineTarget | null; soft: OutlineTarget | null }) {
  const scene = useThree((s) => s.scene)
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const tool = useUI((s) => s.tool)
  const level = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  const cut = useCutStore((s) => s.cut)
  const hovered = useHover((s) => s.hover)
  const ghost = useGhostMeshes((s) => s.meshes)

  // An effect, so that the meshes of this very change are mounted when the scene is walked.
  useEffect(() => {
    const chosen = [...meshesOf(scene, doc, selected), ...ghost]
    strong?.selection.set(chosen)
    // A selected object under the pointer keeps its strong glow alone. v48 (SPEC v48 rule 10): a selected follower's
    // source glows faintly too, as a hovered object does.
    const under = meshesOf(scene, doc, [...(hovered ? [hovered.selection] : []), ...followedSources(doc, selected)])
    soft?.selection.set(under.filter((mesh) => !chosen.includes(mesh)))
    // Selecting turns a layer on in each mesh; a rebuilt composer's new effect uses the same layer, so it goes first.
    return () => {
      strong?.selection.clear()
      soft?.selection.clear()
    }
  }, [scene, doc, selected, tool, level, cutaway, cut, hovered, ghost, strong, soft])

  return null
}
