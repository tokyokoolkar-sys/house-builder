// v55 (SPEC v55 rule 43): makes the strip's pictures (src/features/bar/pictures.ts) from the game's own parts: one small house for
// each, drawn by the running game in the New look and photographed. All of one strip are seen the same way in the same light,
// on the page's cream. Nothing is written into any house or browser: the houses are in memory, the browser is a fresh one.
//
// Run, with the dev server up (npm run dev):
//   node scripts/part-pictures.mjs                      every picture, into public/pictures
//   node scripts/part-pictures.mjs glass opening        only those with one of these words in their file's name
// It draws on the graphics card for a few seconds a picture; "stair-", "railing-" and "opening-" draw one strip at a time.
// Options:
//   --base <url>       the dev server (default http://localhost:5190)
//   --browser <file>   a Chromium (default CHROME_PATH, else the newest one Playwright has on this machine)
//   --out <folder>     where the pictures go (default public/pictures)
//   --sheet <file.png> also all pictures there now, side by side as small as the strip shows them, to judge them by, and in
//                      <file>-2x.png at twice that
// When a style changes, run it again and look at the sheet.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WIDTH = 480
const HEIGHT = 360
/** drawn this many times larger and brought down, which is what makes thin bars smooth */
const LARGER = 3
const QUALITY = 0.86
/**
 * Where each strip's camera stands and looks, metres; `fov` in degrees: on the sun's side, so that what one sees is lit, and as near
 * as the widest of them allows. A screen, which is taller, is seen the same way from further off.
 */
const VIEWS = {
  stair: { from: [-3.5, 3, 5.3], to: [-0.12, 1.05, 0], fov: 27 },
  railing: { from: [-2.04, 2.58, 3.73], to: [0.05, 0.24, 0.03], fov: 25 },
  screen: { from: [-2.56, 3.58, 4.64], to: [0.05, 0.67, 0.03], fov: 25 },
  opening: { from: [-2.52, 2.36, 4.44], to: [0.05, 0.06, 0.03], fov: 27 },
}
/**
 * clear glass nearly vanishes on cream at the strip's size: in the pictures it is this much deeper in colour, and less so in
 * front of steps or a floor, whose wood should stay wood
 */
const GLASS = { color: '#3f9fa3', stair: 0.48, railing: 0.7, opening: 0.48 }
/** a picture in the strip, in its pixels (bar.css) */
const SHOWN = [120, 90]

function parseArgs(argv) {
  const options = { base: 'http://localhost:5190', browser: null, out: fileURLToPath(new URL('../public/pictures', import.meta.url)), sheet: null }
  const words = []
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) words.push(argv[i])
    else if (!(argv[i].slice(2) in options) || !argv[i + 1]) throw new Error(`unknown option, or one without its value: ${argv[i]}`)
    else options[argv[i].slice(2)] = argv[++i]
  }
  return { options, words }
}

/** The newest Chromium in Playwright's usual place. */
function playwrightChromium() {
  const homes = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright'),
    join(homedir(), 'Library/Caches/ms-playwright'),
    join(homedir(), '.cache/ms-playwright'),
  ]
  const programs = ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']
  for (const home of homes.filter((one) => one && existsSync(one))) {
    const builds = readdirSync(home).filter((name) => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))
    for (const build of builds) for (const program of programs) if (existsSync(join(home, build, program))) return join(home, build, program)
  }
  return null
}

