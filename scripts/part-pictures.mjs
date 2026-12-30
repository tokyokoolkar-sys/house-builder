// v55 (SPEC v55 rule 43): makes the strips' pictures (src/features/bar/pictures.ts, v57: and partPictures.ts) from the game's own
// parts: one small house for each, drawn by the running game in the New look and photographed. All of one strip are seen the same
// way in the same light, on the page's cream. Nothing is written into any house or browser: the houses are in memory, the browser
// is a fresh one.
//
// Run, with the dev server up (npm run dev):
//   node scripts/part-pictures.mjs                      every picture, into public/pictures
//   node scripts/part-pictures.mjs door- garden-plant-  only those whose file's name begins with one of these
// It draws on the graphics card for a few seconds a picture, so one strip or less at a time is best while the PC is in use.
// Options:
//   --base <url>       the dev server (default http://localhost:5190)
//   --browser <file>   a Chromium (default CHROME_PATH, else the newest one Playwright has on this machine)
//   --out <folder>     where the pictures go (default public/pictures)
//   --sheet <file.png> also those pictures there now, side by side and small, to judge them by, and in <file>-2x.png at twice that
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
/** bytes; a picture larger than this is written with less quality */
const MOST = 16_000
/**
 * Where the camera stands, by the beginning of a file's name, the longest that fits: on the sun's side, so that what one sees is
 * lit, and as near as the widest of a strip allows. Metres, `fov` in degrees. Either `from` and `to`, or the `way` to the eye from
 * the middle of `around` (two opposite corners of a box; none: the piece's own), as near as holds the box in `share` of the picture.
 * `fills`: the thing runs past the picture's edges, which are else bare ground. `lot`: with the lot, the street and the sky.
 * `sunk`: the thing goes into the ground. `upstairs`: it is on the storey above, and heights are from that floor. `glass`: clear
 * glass nearly vanishes on cream at the strip's size, so it is this much deeper in colour, and less so in front of steps or a floor,
 * whose wood should stay wood. `unshaded`: under a ceiling, which would leave a white lamp blue: nothing takes the sun from it.
 */
