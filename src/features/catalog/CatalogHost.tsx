// v40: gives the catalog's compile ahead (catalogWarm.ts) the scene, its renderer and its camera.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { setCatalogHost } from './catalogWarm'

export function CatalogHost() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const get = useThree((s) => s.get)
  useEffect(() => {
    setCatalogHost({ gl, scene, camera: () => get().camera })
    return () => setCatalogHost(null)
  }, [gl, scene, get])
  return null
}
