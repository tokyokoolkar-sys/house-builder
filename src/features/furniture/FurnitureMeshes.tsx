// v18: the pieces of the house as shown, repeat copies included (SPEC v18 rule 4). Each is one mesh of its geometry
// (furnitureGeometry), turned by its rotation, mirrored by `mirrored` and standing on the floor under its centre plus
// its base. Under the select tool a click selects one and a press on a selected one drags it; the measure tool lands on
// them; every other tool goes through them to what is behind.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { Plane, Vector3 } from 'three'
import { useLevelPlace } from '../../core/levels'
import { useLook } from '../../core/look'
import { pickData } from '../../core/pick'
import type { Furniture } from '../../core/types'
import { useUI } from '../../core/ui'
import { useView } from '../../core/view'
import { useIsHidden } from '../../core/visibility'
import { surfaceMaterial } from '../finishes/materials'
import { beginFurnitureDrag, dragFurnitureTo, endFurnitureDrag, pastClickSlop, useFurnitureDrag } from './furnitureDrag'
import { furnitureGeometry, geometryKey } from './furnitureGeometry'
import { pieceRaycast } from './furniturePick'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { isPlant } from './plants'
import { defaultFurnitureFinish, isLightKind } from './furnitureKinds'
import { LIGHT_MATERIAL } from './lights'
import { drawnHeight, furnitureLift, furnitureYaw } from './furniturePose'
import { useFurnitureSizing } from './furnitureSizing'
import { clickSlop } from '../../core/pointer'

const noRaycast = () => null
/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

function FurnitureMesh({ piece }: { piece: Furniture }) {
  // While the piece is dragged, or pulled larger, it is drawn as the drag has it.
  const sized = useFurnitureSizing((s) => s.sized?.[piece.id])
  const drawn = useFurnitureDrag((s) => (s.drag?.id === piece.id ? s.drag.piece : (sized ?? piece)))
  const place = useLevelPlace(piece.levelId)
  // The platform under its centre, as the house is shown (a platform's copy holds a piece's copy).
  const lift = useView((view) => furnitureLift(view, drawn))
  // v26: a pendant drawn shorter than stored when its level is too low for it (drawnHeight).
  const bodyHeight = useView((view) => drawnHeight(view, drawn))
  const tool = useUI((s) => s.tool)
  const selected = useUI((s) => s.selection?.kind === 'furniture' && s.selection.id === piece.id)
  const hidden = useIsHidden('furniture', piece) || place.relation === 'above'
  // v21: in New a fixture's lit part (its geometry's second group) glows; in Classic one material draws all of it, so it
  // reads in its finish like any piece (SPEC v21 L4, L5).
  const glows = useLook() === 'new' && isLightKind(drawn.kind)
  const selecting = tool === 'select' && place.relation !== 'above'
  const measuring = tool === 'measure' && place.relation !== 'above'
  // Nothing is made for a piece that is not shown: a plant takes some milliseconds to grow.
  const shape = { ...drawn, height: bodyHeight }
  const key = geometryKey(shape)
  const geometry = useMemo(() => (hidden ? undefined : furnitureGeometry(shape)), [key, hidden]) // eslint-disable-line react-hooks/exhaustive-deps
  // Picked by its body box, so a press on an open part (a bowl, between legs) still lands on the piece; v52: a plant by
  // its hull, so its crown does not take every click under it.
  const pickBody = useMemo(() => pieceRaycast({ ...drawn, height: bodyHeight }), [drawn.kind, drawn.width, drawn.depth, bodyHeight]) // eslint-disable-line react-hooks/exhaustive-deps

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'furniture', id: piece.id })
  }
  // Only a selected piece moves; a press on another selects it on click.
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || !selected) return
    event.stopPropagation()
    beginFurnitureDrag(piece, event)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useFurnitureDrag.getState()
    if (!drag || drag.id !== piece.id) return
    event.stopPropagation()
    // The button is no longer down, so the release went unseen: give the drag up, commit nothing.
    if (!(event.buttons & 1)) return endFurnitureDrag(false)
    if (!pastClickSlop(drag, event)) return
    gripPlane.constant = -drag.grip.y
    if (!event.ray.intersectPlane(gripPlane, hit)) return
    dragFurnitureTo({ x: hit.x, z: hit.z })
  }

  if (!geometry) return null
  // v19: a plant's colours are its own, in its vertices (SPEC v19 rule 8).
  const body = isPlant(drawn.kind) ? PLANT_MATERIAL : surfaceMaterial('trim', drawn.finish ?? defaultFurnitureFinish(drawn.kind))
  return (
    <mesh
      position={[drawn.at.x, place.base + lift, drawn.at.z]}
      rotation={[0, furnitureYaw(drawn), 0]}
      // three.js draws a mesh scaled by -1 with its faces' winding turned, so its outside stays outside.
      scale={[drawn.mirrored ? -1 : 1, 1, 1]}
      geometry={geometry}
      material={glows ? [body, LIGHT_MATERIAL] : body}
      castShadow
      receiveShadow
      raycast={selecting || measuring ? pickBody : noRaycast}
      userData={pickData({ selection: { kind: 'furniture', id: piece.id }, part: 'body' })}
      onClick={selecting ? select : undefined}
      onPointerDown={selecting ? press : undefined}
      onPointerMove={selecting ? move : undefined}
    />
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoFurnitureMesh = memo(FurnitureMesh, (before, after) => JSON.stringify(before.piece) === JSON.stringify(after.piece))

export function FurnitureMeshes() {
  const furniture = useView((v) => v.furniture)
  // A drag in progress is dropped when the meshes go (a level or tool change unmounts nothing here, the layer does).
  useEffect(() => () => endFurnitureDrag(false), [])
  return Object.values(furniture).map((piece) => <MemoFurnitureMesh key={piece.id} piece={piece} />)
}