const VIEWS = {
  stair: { from: [-3.5, 3, 5.3], to: [-0.12, 1.05, 0], fov: 27, glass: 0.48 },
  railing: { from: [-2.04, 2.58, 3.73], to: [0.05, 0.24, 0.03], fov: 25, glass: 0.7 },
  // Taller than the others, so seen the same way from further off.
  'railing-plain-screen': { from: [-2.56, 3.58, 4.64], to: [0.05, 0.67, 0.03], fov: 25 },
  opening: { from: [-2.52, 2.36, 4.44], to: [0.05, 0.06, 0.03], fov: 27, upstairs: true, glass: 0.48 },
  wall: { way: [-0.5, 0.55, 1], around: [[-1.6, 0, -0.9], [1.6, 2.6, 0.1]], fov: 25 },
  door: { way: [-0.42, 0.16, 1], around: [[-1.3, 0, -0.1], [1.3, 2.6, 0.1]], fov: 25, glass: 0.75 },
  window: { way: [-0.42, 0.16, 1], around: [[-1.6, 0, -0.1], [1.6, 2.6, 0.1]], fov: 25, glass: 0.75 },
  // Glass is seen by its edges, as the opening is by its own.
  'floor-glass': { way: [-0.5, 0.9, 1], around: [[-1.5, -0.2, -1.1], [1.5, 0, 1.1]], fov: 30, upstairs: true, glass: 0.8 },
  floor: { way: [-0.5, 0.9, 1], around: [[-0.6, 0, -0.45], [0.6, 0, 0.45]], fov: 30, share: 1, fills: true, upstairs: true },
  'floor-opening': { way: [-0.5, 0.9, 1], around: [[-1.5, -0.2, -1.1], [1.5, 0, 1.1]], fov: 30, upstairs: true },
  roof: { way: [-1, 0.5, 0.95], around: [[-2.2, 0, -1.5], [2.2, 4.4, 1.5]], fov: 25 },
  dormer: { way: [-0.6, 0.4, 1], around: [[-1.15, 2.6, -0.5], [1.15, 4.6, 2.1]], fov: 25, glass: 0.75, fills: true },
  column: { way: [-0.5, 0.75, 1], around: [[-0.2, 0, -0.2], [0.2, 0.7, 0.2]], fov: 25 },
  furniture: { way: [-0.55, 0.5, 1], fov: 25 },
  // More from the foot and from above, which shows how wide it is.
  'furniture-bed-': { way: [-0.35, 0.8, 1], fov: 25 },
  'furniture-bedside': { way: [-0.55, 0.5, 1], fov: 25 },
  'furniture-ceiling-light': { way: [-0.5, -0.55, 1], around: [[-0.4, -0.3, -0.4], [0.4, 0, 0.4]], fov: 25, upstairs: true, unshaded: true },
  'furniture-pendant': { way: [-0.5, -0.3, 1], around: [[-0.4, -0.8, -0.4], [0.4, 0, 0.4]], fov: 25, upstairs: true, unshaded: true },
  'furniture-wall-light': { way: [-0.75, 0.3, 1], fov: 25, share: 0.6, fills: true },
  'furniture-wall-cabinet': { way: [-0.55, 0.3, 1], fov: 25, share: 0.8, fills: true },
  'paint-wall': { way: [-0.45, 0.2, 1], around: [[-0.6, 1.2, 0], [0.6, 2.1, 0]], fov: 30, share: 1, fills: true },
  'paint-floor': { way: [-0.5, 0.9, 1], around: [[-0.6, 0, -0.45], [0.6, 0, 0.45]], fov: 30, share: 1, fills: true, upstairs: true },
  'paint-roof': { way: [-0.5, 0.75, 1], around: [[-0.5, 2.55, 1.35], [0.5, 3.05, 1.95]], fov: 30, share: 1, fills: true },
  'paint-trim': { way: [-0.4, 0.15, 1], around: [[-0.55, 1.35, 0], [0.35, 2.2, 0]], fov: 30, share: 1, fills: true },
  'paint-stair': { way: [-0.6, 0.75, 1], around: [[-0.9, 0, -0.4], [0.1, 0.7, 0.5]], fov: 30, share: 1, fills: true },
  'garden-ground': { way: [-0.5, 0.9, 1], around: [[-1, 0, -0.75], [1, 0, 0.75]], fov: 30, share: 1, fills: true },
  'garden-ground-water': { way: [-0.5, 0.9, 1], around: [[-1, 0, -0.75], [1, 0, 0.75]], fov: 30, share: 1, fills: true, sunk: true },
  'garden-fence': { from: [-2.04, 2.58, 3.73], to: [0.05, 0.24, 0.03], fov: 25 },
  // A small tree is seen from not much nearer than a tree, so that it is small beside it.
  'garden-plant-tree': { way: [-0.5, 0.4, 1], around: [[-1.4, 0, -1], [1.4, 6, 1]], fov: 25 },
  'garden-plant-small-tree': { way: [-0.5, 0.4, 1], around: [[-1, 0, -0.75], [1, 4.5, 0.75]], fov: 25 },
  'garden-plant': { way: [-0.5, 0.9, 1], around: [[-0.38, 0.05, -0.25], [0.38, 0.8, 0.25]], fov: 25 },
  'garden-plant-planter': { way: [-0.5, 0.9, 1], around: [[-0.4, 0, -0.2], [0.4, 0.75, 0.2]], fov: 25 },
  'garden-plant-hedge': { way: [-0.5, 0.5, 1], fov: 25 },
  'garden-street': { from: [-6, 6, 0], to: [1, 4.2, -24], fov: 38, lot: true },
  shape: { way: [-0.55, 0.55, 1], around: [[-0.5, 0, -0.5], [0.5, 1, 0.5]], fov: 25 },
  'shape-niche': { way: [-0.55, 0.3, 1], around: [[-1, 0, -0.1], [1, 1.95, 0.25]], fov: 25 },
  'shape-shelf': { way: [-0.55, 0.3, 1], around: [[-1, 0, -0.1], [1, 1.95, 0.25]], fov: 25 },
  'shape-knife': { way: [-0.55, 0.3, 1], around: [[-1, 0, -0.1], [1, 1.95, 0.25]], fov: 25 },
}
/** The rooms whose pieces are white or give light, which cream hides: before a wall and on a floor of this colour, by what is seen of it. */
const WALLS = { Kitchen: '#b9b4aa', Bath: '#b9b4aa', Lighting: '#5f564d' }
/** Colours no further apart than this are bare ground alone, which the occlusion darkens a little. */
const EMPTY = 16
/** what clear glass is coloured in the pictures */
const GLASS = '#3f9fa3'
/** a picture of the sheet, in its pixels, and how many of a strip go on a line */
const SHEET = { size: [160, 120], across: 10 }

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

