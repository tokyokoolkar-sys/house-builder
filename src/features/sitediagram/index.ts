// v23 (SPEC v23 D1, D2): the site diagram's public face. Its switch is in the action cluster and its brief card in the HUD;
// this feature's layer draws the diagram in Plan. No tool.
import type { FeatureDef } from '../../core/types'
import { SiteDiagramLayer } from './SiteDiagramLayer'

export const siteDiagramFeature: FeatureDef = {
  tools: [],
  Layer: SiteDiagramLayer,
}
