// v40 (SPEC v40 rule 1): writes src/features/catalog/catalog.json, the list of every Poly Haven texture the catalog
// offers, from Poly Haven's public API (api.polyhaven.com; the assets are CC0, the API's terms ask for a client name
// and a visible credit, which the panel's title gives).
//
// One entry per texture, and one per colour version for a texture that comes only in versions. Each entry keeps what
// the app needs without asking the API again: names, categories and tags for the search, the real size, the 1k colour,
// GL normal and roughness JPG paths, and the colour map's exact mean (linear), which the app uses for the finish's
// colour and for Bounced light before the maps arrive. Thumbnails are not stored: they are lit renders (33-89 % as
// bright as the colour map, DECISIONS "v40 trial"), so the mean comes from the colour map itself.
//
// Poly Haven is asked one request at a time, with the User-Agent "texture-fetch". What was fetched is kept in
// .cache/polyhaven/ (git-ignored): a file record is fetched again only when the asset's files_hash changes, and a colour
// map only when its md5 does, so a refresh downloads only what is new.
//
// Node cannot decode a JPEG on its own, so the means are worked out in Chromium through playwright-core (not a
// dependency of this repo: point at an install of it), as scripts/photo-normalise.mjs does.
//
// Run:
//   node scripts/polyhaven-snapshot.mjs --browser <path to chrome> [--playwright <path or URL of playwright-core's
//     index.mjs>] [--limit <n>]
// --browser may instead be given as CHROME_PATH, --playwright as PLAYWRIGHT_CORE (default: the bare "playwright-core").
// --limit takes only the first n textures by id (for a quick try; the file it writes then holds only those).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const USER_AGENT = 'texture-fetch'
const API = 'https://api.polyhaven.com'
const JPG_1K = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'
const CACHE = resolve('.cache/polyhaven')
const OUT = resolve('src/features/catalog/catalog.json')
/** a pause between requests to Poly Haven (ms) */
const PAUSE = 120
/** the keys of a file record that are not a colour map */
const NOT_COLOUR = new Set(['nor_dx', 'nor_gl', 'blend', 'gltf', 'arm', 'AO', 'Displacement', 'Rough', 'mtlx', 'rough_ao', 'Bump', 'Metal', 'spec', 'mask', 'Translucency', 'alpha'])

function parseArgs(argv) {
  const options = { browser: process.env.CHROME_PATH ?? null, playwright: process.env.PLAYWRIGHT_CORE ?? 'playwright-core', limit: null }
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '')
    if (!argv[i].startsWith('--') || !(name in options)) throw new Error(`unknown argument ${argv[i]}`)
    options[name] = argv[++i]
  }
  if (!options.browser) throw new Error('--browser (or CHROME_PATH) is needed to decode the colour maps')
  return options
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms))

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    if (response.ok) return response
    if (attempt >= 3 || response.status < 500) throw new Error(`${url}: ${response.status}`)
    await pause(2000 * attempt)
  }
}

/** Poly Haven's file record for a texture, from the cache while its files_hash is the same. */
async function fileRecord(id, filesHash) {
  const path = join(CACHE, 'files', `${id}.json`)
  if (existsSync(path)) {
    const kept = JSON.parse(readFileSync(path, 'utf8'))
    if (kept.filesHash === filesHash) return kept.files
  }
  const files = await (await get(`${API}/files/${id}`)).json()
  writeFileSync(path, JSON.stringify({ filesHash, files }))
  await pause(PAUSE)
  return files
}

/** A 1k colour map's bytes, from the cache while its md5 is the same. */
async function colourMap(file) {
  const path = join(CACHE, 'maps', file.url.slice(JPG_1K.length).replaceAll('/', '__'))
  const md5Path = `${path}.md5`
  if (existsSync(path) && existsSync(md5Path) && readFileSync(md5Path, 'utf8') === file.md5) return readFileSync(path)
  const bytes = Buffer.from(await (await get(file.url)).arrayBuffer())
  writeFileSync(path, bytes)
  writeFileSync(md5Path, file.md5)
  await pause(PAUSE)
  return bytes
}

