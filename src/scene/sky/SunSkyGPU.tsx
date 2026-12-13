// New's sun and sky on WebGPU (ROADMAP B4): the same component, with the node sky. Loaded only when WebGPU is
// the renderer.
import type { RefObject } from 'react'
import type { Group } from 'three'
import { WEBGPU_SKY } from './skyGPU'
import { SunSky } from './SunSky'

export function SunSkyGPU({ content }: { content: RefObject<Group | null> }) {
  return <SunSky content={content} kit={WEBGPU_SKY} />
}
