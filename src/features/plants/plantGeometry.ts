// v52: grown plants as three.js draws them (SPEC v52 rules 6, 13-15). A plant's geometry carries its hull, which clicks
// and bounced light meet in place of the leaves, and its stems, which stop the walker.
import { Box3, BufferAttribute, BufferGeometry, MeshStandardMaterial, Sphere, Vector3 } from 'three'
import { touchAlone } from '../../core/look'
import { TRACED_AS } from '../../core/tracedAs'
import type { PlantBody, PlantMesh, PlantWeight, StemBox } from './plantBody'

/** The one material every plant is drawn with: its colours are in its vertices. */
export const PLANT_MATERIAL = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })

/** how much of the garden's plants, and of the street's, this device draws (SPEC v52 rule 6) */
export const GARDEN_WEIGHT: PlantWeight = touchAlone() ? 'half' : 'full'
export const STREET_WEIGHT: PlantWeight = touchAlone() ? 'light' : 'half'

/** the most vertices a two-byte index can name (the last of them is a mark in WebGPU's strips, so it is left alone) */
const SHORT_INDEX = 65535

function geometryOf({ position, normal, color, index }: PlantMesh): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3, true))
  geometry.setAttribute('color', new BufferAttribute(color, 3, true))
  geometry.setIndex(new BufferAttribute(position.length / 3 < SHORT_INDEX ? new Uint16Array(index) : index, 1))
  geometry.boundingBox = new Box3().setFromArray(position)
  const middle = geometry.boundingBox.getCenter(new Vector3())
  geometry.boundingSphere = new Sphere(middle, geometry.boundingBox.max.distanceTo(middle))
  return geometry
}

const STEMS = 'stems'

/** A plant's geometry, with its hull and its stems beside it. */
export function plantGeometry({ mesh, hull, stems }: PlantBody): BufferGeometry {
  const geometry = geometryOf(mesh)
  geometry.userData[TRACED_AS] = geometryOf(hull)
  geometry.userData[STEMS] = stems
  return geometry
}

/** The hull of a plant's geometry; undefined for any other geometry. */
export const hullGeometry = (geometry: BufferGeometry): BufferGeometry | undefined => geometry.userData[TRACED_AS]
export const stemsIn = (geometry: BufferGeometry): readonly StemBox[] => geometry.userData[STEMS] ?? []
