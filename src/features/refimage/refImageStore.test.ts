import { beforeEach, describe, expect, it } from 'vitest'
import type { ImageDb } from './imageDb'
import { forgetProjectImages, memoryImageDb, setImageDb } from './imageDb'
import {
  cancelScale,
  commitScale,
  flushRefImage,
  loadRefImage,
  pickScalePoint,
  putRefImage,
  removeRefImage,
  setRefPlacement,
  startScale,
  useRefImage,
} from './refImageStore'

const picked = (width: number, height: number) => ({ blob: new Blob(['x'], { type: 'image/png' }), width, height })

beforeEach(() => {
  setImageDb(memoryImageDb())
  useRefImage.setState({ projectId: null, levelId: null, image: null, ready: false, picking: null })
})

describe('reference image store', () => {
  it('keeps a picture for a project and level and shows it, at the default placement', async () => {
    await loadRefImage('house', 'L1')
    expect(await putRefImage('house', 'L1', picked(800, 400))).toBe(true)
    const { image } = useRefImage.getState()
    expect(image).not.toBeNull()
    expect(image!.width).toBe(800)
    expect(image!.placement.metresPerPixel * 800).toBeCloseTo(20)
    await flushRefImage()
  })

  it('saves a placement change to the record after the flush', async () => {
    const db = memoryImageDb()
    setImageDb(db)
    await loadRefImage('house', 'L1')
    await putRefImage('house', 'L1', picked(100, 100))
    setRefPlacement({ x: 3, opacity: 0.8 })
    await flushRefImage()
    expect(db.records.get('house:L1')?.placement).toMatchObject({ x: 3, opacity: 0.8 })
  })

  it('removes the picture from this browser', async () => {
    const db = memoryImageDb()
    setImageDb(db)
    await loadRefImage('house', 'L1')
    await putRefImage('house', 'L1', picked(100, 100))
    await removeRefImage()
    expect(useRefImage.getState().image).toBeNull()
    expect(db.records.has('house:L1')).toBe(false)
  })

  it('shows none of another project\'s pictures when the project changes', async () => {
    const db = memoryImageDb()
    setImageDb(db)
    await loadRefImage('a', 'L1')
    await putRefImage('a', 'L1', picked(100, 100))
    await loadRefImage('b', 'L1')
    expect(useRefImage.getState()).toMatchObject({ projectId: 'b', image: null, ready: true })
    await loadRefImage('a', 'L1')
    expect(useRefImage.getState().image).not.toBeNull()
  })

  it('ends on the last level when the level is switched twice quickly while a placement is being written', async () => {
    const db = memoryImageDb()
    const slow: ImageDb = { ...db, put: (key, record) => new Promise((done) => setTimeout(() => void db.put(key, record).then(done), 50)) }
    setImageDb(slow)
    await loadRefImage('house', 'L1')
    await putRefImage('house', 'L1', picked(100, 100))
    setRefPlacement({ x: 2 })
    const toL2 = loadRefImage('house', 'L2')
    await new Promise((done) => setTimeout(done, 10))
    const toL3 = loadRefImage('house', 'L3')
    await Promise.all([toL2, toL3])
    await new Promise((done) => setTimeout(done, 300))
    expect(useRefImage.getState()).toMatchObject({ levelId: 'L3', ready: true })
    expect(db.records.get('house:L1')?.placement.x).toBe(2)
  })

  it('deletes only the deleted project\'s pictures', async () => {
    const db = memoryImageDb()
    setImageDb(db)
    for (const key of ['a:L1', 'a:L2', 'b:L1']) db.records.set(key, { blob: new Blob(['x']), width: 1, height: 1, placement: { x: 0, z: 0, turn: 0, metresPerPixel: 1, opacity: 1, locked: false, hidden: false } })
    await forgetProjectImages('a')
    expect([...db.records.keys()]).toEqual(['b:L1'])
  })

  it('scales by two clicks and a typed distance, and refuses a bad distance', async () => {
    await loadRefImage('house', 'L1')
    await putRefImage('house', 'L1', picked(100, 50))
    const before = useRefImage.getState().image!.placement.metresPerPixel
    startScale()
    expect(useRefImage.getState().picking).toEqual({ step: 'first' })
    pickScalePoint({ x: 0, z: 0 })
    pickScalePoint({ x: 5, z: 0 })
    expect(useRefImage.getState().picking).toMatchObject({ step: 'distance' })
    expect(commitScale('0')).toBe(false)
    expect(useRefImage.getState().picking).toMatchObject({ step: 'distance' })
    expect(commitScale('10')).toBe(true)
    expect(useRefImage.getState().picking).toBeNull()
    expect(useRefImage.getState().image!.placement.metresPerPixel).toBeCloseTo(before * 2)
    await flushRefImage()
  })

  it('Escape cancels a scale pick at any step', async () => {
    await loadRefImage('house', 'L1')
    await putRefImage('house', 'L1', picked(100, 50))
    startScale()
    pickScalePoint({ x: 0, z: 0 })
    cancelScale()
    expect(useRefImage.getState().picking).toBeNull()
  })

  it('a locked picture cannot be moved or scaled', async () => {
    await loadRefImage('house', 'L1')
    await putRefImage('house', 'L1', picked(100, 50))
    setRefPlacement({ locked: true })
    setRefPlacement({ x: 9 })
    expect(useRefImage.getState().image!.placement.x).toBe(0)
    startScale()
    expect(useRefImage.getState().picking).toBeNull()
    await flushRefImage()
  })
})