/** A browser of our own with one page, spoken to over its debugging port; `close` ends it and nothing else. */
async function openPage(program) {
  const profile = mkdtempSync(join(tmpdir(), 'part-pictures-'))
  const chrome = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--enable-unsafe-webgpu', '--enable-gpu', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const ended = new Promise((done) => chrome.on('exit', done))
  const close = async () => {
    chrome.kill()
    await ended
    for (const [, , late] of waiting.values()) clearTimeout(late)
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  let said = ''
  /** what was asked of it and not answered yet, by number */
  const waiting = new Map()
  /** what the browser says of a graphics process that died, which is no fault of a picture */
  const lost = () => said.match(/GPU process (?:exited|crashed)[^\r\n]*|valid external Instance reference no longer exists/i)?.[0] ?? null
  try {
    const address = await new Promise((found, failed) => {
      chrome.on('error', failed)
      chrome.stderr.on('data', (data) => {
        said += data
        const [url] = said.match(/ws:\/\/\S+/) ?? []
        if (url) found(url)
      })
      setTimeout(() => failed(new Error(`the browser did not start: ${said}`)), 20_000).unref()
    })
    const socket = new WebSocket(address)
    await new Promise((open, failed) => Object.assign(socket, { onopen: open, onerror: failed }))
    let last = 0
    socket.onmessage = ({ data }) => {
      const { id, error, result } = JSON.parse(data)
      const [done, failed, late] = waiting.get(id) ?? []
      waiting.delete(id)
      clearTimeout(late)
      if (error) failed?.(new Error(error.message))
      else done?.(result)
    }
    const call = (method, params = {}, sessionId = undefined) =>
      new Promise((done, failed) => {
        // A browser whose graphics process died may never answer.
        waiting.set(++last, [done, failed, setTimeout(() => failed(new Error(`the browser does not answer: ${lost() ?? method}`)), 60_000)])
        socket.send(JSON.stringify({ id: last, method, params, sessionId }))
      })
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    const send = (method, params) => call(method, params, sessionId)
    /** runs a function of this file in the page; what goes in and comes out is plain data */
    const run = async (work, ...input) => {
      const expression = `(${work})(...${JSON.stringify(input)})`
      const { exceptionDetails, result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    }
    return { send, run, close, lost }
  } catch (error) {
    await close()
    throw error
  }
}

// From here to "The pictures" the functions run in the page.

/** Waits for the game, clears the lot and the sky out of the picture, and says which pictures there are. */
async function prepare(views, clear) {
  // The page's own copies of its libraries, by the addresses its modules were given.
  const source = await (await fetch('/src/scene/EffectsGPU.tsx')).text()
  const library = (name) => import(source.match(new RegExp(`"([^"]*/${name}\\.js[^"]*)"`))[1])
  const [{ _roots }, THREE, { ShadowNodeMaterial }] = await Promise.all([library('@react-three_fiber'), library('three'), library('three_webgpu')])
  const [{ useHouse }, { useUI }, { useLookStore }, { useBounceStore }, sun, { GRAIN }, { orbitHeight }, { emptyDoc }, { DEFAULT_FINISH }, { rendererChoice }] = await Promise.all(
    ['core/store', 'core/ui', 'core/look', 'core/bounce', 'core/sunSettings', 'scene/occlusion', 'scene/camera/orthoRig', 'core/doc', 'core/finishes', 'scene/renderer'].map((path) => import(`/src/${path}.ts`)),
  )
  const [{ newStair }, { setStairLook }, { newRailing }, { pickedLook, FIRST_RAILING }, { setVoidLook }, pictures, { parseDoc }, { glassMaterial }, { DEFAULT_GLASS }] = await Promise.all(
    ['features/stairs/stairSettings', 'features/stairs/stairEdit', 'features/railings/railingEdit', 'features/railings/railingSettings', 'features/voids/voidEdits', 'features/bar/pictures', 'core/save', 'features/glass/glassMaterial', 'core/constants'].map((path) => import(`/src/${path}.ts`)),
  )
  const pause = (ms) => new Promise((done) => setTimeout(done, ms))
  const state = () => [..._roots.values()][0]?.store.getState()
  for (let i = 0; i < 300 && !state()?.controls; i++) await pause(100)
  if (rendererChoice() !== 'webgpu' || !state()?.gl.backend?.isWebGPUBackend) throw new Error('the page does not draw with WebGPU here, so the New look would not be the game\u2019s')

  // One light and one look, whatever a page starts with.
  useLookStore.setState({ look: 'new' })
  useBounceStore.setState({ bounce: 'off' })
  sun.useSunSettings.setState({ day: sun.DEFAULT_DAY, hour: sun.DEFAULT_HOUR, mood: null, weather: 'clear' })
  useUI.setState({ gridShown: false, focusBlur: false, cutaway: 'up' })
  GRAIN.new = 0
  // The one material of every clear pane, in this page only.
  const glass = glassMaterial(DEFAULT_GLASS)
  glass.color.set(clear.color)
  const style = document.createElement('style')
  style.textContent = '#root > :not(:has(canvas)), .hud { display: none !important }'
  document.head.append(style)

  /** The light a colour needs for tone mapping (three's NeutralToneMapping) to bring it out as `wanted`. */
  const before = (wanted, exposure) => {
    const toned = (rgb) => {
      const low = Math.min(...rgb)
      const off = low < 0.08 ? low - 6.25 * low * low : 0.04
      const lit = rgb.map((v) => v - off)
      const peak = Math.max(...lit)
      if (peak < 0.76) return lit
      const held = 1 - 0.0576 / (peak + 0.24 - 0.76)
      const share = 1 - 1 / (0.15 * (peak - held) + 1)
      return lit.map((v) => ((v * held) / peak) * (1 - share) + held * share)
    }
    let light = [...wanted]
    for (let i = 0; i < 400; i++) {
      const now = toned(light)
      light = light.map((v, k) => v * (wanted[k] / now[k]) ** 0.5)
    }
    return light.map((v) => v / exposure)
  }
  const cream = new THREE.Color(getComputedStyle(document.querySelector('.hud') ?? document.documentElement).getPropertyValue('--cream').trim())
  const ground = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  ground.color.setRGB(...before(cream.toArray(), state().gl.toneMappingExposure))
  const stage = new THREE.Group()
  const round = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), ground)
  // The floor is only there to take the shadow: it has the colour of all the rest.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2), ground)
  floor.position.y = -0.004
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2), new ShadowNodeMaterial({ color: '#4a2f16', opacity: 0.3 }))
  shade.position.y = -0.002
  shade.receiveShadow = true
  stage.add(round, floor, shade)
  for (const mesh of stage.children) mesh.raycast = () => {}
  state().scene.add(stage)

  const p = (x, z) => ({ x, z })
  /** A house with only this one part in it, as the game's own tools make it. */
  const houseOf = (strip, look) => {
    const doc = emptyDoc()
    const levelId = doc.levels[0].id
    if (strip === 'stair') {
      // Eight steps on to nothing: `climb` is what a stair on to a platform has. A spiral turns round another place than a flight
      // starts at, so it is put where it stands in the middle.
      const stair = newStair(doc, { id: 'part', levelId, at: look === 'spiral' ? p(-0.24, 0.48) : p(-1, 0), dir: 0, width: 0.95 }, { width: 0.95 })
      doc.stairs.part = { ...stair, climb: 1.44, handrail: 'right', railing: false }
    } else if (strip === 'railing') {
      // A screen is made 2.4 m high: at 1.8 m it need not be drawn much smaller than the others.
      doc.railings.part = newRailing('part', { levelId, base: 0 }, [p(-0.85, -0.75), p(-0.85, 0.55), p(1.05, 0.55)], { ...pickedLook(FIRST_RAILING, look), ...(look === 'plain-screen' && { height: 1.8 }) })
    } else {
      const upper = 'upper'
      doc.levels.push({ id: upper, height: doc.levels[0].height })
      const square = (x0, z0, x1, z1) => [p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)]
      // A floor upstairs is a room's: the room's walls are hidden, and the opening takes the corner nearest to the camera.
      const room = square(-1.2, -1.3, 1.4, 0.9)
      const finish = { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() }
      for (const [i, a] of room.entries()) doc.walls[i] = { id: `${i}`, levelId: upper, a, b: room[(i + 1) % 4], bulge: 0, finish, hidden: true }
      doc.voids.part = { id: 'part', levelId: upper, nodes: square(-1.6, -0.5, 0.6, 1.4), railing: true, railingFinish: DEFAULT_FINISH.steel() }
    }
    const whole = parseDoc(JSON.stringify(doc))
    if (whole instanceof Error) throw whole
    return whole
  }

  window.pose = async (strip, look) => {
    glass.opacity = clear[strip]
    const doc = houseOf(strip, look)
    useHouse.getState().load(doc)
    const level = doc.levels.at(-1)
    useUI.getState().setSelection(null)
    useUI.getState().setActiveLevel(level.id)
    if (strip === 'stair') setStairLook('part', look)
    if (strip === 'opening') setVoidLook('part', look)
    const base = strip === 'opening' ? doc.levels[0].height : 0
    const { from, to, fov } = views[look === 'plain-screen' ? 'screen' : strip]
    const { camera, controls, scene } = state()
    orbitHeight.level = level.id
    orbitHeight.offset = to[1]
    Object.assign(controls, { minDistance: 0.1, maxDistance: 100 })
    controls.target.set(to[0], base + to[1], to[2])
    camera.position.set(from[0], base + from[1], from[2])
    camera.fov = fov
    camera.updateProjectionMatrix()
    controls.update()
    round.position.set(0, base, 0)
    // An opening is upstairs, over a ground that takes no shadow of it, and near: far ground is darkened all over by occlusion.
    floor.position.y = strip === 'opening' ? base - 1.5 : -0.004
    shade.visible = strip !== 'opening'
    for (const child of scene.children) child.traverse((one) => one.userData.scenery && (one.visible = false))
    await pause(700)
    if (!state()) throw new Error(`the game's 3D view did not survive the ${strip}'s ${look}`)
  }

  const strips = { stair: pictures.STAIR_PICTURES, railing: pictures.RAILING_PICTURES, opening: pictures.VOID_PICTURES }
  const files = Object.entries(strips).flatMap(([strip, all]) => all.filter(({ file }) => file).map(({ look, name, file }) => ({ strip, look, name, file })))
  return { files, cream: `#${cream.getHexString()}` }
}

