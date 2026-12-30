// v57: while Bounced light makes no shaders ahead (off, or in Classic), this does.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Scene } from 'three'
import { sceneLights, type CompilingRenderer } from './compileThrough'
import { PlainShapes } from './plainShapes'
import { setAheadCompiler } from './shapesAhead'

/** for how many pictures the light has to be the same sort: New's sky comes a moment after its sun */
const SAME = 20

/** What of the light is part of every lit shader. The hour changes none of it. */
const lightSort = (renderer: unknown, scene: Scene): string => [scene.environment !== null, ...sceneLights(renderer, scene).map((light) => light.type + light.castShadow)].join()

export function PlainAhead() {
  const gl = useThree((s) => s.gl) as unknown as CompilingRenderer
  const scene = useThree((s) => s.scene)
  const get = useThree((s) => s.get)
  const made = useRef<PlainShapes | null>(null)
  const light = useRef({ sort: '', pictures: 0 })
  useFrame(() => {
    const sort = lightSort(gl, scene)
    if (sort !== light.current.sort) light.current = { sort, pictures: 0 }
    if (++light.current.pictures !== SAME) return
    // What was made for another light serves no more.
    made.current?.dispose()
    made.current = new PlainShapes(gl, scene, () => get().camera)
    setAheadCompiler(made.current)
  })
  useEffect(
    () => () => {
      setAheadCompiler(null)
      made.current?.dispose()
      made.current = null
    },
    [],
  )
  return null
}
