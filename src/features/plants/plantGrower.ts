// v57 (SPEC v57 rule 16): plants grown one after another while the game goes on. Each is grown in a worker; where there is
// none (the tests, a browser that refuses it) on the page, one a picture.
import type { PlantBody } from './plantBody'
import { grownBody, type PlantOrder } from './plantParts'
import type { GrowReply, GrowRequest } from './plantWorker'

/** `undefined` while no worker has been asked for, null where there is none to have */
let worker: Worker | null | undefined
let last = 0
const waiting = new Map<number, { order: PlantOrder; take: (body: PlantBody) => void }>()

function workerFor(): Worker | null {
  if (worker !== undefined) return worker
  if (typeof Worker === 'undefined') return (worker = null)
  const made = new Worker(new URL('./plantWorker.ts', import.meta.url), { type: 'module' })
  made.onmessage = ({ data: { id, body } }: MessageEvent<GrowReply>) => {
    const asked = waiting.get(id)
    waiting.delete(id)
    asked?.take(body)
  }
  // It could not start, or died: what it held, and all after, is grown on the page.
  made.onerror = made.onmessageerror = (event: Event) => {
    event.preventDefault()
    if (worker !== made) return
    made.terminate()
    worker = null
    const held = [...waiting.values()]
    waiting.clear()
    for (const { order, take } of held) take(grownBody(order))
  }
  return (worker = made)
}

/** Whether plants are grown beside the game, so that several may be asked for at once. */
export const growsAside = (): boolean => workerFor() !== null

/** Grows it, and hands it over when it is done: at once where there is no worker. */
export function growPlant(order: PlantOrder, take: (body: PlantBody) => void): void {
  const by = workerFor()
  if (!by) return take(grownBody(order))
  const request: GrowRequest = { id: ++last, order }
  waiting.set(request.id, { order, take })
  by.postMessage(request)
}
