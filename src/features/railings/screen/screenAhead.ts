// v55 (SPEC v55 rule 39): what a Screen is drawn with, before one is picked: its materials' pictures, and one mesh for each sort it
// is drawn as, for the shaders. Not the Screen itself, whose copies are cut long after it is asked for.
import { BufferAttribute, Color, Group, InstancedMesh, Mesh } from 'three'
import type { Look } from '../../../core/look'
import type { Railing } from '../../../core/types'
import { partGeometry } from '../../facade/pattern/partGeometry'
import { finishesAhead, isDrawnKind } from '../../facade/pattern/patternFinishes'
import { patternMaterial, sheetOf } from '../../facade/pattern/patternMaterials'
import { screenPattern } from './screenFace'

const partsOf = (screen: Railing) => screenPattern(screen)?.cell.parts ?? []

/** Draws the pictures this screen's parts wear in `look`, a little at a time (finishesAhead). */
export function screenPictures(screen: Railing, look: Look, done: () => void): () => void {
  const kinds = new Set(partsOf(screen).map(({ material }) => material.kind))
  return finishesAhead([...kinds].filter(isDrawnKind), look === 'new', done)
}

/** The sorts of mesh PatternFace draws its parts as: whole copies in one instanced mesh, and the cut ones as one geometry in their copies' colours. */
export function screenSorts(screen: Railing, look: Look): Group {
  const group = new Group()
  for (const part of partsOf(screen)) {
    const sheet = sheetOf(part, null)
    const geometry = partGeometry(part)
    const whole = new InstancedMesh(geometry, patternMaterial(part.material, look, { sheet }), 1)
    whole.setColorAt(0, new Color())
    const cut = new Mesh(geometry.clone(), patternMaterial(part.material, look, { sheet, vertexColors: true }))
    cut.geometry.setAttribute('color', new BufferAttribute(new Float32Array(cut.geometry.attributes.position.array.length), 3))
    whole.receiveShadow = cut.receiveShadow = true
    group.add(whole, cut)
  }
  return group
}
