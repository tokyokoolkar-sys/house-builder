// v19: the site feature's public face (SPEC v19 rule 9). The tool has no number: its key is O. Clicking the ground
// does nothing in it, so its layer draws nothing.
import type { FeatureDef } from '../../core/types'
import { SiteOptions } from './SiteOptions'

const SiteLayer = () => null

export const siteFeature: FeatureDef = {
  tools: [{ id: 'site', label: 'Site', hotkey: 'O', Options: SiteOptions }],
  Layer: SiteLayer,
}