/** Gives the page `houseOf`: a house with only one part in it, as the game's own tools make it; and says which pictures there are. */
async function makeHouses(walls) {
  const modules = await Promise.all(
    [
      'core/constants', 'core/doc', 'core/finishes', 'core/save', 'core/streetStyle', 'core/ui',
      'features/bar/partPictures', 'features/bar/pictures', 'features/furniture/furnitureEdit', 'features/furniture/furnitureKinds', 'features/openings/placement', 'features/openings/spec',
      'features/railings/railingEdit', 'features/railings/railingKinds', 'features/railings/railingSettings', 'features/roofs/dormerEdit', 'features/roofs/pitchedFaces', 'features/roofs/roomRoofs', 'features/roofs/toolChoices',
      'features/shapes/knife/face', 'features/shapes/knife/outline', 'features/shapes/shapeRules', 'features/shapes/wallSnap', 'features/site/streetEdit',
      'features/stairs/stairSettings', 'features/voids/voidEdits', 'features/walls/arc',
    ].map((path) => import(`/src/${path}.ts`)),
  )
  const game = Object.assign({}, ...modules)
  const { DEFAULT_FINISH, NATURAL } = game
  const p = (x, z) => ({ x, z })
  const square = (x0, z0, x1, z1) => [p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)]
  const ground = (doc) => doc.levels[0]
  const own = (family, kind) => ({ kind, color: NATURAL[family][kind] })

  const addWall = (doc, a, b, more = {}, id = `wall ${Object.keys(doc.walls).length}`) =>
    (doc.walls[id] = { id, levelId: ground(doc).id, a, b, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() }, ...more })
  /** walls round an outline, that a storey, a floor or a roof needs a room for */
  const addRoom = (doc, corners, more) => corners.map((a, i) => addWall(doc, a, corners[(i + 1) % corners.length], more))
  const addUpstairs = (doc) => {
    const level = { id: 'upper', height: ground(doc).height }
    doc.levels.push(level)
    return level
  }
  const addFloor = (doc, levelId, nodes, kind, height = 0) =>
    (doc.floors.part = { id: 'part', levelId, nodes, finish: DEFAULT_FINISH.floor(kind), height, sideFinish: DEFAULT_FINISH.wall() })
  const addOpening = (doc, wall, spec, along) => (doc.openings.part = { ...game.askedOpening(doc, wall.id, structuredClone(spec), along), id: 'part' })
  const addRailing = (doc, nodes, settings) => (doc.railings.part = game.newRailing('part', { levelId: ground(doc).id, base: 0 }, nodes, settings))
  /** the roof one click of the Roof tool lays over the whole house */
  const addRoof = (doc, style) => {
    const { id: levelId } = ground(doc)
    const made = game.roofsOver(doc, game.roofGroups(doc, levelId), { ...game.toolChoices(), levelId, style })
    if (typeof made === 'string') throw new Error(made)
    for (const roof of made.roofs) doc.roofs[roof.id] = roof
    doc.followers = Object.fromEntries(made.followers.map((follower) => [follower.id, follower]))
    if (made.roofs[0].style !== style) throw new Error(`the ${style} roof became ${made.roofs[0].style}`)
    return made.roofs[0]
  }
  /** where the stair's and the finishes' pictures of steps have them */
  const addStair = (doc, look, more) => {
    // Eight steps on to nothing: `climb` is what a stair on to a platform has. A spiral turns round another place than a flight
    // starts at, so it is put where it stands in the middle.
    const stair = game.newStair(doc, { id: 'part', levelId: ground(doc).id, at: look === 'spiral' ? p(-0.24, 0.48) : p(-1, 0), dir: 0, width: 0.95 }, { width: 0.95 })
    doc.stairs.part = { ...stair, climb: 1.44, handrail: 'right', railing: false, ...more }
  }
  const RUN = [p(-0.85, -0.75), p(-0.85, 0.55), p(1.05, 0.55)]

  const makers = {
    stair: (doc, look) => addStair(doc, look),
    // A screen is made 2.4 m high: at 1.8 m it need not be drawn much smaller than the others.
    railing: (doc, look) => addRailing(doc, RUN, { ...game.pickedLook(game.FIRST_RAILING, look), ...(look === 'plain-screen' && { height: 1.8 }) }),
    opening(doc) {
      const { id: levelId } = addUpstairs(doc)
      // A floor upstairs is a room's: the room's walls are hidden, and the opening takes the corner nearest to the camera.
      addRoom(doc, square(-1.2, -1.3, 1.4, 0.9), { levelId, hidden: true })
      doc.voids.part = { id: 'part', levelId, nodes: square(-1.6, -0.5, 0.6, 1.4), railing: true, railingFinish: DEFAULT_FINISH.steel() }
    },
    wall(doc, look) {
      ground(doc).height = 2.6
      if (look === 'wall') return addWall(doc, p(-1.6, 0), p(1.6, 0))
      // The low one goes on from a piece as high as the storey, the curve from a straight one.
      const from = p(-0.8, 0)
      addWall(doc, p(-1.6, 0), from)
      if (look === 'low') return addWall(doc, from, p(1.6, 0), { low: game.LOW_WALL_HEIGHT })
      const to = p(1.1, -1.7)
      return addWall(doc, from, to, { bulge: game.tangentBulge(from, p(1, 0), to) })
    },
    door(doc, look) {
      ground(doc).height = 2.6
      // Seen from the side its handles are on.
      addOpening(doc, addWall(doc, p(1.3, 0), p(-1.3, 0)), game.DOOR_SPECS[look], 1.3)
    },
    window(doc, look) {
      ground(doc).height = 2.6
      const wall = addWall(doc, p(-1.6, 0), p(1.6, 0))
      const spec = game.WINDOW_SPECS[look]
      addOpening(doc, wall, look === 'glassWall' ? game.fitToWall(doc, wall, look, spec) : spec, 1.6)
    },
    floor(doc, look) {
      const { id: levelId } = addUpstairs(doc)
      if (!look.startsWith('opening:')) return addFloor(doc, levelId, look === 'glass' ? square(-1.5, -1.1, 1.5, 1.1) : square(-3, -3, 3, 3), look)
      // An opening is cut out of a room's floor, not out of a drawn one.
      addRoom(doc, square(-1.5, -1.1, 1.5, 1.1), { levelId, hidden: true })
      const drawn = look === 'opening:round' ? game.circleVoid(p(0, 0), p(0.7, 0)) : { nodes: [p(-0.9, -0.6), p(0.8, -0.6), p(0.8, 0.1), p(0.1, 0.1), p(0.1, 0.6), p(-0.9, 0.6)] }
      doc.voids.part = { id: 'part', levelId, nodes: drawn.nodes, ...(drawn.bulges && { bulges: drawn.bulges }), railing: false, railingFinish: DEFAULT_FINISH.steel() }
    },
    roof(doc, look) {
      ground(doc).height = 2.4
      // A cone stands only on a round room.
      if (look === 'cone') for (const side of [-1.7, 1.7]) addWall(doc, p(side, 0), p(-side, 0), { bulge: 1.7 })
      else addRoom(doc, square(-2.1, -1.3, 2.1, 1.3))
      addRoof(doc, look)
    },
    dormer(doc, look) {
      ground(doc).height = 2.4
      addRoom(doc, square(-3, -2.6, 3, 2.6))
      const roof = addRoof(doc, 'gable')
      roof.pitchDeg = roof.pitchDegB = 42
      const faces = game.pitchedEdgeFaces(doc, roof)
      const plain = game.fitDormer(roof, { ...game.newDormer(doc, roof, p(0, 1.9), 'part'), style: look, frontHeight: 1 }, { faces })
      if (!plain) throw new Error(`no ${look} dormer fits`)
      roof.dormers = [plain]
    },
    column(doc, look) {
      doc.columns.part = { id: 'part', levelId: ground(doc).id, at: p(0, 0), section: look, width: 0.3, height: 0.7, finish: DEFAULT_FINISH.steel() }
    },
    furniture(doc, look) {
      const piece = game.newFurniture(look, p(0, 0), ground(doc).id, 0, 'part')
      const { mount, room } = game.FURNITURE_KINDS[look]
      const color = walls[room]
      if (color) {
        const plain = { finish: { left: { kind: 'plaster', color }, right: { kind: 'plaster', color } } }
        ground(doc).height = 2.6
        // Its back stands against the wall's face.
        addWall(doc, p(-8, -piece.depth / 2 - 0.075), p(8, -piece.depth / 2 - 0.075), plain)
        const hangs = mount === 'ceiling'
        const { id: levelId } = hangs ? addUpstairs(doc) : ground(doc)
        const floor = addFloor(doc, levelId, square(-8, -piece.depth / 2, 8, 6), 'concrete')
        floor.finish.color = color
        floor.sideFinish.color = color
      }
      // A table lamp is made to stand on a table: here on the ground.
      if (look === 'table-lamp') delete piece.base
      doc.furniture.part = piece
    },
    paint(doc, look) {
      const [family, kind] = look.split(':')
      const finish = own(family, kind)
      if (family === 'floor') return makers.floor(doc, kind)
      if (family === 'stair') return addStair(doc, look, { finish, handrail: undefined })
      if (family === 'wall') {
        const painted = { finish: { left: finish, right: finish } }
        // Plaster has no pattern: a corner, whose two faces are not equally light, shows that it is a wall and not an empty picture.
        if (kind !== 'plaster') return addWall(doc, p(-4, 0), p(4, 0), painted)
        addWall(doc, p(0.4, 0), p(0.4, 4), painted)
        return addWall(doc, p(-4, 0), p(0.4, 0), painted)
      }
      if (family === 'trim') {
        ground(doc).height = 2.6
        return Object.assign(addOpening(doc, addWall(doc, p(-3, 0), p(3, 0)), game.DOOR_SPECS.door, 3), { frame: finish, leaf: finish })
      }
      ground(doc).height = 2.4
      addRoom(doc, square(-4, -1.8, 4, 1.8))
      return Object.assign(addRoof(doc, kind === 'membrane' ? 'flat' : 'gable'), { slopes: finish })
    },
    garden(doc, look) {
      const [what, kind, shape] = look.split(':')
      if (what === 'ground') return addFloor(doc, ground(doc).id, square(-3, -3, 3, 3), kind, kind === 'water' ? -game.SUNKEN_DEPTH_MAX : 0)
      if (what === 'fence') return addRailing(doc, RUN, { look: `plain-${kind}`, height: game.heldRailingHeight(game.FIRST_RAILING.height, kind) })
      if (what === 'street') {
        doc.site = game.siteWithStreet(doc.site, 'top', () => 19)
        return (doc.site.context = game.withStyle(doc.site.context, kind))
      }
      // Grown from a seed whose flowers are in front, not only round the edge, where white is lost on the page's cream.
      return (doc.furniture.part = { ...game.shapedPlant(game.newFurniture(kind, p(0, 0), ground(doc).id, 0, 'part'), shape), seed: 3 })
    },
    shape(doc, look) {
      const [kind, draw] = look.split(':')
      const levelId = ground(doc).id
      if (kind !== 'knife' && !(kind in game.PRESET_MODES)) return (doc.shapes.part = { ...game.newShape('part', levelId, kind, 'solid', p(0, 0)), rotation: { yaw: kind === 'wedge' ? 90 : 0, pitch: 0, roll: 0 } })
      const wall = addWall(doc, p(-1, 0), p(1, 0), { low: 1.95 })
      if (kind !== 'knife') return (doc.shapes.part = game.wallPresetShape(doc, { wallId: wall.id, along: 1, y: 1, side: 'right' }, 'part', kind))
      const outlines = {
        rectangle: () => game.drawnFrom('rectangle', p(0.5, 0.8), p(1.5, 1.4), 0.05),
        circle: () => game.circleOutline(p(1, 1.1), 0.38),
        corners: () => [p(0.55, 0.75), p(1.45, 0.75), p(1.3, 1.2), p(0.95, 1.5), p(0.75, 1.15)],
      }
      const face = game.faceOf(doc, { wallId: wall.id, side: 'right' })
      return (doc.shapes.part = game.knifePrism(doc, face, outlines[draw](), { mode: 'cut', depth: game.throughDepth() }, 'part'))
    },
  }

  window.houseOf = (strip, look) => {
    const doc = game.emptyDoc()
    makers[strip](doc, look)
    const whole = game.parseDoc(JSON.stringify(doc))
    if (whole instanceof Error) throw whole
    return whole
  }

  const strips = { stair: game.STAIR_PICTURES, railing: game.RAILING_PICTURES, opening: game.VOID_PICTURES, ...game.PART_PICTURES }
  return Object.entries(strips).flatMap(([strip, all]) => all.filter(({ file }) => file).map(({ look, name, file, group }) => ({ strip, look, name, file, group })))
}

