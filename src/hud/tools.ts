import { TOOL_IDS } from '../core/constants'
import type { FeatureDef, SelectionKind, SelectionPanel, ToolDef } from '../core/types'
import { features } from '../features/registry'
import { selectFeature } from './selectFeature'

export const allFeatures: readonly FeatureDef[] = [selectFeature, ...features]

/** Every tool, in toolbar and hotkey order. */
export const tools: readonly ToolDef[] = allFeatures
  .flatMap((feature) => feature.tools)
  .sort((a, b) => TOOL_IDS.indexOf(a.id) - TOOL_IDS.indexOf(b.id))

/** The card a feature offers for a selected object of this kind, if any. */
export function selectionPanel(kind: SelectionKind): SelectionPanel | undefined {
  return allFeatures.find((feature) => feature.selectionOptions?.[kind])?.selectionOptions?.[kind]
}
