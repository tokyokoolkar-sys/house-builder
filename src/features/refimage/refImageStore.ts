// v22 (SPEC v22 22c, I1-I2): the reference image of the open project's active level: what is shown, what is kept in
// this browser, and the two-point scale. The picture lives in IndexedDB (imageDb.ts), never in the house file, so a save,
// an undo or an export never touches it.
import { create } from 'zustand'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { imageDb, type ImageRecord } from './imageDb'
import { prepareImage, type PreparedImage } from './prepare'
import { defaultPlacement, imageKey, placementPatch, rescale, MIN_SCALE_SPAN_M, type Placement } from './refImage'

export interface RefImage {
  /** an object URL for the stored picture; revoked when the picture is let go */
  url: string
  blob: Blob
  width: number
  height: number
  placement: Placement
}

/** The two-point scale: the first click, the second, then the typed distance. */
export type ScalePick = { step: 'first' } | { step: 'second'; a: Vec2 } | { step: 'distance'; a: Vec2; b: Vec2 }

interface RefImageState {
  /** the project and level the state is for; null when none (the ?ref= view, or no project open) */
  projectId: string | null
  levelId: string | null
  /** the level's picture; null when it has none, or before its lookup ends (see ready) */
  image: RefImage | null
  /** whether the level's lookup has ended */
  ready: boolean
  picking: ScalePick | null
}

export const useRefImage = create<RefImageState>()(() => ({
  projectId: null,
  levelId: null,
  image: null,
  ready: false,
  picking: null,
}))

export const MSG = {
  keep: 'Could not keep the image in this browser',
  read: 'Could not read the image in this browser',
  change: 'Could not change the image in this browser',
  decode: 'Could not read that image',
  first: 'Click the first point',
  second: 'Click the second point',
  close: 'Those points are too close: click a second point further away',
  distance: 'Type a distance in metres, more than 0',
} as const

/** A placement change waits this long, so a slider drag writes once. */
const SAVE_DELAY_MS = 300

const notify = (message: string) => useUI.getState().toast(message)
const release = (image: RefImage | null) => {
  if (image) URL.revokeObjectURL(image.url)
}

/** Latest load wins: an older lookup that ends late is dropped. */
let seq = 0
let saveTimer: ReturnType<typeof setTimeout> | null = null
/** a placement changed and is not written yet */
let dirty = false

function imageFrom(record: ImageRecord): RefImage {
  return {
    url: URL.createObjectURL(record.blob),
    blob: record.blob,
    width: record.width,
    height: record.height,
    placement: { ...defaultPlacement(record.width, record.height), ...record.placement },
  }
}

async function writeNow(): Promise<void> {
  const { projectId, levelId, image } = useRefImage.getState()
  if (!dirty || !projectId || !levelId || !image) return
  dirty = false
  try {
    await imageDb().put(imageKey(projectId, levelId), {
      blob: image.blob,
      width: image.width,
      height: image.height,
      placement: image.placement,
    })
  } catch {
    dirty = true
    notify(MSG.keep)
  }
}

function cancelTimer(): void {
  if (saveTimer !== null) clearTimeout(saveTimer)
  saveTimer = null
}

function scheduleWrite(): void {
  dirty = true
  cancelTimer()
  saveTimer = setTimeout(() => {
    saveTimer = null
    void writeNow()
  }, SAVE_DELAY_MS)
}

/** Writes a pending placement change now rather than after the delay. */
export async function flushRefImage(): Promise<void> {
  cancelTimer()
  await writeNow()
}

/** Shows the picture of a project's level (called when the open project or the active level changes). */
export async function loadRefImage(projectId: string | null, levelId: string | null): Promise<void> {
  // Taken before the flush: two quick switches each flush, and the earlier one must not win when its flush ends last.
  const mine = ++seq
  await flushRefImage()
  if (mine !== seq) return
  release(useRefImage.getState().image)
  useRefImage.setState({ projectId, levelId, image: null, ready: false, picking: null })
  if (projectId === null || levelId === null) return
  let record: ImageRecord | undefined
  try {
    record = await imageDb().get(imageKey(projectId, levelId))
  } catch {
    if (mine === seq) notify(MSG.read)
  }
  if (mine !== seq) return
  useRefImage.setState({ image: record ? imageFrom(record) : null, ready: true })
}