/** Waits for the game and clears the lot and the sky out of the picture; says what colour the ground has instead. */
async function prepare(clear) {
  // Which renderer draws is settled first, as main.tsx does: a module that reads it sooner takes WebGL's lines, and WebGPU then draws nothing at all.
  await (await import('/src/scene/renderer.ts')).settleRendererChoice()
  // The page's own copies of its libraries, by the addresses its modules were given.
  const source = await (await fetch('/src/scene/EffectsGPU.tsx')).text()
  const library = (name) => import(source.match(new RegExp(`"([^"]*/${name}\\.js[^"]*)"`))[1])
  const [{ _roots }, THREE, { ShadowNodeMaterial }] = await Promise.all([library('@react-three_fiber'), library('three'), library('three_webgpu')])
  const [{ useHouse }, { useUI }, { useLookStore }, { useBounceStore }, sun, { GRAIN }, { orbitHeight }, { rendererChoice }] = await Promise.all(
    ['core/store', 'core/ui', 'core/look', 'core/bounce', 'core/sunSettings', 'scene/occlusion', 'scene/camera/orthoRig', 'scene/renderer'].map((path) => import(`/src/${path}.ts`)),
  )
  const [{ setStairLook }, { setVoidLook }, { glassMaterial }, { DEFAULT_GLASS }, { FURNITURE_KINDS }, { furnitureFoot }, { floorMaterial }, { levelBase }] = await Promise.all(
    ['features/stairs/stairEdit', 'features/voids/voidEdits', 'features/glass/glassMaterial', 'core/constants', 'features/furniture/furnitureKinds', 'features/furniture/furniturePose', 'features/floors/materials', 'core/levels'].map((path) => import(`/src/${path}.ts`)),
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
  glass.color.set(clear)
  const plainGlass = glass.opacity
  const glassFloor = floorMaterial({ kind: 'glass', color: '#ffffff' })
  glassFloor.color.set(clear)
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
  const round = new THREE.Mesh(new THREE.SphereGeometry(110, 32, 16), ground)
  // The floor is only there to take the shadow: it has the colour of all the rest.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), ground)
  floor.position.y = -0.004
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), new ShadowNodeMaterial({ color: '#4a2f16', opacity: 0.3 }))
  shade.position.y = -0.002
  shade.receiveShadow = true
  stage.add(round, floor, shade)
  for (const mesh of stage.children) mesh.raycast = () => {}
  state().scene.add(stage)

  /** Kinds one tells by their size are seen from one place, that of the largest. */
  const alike = [/^bed-(?!side)/, /^sofa-/, /^dining-table-/]
  /** Two opposite corners of the room a piece takes. */
  const pieceBox = (doc, { kind, width, depth, height }) => {
    const family = alike.find((names) => names.test(kind))
    const all = family ? Object.keys(FURNITURE_KINDS).filter((one) => family.test(one)).map((one) => FURNITURE_KINDS[one]) : [{ width, depth, height }]
    const [w, d, h] = ['width', 'depth', 'height'].map((size) => Math.max(...all.map((one) => one[size])))
    const foot = furnitureFoot(doc, doc.furniture.part)
    return [[-w / 2, foot, -d / 2], [w / 2, foot + h, d / 2]]
  }
  /** Where a camera stands and looks that sees the box from this way, as near as holds it in this share of the picture. */
  const near = ([low, high], { way, fov, share = 0.92 }, aspect) => {
    const back = new THREE.Vector3(...way).normalize()
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize()
    const up = back.clone().cross(right)
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(...low.map((value, k) => ((i >> k) & 1 ? high[k] : value))))
    const target = new THREE.Vector3(...low).add(new THREE.Vector3(...high)).multiplyScalar(0.5)
    const tall = Math.tan((fov * Math.PI) / 360) * share
    let distance = 0
    // What is nearer looks larger, so its middle in the picture is found in a few steps.
    for (let i = 0; i < 12; i++) {
      const seen = corners.map((corner) => corner.clone().sub(target)).map((v) => ({ x: v.dot(right), y: v.dot(up), z: v.dot(back) }))
      distance = Math.max(...seen.map(({ x, y, z }) => Math.max(Math.abs(x) / (tall * aspect), Math.abs(y) / tall) + z))
      const middle = (all) => ((Math.min(...all) + Math.max(...all)) / 2) * distance
      target.addScaledVector(right, middle(seen.map(({ x, z }) => x / (distance - z)))).addScaledVector(up, middle(seen.map(({ y, z }) => y / (distance - z))))
    }
    return { from: target.clone().addScaledVector(back, distance).toArray(), to: target.toArray() }
  }

  /** what casts no shadow only for the picture before */
  const unshaded = new Set()
  window.pose = async (strip, look, view) => {
    glass.opacity = view.glass ?? plainGlass
    glassFloor.opacity = view.glass ?? plainGlass
    const doc = window.houseOf(strip, look)
    useHouse.getState().load(doc)
    const level = view.upstairs ? doc.levels.at(-1) : doc.levels[0]
    useUI.getState().setSelection(null)
    useUI.getState().setActiveLevel(level.id)
    if (strip === 'stair') setStairLook('part', look)
    if (strip === 'opening') setVoidLook('part', look)
    const { camera, controls, scene } = state()
    const base = levelBase(doc, level.id)
    const { from, to } = view.way ? near(view.around ?? pieceBox(doc, doc.furniture.part), view, camera.aspect) : view
    orbitHeight.level = level.id
    orbitHeight.offset = to[1]
    Object.assign(controls, { minDistance: 0.1, maxDistance: 100, maxPolarAngle: Math.PI })
    controls.target.set(to[0], base + to[1], to[2])
    camera.position.set(from[0], base + from[1], from[2])
    camera.fov = view.fov
    camera.updateProjectionMatrix()
    controls.update()
    stage.visible = !view.lot
    round.position.set(0, base, 0)
    // What is upstairs is over a ground that takes no shadow of it, and near: far ground is darkened all over by occlusion.
    floor.position.y = view.upstairs ? base - 1.7 : view.sunk ? -1.5 : -0.004
    shade.visible = !view.upstairs && !view.sunk
    // The lot is built anew with each house.
    const scenery = () => {
      for (const child of scene.children) child.traverse((one) => one.userData.scenery && (one.visible = Boolean(view.lot)))
    }
    scenery()
    await pause(700)
    scenery()
    for (const mesh of unshaded) mesh.castShadow = true
    unshaded.clear()
    if (view.unshaded) scene.traverse((one) => one.isMesh && one.castShadow && unshaded.add(one))
    for (const mesh of unshaded) mesh.castShadow = false
    if (!state()) throw new Error(`the game's 3D view did not survive the ${strip}'s ${look}`)
  }
  return `#${cream.getHexString()}`
}

