// The meter mounted in a scene (SPEC v21 rule 2): it wraps the renderer's render while it is there, and puts it back.
import { useThree } from '@react-three/fiber'
import { describe, expect, it } from 'vitest'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { Meter } from './Meter'

type Gl = { render: unknown }

describe('Meter', () => {
  it('wraps render while mounted and restores it when unmounted', async () => {
    const seen: { gl?: Gl; original?: unknown } = {}
    // Reads the renderer before the Meter's effects run, so its render is the one the Meter wraps.
    function Probe() {
      const gl = useThree((s) => s.gl) as unknown as Gl
      if (!seen.gl) {
        seen.gl = gl
        seen.original = gl.render
      }
      return null
    }
    let rig: Rig | undefined
    try {
      rig = await mountScene(
        <>
          <Probe />
          <Meter />
        </>,
      )
      expect(seen.gl!.render).not.toBe(seen.original)
      await rig.unmount()
      rig = undefined
      expect(seen.gl!.render).toBe(seen.original)
    } finally {
      await rig?.unmount()
    }
  })
})
