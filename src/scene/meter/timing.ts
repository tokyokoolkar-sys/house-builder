// Times the render calls of a renderer (SPEC v21 rule 2): every call's milliseconds go to `onCall`, and the call still
// runs as it did. A frame may call render several times (an effect composer does), so the meter adds them up. A call
// made from inside another (WebGPU's render pipeline draws its scene pass during its own render) is in the outer one's
// time already, so only the outer call is reported.

interface Renders {
  render(scene: unknown, camera: unknown): void
}

/** Wraps `target.render`. Returns the function that puts the original back. */
export function timeRenderCalls(target: Renders, onCall: (ms: number) => void): () => void {
  const original = target.render
  let depth = 0
  target.render = function (scene, camera) {
    if (depth > 0) return original.call(target, scene, camera)
    const start = performance.now()
    depth += 1
    try {
      original.call(target, scene, camera)
    } finally {
      depth -= 1
    }
    onCall(performance.now() - start)
  }
  return () => {
    target.render = original
  }
}