/** The photograph brought down to size, as WebP; its four corners, which must be bare ground; and how far its colours lie apart. */
async function reduce(png, width, height, quality, most) {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob(), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
  const canvas = new OffscreenCanvas(width, height)
  const drawing = canvas.getContext('2d')
  drawing.drawImage(image, 0, 0)
  const corners = [[1, 1], [width - 2, 1], [1, height - 2], [width - 2, height - 2]].map(([x, y]) => [...drawing.getImageData(x, y, 1, 1).data.slice(0, 3)])
  const { data } = drawing.getImageData(0, 0, width, height)
  const [low, high] = [[255, 255, 255], [0, 0, 0]]
  data.forEach((value, i) => {
    if (i % 4 === 3) return
    low[i % 4] = Math.min(low[i % 4], value)
    high[i % 4] = Math.max(high[i % 4], value)
  })
  let blob = await canvas.convertToBlob({ type: 'image/webp', quality })
  // Gravel and leaves take far more than the rest, and show no loss at the strip's size.
  for (let less = quality - 0.1; blob.size > most && less > 0.3; less -= 0.1) blob = await canvas.convertToBlob({ type: 'image/webp', quality: less })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return { corners, spread: Math.max(...high.map((value, k) => value - low[k])), webp: btoa(bytes.reduce((text, byte) => text + String.fromCharCode(byte), '')) }
}

