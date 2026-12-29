// v18: the zones and clashes drawn on the floor (SPEC v18 rule 10). With the Clearances switch on, every zone on the
// active level shows as a faint patch just over the floor, red where something stands in it, and a red body gets a red
// outline. Whatever the switch, the piece being dragged and the selected piece show their own zones (phase A has no
// ghost state to read for a piece being placed).
import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three'
import { useActiveLevel } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { Furniture, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { useView } from '../../core/view'
import { clashesOf } from './clashes'
import { useClearances } from './clearancesStore'
import { useFurnitureDrag } from './furnitureDrag'
import { useFurnitureGhost } from './furnitureGhostStore'
import { furnitureCorners, furnitureLift } from './furniturePose'
import { useFurnitureSizing } from './furnitureSizing'
import { zonesOf } from './zones'

/**
 * How far over the level's floor the patches lie, metres: above the floor drawings (room floors sit 1 cm up, their
 * outlines 1.5 cm), under anything standing on the floor. At 4 mm they were hidden under a room's floor.
 */
const PATCH_LIFT = 0.025
const ZONE_COLOR = '#4a90c2'
const RED = '#d43c2f'
const noRaycast = () => null

/** One geometry of flat quads (each four points at one height), two triangles each. */
function quadsGeometry(quads: { outline: { x: number; z: number }[]; y: number }[]): BufferGeometry {
  const positions: number[] = []
  for (const { outline: [a, b, c, d], y } of quads) {
    for (const p of [a, b, c, a, c, d]) positions.push(p.x, y, p.z)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  return geometry
}

/** The twelve edges of each red body, as line pairs. */
function edgesGeometry(boxes: { corners: { x: number; z: number }[]; bottom: number; top: number }[]): BufferGeometry {
  const positions: number[] = []
  for (const { corners, bottom, top } of boxes) {
    for (let i = 0; i < 4; i++) {
      const [a, b] = [corners[i], corners[(i + 1) % 4]]
      positions.push(a.x, bottom, a.z, b.x, bottom, b.z, a.x, top, a.z, b.x, top, b.z, a.x, bottom, a.z, a.x, top, a.z)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  return geometry
}

/** The house with the dragged piece where the drag has it, so its zones and clashes follow it. */
function withDragged(view: HouseDoc, dragged: Furniture | null): HouseDoc {
  if (!dragged || !view.furniture[dragged.id]) return view
  return { ...view, furniture: { ...view.furniture, [dragged.id]: dragged } }
}

/** v57: and with those that are pulled larger as the pull draws them. */
const withSized = (view: HouseDoc, sized: Readonly<Record<string, Furniture>> | null): HouseDoc => (sized ? { ...view, furniture: { ...view.furniture, ...sized } } : view)

/** The house with the furniture tool's ghost in it (not yet placed), so its zones show and clash before the click. */
function withGhost(view: HouseDoc, ghost: Furniture | null): HouseDoc {
  return ghost ? { ...view, furniture: { ...view.furniture, [ghost.id]: ghost } } : view
}

export function ZonesLayer() {
  const on = useClearances((s) => s.clearances)
  const active = useActiveLevel()
  const view = useView((v) => v)
  const dragged = useFurnitureDrag((s) => s.drag?.piece ?? null)
  const sized = useFurnitureSizing((s) => s.sized)
  const ghost = useFurnitureGhost((s) => s.ghost)
  const selectedId = useUI((s) => (s.selection?.kind === 'furniture' ? s.selection.id : null))

  const drawn = useMemo(() => {
    const shown = withGhost(withDragged(withSized(view, sized), dragged), ghost)
    const own = new Set([dragged?.id, ghost?.id, selectedId, ...Object.keys(sized ?? {})].filter((id): id is string => !!id))
    if (!on && own.size === 0) return null
    const clashes = clashesOf(shown, active.id)
    const plain: { outline: { x: number; z: number }[]; y: number }[] = []
    const red: typeof plain = []
    const bodies: { corners: { x: number; z: number }[]; bottom: number; top: number }[] = []
    for (const piece of Object.values(shown.furniture)) {
      if (piece.levelId !== active.id || isHidden(shown, 'furniture', piece)) continue
      if (!on && !own.has(piece.id)) continue
      const floor = active.base + furnitureLift(shown, { ...piece, base: 0 })
      const dropped = clashes.dropped.get(piece.id)
      const reds = clashes.zones.get(piece.id)
      for (const zone of zonesOf(piece)) {
        if (dropped?.has(zone.side)) continue
        ;(reds?.has(zone.side) ? red : plain).push({ outline: zone.outline, y: floor + PATCH_LIFT })
      }
      if (clashes.bodies.has(piece.id)) {
        const bottom = active.base + furnitureLift(shown, piece)
        bodies.push({ corners: furnitureCorners(piece), bottom, top: bottom + piece.height })
      }
    }
    return { plain: quadsGeometry(plain), red: quadsGeometry(red), bodies: edgesGeometry(bodies) }
  }, [on, view, dragged, sized, ghost, selectedId, active.id, active.base])

  useEffect(
    () => () => {
      drawn?.plain.dispose()
      drawn?.red.dispose()
      drawn?.bodies.dispose()
    },
    [drawn],
  )

  if (!drawn) return null
  return (
    <group>
      <mesh geometry={drawn.plain} raycast={noRaycast} renderOrder={1}>
        <meshBasicMaterial color={ZONE_COLOR} transparent opacity={0.22} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh geometry={drawn.red} raycast={noRaycast} renderOrder={1}>
        <meshBasicMaterial color={RED} transparent opacity={0.38} depthWrite={false} side={DoubleSide} />
      </mesh>
      <lineSegments geometry={drawn.bodies} raycast={noRaycast}>
        <lineBasicMaterial color={RED} />
      </lineSegments>
    </group>
  )
}
