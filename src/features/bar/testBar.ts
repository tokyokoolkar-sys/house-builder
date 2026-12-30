// For the bar's tests: a server render sees each store's first state, so the states as they are now are lent to it.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useAtmosphereStore } from '../../core/atmosphere'
import { useBounceStore } from '../../core/bounce'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { usePlacing } from '../../core/groupActions'
import { useLookStore } from '../../core/look'
import { usePhotoStore } from '../../core/photo'
import { useProjects } from '../../core/projects'
import { useHouse } from '../../core/store'
import { useStickyKeys } from '../../core/stickyKeys'
import { useSunSettings } from '../../core/sunSettings'
import { useTracedGlassStore } from '../../core/tracedGlass'
import type { HouseDoc, Railing, Selection, Stair, Void } from '../../core/types'
import { useUI } from '../../core/ui'
import { useLevelCard } from '../../hud/levelCardStore'
import { useBar } from './barStore'
import { useTextureChooser } from '../catalog/textureChooser'
import { useSavedCells } from '../facade/editor/cellParts'
import { useEditorView } from '../facade/editor/editorView'
import { useCellEditor } from '../facade/editorStore'
import { useBrush } from '../paint/brushStore'
import { useClearances } from '../furniture/clearancesStore'
import { useFurnitureTool } from '../furniture/furnitureToolStore'
import { useMeasureStore } from '../measure/measureStore'
import { useRefImage } from '../refimage/refImageStore'
import { useParts } from '../repeat/parts'
import { useDormerPlacing } from '../roofs/dormerEdit'
import { useRoofDraft } from '../roofs/roofDraft'
import { useDimensions } from '../rooms/dimensionsStore'
import { useSiteDiagram } from '../sitediagram/siteDiagramStore'
import { useRailingDraft } from '../railings/railingDraft'
import { useRailingSettings } from '../railings/railingSettings'
import { newFollower } from '../follow/pairs'
import { screenFacade } from '../railings/screen/screenFace'
import { useFloorDraft } from '../floors/floorDraft'
import { useGarden } from '../site/gardenHand'
import { useBrief } from '../sitediagram/briefStore'
import { useKnife } from '../shapes/knife/knifeStore'
import { useShapeTool } from '../shapes/shapeToolStore'
import { useStairSettings } from '../stairs/stairSettings'
import { useWallSettings } from '../walls/wallSettings'

/** What the top bar and the storeys go by. */
const TOP = [useLookStore, usePhotoStore, useSunSettings, useAtmosphereStore, useBounceStore, useTracedGlassStore, useClearances, useDimensions, useSiteDiagram, useProjects, useRefImage, useLevelCard, useMeasureStore]

export function markup(element: ReactElement): string {
  const restore = [useHouse, useUI, useBar, usePlacing, useRailingSettings, useStairSettings, useRailingDraft, useWallSettings, useGarden, useFloorDraft, useRoofDraft, useBrief, useStickyKeys, useParts, useTextureChooser, useCellEditor, useEditorView, useSavedCells, useBrush, useDormerPlacing, useFurnitureTool, useShapeTool, useKnife, ...TOP].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => {
      for (const key of Object.keys(first)) if (!(key in saved)) delete (first as Record<string, unknown>)[key]
      Object.assign(first, saved)
    }
  })
  try {
    return renderToStaticMarkup(element)
  } finally {
    restore.forEach((undo) => undo())
  }
}

const at = (x: number, z: number) => ({ x, z })

/** A straight stair, a bars railing and an opening upstairs, far from one another. */
export function barHouse(change: { stair?: Partial<Stair>; railing?: Partial<Railing>; hole?: Partial<Void> } = {}): HouseDoc {
  const doc = emptyDoc()
  const [ground] = doc.levels
  doc.levels.push({ ...ground, id: 'up' })
  const run = { levelId: ground.id, kind: 'bars' as const, height: 1, finish: DEFAULT_FINISH.steel() }
  doc.stairs.s = { id: 's', levelId: ground.id, at: at(-4, -4), dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), ...change.stair }
  doc.railings.r = { ...run, id: 'r', nodes: [at(-4, 4), at(0, 4)], ...change.railing }
  doc.voids.v = { id: 'v', levelId: 'up', nodes: [at(2, 2), at(4, 2), at(4, 4), at(2, 4)], railing: true, railingFinish: DEFAULT_FINISH.steel(), ...change.hole }
  return doc
}

/** The same with three screens that follow one floor. */
export function followedHouse(): HouseDoc {
  const doc = barHouse()
  const levelId = doc.levels[0].id
  doc.floors.f = { id: 'f', levelId, nodes: [at(-2, -1), at(2, -1), at(2, 1), at(-2, 1)], finish: { kind: 'oak', color: 'chalk' }, height: 0.5, sideFinish: { kind: 'plaster', color: 'chalk' } } as HouseDoc['floors'][string]
  doc.followers = { F: newFollower('F', 'floor-facade', 'f') }
  for (const [i, id] of ['x', 'y', 'z'].entries()) doc.railings[id] = { id, levelId, nodes: [at(i, 2), at(i + 0.5, 2)], kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade: screenFacade(), follower: 'F' } as Railing
  return doc
}

export const FOLLOWING: Selection[] = ['x', 'y', 'z'].map((id) => ({ kind: 'railing', id }))

export function open(doc: HouseDoc, ...selected: Selection[]): void {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', viewing: null, editing: false, activeLevelId: doc.levels[0].id, toasts: [], selected, selection: selected.length === 1 ? selected[0] : null })
  useBar.setState(useBar.getInitialState())
}

/** The names of the buttons, in their order. */
export const names = (html: string): string[] =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes, inside]) => /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? inside.replace(/<[^>]*>/g, ''))
