// Times the render calls of a renderer (SPEC v21 rule 2): every call's milliseconds go to `onCall`, and the call still
// runs as it did. A frame may call render several times (an effect composer does), so the meter adds them up.

interface Renders {
  render(scene: unknown, camera: unknown): void
}

/** Wraps `target.render`. Returns the function that puts the original back. */
export function timeRenderCalls(target: Renders, onCall: (ms: number) => void): () => void {
  const original = target.render
  target.render = function (scene, camera) {
    const start = performance.now()
    original.call(target, scene, camera)
    onCall(performance.now() - start)
  }
  return () => {
    target.render = original
  }
}
