// Whether the 3D view is still compiling its shaders (the first draw on WebGPU can take a while). Toasts shows a notice
// while it is, so the view is not a silent blank canvas.
import { create } from 'zustand'

export const usePreparing = create<{ preparing: boolean }>()(() => ({ preparing: false }))

export function setPreparing(value: boolean): void {
  usePreparing.setState({ preparing: value })
}
