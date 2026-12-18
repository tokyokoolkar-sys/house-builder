// v40: gives the catalog's compile ahead (catalogWarm.ts) the scene, its renderer and its camera, and its maps
// (catalogMaps.ts) the renderer's upload.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import type { Texture } from 'three'
import { setCatalogUpload } from './catalogMaps'
import { setCatalogHost } from './catalogWarm'

export function CatalogHost() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const get = useThree((s) => s.get)
  useEffect(() => {
    setCatalogHost({ gl, scene, camera: () => get().camera })
    // Both renderers have it (WebGLRenderer.initTexture, three's common Renderer.initTexture).
    setCatalogUpload((texture: Texture) => (gl as unknown as { initTexture(texture: Texture): void }).initTexture(texture))
    return () => {
      setCatalogHost(null)
      setCatalogUpload(null)
    }
  }, [gl, scene, get])
  return null
}
