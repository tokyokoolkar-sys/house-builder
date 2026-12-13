import type { FeatureDef } from '../core/types'
import { columnsFeature } from './columns'
import { floorsFeature } from './floors'
import { furnitureFeature } from './furniture'
import { measureFeature } from './measure'
import { openingsFeature } from './openings'
import { paintFeature } from './paint'
import { railingsFeature } from './railings'
import { repeatFeature } from './repeat'
import { roofsFeature } from './roofs'
import { roomsFeature } from './rooms'
import { refImageFeature } from './refimage'
import { shapesFeature } from './shapes'
import { siteFeature } from './site'
import { siteDiagramFeature } from './sitediagram'
import { snappingFeature } from './snapping'
import { stairsFeature } from './stairs'
import { streetFeature } from './street'
import { voidsFeature } from './voids'
import { wallsFeature } from './walls'

// Written once by the foundation. Builders change their own folder, never this list.
export const features: readonly FeatureDef[] = [
  wallsFeature,
  openingsFeature,
  floorsFeature,
  roofsFeature,
  paintFeature,
  columnsFeature,
  railingsFeature,
  stairsFeature,
  voidsFeature,
  roomsFeature,
  // v22: the reference image's layer, Plan only; its button is in the action cluster.
  refImageFeature,
  shapesFeature,
  repeatFeature,
  snappingFeature,
  // v18: the furniture tool's button comes before Measure, which stays last.
  furnitureFeature,
  // v19: the site tool's button comes after Furniture, before Measure.
  siteFeature,
  // v23: the street round the lot (scenery, no tool).
  streetFeature,
  // v23: the site diagram (Sun & wind) in Plan; its switch is in the action cluster.
  siteDiagramFeature,
  measureFeature,
]
