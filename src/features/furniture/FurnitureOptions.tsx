// v18: a selected piece's card (SPEC v18 rule 4): its sizes (greyed on fixed kinds), its turn and its finish. Each
// change is one commit; none when the value does not change. Delete is the card row's.
import { furniturePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { Furniture } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { regrowPlant, setFurnitureRotation, setFurnitureSize, setPlantShape, tidySize } from './furnitureEdit'
import { kindInfo, sizeEditable, sizeLimits, type FurnitureSize } from './furnitureKinds'
import { isPlant } from './plants'
import { PlantShapeRow } from './PlantShapeRow'
import { plantForm } from './plantShapes'
import './furniture.css'

const SIZE_STEP = 0.05
const TURN_STEP = 15
/** what a typed value is rounded to: a centimetre, a tenth of a degree (the steppers move by the steps above) */
const TYPED_SIZE = 0.01
const TYPED_TURN = 0.1
const SIZES: { size: FurnitureSize; label: string }[] = [
  { size: 'width', label: 'Width' },
  { size: 'depth', label: 'Depth' },
  { size: 'height', label: 'Height' },
]

function SizeField({ piece, size, label }: { piece: Furniture; size: FurnitureSize; label: string }) {
  const [min, max] = sizeLimits(piece.kind, size)
  const editable = sizeEditable(piece.kind, size)
  if (!editable) {
    return (
      <OptionGroup label={label}>
        <span className="furniture-fixed" aria-label={label}>
          {piece[size].toFixed(2)} m
        </span>
      </OptionGroup>
    )
  }
  return (
    <OptionGroup label={label}>
      <NumberField
        label={label}
        value={piece[size]}
        rule={{ min, max, step: TYPED_SIZE }}
        format={(v) => `${v.toFixed(2)} m`}
        onCommit={(v) => setFurnitureSize(piece.id, size, v)}
        onStep={(direction) => setFurnitureSize(piece.id, size, tidySize(Math.round((piece[size] + direction * SIZE_STEP) / SIZE_STEP) * SIZE_STEP))}
      />
    </OptionGroup>
  )
}

export function FurnitureOptions() {
  const id = useUI((s) => (s.selection?.kind === 'furniture' ? s.selection.id : undefined))
  const piece = useHouse((s) => (id && Object.hasOwn(s.doc.furniture, id) ? s.doc.furniture[id] : undefined))
  if (!piece) return null
  return (
    <>
      <p className="furniture-kind">{kindInfo(piece.kind).label}</p>
      {/* v52: the shape a plant is grown in, and another plant of that shape (SPEC v52 rule 8). */}
      <PlantShapeRow kind={piece.kind} shape={plantForm(piece)} onPick={(shape) => setPlantShape(piece.id, shape)} />
      {isPlant(piece.kind) ? (
        <OptionGroup label="Growth">
          <OptionButton selected={false} onClick={() => regrowPlant(piece.id)}>
            New shape
          </OptionButton>
        </OptionGroup>
      ) : null}
      {SIZES.map(({ size, label }) => (
        <SizeField key={size} piece={piece} size={size} label={label} />
      ))}
      <OptionGroup label="Rotation">
        <NumberField
          label="Rotation"
          value={piece.rotationDeg}
          rule={{ min: -Infinity, max: Infinity, step: TYPED_TURN }}
          format={(v) => `${Number(v.toFixed(1))}°`}
          onCommit={(v) => setFurnitureRotation(piece.id, v)}
          onStep={(direction) => setFurnitureRotation(piece.id, piece.rotationDeg + direction * TURN_STEP)}
        />
      </OptionGroup>
      {/* v19: a plant's colours are fixed (SPEC v19 rule 8): it has no finish to pick. */}
      {isPlant(piece.kind) ? null : <FinishPicker key={piece.id} parts={[{ key: 'furniture', label: 'Furniture', part: furniturePart(piece.id) }]} />}
    </>
  )
}
