// v31 photo textures (SPEC v31 rule 3): makes the served maps from Poly Haven's 1k JPGs.
//
// The diffuse map is made a neutral detail map: each pixel is decoded from sRGB to linear, divided per channel by that
// channel's mean over the picture, then by a headroom H (the 99.5th percentile of the brightest normalised channel) so
// 8 bits hold it, and re-encoded as sRGB JPEG q0.92. The stored map's mean is 1/H, so the app multiplies the material's
// colour by H (src/features/finishes/photo.ts, which also holds each H; manifest.json beside the maps records them).
// The normal map (Poly Haven's nor_gl, OpenGL convention) is re-centred: each pixel's unit normal is rotated (about the
// axis in the XY plane, Rodrigues) by the one rotation that takes the map's mean unit normal to +Z, so a map with a
// baked-in tilt does not light like a slightly turned surface; re-encoded as JPEG q0.95. The mean tilt before and
// after, as read back from the written file, is recorded.
//
// Node cannot decode a JPEG on its own, so the work is done in Chromium through playwright-core (not a dependency of
// this repo: point at an install of it).
//
// Run:
//   node scripts/photo-normalise.mjs --out public/textures/photo/v1 --browser <path to chrome> \
//     [--playwright <path or URL of playwright-core's index.mjs>] [--stats <file.json>] \
//     brick=red_brick_03 oak=wood_floor shingle=grey_roof_tiles_02
// Each <stem>=<source> writes <stem>_diff.jpg and <stem>_nor.jpg into --out. A source is a Poly Haven asset id (its 1k
// diff and nor_gl JPGs are downloaded, with the User-Agent "texture-fetch") or two local files, "<diff.jpg>,<nor.jpg>".
// --browser may instead be given as CHROME_PATH, --playwright as PLAYWRIGHT_CORE (default: the bare "playwright-core").
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const USER_AGENT = 'texture-fetch'

function parseArgs(argv) {
  const options = { out: null, browser: process.env.CHROME_PATH ?? null, playwright: process.env.PLAYWRIGHT_CORE ?? 'playwright-core', stats: null }
  const jobs = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const name = arg.slice(2)
      if (!(name in options)) throw new Error(`unknown option ${arg}`)
      options[name] = argv[++i]
    } else {
      const [stem, source] = arg.split('=')
      if (!stem || !source) throw new Error(`expected <stem>=<source>, got ${arg}`)
      jobs.push({ stem, source })
    }
  }
  if (!options.out || !options.browser || jobs.length === 0) {
    throw new Error('usage: photo-normalise.mjs --out <dir> --browser <chrome> [--playwright <index.mjs>] [--stats <file>] <stem>=<id | diff.jpg,nor.jpg> ...')
  }
  return { options, jobs }
}

