// v51 (SPEC v51 rules 5 and 7): the New look's light from noon to midnight, under a clear sky or a grey one, as numbers.
// Pure. It all follows the sun's height, so the slider past sunset brings the same night as the button.
import { Color, Vector3 } from 'three'
import { GRASS, INDOOR_GROUND, SKY } from '../Lights'
import { fillStrength, SUN_GONE, smooth, sunColor, sunIntensity } from './sunLight'

/** 0 by day, 1 once the sky holds none of the sun's light: the blue sky, the stars, the blue fill. From sunset on, or three's sky turns brown first. */
export const nightShare = (elevation: number): number => 1 - smooth(-8, 0, elevation)
/** the lamps people turn on: the street's, the neighbours' windows, rooms without a lamp of their own */
export const lampShare = (elevation: number): number => 1 - smooth(-6, 0, elevation)
/** the moon's light, which only begins once the sun's has gone, as one light gives both */
export const moonShare = (elevation: number): number => 1 - smooth(-11, SUN_GONE - 1, elevation)

/** the moon stands still, where it lights a house well; nothing astronomical (rule 7) */
export const TO_MOON = new Vector3(-15, 14, 7).normalize()
const MOON_STRENGTH = 0.9
const MOON_COLOR = new Color('#9db8ff')

const NIGHT_SKY = new Color('#6f8fd0')
const NIGHT_GRASS = new Color('#1d2740')
const FILL_NIGHT = 0.5

/** What an overcast sky leaves of the sun, and gives back from every side. */
const CLOUDED_SUN = 0.04
const CLOUD_FILL = 1.6
const CLOUD_FILL_NIGHT = 0.55
const CLOUD_LIGHT = new Color('#dfe5ea')
const CLOUD_LIGHT_NIGHT = new Color('#9db4d8')
/**
 * what the environment map's grey sky is multiplied by. In Walk the rooms are lit by little else, and three's clear sky
 * is far brighter than the grey one is drawn.
 */
export const cloudSky = (walking: boolean): Color => new Color().setScalar(walking ? 2 : 1)
/** how much of an overcast day is left at this height of the sun */
export const cloudDay = (elevation: number): number => smooth(-8, 12, elevation)

export interface MainLight {
  /** toward it: the sun, or the moon once the sun is gone */
  toward: Vector3
  color: Color
  intensity: number
}

/** The one light that casts shadows. */
export function mainLight(elevation: number, toSun: Vector3, overcast: boolean): MainLight {
  if (elevation <= SUN_GONE) return { toward: TO_MOON, color: MOON_COLOR.clone(), intensity: overcast ? 0 : MOON_STRENGTH * moonShare(elevation) }
  const color = sunColor(elevation, new Color())
  if (!overcast) return { toward: toSun, color, intensity: sunIntensity(elevation) }
  return { toward: toSun, color: color.lerp(CLOUD_LIGHT, 0.8), intensity: sunIntensity(elevation) * CLOUDED_SUN }
}

export interface Fill {
  sky: Color
  ground: Color
  intensity: number
}

/** The light from every side: the sky's from above, the ground's from below. */
export function fillLight(elevation: number, walking: boolean, overcast: boolean): Fill {
  const night = nightShare(elevation)
  const ground = new Color(walking ? INDOOR_GROUND : GRASS)
  if (overcast) {
    const day = cloudDay(elevation)
    return { sky: CLOUD_LIGHT_NIGHT.clone().lerp(CLOUD_LIGHT, day), ground: ground.multiplyScalar(0.35 + 0.65 * day), intensity: CLOUD_FILL_NIGHT + (CLOUD_FILL - CLOUD_FILL_NIGHT) * day }
  }
  return {
    sky: new Color(SKY).lerp(NIGHT_SKY, night),
    ground: ground.lerp(NIGHT_GRASS, night),
    intensity: fillStrength(elevation, walking) * (1 - night) + FILL_NIGHT * night,
  }
}
