// v47 (SPEC v47 rule 3): which catalog textures start with hex tiling on, and which of those turn their tiles. Read
// from an entry's Poly Haven categories and tags, with short hand lists over both answers (the borderline sheet fills
// them, SPEC v47 rule 16). Pure: no renderer, no store.
import type { CatalogTexture } from '../../core/types'
import type { CatalogEntry } from '../catalog/catalogList'

export interface HexDefault {
  /** hex tiling on unless the user turns it off */
  on: boolean
  /** each tile at a random angle too; false: shifts only (grain, streaks, layers) */
  turns: boolean
}

/** a surface with no repeating structure: the textures hex tiling is for (DECISIONS v47 round 1 Q3) */
const STOCHASTIC = new Set(['asphalt', 'concrete', 'plaster', 'plaster-concrete', 'sand', 'gravel', 'rock', 'snow', 'terrain'])
/** a surface laid in units or woven: the blend would break its courses, joints or threads (the spike: brick, boards) */
const GRID_CATEGORIES = new Set(['brick', 'tiles', 'wood', 'raw wood', 'roofing', 'bark', 'metal', 'cobblestone', 'leather', 'fabric'])
/**
 * Tags that mean units, courses or a drawn pattern on a stochastic texture (block walls, pavers, slates, stamped or
 * ribbed concrete, coursed stone). Whole words: "course" is Poly Haven's spelling of coarse, "coastline" is no line.
 */
const GRID_TAG = /\b(blocks?|tiles?|tiled|pavers?|patterned|pattern|stamped|slates?|bricks?|masonry|stonework|stone wall|fortress walls|fort|castle|dungeon|ancient walls|panels?|slabs?|herringbone|cladding|lines|linear|mosaic|ribbed)\b/
/** the same in an id, for walls of laid stone whose tags say only "wall" (rock_wall_05, medieval_wall_01) */
const GRID_ID = /(stone|rock)_wall|medieval|castle|defense_wall|ruins_wall|block|tile|paver|herringbone|slab|panel|brick|mosaic/
/** Tags that mean a direction: striations, strata, grooves, ripples, tyre tracks, brushing, layers. */
const DIRECTION_TAG = /stria|stratif|strata|sedimentary|groov|wavy|\btracks?\b|layered|brushed/
const DIRECTION_ID = /brushed|grooved|track|layers/

/**
 * Hand lists over the rule, by id (a colour version `id:version` is its own id). From the borderline sheet (the user's
 * yes, 2026-12-21): plaster with a few stones, which the `stone_wall` id pattern takes for laid stone, repeats plainly
 * and reads right hex-tiled; a concrete wall whose board lines its tags do not mention scatters them into short sticks.
 */
const HEX_ON: ReadonlySet<string> = new Set(['plaster_stone_wall_01'])
const HEX_OFF: ReadonlySet<string> = new Set(['concrete_wall_001'])
const SHIFT_ONLY: ReadonlySet<string> = new Set()

const tagsOf = (entry: CatalogEntry) => entry.tags.map((tag) => tag.trim().toLowerCase())

/** What a texture starts with: on for a stochastic texture without units (SPEC v47 rule 3), turning unless it has a direction. */
export function hexDefault(entry: CatalogEntry): HexDefault {
  const tags = tagsOf(entry)
  const stochastic = entry.categories.some((c) => STOCHASTIC.has(c)) && !entry.categories.some((c) => GRID_CATEGORIES.has(c))
  const ruled = stochastic && !tags.some((tag) => GRID_TAG.test(tag)) && !GRID_ID.test(entry.id)
  const on = HEX_ON.has(entry.id) || (ruled && !HEX_OFF.has(entry.id))
  const directed = tags.some((tag) => DIRECTION_TAG.test(tag)) || DIRECTION_ID.test(entry.id) || SHIFT_ONLY.has(entry.id)
  return { on, turns: !directed }
}

/** Whether a surface draws hex-tiled: its switch as the user set it, else its texture's default (SPEC v47 rule 1). */
export const hexTiled = (texture: CatalogTexture, entry: CatalogEntry): boolean => texture.hex ?? hexDefault(entry).on
