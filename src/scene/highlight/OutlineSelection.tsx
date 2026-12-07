// Tells the two outline effects which meshes to glow, once per change of what is selected, hovered or drawn.
import { useThree } from '@react-three/fiber'
import type { OutlineEffect } from 'postprocessing'
import { useEffect } from 'react'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { useCutStore } from '../../features/walls/cutStore'
import { useHover } from './hoverStore'
import { meshesOf } from './pickMeshes'

export function OutlineSelection({ strong, soft }: { strong: OutlineEffect | null; soft: OutlineEffect | null }) {
  const scene = useThree((s) => s.scene)
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const tool = useUI((s) => s.tool)
  const level = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  const cut = useCutStore((s) => s.cut)
  const hovered = useHover((s) => s.hover)

  // An effect, so that the meshes of this very change are mounted when the scene is walked.
  useEffect(() => {
    const chosen = meshesOf(scene, doc, selected)
    strong?.selection.set(chosen)
    // A selected object under the pointer keeps its strong glow alone.
    const under = meshesOf(scene, doc, hovered ? [hovered.selection] : [])
    soft?.selection.set(under.filter((mesh) => !chosen.includes(mesh)))
    // Selecting turns a layer on in each mesh; a rebuilt composer's new effect uses the same layer, so it goes first.
    return () => {
      strong?.selection.clear()
      soft?.selection.clear()
    }
  }, [scene, doc, selected, tool, level, cutaway, cut, hovered, strong, soft])

  return null
}
