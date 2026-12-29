// v57 (SPEC v57 rule 29): one panel for how the house is shown: what shows, the light, the look, the blur, View mode, and what is hidden or locked.
import { useMemo } from 'react'
import { SHAPE_GRID_SIZES, WALL_GRID_SIZES } from '../core/constants'
import { useLook, useLookStore } from '../core/look'
import { usePhoto, usePhotoStore } from '../core/photo'
import { useProjects } from '../core/projects'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { listFlagged } from '../core/visibility'
import { toggleClearances, useClearances } from '../features/furniture/clearancesStore'
import { toggleDimensions, useDimensions } from '../features/rooms/dimensionsStore'
import { toggleSiteDiagram, useSiteDiagram } from '../features/sitediagram/siteDiagramStore'
import { toggleView } from '../features/view/view'
import { BlurRows } from './BlurRows'
import { OptionButton } from './controls'
import { HiddenList } from './HiddenList'
import { LightRows } from './LightRows'
import { PanelGroup, PanelRow, SwitchRow, TopPanel } from './TopPanel'

const ONLY_PLAN = 'Only in Plan'

/** SPEC v9 Q15: the grid, shown or not, and the two steps of it. G still toggles. */
function GridRows() {
  const shown = useUI((s) => s.gridShown)
  const objectSnap = useUI((s) => s.objectSnap)
  const sizes = useUI((s) => s.gridSizes)
  const { toggleGrid, setGridSizes, setObjectSnap } = useUI.getState()
  return (
    <>
      <SwitchRow label="Grid" on={shown} set={(on) => on !== shown && toggleGrid()} title="Shown or not (G); it holds either way" />
      <PanelRow label="Grid for walls">
        {WALL_GRID_SIZES.map((wall) => (
          <OptionButton key={wall} selected={sizes.wall === wall} onClick={() => setGridSizes({ wall })}>
            {`${wall} m`}
          </OptionButton>
        ))}
      </PanelRow>
      <PanelRow label="Grid for points">
        {SHAPE_GRID_SIZES.map((shape) => (
          <OptionButton key={shape} selected={sizes.shape === shape} onClick={() => setGridSizes({ shape })}>
            {`${shape} m`}
          </OptionButton>
        ))}
      </PanelRow>
      {/* v56 (SPEC v56 rule 16) */}
      <SwitchRow label="Snap to objects" note="Alt held: nothing snaps" on={objectSnap} set={setObjectSnap} />
    </>
  )
}

function ShownRows({ onPicture }: { onPicture: () => void }) {
  const plan = useUI((s) => s.cameraMode === 'plan')
  const clearances = useClearances((s) => s.clearances)
  const dimensions = useDimensions((s) => s.dimensions)
  const diagram = useSiteDiagram((s) => s.diagram)
  // A picture is kept with its project; without one there is nowhere to keep it.
  const project = useProjects((s) => s.openId !== null)
  return (
    <>
      <SwitchRow label="Clearances" on={clearances} set={(on) => on !== clearances && toggleClearances()} title="The room each piece needs, red where it does not fit" />
      <SwitchRow label="Dimensions" note={ONLY_PLAN} disabled={!plan} on={plan && dimensions} set={(on) => on !== dimensions && toggleDimensions()} title="The storey's overall sizes and its corners, outside each side" />
      <SwitchRow label="Sun & wind" note={ONLY_PLAN} disabled={!plan} on={plan && diagram} set={(on) => on !== diagram && toggleSiteDiagram()} title="The sun's rise and set at the solstices and equinox, the north and the wind" />
      <PanelRow label="Reference picture" note={ONLY_PLAN}>
        <button type="button" className="option-button" disabled={!plan || !project} title="A PNG or JPG under this storey, scaled by two clicked points" onClick={onPicture}>
          Open…
        </button>
      </PanelRow>
    </>
  )
}

function LookRows() {
  const chosen = useLookStore((s) => s.look)
  const { setLook } = useLookStore.getState()
  const drawn = useLook() === 'new'
  const photo = usePhoto()
  return (
    <>
      <PanelRow label="Look">
        <OptionButton selected={chosen === 'new'} onClick={() => setLook('new')}>
          New
        </OptionButton>
        <OptionButton selected={chosen === 'classic'} onClick={() => setLook('classic')}>
          Classic
        </OptionButton>
      </PanelRow>
      {/* v31: Poly Haven maps on brick, oak and shingle, which both renderers draw. */}
      <SwitchRow label="Photo textures" note={drawn ? undefined : 'In the New look, not in Plan'} disabled={!drawn} on={photo === 'on'} set={(on) => usePhotoStore.getState().setPhoto(on ? 'on' : 'off')} />
    </>
  )
}

export function DisplayPanel({ onPicture }: { onPicture: () => void }) {
  const doc = useHouse((s) => s.doc)
  const flagged = useMemo(() => listFlagged(doc), [doc])
  return (
    <TopPanel label="Display" wide>
      <PanelGroup label="Shown">
        <GridRows />
        <ShownRows onPicture={onPicture} />
      </PanelGroup>
      <PanelGroup label="Light">
        <LightRows />
      </PanelGroup>
      <PanelGroup label="Look">
        <LookRows />
      </PanelGroup>
      <PanelGroup label="Blur">
        <BlurRows />
      </PanelGroup>
      <PanelGroup label="View mode">
        <PanelRow label="Only look, nothing to change">
          <button type="button" className="option-button" title="View mode (V)" onClick={toggleView}>
            View mode
          </button>
        </PanelRow>
      </PanelGroup>
      {flagged.length > 0 ? (
        <PanelGroup label={`Hidden or locked: ${flagged.length}`}>
          <HiddenList rows={flagged} />
        </PanelGroup>
      ) : null}
    </TopPanel>
  )
}
