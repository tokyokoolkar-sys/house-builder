// WebGL's street shadow (SPEC v53 rule 2) goes into three's own lighting code, or a test fails.
import { ShaderChunk, ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { SUN_LINE, withStreetShadow } from './streetShadowGL'

const once = (text: string, part: string) => expect(text.split(part)).toHaveLength(2)

describe("the street's shadow in three's lighting code (r187)", () => {
  it('stands right after the line that darkens the sun by its own map', () => {
    const chunk = ShaderChunk.lights_fragment_begin
    once(chunk, SUN_LINE)
    once(chunk, 'streetLit );')
    const after = chunk.slice(chunk.indexOf(SUN_LINE) + SUN_LINE.length)
    expect(after.trimStart().startsWith('#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0')).toBe(true)
    // before three lights the surface with it
    expect(after.indexOf('streetLit );')).toBeLessThan(after.indexOf('RE_Direct( directLight'))
  })

  it('is put there once, and leaves other code as it is', () => {
    expect(withStreetShadow(ShaderChunk.lights_fragment_begin)).toBe(ShaderChunk.lights_fragment_begin)
    expect(withStreetShadow('void main() {}')).toBe('void main() {}')
  })

  it("reaches the app's lit materials", () => {
    for (const { fragmentShader } of [ShaderLib.standard, ShaderLib.physical]) expect(fragmentShader).toContain('#include <lights_fragment_begin>')
  })
})
