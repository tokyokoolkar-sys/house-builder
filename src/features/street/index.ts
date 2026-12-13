// v23: the street feature's public face (SPEC v23 23b). No tool: the street is set in the Site card and only drawn here.
import type { FeatureDef } from '../../core/types'
import { StreetLayer } from './StreetLayer'

export const streetFeature: FeatureDef = {
  tools: [],
  Layer: StreetLayer,
}
