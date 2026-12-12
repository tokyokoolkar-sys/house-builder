import { TOOL_IDS } from '../core/constants'
import type { FeatureDef, SelectionKind, SelectionPanel, ToolDef, ToolId } from '../core/types'
import { features } from '../features/registry'
import { selectFeature } from './selectFeature'

export const allFeatures: readonly FeatureDef[] = [selectFeature, ...features]

/** A tool not in TOOL_IDS (measure, v14) comes after all of them, in the order its feature lists it. */
const toolRank = (id: ToolId): number => (TOOL_IDS.includes(id) ? TOOL_IDS.indexOf(id) : TOOL_IDS.length)

/** Every tool, in toolbar and hotkey order. */
export const tools: readonly ToolDef[] = allFeatures
  .flatMap((feature) => feature.tools)
  .sort((a, b) => toolRank(a.id) - toolRank(b.id))

/** The card a feature offers for a selected object of this kind, if any. */
export function selectionPanel(kind: SelectionKind): SelectionPanel | undefined {
  return allFeatures.find((feature) => feature.selectionOptions?.[kind])?.selectionOptions?.[kind]
}
