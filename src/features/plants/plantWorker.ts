// v57: grows a plant away from the page's own thread, so a pull at its size, or at twenty plants' at once, holds up no
// picture (plantGrower.ts). It is grown as it is on the page: the same numbers from the same seed (grow.ts).
import type { PlantBody } from './plantBody'
import { grownBody, type PlantOrder } from './plantParts'

export interface GrowRequest {
  id: number
  order: PlantOrder
}
export interface GrowReply {
  id: number
  body: PlantBody
}

self.onmessage = ({ data: { id, order } }: MessageEvent<GrowRequest>) => {
  const body = grownBody(order)
  const parts = [body.mesh, body.hull].flatMap(({ position, normal, color, index }) => [position.buffer, normal.buffer, color.buffer, index.buffer])
  const reply: GrowReply = { id, body }
  ;(self as unknown as Worker).postMessage(reply, parts as ArrayBuffer[])
}
