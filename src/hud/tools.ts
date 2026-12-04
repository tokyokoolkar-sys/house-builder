import { TOOL_IDS } from '../core/constants'
import type { FeatureDef, ToolDef } from '../core/types'
import { features } from '../features/registry'
import { selectFeature } from './selectFeature'

export const allFeatures: readonly FeatureDef[] = [selectFeature, ...features]

/** Every tool, in toolbar and hotkey order. */
export const tools: readonly ToolDef[] = allFeatures
  .flatMap((feature) => feature.tools)
  .sort((a, b) => TOOL_IDS.indexOf(a.id) - TOOL_IDS.indexOf(b.id))
