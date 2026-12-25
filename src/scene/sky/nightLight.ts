// v51 (SPEC v51 rules 5 and 7): the New look's light from noon to midnight, under a clear sky or a grey one, as numbers.
// Pure. It all follows the sun's height, so the slider past sunset brings the same night as the button.
import { Color, Vector3 } from 'three'
import { GRASS, INDOOR_GROUND, SKY } from '../Lights'
import { fillStrength, ROOM_SKY, skyLight, SUN_GONE, smooth, sunColor, sunIntensity, type MapSky } from './sunLight'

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
/** what a grey sky is multiplied by in a room in Walk, lit by little else: three's clear sky is far brighter than the grey one is drawn */
const CLOUD_ROOM_SKY = new Color(2, 2, 2)
/** how much of an overcast day is left at this height of the sun */
export const cloudDay = (elevation: number): number => smooth(-8, 12, elevation)

/**
 * v54: how much of a room's light Walk has where the walker stands: all of it `indoors` (0..1), and everywhere once it is
 * night, which is as dark in a room as out; none in the other views.
 */
export const roomShare = (elevation: number, walking: boolean, indoors: number): number => (walking ? Math.max(indoors, nightShare(elevation)) : 0)

/** What the environment map's sky is multiplied by, `room` (0..1) of the way from outdoors to a room's, and what a room takes of it in this view. */
export function mapSky(elevation: number, overcast: boolean, walking: boolean, room: number): MapSky {
  const inRoom = overcast ? CLOUD_ROOM_SKY : ROOM_SKY
  const light = (overcast ? new Color(1, 1, 1) : skyLight(elevation)).lerp(inRoom, room)
  return { light, rooms: walking ? inRoom : light, walking }
}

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

/** The light from every side: the sky's from above, the ground's from below; `room` (0..1) of the way from outdoors to a room's. */
export function fillLight(elevation: number, room: number, overcast: boolean): Fill {
  const night = nightShare(elevation)
  const ground = new Color(GRASS).lerp(new Color(INDOOR_GROUND), room)
  if (overcast) {
    const day = cloudDay(elevation)
    return { sky: CLOUD_LIGHT_NIGHT.clone().lerp(CLOUD_LIGHT, day), ground: ground.multiplyScalar(0.35 + 0.65 * day), intensity: CLOUD_FILL_NIGHT + (CLOUD_FILL - CLOUD_FILL_NIGHT) * day }
  }
  return {
    sky: new Color(SKY).lerp(NIGHT_SKY, night),
    ground: ground.lerp(NIGHT_GRASS, night),
    intensity: fillStrength(elevation, room) * (1 - night) + FILL_NIGHT * night,
  }
}