/** The pictures side by side, each strip on lines of its own. */
async function makeSheet(pictures, cream, { size, across }, scale) {
  const lines = Object.values(Object.groupBy(pictures, ({ strip }) => strip)).flatMap((strip) =>
    Array.from({ length: Math.ceil(strip.length / across) }, (_, i) => strip.slice(i * across, (i + 1) * across)),
  )
  const [w, h, gap, text] = [...size, 16, 28].map((length) => length * scale)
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
    const cream = await page.run(prepare, GLASS)
    return await work(page, { files: await page.run(makeHouses, WALLS), cream })
  } finally {
    await page.close()
  }
}

/** What VIEWS says of a file. */
const viewOf = (file) => VIEWS[Object.keys(VIEWS).filter((start) => file.startsWith(start)).sort((a, b) => b.length - a.length)[0]]

/** One picture: posed, photographed until it is still, brought down to size and written. */
async function draw({ send, run, lost }, { strip, look, file, group }, cream) {
  const shoot = async () => (await send('Page.captureScreenshot', { format: 'png' })).data
  const view = viewOf(file)
  await run('(...given) => window.pose(...given)', strip, look, view)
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
  const { corners, spread, webp } = await run(reduce, png, WIDTH, HEIGHT, QUALITY, MOST)
  // A file changed while the dev server runs is served under a new address: the page then has another store than this script, which fills its own.
  if (spread < EMPTY) throw new Error(`${file} is empty. If a file was changed since the dev server was started, start it again`)
  const ground = cream.match(/\w\w/g).map((part) => parseInt(part, 16))
  if (!view.fills && !view.lot && !(group in WALLS) && corners.some((corner) => corner.some((value, i) => Math.abs(value - ground[i]) > 2))) throw new Error(`${file}: its corners are ${JSON.stringify(corners)}, not the page's ${cream}`)
  const bytes = Buffer.from(webp, 'base64')
  writeFileSync(join(options.out, `${file}.webp`), bytes)
  console.log(file, bytes.length)
}

