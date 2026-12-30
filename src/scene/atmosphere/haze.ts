// v51 (SPEC v51 rule 10): the haze beyond the lot, in the New look. It grows with the distance from the lot's edge, not
// from the camera, so the house and its lot are clear from anywhere. Its colour and thickness follow the sun and the
// weather. Pure numbers; hazeGPU.ts and atmosphereGL.ts draw it from the picture's depth.
import { useMemo } from 'react'
import { Color, Vector2 } from 'three'
import { lotHalf } from '../../core/lot'
import { useHouse } from '../../core/store'
import { useSkyNow } from '../../core/sunSettings'
import { useStanding } from '../../features/street/standing'
import { cloudDay, nightShare } from '../sky/nightLight'
import { smooth } from '../sky/sunLight'

/** a haze's colour, as bright as the sky behind it, and how thick it is for each metre beyond the lot */
const kind = (color: string, light: number, density: number) => ({ color: new Color(color).multiplyScalar(light), density })
const NOON = kind('#cfe0f2', 1, 0.0035)
const GOLDEN = kind('#ffd9bb', 1, 0.0075)
const NIGHT = kind('#22375f', 0.8, 0.007)
const CLOUD = kind('#d3d7da', 1.4, 0.008)
const CLOUD_NIGHT = kind('#30363d', 1, 0.008)

export interface Haze {
  color: Color
  density: number
}

/** How much of the light is a low sun's: whole from 4 to 10 degrees, gone by day and once the sun is down. */
export const goldenShare = (elevation: number): number => smooth(-4, 4, elevation) * (1 - smooth(10, 26, elevation))

export function hazeAt(elevation: number, overcast: boolean): Haze {
  const mix = (a: Haze, b: Haze, share: number): Haze => ({ color: a.color.clone().lerp(b.color, share), density: a.density + (b.density - a.density) * share })
  if (overcast) return mix(CLOUD_NIGHT, CLOUD, cloudDay(elevation))
  return mix(mix(NOON, GOLDEN, goldenShare(elevation)), NIGHT, nightShare(elevation))
}

/** The haze over this house's surroundings now, and half its lot each way; none without a street. */
export function useHaze(): Haze & { half: Vector2 } {
  const street = useHouse((s) => s.doc.site.context !== undefined)
  const coming = useStanding((s) => s.coming)
  const latitude = useHouse((s) => s.doc.site.latitude)
  const north = useHouse((s) => s.doc.site.north)
  const x = useHouse((s) => lotHalf(s.doc).x)
  const z = useHouse((s) => lotHalf(s.doc).z)
  const { elevation, overcast } = useSkyNow({ latitude, north })
  return useMemo(() => {
    const haze = hazeAt(elevation, overcast)
    return { ...haze, density: street && !coming ? haze.density : 0, half: new Vector2(x, z) }
  }, [elevation, overcast, street, coming, x, z])
}
