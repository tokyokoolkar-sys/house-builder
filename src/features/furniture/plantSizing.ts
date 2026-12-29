// v57 (SPEC v57 rule 16): a plant whose size changes is stretched to it at once, and grown anew at that size in its turn.
// To grow one takes some milliseconds, and up to 30 for twenty of them, so neither a pull nor its end may wait for it: what
// is drawn follows the hand in every picture, and each plant is exact a moment later. A resize keeps a plant's limbs
// (plantBody.ts), so a stretched one differs from the one grown for that size only in its leaves, by a hair.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import type { BufferGeometry } from 'three'
import type { Id } from '../../core/types'
import { growPlant, growsAside } from '../plants/plantGrower'
import { plantGeometry } from '../plants/plantGeometry'
import { furnitureGeometry, geometryKey, holdGeometry, keepGeometry, knownGeometry, type GeometryInput } from './furnitureGeometry'
import { plantOrder } from './geometry/plants'
import { isPlant } from './plants'
import { plantForm, plantSeed } from './plantShapes'

/** A body as it was made, and what it was made from. */
interface Made {
  key: string
  of: GeometryInput
  geometry: BufferGeometry
}

interface Order {
  key: string
  of: GeometryInput
  take: (made: Made) => void
}

/** the newest size each plant waits to be grown at, in the order of their turns */
const wanted = new Map<Id, Order>()
/** those grown, waiting for the picture that shows them */
const ready: (() => void)[] = []
let growing = 0
/** as many as are grown ahead of the pictures that show them: more would be of sizes long gone */
const AHEAD = 4

function growNext(): void {
  while (growing + ready.length < (growsAside() ? AHEAD : 1)) {
    const [id, order] = wanted.entries().next().value ?? []
    if (id === undefined || !order) return
    wanted.delete(id)
    const { key, of, take } = order
    const show = (geometry: BufferGeometry) => ready.push(() => take({ key, of, geometry }))
    // Another plant may have been grown the same meanwhile.
    const known = knownGeometry(key)
    if (known) {
      show(known)
      continue
    }
    growing++
    growPlant(plantOrder(of), (body) => {
      growing--
      show(knownGeometry(key) ?? keepGeometry(key, plantGeometry(body)))
      growNext()
    })
  }
}

/** Shows what was grown, one plant a picture: each is up to 2 MB for the graphics card. */
export function usePlantsGrowing(): void {
  useFrame(() => {
    ready.shift()?.()
    growNext()
  })
}

/** Whether they are one plant in two sizes. */
const resized = (a: GeometryInput, b: GeometryInput): boolean => a.kind === b.kind && plantForm(a) === plantForm(b) && plantSeed(a) === plantSeed(b)

const AS_MADE: [number, number, number] = [1, 1, 1]

/** The piece's geometry, and how far it is stretched each way to be the size asked for. Undefined for a piece not shown. */
export function useBody(id: Id, shape: GeometryInput, hidden: boolean): { geometry: BufferGeometry; stretch: [number, number, number] } | undefined {
  const plant = isPlant(shape.kind)
  const key = geometryKey(shape)
  // Nothing is made for a piece that is not shown: a plant takes some milliseconds to grow.
  const plain = useMemo(() => (hidden || plant ? undefined : furnitureGeometry(shape)), [key, hidden]) // eslint-disable-line react-hooks/exhaustive-deps
  const [last, setLast] = useState<Made>()
  let made = last
  if (plant && !hidden && last?.key !== key) {
    // One it was before waits its turn too: twenty bodies in one picture are as many for the graphics card, known or not.
    if (!last || !resized(last.of, shape)) setLast((made = { key, of: shape, geometry: furnitureGeometry(shape) }))
  }
  const waits = plant && !hidden && made?.key !== key
  useEffect(() => {
    if (waits) wanted.set(id, { key, of: shape, take: setLast })
    else wanted.delete(id)
  }, [id, key, waits]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void wanted.delete(id), [id])

  const drawn = hidden ? undefined : (plain ?? made?.geometry)
  useEffect(() => (drawn ? holdGeometry(drawn) : undefined), [drawn])

  if (hidden) return undefined
  if (plain) return { geometry: plain, stretch: AS_MADE }
  if (!made) return undefined
  const { geometry, of } = made
  return { geometry, stretch: made.key === key ? AS_MADE : [shape.width / of.width, shape.height / of.height, shape.depth / of.depth] }
}