mkdirSync(options.out, { recursive: true })
/** set by the first browser, which knows what there is to draw */
let files = null
let cream = null
const drawn = new Set()
const wanted = ({ file }) => words.length === 0 || words.some((word) => file.startsWith(word))
const left = () => files.filter((one) => wanted(one) && !drawn.has(one.file))
let lives = 3
while (files === null || left().length > 0) {
  let lost = () => null
  try {
    await inGame(async (page, there) => {
      ;({ files, cream } = there)
      lost = page.lost
      const [first] = left()
      for (const one of left().filter(({ strip }) => strip === first.strip)) {
        await draw(page, one, cream)
        drawn.add(one.file)
      }
    })
    lives = 3
  } catch (error) {
    // A graphics process that dies takes the page's 3D view with it: a fresh browser goes on where this one stopped.
    if (!lost() || --lives === 0) throw error
    console.log(`${lost()}: again from there in a fresh browser`)
  }
}
if (drawn.size === 0) throw new Error('no picture\'s name begins with any of these')

const there = files.filter(wanted).map((one) => ({ ...one, path: join(options.out, `${one.file}.webp`) })).filter(({ path }) => existsSync(path))
if (options.sheet) {
  const all = there.map(({ strip, name, path }) => ({ strip, name, webp: readFileSync(path).toString('base64') }))
  const page = await openPage(program)
  try {
    mkdirSync(dirname(resolve(options.sheet)), { recursive: true })
    for (const [path, scale] of [[options.sheet, 1], [options.sheet.replace(/(\.png)?$/i, '-2x.png'), 2]]) writeFileSync(path, Buffer.from(await page.run(makeSheet, all, cream, SHEET, scale), 'base64'))
  } finally {
    await page.close()
  }
}
console.log(`${there.length} pictures, ${Math.round(there.reduce((sum, { path }) => sum + readFileSync(path).length, 0) / 1000)} KB`)