/** Keeps a picture for a project's level, and shows it if that level is the one on screen. False when it could not be kept. */
export async function putRefImage(projectId: string, levelId: string, picked: PreparedImage): Promise<boolean> {
  const record: ImageRecord = {
    blob: picked.blob,
    width: picked.width,
    height: picked.height,
    placement: defaultPlacement(picked.width, picked.height),
  }
  try {
    await imageDb().put(imageKey(projectId, levelId), record)
  } catch {
    notify(MSG.keep)
    return false
  }
  const now = useRefImage.getState()
  if (now.projectId !== projectId || now.levelId !== levelId) return true
  release(now.image)
  useRefImage.setState({ image: imageFrom(record), ready: true })
  return true
}

/** The Choose button: decodes the picked file and keeps it for the level on screen. */
export async function chooseRefImage(file: Blob): Promise<void> {
  const { projectId, levelId, ready, image } = useRefImage.getState()
  if (!projectId || !levelId || !ready || image) return
  let picked: PreparedImage
  try {
    picked = await prepareImage(file)
  } catch {
    notify(MSG.decode)
    return
  }
  await putRefImage(projectId, levelId, picked)
}

/** Moves, turns, scales, locks, hides or fades the picture, as far as its lock allows. Saved after a short delay. */
export function setRefPlacement(patch: Partial<Placement>): void {
  const { image } = useRefImage.getState()
  if (!image) return
  const next = placementPatch(image.placement, patch)
  if (Object.keys(next).length === 0) return
  useRefImage.setState({ image: { ...image, placement: { ...image.placement, ...next } } })
  scheduleWrite()
}

/** Removes the level's picture from this browser. */
export async function removeRefImage(): Promise<void> {
  const { projectId, levelId, image } = useRefImage.getState()
  if (!projectId || !levelId || !image) return
  cancelTimer()
  dirty = false
  try {
    await imageDb().delete(imageKey(projectId, levelId))
  } catch {
    notify(MSG.change)
    scheduleWrite()
    return
  }
  // Changed meanwhile (the project or level moved on): the load that moved it has let this picture go already.
  if (useRefImage.getState().image !== image) return
  release(image)
  useRefImage.setState({ image: null, picking: null })
}

/** Lets go of the picture on screen (the layer unmounting). */
export function releaseRefImage(): void {
  release(useRefImage.getState().image)
  useRefImage.setState({ image: null, picking: null })
}

/** The Set scale button: the next two clicks in Plan give the points. Refused for a locked picture. */
export function startScale(): void {
  const { image } = useRefImage.getState()
  if (!image || image.placement.locked) return
  useRefImage.setState({ picking: { step: 'first' } })
  notify(MSG.first)
}

export function cancelScale(): void {
  if (useRefImage.getState().picking) useRefImage.setState({ picking: null })
}

/** A ground click while picking: the first point, then the second. A second too close to the first is refused. */
export function pickScalePoint(point: Vec2): void {
  const { picking } = useRefImage.getState()
  if (!picking) return
  if (picking.step === 'first') {
    useRefImage.setState({ picking: { step: 'second', a: point } })
    notify(MSG.second)
    return
  }
  if (picking.step === 'second') {
    if (Math.hypot(point.x - picking.a.x, point.z - picking.a.z) < MIN_SCALE_SPAN_M) {
      notify(MSG.close)
      return
    }
    useRefImage.setState({ picking: { step: 'distance', a: picking.a, b: point } })
  }
}

/**
 * The typed real distance between the two points: the picture is rescaled and the picks end. False, and the pick stays
 * for another try, when the text is not a distance above 0.
 */
export function commitScale(text: string): boolean {
  const { picking, image } = useRefImage.getState()
  if (!picking || picking.step !== 'distance' || !image) return false
  const next = rescale(image.placement, picking.a, picking.b, Number(text.trim()))
  if (!next) {
    notify(MSG.distance)
    return false
  }
  useRefImage.setState({ picking: null })
  setRefPlacement({ x: next.x, z: next.z, metresPerPixel: next.metresPerPixel })
  return true
}