/** In the page: the exact mean of a JPEG's pixels, decoded from sRGB to linear, per channel. */
async function meanInPage(base64) {
  const blob = await (await fetch(`data:image/jpeg;base64,${base64}`)).blob()
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(bitmap, 0, 0)
  const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data
  const linear = new Float64Array(256)
  for (let v = 0; v < 256; v++) {
    const c = v / 255
    linear[v] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const sum = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    sum[0] += linear[data[i]]
    sum[1] += linear[data[i + 1]]
    sum[2] += linear[data[i + 2]]
  }
  const n = data.length / 4
  return sum.map((s) => s / n)
}

const jpg1k = (files, key) => files[key]?.['1k']?.jpg ?? null
const relative = (file) => file.url.slice(JPG_1K.length)
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places
const versionId = (key) => key.toLowerCase().replace(/[^a-z0-9_]/g, '_')

/** The catalog entries one texture gives: itself, or one per colour version when it has no plain colour map. */
function entriesOf(id, asset, files) {
  const normal = jpg1k(files, 'nor_gl')
  const rough = jpg1k(files, 'Rough')
  if (!normal || !rough) return []
  const base = {
    name: asset.name,
    categories: [...asset.categories].sort(),
    tags: [...asset.tags].sort(),
    size: asset.dimensions.map((mm) => round(mm / 1000, 3)),
  }
  const plain = jpg1k(files, 'Diffuse')
  if (plain) return [{ id, ...base, colour: plain, normal, rough }]
  const versions = Object.keys(files)
    .filter((key) => !NOT_COLOUR.has(key) && jpg1k(files, key))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  if (versions.length === 1) return [{ id, ...base, colour: jpg1k(files, versions[0]), normal, rough }]
  return versions.map((key, i) => ({ id: `${id}:${versionId(key)}`, ...base, name: `${asset.name}, colour ${i + 1}`, colour: jpg1k(files, key), normal, rough }))
}

const options = parseArgs(process.argv.slice(2))
mkdirSync(join(CACHE, 'files'), { recursive: true })
mkdirSync(join(CACHE, 'maps'), { recursive: true })
const playwrightUrl = isAbsolute(options.playwright) || options.playwright.startsWith('.') ? pathToFileURL(resolve(options.playwright)).href : options.playwright
const { chromium } = await import(playwrightUrl)
const browser = await chromium.launch({ headless: true, executablePath: options.browser })
const page = await browser.newPage()

const assets = await (await get(`${API}/assets?t=textures`)).json()
let ids = Object.keys(assets).sort()
if (options.limit) ids = ids.slice(0, Number(options.limit))
const entries = []
const skipped = []
for (const [n, id] of ids.entries()) {
  const asset = assets[id]
  const files = await fileRecord(id, asset.files_hash)
  const made = entriesOf(id, asset, files)
  if (!made.length) skipped.push(id)
  for (const entry of made) {
    const mean = await page.evaluate(meanInPage, (await colourMap(entry.colour)).toString('base64'))
    entries.push({
      id: entry.id,
      name: entry.name,
      categories: entry.categories,
      tags: entry.tags,
      size: entry.size,
      mean: mean.map((v) => round(v, 5)),
      files: [relative(entry.colour), relative(entry.normal), relative(entry.rough)],
    })
  }
  if ((n + 1) % 50 === 0) console.log(`${n + 1} of ${ids.length} textures`)
}
await browser.close()

entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
mkdirSync(dirname(OUT), { recursive: true })
// One entry a line: a refresh's diff shows what changed.
writeFileSync(OUT, `[\n${entries.map((e) => JSON.stringify(e)).join(',\n')}\n]\n`)
console.log(`${entries.length} entries from ${ids.length} textures written to ${OUT}`)
if (skipped.length) console.log(`left out (no 1k JPG for a map): ${skipped.join(', ')}`)