/** The photograph brought down to size, as WebP; and its four corners, which must be bare ground. */
async function reduce(png, width, height, quality) {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob(), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
  const canvas = new OffscreenCanvas(width, height)
  const drawing = canvas.getContext('2d')
  drawing.drawImage(image, 0, 0)
  const corners = [[1, 1], [width - 2, 1], [1, height - 2], [width - 2, height - 2]].map(([x, y]) => [...drawing.getImageData(x, y, 1, 1).data.slice(0, 3)])
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer())
  return { corners, webp: btoa(bytes.reduce((text, byte) => text + String.fromCharCode(byte), '')) }
}

/** The pictures side by side as small as the strip shows them, each strip on a line of its own. */
async function makeSheet(pictures, cream, shown, scale) {
  const lines = Object.values(Object.groupBy(pictures, ({ strip }) => strip))
  const [w, h, gap, text] = [...shown, 16, 28].map((size) => size * scale)
  const canvas = new OffscreenCanvas(Math.max(...lines.map((line) => line.length)) * (w + gap) + gap, lines.length * (h + text + gap) + gap)
  const drawing = canvas.getContext('2d')
  drawing.fillStyle = cream
  drawing.fillRect(0, 0, canvas.width, canvas.height)
  Object.assign(drawing, { fillStyle: '#241b13', font: `${16 * scale}px sans-serif`, textAlign: 'center', imageSmoothingQuality: 'high' })
  for (const [row, line] of lines.entries())
    for (const [column, { name, webp }] of line.entries()) {
      const [x, y] = [gap + column * (w + gap), gap + row * (h + text + gap)]
      drawing.drawImage(await createImageBitmap(await (await fetch(`data:image/webp;base64,${webp}`)).blob()), x, y, w, h)
      drawing.fillText(name, x + w / 2, y + h + 20 * scale)
    }
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
  return btoa(bytes.reduce((all, byte) => all + String.fromCharCode(byte), ''))
}
// The pictures, one strip after the other, each in a browser of its own.
const { options, words } = parseArgs(process.argv.slice(2))
const program = options.browser ?? process.env.CHROME_PATH ?? playwrightChromium()
if (!program) throw new Error('no browser: give one with --browser or CHROME_PATH')
await fetch(options.base).catch(() => {
  throw new Error(`no dev server at ${options.base}: start it with "npm run dev", or give its address with --base`)
})
const pause = (ms) => new Promise((done) => setTimeout(done, ms))

