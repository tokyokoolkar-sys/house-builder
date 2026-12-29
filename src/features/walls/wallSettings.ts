// What the wall tool draws next: its picture, its thickness and which face of the drawn line the body sits on (SPEC v12 rules 9, 11).
// v57 (SPEC v57 rule 9): as they were used last, kept in this browser and never in the house.
import { create } from 'zustand'
import { WALL_THICKNESS } from '../../core/constants'
import { keep, keptText, keptValue, onHandChange } from '../../core/kept'
import { WALL_PICTURES, type WallLook } from '../bar/partPictures'
import { WALL_THICKNESS_MAX, WALL_THICKNESS_MIN, wallThickness } from '../../core/wallFaces'

/** Where the body sits across the line as it is drawn: centred, or wholly left or right of it. */
export const DRAW_ON = ['centre', 'left', 'right'] as const
export type DrawOn = (typeof DRAW_ON)[number]

export interface WallSettings {
  /** Curve (SPEC v19 rule 2): a drag from a wall's free end lays an arc that carries on from it */
  look: WallLook
  thickness: number
  drawOn: DrawOn
}

export const WALL_KEY = 'house-builder:wall'
const FIRST: WallSettings = { look: 'wall', thickness: WALL_THICKNESS, drawOn: 'centre' }

/** What was kept, field by field: one that says nothing sensible is as at the very first. */
export function readWallSettings(text: string | null): WallSettings {
  const { look, thickness, drawOn } = keptValue(text) ?? {}
  return {
    look: WALL_PICTURES.find((one) => one.look === look)?.look ?? FIRST.look,
    thickness: typeof thickness === 'number' && thickness >= WALL_THICKNESS_MIN && thickness <= WALL_THICKNESS_MAX ? thickness : FIRST.thickness,
    drawOn: DRAW_ON.find((one) => one === drawOn) ?? FIRST.drawOn,
  }
}

export const useWallSettings = create<WallSettings>()(() => readWallSettings(keptText(WALL_KEY)))
useWallSettings.subscribe((settings) => keep(WALL_KEY, settings))

// How tall it is the picture says.
onHandChange((doc, last) => {
  for (const wall of Object.values(doc.walls)) {
    const was = last.walls[wall.id]
    if (was && wallThickness(wall) !== wallThickness(was)) useWallSettings.setState({ thickness: wallThickness(wall) })
  }
})
