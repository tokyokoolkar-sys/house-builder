// v19: the site feature's public face. v57 (SPEC v57 rules 13 and 22): its tool lays a street, and what it draws beside that is the lot's
// two arrows and the street that is held; the grounds, fences and plants of Garden are laid by the tools of others.
import type { FeatureDef } from '../../core/types'
import { SiteLayer } from './SiteLayer'

export const siteFeature: FeatureDef = {
  tools: [{ id: 'site', label: 'Site', hotkey: 'O' }],
  Layer: SiteLayer,
}