async function download(url) {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/** The two source JPGs of a job: downloaded for a Poly Haven id, read for local files. */
async function sources(source) {
  if (source.includes(',')) {
    const [diff, nor] = source.split(',')
    return { diff: readFileSync(diff), nor: readFileSync(nor), from: { diff, nor } }
  }
  const files = await (await fetch(`https://api.polyhaven.com/files/${source}`, { headers: { 'User-Agent': USER_AGENT } })).json()
  const diffUrl = files.Diffuse['1k'].jpg.url
  const norUrl = files.nor_gl['1k'].jpg.url
  return { diff: await download(diffUrl), nor: await download(norUrl), from: { diff: diffUrl, nor: norUrl } }
}

/** Runs in the page: the re-centred normal map (base64 JPEG) and its mean unit normal before and after. */
async function recentreInPage(b64) {
  const blob = await (await fetch('data:image/jpeg;base64,' + b64)).blob()
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const W = bitmap.width
  const H = bitmap.height
  const canvas = new OffscreenCanvas(W, H)
  const g = canvas.getContext('2d', { willReadFrequently: true })
  g.drawImage(bitmap, 0, 0)
  const img = g.getImageData(0, 0, W, H)
  const d = img.data
  const n = W * H
  const unit = (data, i) => {
    const x = data[i] / 127.5 - 1
    const y = data[i + 1] / 127.5 - 1
    const z = data[i + 2] / 127.5 - 1
    const l = Math.hypot(x, y, z) || 1
    return [x / l, y / l, z / l]
  }
  const meanOf = (data) => {
    const m = [0, 0, 0]
    for (let i = 0; i < data.length; i += 4) {
      const v = unit(data, i)
      m[0] += v[0]
      m[1] += v[1]
      m[2] += v[2]
    }
    return m.map((v) => v / n)
  }
  const tilt = (m) => (Math.atan2(Math.hypot(m[0], m[1]), m[2]) * 180) / Math.PI
  const before = meanOf(d)
  const length = Math.hypot(...before)
  const a = before.map((v) => v / length)
  // the axis k = a x Z (normalised), the angle from a to Z: cos = a.z, sin = |a x Z|
  const sinT = Math.hypot(a[0], a[1])
  const cosT = a[2]
  const kx = sinT > 0 ? a[1] / sinT : 1
  const ky = sinT > 0 ? -a[0] / sinT : 0
  const byte = (v) => Math.min(255, Math.max(0, Math.round((v + 1) * 127.5)))
  for (let i = 0; i < d.length; i += 4) {
    const v = unit(d, i)
    const dot = kx * v[0] + ky * v[1]
    const cross = [ky * v[2], -kx * v[2], kx * v[1] - ky * v[0]]
    const k = [kx, ky, 0]
    for (let c = 0; c < 3; c++) d[i + c] = byte(v[c] * cosT + cross[c] * sinT + k[c] * dot * (1 - cosT))
    d[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
  // Read the encoded file back: its mean, as the app will see it.
  const back = await createImageBitmap(out, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  g.drawImage(back, 0, 0)
  const after = meanOf(g.getImageData(0, 0, W, H).data)
  const bytes = new Uint8Array(await out.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return {
    meanNormalBefore: before.map((v) => +v.toFixed(4)),
    tiltDegBefore: +tilt(before).toFixed(2),
    meanNormalAfter: after.map((v) => +v.toFixed(4)),
    tiltDegAfter: +tilt(after).toFixed(2),
    b64: btoa(s),
  }
}

/** Runs in the page: the normalised diffuse (base64 JPEG) and its statistics. */
async function normaliseInPage(b64) {
  const img = new Image()
  img.src = 'data:image/jpeg;base64,' + b64
  await img.decode()
  const W = img.naturalWidth
  const H = img.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, W, H).data
  const lin = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    const v = i / 255
    lin[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
  const n = W * H
  const sum = [0, 0, 0]
  for (let i = 0; i < d.length; i += 4) {
    sum[0] += lin[d[i]]
    sum[1] += lin[d[i + 1]]
    sum[2] += lin[d[i + 2]]
  }
  const mean = sum.map((s) => s / n)
  // The headroom: the 99.5th percentile of the brightest channel of the normalised picture.
  const brightest = new Float32Array(n)
  for (let p = 0, i = 0; i < d.length; i += 4, p++) brightest[p] = Math.max(lin[d[i]] / mean[0], lin[d[i + 1]] / mean[1], lin[d[i + 2]] / mean[2])
  const sorted = Float32Array.from(brightest).sort()
  const headroom = sorted[Math.floor(n * 0.995)]
  let clipped = 0
  const out = g.createImageData(W, H)
  const od = out.data
  for (let i = 0; i < d.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      let v = lin[d[i + k]] / mean[k] / headroom
      if (v > 1) {
        v = 1
        clipped++
      }
      od[i + k] = Math.round(encode(v) * 255)
    }
    od[i + 3] = 255
  }
  g.putImageData(out, 0, 0)
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92))
  // Read the encoded file back: the mean the app sees, times H, should be about 1 per channel.
  const back = new Image()
  back.src = URL.createObjectURL(blob)
  await back.decode()
  g.drawImage(back, 0, 0)
  const d2 = g.getImageData(0, 0, W, H).data
  const stored = [0, 0, 0]
  for (let i = 0; i < d2.length; i += 4) {
    stored[0] += lin[d2[i]]
    stored[1] += lin[d2[i + 1]]
    stored[2] += lin[d2[i + 2]]
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return {
    width: W,
    height: H,
    sourceMeanLinear: mean.map((v) => +v.toFixed(4)),
    headroom: +headroom.toFixed(4),
    clippedChannelsPct: +((100 * clipped) / (n * 3)).toFixed(3),
    storedMeanLinear: stored.map((v) => +(v / n).toFixed(5)),
    storedMeanTimesHeadroom: stored.map((v) => +((v / n) * headroom).toFixed(4)),
    b64: btoa(s),
  }
}

const { options, jobs } = parseArgs(process.argv.slice(2))
const playwrightUrl = isAbsolute(options.playwright) || options.playwright.startsWith('.') ? pathToFileURL(resolve(options.playwright)).href : options.playwright
const { chromium } = await import(playwrightUrl)
mkdirSync(options.out, { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath: options.browser })
const stats = {}
try {
  const page = await browser.newPage()
  for (const { stem, source } of jobs) {
    const { diff, nor, from } = await sources(source)
    const result = await page.evaluate(normaliseInPage, diff.toString('base64'))
    const diffFile = join(options.out, `${stem}_diff.jpg`)
    writeFileSync(diffFile, Buffer.from(result.b64, 'base64'))
    const normal = await page.evaluate(recentreInPage, nor.toString('base64'))
    const norFile = join(options.out, `${stem}_nor.jpg`)
    writeFileSync(norFile, Buffer.from(normal.b64, 'base64'))
    delete result.b64
    delete normal.b64
    stats[stem] = { ...result, normal, from, bytes: { diff: readFileSync(diffFile).length, nor: readFileSync(norFile).length } }
  }
} finally {
  await browser.close()
}
const text = JSON.stringify(stats, null, 2)
if (options.stats) writeFileSync(options.stats, text + '\n')
console.log(text)
