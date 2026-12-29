// v57 (SPEC v57 rule 12): what the brush has beside its finish, in the head of its strip: the colour, a texture of one's own, "Colour only" and
// Pick. A texture stands in place of the finish and the colour (SPEC v41): while the brush has one, neither the colour nor "Colour only" is there.
import { useEffect, useId, useRef } from 'react'
import { resolveColor } from '../../core/finishes'
import { useStickyKeys } from '../../core/stickyKeys'
import { useHouse } from '../../core/store'
import type { CatalogTexture } from '../../core/types'
import { ColourRow } from '../../hud/FinishPicker'
import { setMenu } from '../bar/barState'
import { Popover } from '../bar/Popover'
import { loadCatalog, thumbUrl } from '../catalog/catalogList'
import { chooseTexture, closeTextureChooser, releaseTextureChooser, useTextureChooser, type TextureTarget } from '../catalog/textureChooser'
import { TextureControls } from '../catalog/TextureRow'
import { useCatalogList } from '../catalog/useCatalogList'
import { loadBrushTexture, removeBrushTexture, setBrushTextureHex, setBrushTextureScale, turnBrushTexture, useBrush } from './brushStore'

export const COLOUR_MENU = 'paint-colour'
export const TEXTURE_MENU = 'paint-texture'

/** The brush as the panel's target: it opens on "Used in this house" (else All), warms nothing, and never refuses a pick. */
const BRUSH: TextureTarget = {
  family: null,
  current: { get: () => useBrush.getState().texture?.id, subscribe: useBrush.subscribe },
  pick: (entry) => {
    // As a picture's press does (kinds/paint).
    useStickyKeys.getState().setPick(false)
    loadBrushTexture(entry.id, entry.mean)
    return 'picked'
  },
  warm: false,
}

function BrushColour() {
  const color = useBrush((s) => s.color)
  const customs = useHouse((s) => s.doc.customColors)
  return (
    <Popover
      menu={COLOUR_MENU}
      kind="dialog"
      label="Colour"
      className="bar-button"
      width={336}
      face={
        <>
          <span className="bar-swatch" style={{ backgroundColor: resolveColor(color) }} />
          Colour
        </>
      }
    >
      <ColourRow color={color} customs={customs} onColor={(next) => useBrush.setState({ color: next })} />
    </Popover>
  )
}

/** With no texture yet the press opens the list of them at once: there is nothing else to set. */
function ChooseTexture() {
  const owner = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const open = useTextureChooser((s) => s.open?.owner === owner)
  useEffect(() => () => releaseTextureChooser(owner), [owner])
  // Read as the panel closes: a pick has put the texture's own button in the place of this one.
  const back = () => opener.current ?? document.querySelector<HTMLElement>('.strip .brush-texture')
  return (
    <button ref={opener} type="button" className="bar-button brush-texture" aria-haspopup="dialog" aria-expanded={open} title="Paint with a texture" onClick={() => (open ? closeTextureChooser() : chooseTexture(BRUSH, owner, back))}>
      Texture…
    </button>
  )
}

function BrushTexture({ texture }: { texture: CatalogTexture }) {
  const name = useCatalogList()?.get(texture.id)?.name ?? texture.id
  useEffect(() => {
    loadCatalog().catch(() => {})
  }, [])
  const remove = () => {
    // The panel goes with the texture, or it would stand open again with the next one.
    setMenu(null)
    removeBrushTexture()
  }
  return (
    <Popover
      menu={TEXTURE_MENU}
      kind="dialog"
      label={`Texture: ${name}`}
      className="bar-button brush-texture"
      width={300}
      face={
        <>
          <span className="bar-swatch">
            <img src={thumbUrl(texture.id)} alt="" />
          </span>
          <span className="brush-texture-name">{name}</span>
        </>
      }
    >
      <TextureControls texture={texture} target={BRUSH} onScale={setBrushTextureScale} onTurn={turnBrushTexture} onHex={setBrushTextureHex} onRemove={remove} />
    </Popover>
  )
}

export function PaintHead() {
  const texture = useBrush((s) => s.texture)
  const colourOnly = useBrush((s) => s.colourOnly)
  const picking = useStickyKeys((s) => s.pick)
  return (
    <>
      {texture ? null : <BrushColour />}
      {texture ? <BrushTexture texture={texture} /> : <ChooseTexture />}
      <div className="strip-buttons">
        {texture ? null : (
          <button type="button" className="strip-button" aria-pressed={colourOnly} title="Each part keeps its finish and gets this colour" onClick={() => useBrush.setState({ colourOnly: !colourOnly })}>
            Colour only
          </button>
        )}
        <button type="button" className="strip-button" aria-pressed={picking} title="Pick a finish from the house (Alt)" onClick={() => useStickyKeys.getState().setPick(!picking)}>
          Pick
        </button>
      </div>
    </>
  )
}
