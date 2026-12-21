// v41 (SPEC v41): the Paint card's Texture row. "Choose…" opens the "Poly Haven textures" panel for the brush: a pick
// loads the texture into the brush (no commit) and closes it; with one loaded, the row shows it with Scale, "Turn 90°"
// and Remove, which change only the brush. v47: and "Hex tiling", the brush's own.
import type { TextureTarget } from '../catalog/textureChooser'
import { TextureControls } from '../catalog/TextureRow'
import { loadBrushTexture, removeBrushTexture, setBrushTextureHex, setBrushTextureScale, turnBrushTexture, useBrush } from './brushStore'

/** The brush as the panel's target: it opens on "Used in this house" (else All), warms nothing, and never refuses a pick. */
const BRUSH: TextureTarget = {
  family: null,
  current: { get: () => useBrush.getState().texture?.id, subscribe: useBrush.subscribe },
  pick: (entry) => {
    loadBrushTexture(entry.id, entry.mean)
    return 'picked'
  },
  warm: false,
}

export function BrushTextureRow() {
  const texture = useBrush((s) => s.texture)
  return (
    <TextureControls texture={texture} target={BRUSH} onScale={setBrushTextureScale} onTurn={turnBrushTexture} onHex={setBrushTextureHex} onRemove={removeBrushTexture} />
  )
}
