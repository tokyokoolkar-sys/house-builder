// New's sun and sky in the WebGPU trial (ROADMAP B4): the same component, with the node sky. Loaded only with
// ?renderer=webgpu.
import type { RefObject } from 'react'
import type { Group } from 'three'
import { WEBGPU_SKY } from './skyGPU'
import { SunSky } from './SunSky'

export function SunSkyGPU({ content }: { content: RefObject<Group | null> }) {
  return <SunSky content={content} kit={WEBGPU_SKY} />
}