/** Work in a fresh browser with the game in it. */
async function inGame(work) {
  const page = await openPage(program)
  try {
    await page.send('Page.enable')
    await page.send('Emulation.setDeviceMetricsOverride', { width: WIDTH * LARGER, height: HEIGHT * LARGER, deviceScaleFactor: 1, mobile: false })
    await page.send('Page.navigate', { url: options.base })
    for (let i = 0; i < 100 && !(await page.run(() => location.href !== 'about:blank' && document.readyState === 'complete').catch(() => false)); i++) await pause(200)
    return await work(page, await page.run(prepare, VIEWS, GLASS))
  } finally {
    await page.close()
  }
}

/** One picture: posed, photographed until it is still, brought down to size and written. */
async function draw({ send, run, lost }, { strip, look, file }, cream) {
  const shoot = async () => (await send('Page.captureScreenshot', { format: 'png' })).data
  await run('(...given) => window.pose(...given)', strip, look)
  // Its shaders and its shadow come a few frames late: done when two photographs in a row are the same.
  let png = await shoot()
  for (let i = 0; ; i++) {
    await pause(250)
    const next = await shoot()
    if (next === png) break
    if (i > 40) throw new Error(`${file} does not come to rest`)
    png = next
  }
  if (lost()) throw new Error(lost())
  const { corners, webp } = await run(reduce, png, WIDTH, HEIGHT, QUALITY)
  const ground = cream.match(/\w\w/g).map((part) => parseInt(part, 16))
  if (corners.some((corner) => corner.some((value, i) => Math.abs(value - ground[i]) > 2))) throw new Error(`${file}: its corners are ${JSON.stringify(corners)}, not the page's ${cream}`)
  const bytes = Buffer.from(webp, 'base64')
  writeFileSync(join(options.out, `${file}.webp`), bytes)
  console.log(file, bytes.length)
}

