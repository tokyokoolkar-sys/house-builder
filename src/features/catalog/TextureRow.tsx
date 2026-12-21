// v40 (SPEC v40 rules 3-4): a finish card's Texture row. Without a texture, "Choose…" under Colour opens the panel. With
// one, it stands in place of the Finish and Colour rows: its thumbnail and name (which open the panel again), Scale,
// "Turn 90°" and Remove, and a note when it is not drawn. v41: the paint brush's card shows the same controls. v47
// (SPEC v47 rule 13): and "Hex tiling" Off | On under Scale, once the list holds the id.
import { useEffect, useId, useRef } from 'react'
import { removePartTexture, setPartTextureHex, setPartTextureScale, turnPartTexture, type AnyFinish, type FinishPart } from '../../core/finishEdit'
import type { CatalogTexture } from '../../core/types'
import { useHouse } from '../../core/store'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { hexTiled } from '../textures/hexRules'
import { CATALOG_CAP, drawnTextureIds, TEXTURE_SCALE_MAX, TEXTURE_SCALE_MIN, textureIds } from './catalogRules'
import { loadCatalog, thumbUrl } from './catalogList'
import { useCatalogList } from './useCatalogList'
import { chooseTexture, closeTextureChooser, releaseTextureChooser, useTextureChooser, type TextureTarget } from './textureChooser'
import './texture.css'

const SCALE_RULE = { min: TEXTURE_SCALE_MIN, max: TEXTURE_SCALE_MAX, step: 0.05 }
const formatScale = (scale: number) => `${Number(scale.toFixed(2))}×`

export function TextureRow({ part, finish }: { part: FinishPart; finish: AnyFinish }) {
  const id = finish.texture?.id
  // Beyond the cap (rule 4): the first CATALOG_CAP ids in id order are drawn.
  const notDrawn = useHouse((s) => {
    if (!id) return false
    const ids = textureIds(s.doc)
    return ids.length > CATALOG_CAP && !drawnTextureIds(ids).has(id)
  })
  return (
    <TextureControls
      texture={finish.texture}
      target={part}
      notDrawn={notDrawn}
      onScale={(scale) => setPartTextureScale(part, scale)}
      onTurn={() => turnPartTexture(part)}
      onHex={(on) => setPartTextureHex(part, on)}
      onRemove={() => removePartTexture(part)}
    />
  )
}

export interface TextureControlsProps {
  texture: CatalogTexture | undefined
  /** what "Choose…" opens the panel for: a card's part or (v41) the brush */
  target: FinishPart | TextureTarget
  /** beyond the cap (a part's, rule 4) */
  notDrawn?: boolean
  onScale: (scale: number) => void
  onTurn: () => void
  /** v47: hex tiling on or off as pressed */
  onHex: (on: boolean) => void
  onRemove: () => void
}

/** The Texture row's controls: "Choose…", or the texture with Scale, "Hex tiling", "Turn 90°" and Remove. */
export function TextureControls({ texture, target, notDrawn = false, onScale, onTurn, onHex, onRemove }: TextureControlsProps) {
  const owner = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const open = useTextureChooser((s) => s.open?.owner === owner)
  const list = useCatalogList()
  const id = texture?.id

  // The row going (another selection, another part, the card closing) closes the panel it opened.
  useEffect(() => () => releaseTextureChooser(owner), [owner])
  // A textured part's name comes from the list.
  useEffect(() => {
    if (id) loadCatalog().catch(() => {})
  }, [id])

  // The getter is read at close: a pick turns "Choose…" into the texture's button, which this same ref then holds.
  // Pressed again while its panel is open, it closes it (as its aria-expanded says).
  const choose = () => (open ? closeTextureChooser() : chooseTexture(target, owner, () => opener.current))

  if (!texture || !id) {
    return (
      <OptionGroup label="Texture">
        <button ref={opener} type="button" className="option-button texture-choose" aria-expanded={open} onClick={choose}>
          Choose…
        </button>
      </OptionGroup>
    )
  }

  const entry = list?.get(id)
  // what the surface draws: the switch as set, else the texture's default (SPEC v47 rule 13)
  const hex = entry ? hexTiled(texture, entry) : null
  const note = notDrawn
    ? `Not drawn: this house uses more than ${CATALOG_CAP} textures`
    : list && !entry
      ? 'Not in the Poly Haven list: drawn as its finish'
      : null
  return (
    <div className="texture-row">
      <OptionGroup label="Texture">
        <button ref={opener} type="button" className="texture-current" aria-expanded={open} title="Choose another texture" onClick={choose}>
          <img src={thumbUrl(id)} alt="" width={44} height={44} />
          <span>{entry?.name ?? id}</span>
        </button>
      </OptionGroup>
      {note ? <p className="texture-note">{note}</p> : null}
      <OptionGroup label="Scale">
        <NumberField label="Scale" value={texture.scale} rule={SCALE_RULE} format={formatScale} onCommit={onScale} />
      </OptionGroup>
      {hex === null ? null : (
        <OptionGroup label="Hex tiling">
          <OptionButton selected={!hex} onClick={() => onHex(false)}>
            Off
          </OptionButton>
          <OptionButton selected={hex} onClick={() => onHex(true)}>
            On
          </OptionButton>
        </OptionGroup>
      )}
      <div className="option-row texture-actions">
        <button type="button" className="option-button" onClick={onTurn}>
          Turn 90°
        </button>
        <button type="button" className="option-button" onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  )
}
