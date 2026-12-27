// The meshes of what a tool holds under the pointer, for the light line round it (GhostOutline, OutlineSelection).
import type { Mesh } from 'three'
import { create } from 'zustand'

export const useGhostMeshes = create<{ meshes: readonly Mesh[] }>()(() => ({ meshes: [] }))