mkdirSync(options.out, { recursive: true })
/** set by the first browser, which knows what there is to draw */
let files = null
let cream = null
const drawn = new Set()
const left = (strip) => files.filter((one) => one.strip === strip && !drawn.has(one.file) && (words.length === 0 || words.some((word) => one.file.includes(word))))
for (const strip of ['stair', 'railing', 'opening']) {
  let lives = 3
  while (files === null || left(strip).length > 0) {
    let lost = () => null
    try {
      await inGame(async (page, there) => {
        ;({ files, cream } = there)
        lost = page.lost
        for (const one of left(strip)) {
          await draw(page, one, cream)
          drawn.add(one.file)
        }
      })
    } catch (error) {
      // A graphics process that dies takes the page's 3D view with it: a fresh browser goes on where this one stopped.
      if (!lost() || --lives === 0) throw error
      console.log(`${lost()}: again from there in a fresh browser`)
    }
  }
}
if (drawn.size === 0) throw new Error('no picture has any of these words in its name')

const there = files.map((one) => ({ ...one, path: join(options.out, `${one.file}.webp`) })).filter(({ path }) => existsSync(path))
if (options.sheet) {
  const all = there.map(({ strip, name, path }) => ({ strip, name, webp: readFileSync(path).toString('base64') }))
  const page = await openPage(program)
  try {
    mkdirSync(dirname(resolve(options.sheet)), { recursive: true })
    for (const [path, scale] of [[options.sheet, 1], [options.sheet.replace(/(\.png)?$/i, '-2x.png'), 2]]) writeFileSync(path, Buffer.from(await page.run(makeSheet, all, cream, SHOWN, scale), 'base64'))
  } finally {
    await page.close()
  }
}
console.log(`${there.length} pictures, ${Math.round(there.reduce((sum, { path }) => sum + readFileSync(path).length, 0) / 1000)} KB`)
