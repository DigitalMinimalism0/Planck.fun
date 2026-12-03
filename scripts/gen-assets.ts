/**
 * Planck.fun images.   pnpm assets:gen [--only <name>] [--force] [--process-only]
 *
 * 1. Ask the OpenAI Images API for a picture. Originals stay in ~/Pictures/gpt-image.
 * 2. Print it in code: greyscale, halftone screen, worn ink, plate edge, paper.
 * 3. No key, or the API fails: draw the same plate as SVG and print that instead.
 *
 * --only          one asset: any plate name, or "marks" (favicon and icons), or "og"
 * --force         call the API even if an original exists
 * --process-only  never call the API
 *
 * OPENAI_API_KEY is read from the global environment and never written anywhere.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'apps/web/public')
const PLATES = path.join(PUBLIC, 'plates')
const REFS = path.join(ROOT, 'design-references')
const ORIGINALS = process.env.GPT_IMAGE_OUT || path.join(os.homedir(), 'Pictures', 'gpt-image')
const RENDER_PY = path.join(os.homedir(), '.claude/skills/gpt-image/scripts/render.py')

const INK = [0x17, 0x14, 0x0f] as const
const PAPER = [0xec, 0xe5, 0xd3] as const
const INK_HEX = '#17140F'
const PAPER_HEX = '#ECE5D3'
const BUDGET = 350 * 1024
const MAX_CALLS = 10

const args = process.argv.slice(2)
const flag = (f: string) => args.includes(f)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined

// ---------------------------------------------------------------- assets

type Asset = {
  name: string
  prompt: string
  size: '1536x1024' | '1024x1024'
  quality: 'low' | 'medium' | 'high'
  /** file in design-references, or '@name' for the original of another asset */
  refs?: string[]
  kind: 'hero' | 'plate' | 'paper' | 'concept'
}

const STYLE =
  '19th-century copperplate engraving, scientific plate from a German physics journal circa 1900, ' +
  'fine cross-hatching, black ink on aged ivory paper, subtle foxing, no text, no people, centered composition, high detail. ' +
  'Scan of a real printed page: slightly uneven ink, lines that thin out and break, plain unshaded paper around the subject. ' +
  'Absolutely no letters, numerals, captions, labels, signatures, frame or border. '

const GRAIN_REF = 'The attached images are references for grain, contrast and geometry only; do not copy their subject. '
const BOOK_REF = 'The attached image is another plate of the same book; match its line and tone, not its subject. '

const ASSETS: Asset[] = [
  {
    name: 'hero-hohlraum',
    size: '1536x1024',
    quality: 'high',
    kind: 'hero',
    refs: ['c9efc48a4cf0d08bff4ead49135a4bff.jpg', 'c1dc1fa217fb2d948178ca48e840568e.jpg'],
    prompt:
      STYLE +
      GRAIN_REF +
      'Subject: a cavity radiator, the black-body furnace of the Berlin laboratory of 1900, drawn as a technical cross-section. ' +
      'A long horizontal double-walled cylinder cut open along its axis, the walls filled with straight section hatching, ' +
      'a heating wire coil wound between the walls, a hollow chamber in deep black cross-hatching inside, a few thin circular diaphragms. ' +
      'A single small round aperture at the right end lets out one narrow straight beam of light, drawn as fine ruled parallel lines, ' +
      'that runs to the right and reaches a slim brass diaphragm on a stand. ' +
      'Two modest brass supports below; one thermometer and one thermocouple lead above. ' +
      'Side elevation, flat, precise, no perspective, no background, no table, wide empty paper on every side.',
  },
  {
    name: 'plate-spectroscope',
    size: '1024x1024',
    quality: 'medium',
    kind: 'plate',
    refs: ['@hero-hohlraum'],
    prompt:
      STYLE +
      BOOK_REF +
      'Subject: a prism spectroscope seen from directly above, like a plan drawing. A small round brass table in the centre, ' +
      'only a third of the sheet wide and lightly shaded, with one plain flat equilateral glass prism, one corner pointing straight up, ' +
      'so it has a left face, a right face and a flat base below. A slim collimator tube at the left lies exactly horizontal ' +
      'and sends one thin ruled beam straight along its own axis, on the same horizontal line, into the middle of the LEFT face. ' +
      'The beam crosses the glass parallel to the base and leaves from the middle of the RIGHT face, clearly below the top corner, ' +
      'bent downwards, and there it fans out to the lower right into about twelve thin ruled rays, ending on a short curved scale with plain tick marks and no arrowheads. ' +
      'No ray touches any corner of the prism. Nothing else. The whole drawing fills only the middle two thirds of the sheet.',
  },
  {
    name: 'plate-cavity',
    size: '1024x1024',
    quality: 'medium',
    kind: 'plate',
    refs: ['@hero-hohlraum'],
    prompt:
      STYLE +
      BOOK_REF +
      'Subject: geometric section of a hollow sphere with a thick wall. The wall is a ring filled with straight diagonal section hatching. ' +
      'One small conical opening on the right side. Inside, a single ray enters through the opening and reflects many times ' +
      'from the inner wall as straight thin lines, crossing until lost, the interior shaded with fine stipple that darkens towards the wall. ' +
      'Around the sphere a thin graduated circle with plain even tick marks, and fine construction axes through the centre. ' +
      'Strictly flat, symmetrical, ruler and compass, wide empty paper.',
  },
  {
    name: 'plate-apparatus',
    size: '1024x1024',
    quality: 'medium',
    kind: 'plate',
    refs: ['@hero-hohlraum'],
    prompt:
      STYLE +
      BOOK_REF +
      'Subject: three laboratory objects standing in a row, well apart, on a single thin ground line, side elevation: ' +
      'a pear-shaped evacuated glass discharge tube with two simple electrodes held in a plain clamp stand; ' +
      'a tall slender mercury thermometer in a brass holder with tick marks but no numbers; ' +
      'a cylindrical resistance coil, wire closely wound on a wooden core between two brass terminals. Nothing else. Wide empty paper.',
  },
  {
    name: 'paper-texture',
    size: '1024x1024',
    quality: 'low',
    kind: 'paper',
    prompt:
      'Flatbed scan of one blank sheet of old handmade rag paper, about 1900, filling the whole frame edge to edge. ' +
      'Even flat light, visible short fibres and faint laid lines, tiny flecks, warm ivory. No writing, no print, no drawing, ' +
      'no stains, no creases, no edges, no shadows, no vignette. Uniform over the whole area so it can repeat as a tile.',
  },
  {
    name: 'logo-concept',
    size: '1024x1024',
    quality: 'low',
    kind: 'concept',
    prompt:
      'A very simple flat one-colour black emblem on plain ivory paper, like a small publisher’s device stamped in 1900. ' +
      'A thin circle with one narrow gap on its right side. Inside, the physics symbol ħ (italic lower-case h with a bar through its ascender). ' +
      'The bar of the ħ continues as a straight line to the right and leaves the circle through the gap. ' +
      'Nothing else: no other text, no shading, no texture, no second ring.',
  },
]

// ---------------------------------------------------------------- API

type Reply = { status: number; body: string }

/** fetch in this Node version ignores HTTPS_PROXY, so open the tunnel by hand when one is set. */
function post(url: string, headers: Record<string, string>, body: Buffer): Promise<Reply> {
  const u = new URL(url)
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy
  const send = (socket?: tls.TLSSocket) =>
    new Promise<Reply>((resolve, reject) => {
      const req = https.request(
        {
          host: u.hostname,
          port: u.port || 443,
          path: u.pathname + u.search,
          method: 'POST',
          headers: { ...headers, 'Content-Length': String(body.length) },
          ...(socket ? { createConnection: () => socket } : {}),
        },
        (res) => {
          const parts: Buffer[] = []
          res.on('data', (d: Buffer) => parts.push(d))
          res.on('error', reject)
          res.on('end', () => {
            socket?.destroy()
            resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts).toString('utf8') })
          })
        },
      )
      req.setTimeout(420_000, () => req.destroy(new Error('timed out')))
      req.on('error', reject)
      req.end(body)
    })
  if (!proxy) return send()
  return new Promise<Reply>((resolve, reject) => {
    const p = new URL(proxy)
    const login = `${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`
    const req = http.request({
      host: p.hostname,
      port: p.port || 80,
      method: 'CONNECT',
      path: `${u.hostname}:${u.port || 443}`,
      headers: p.username ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(login).toString('base64') } : {},
    })
    req.setTimeout(30_000, () => req.destroy(new Error('proxy timed out')))
    req.on('error', reject)
    req.on('connect', (res, sock) => {
      if (res.statusCode !== 200) return reject(new Error(`proxy answered ${res.statusCode}`))
      sock.setTimeout(0)
      const secure = tls.connect({ socket: sock, servername: u.hostname }, () => send(secure).then(resolve, reject))
      secure.on('error', reject)
    })
    req.end()
  })
}

let calls = 0

async function callModel(model: string, a: Asset, key: string): Promise<Reply> {
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
  const auth = { Authorization: `Bearer ${key}` }
  const files = (a.refs ?? [])
    .map((r) => (r.startsWith('@') ? original(r.slice(1)) : path.join(REFS, r)))
    .filter((f): f is string => !!f && fs.existsSync(f))
  const fields: Record<string, string> = {
    model,
    prompt: a.prompt,
    n: '1',
    size: a.size,
    quality: a.quality,
    output_format: 'png',
  }
  if (files.length === 0) {
    const body = Buffer.from(JSON.stringify({ ...fields, n: 1 }))
    return post(`${base}/images/generations`, { ...auth, 'Content-Type': 'application/json' }, body)
  }
  const b = 'planck' + Math.random().toString(36).slice(2)
  const parts: Buffer[] = []
  for (const [k, v] of Object.entries(fields))
    parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
  files.forEach((f, i) => {
    const ext = f.endsWith('.png') ? 'png' : 'jpeg'
    const head =
      `--${b}\r\nContent-Disposition: form-data; name="image[]"; filename="ref${i}.${ext}"\r\n` +
      `Content-Type: image/${ext}\r\n\r\n`
    parts.push(Buffer.from(head), fs.readFileSync(f), Buffer.from('\r\n'))
  })
  parts.push(Buffer.from(`--${b}--\r\n`))
  const type = { 'Content-Type': `multipart/form-data; boundary=${b}` }
  return post(`${base}/images/edits`, { ...auth, ...type }, Buffer.concat(parts))
}

/** Newest kept original for this asset, if any. */
function original(name: string): string | undefined {
  if (!fs.existsSync(ORIGINALS)) return
  const found = fs.readdirSync(ORIGINALS).filter((x) => x.endsWith(`-planck-${name}.png`))
  const f = found.sort().pop()
  return f && path.join(ORIGINALS, f)
}

async function generate(a: Asset): Promise<string | undefined> {
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key) return void console.log(`  ${a.name}: no OPENAI_API_KEY`)
  if (calls >= MAX_CALLS) return void console.log(`  ${a.name}: limit of ${MAX_CALLS} calls reached`)
  const models = [...new Set([process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1', 'gpt-image-2.6-flare'])]
  for (const model of models) {
    try {
      const t = Date.now()
      const r = await callModel(model, a, key)
      const json = JSON.parse(r.body) as {
        data?: { b64_json?: string }[]
        usage?: unknown
        error?: { message?: string; code?: string }
      }
      const b64 = json.data?.[0]?.b64_json
      if (!b64) {
        // Some error texts contain part of the key, so a 401 message is never printed.
        const said = r.status === 401 ? 'key refused' : (json.error?.message ?? '').slice(0, 220)
        console.log(`  ${a.name}: ${model} answered ${r.status} ${json.error?.code ?? ''} ${said}`)
        if (r.status === 400 || r.status === 403 || r.status === 404) continue
        return
      }
      calls++
      fs.mkdirSync(ORIGINALS, { recursive: true })
      const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString()
      const stamp = local.replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
      const file = path.join(ORIGINALS, `${stamp}-planck-${a.name}.png`)
      fs.writeFileSync(file, Buffer.from(b64, 'base64'))
      const note = { prompt: a.prompt, model, size: a.size, quality: a.quality, refs: a.refs, usage: json.usage }
      fs.writeFileSync(file.replace(/png$/, 'txt'), JSON.stringify(note, null, 2))
      console.log(`  ${a.name}: ${model}, ${Math.round((Date.now() - t) / 1000)}s, ${JSON.stringify(json.usage ?? {})}`)
      return file
    } catch (e) {
      console.log(`  ${a.name}: ${model} failed: ${(e as Error).message || (e as NodeJS.ErrnoException).code}`)
      return
    }
  }
}

// ---------------------------------------------------------------- noise

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seedOf(s: string) {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

/** Smooth noise, about 0..1, with blobs of the given size. */
function smoothNoise(w: number, h: number, cell: number, rand: () => number): Float32Array {
  const gw = Math.ceil(w / cell) + 2
  const gh = Math.ceil(h / cell) + 2
  const g = Float32Array.from({ length: gw * gh }, rand)
  const out = new Float32Array(w * h)
  const s = (t: number) => t * t * (3 - 2 * t)
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cell)
    const ty = s(y / cell - gy)
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x / cell)
      const tx = s(x / cell - gx)
      const i = gy * gw + gx
      const a = g[i]! + (g[i + 1]! - g[i]!) * tx
      const b = g[i + gw]! + (g[i + gw + 1]! - g[i + gw]!) * tx
      out[y * w + x] = a + (b - a) * ty
    }
  }
  return out
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// ---------------------------------------------------------------- printing

/** Where the aperture sits in the hero original, as a share of its width and height. */
const APERTURE = [0.643, 0.501] as const

async function grey(src: string | Buffer, w: number, h: number) {
  const data = await sharp(src)
    .flatten({ background: '#fff' })
    .resize(w, h, { fit: 'cover', kernel: 'lanczos3' })
    .greyscale()
    .raw()
    .toBuffer()
  return Float32Array.from(data, (v) => v / 255)
}

/** Centre the subject on a sheet of w by h, filling `fill` of it. Also says where a point of the source ends up. */
async function centred(src: string | Buffer, w: number, h: number, fill: number) {
  const { data, info } = await sharp(src).flatten({ background: '#fff' }).greyscale().raw().toBuffer({ resolveWithObject: true })
  const [sw, sh] = [info.width, info.height]
  const tone = [...data.subarray(0, sw * 8)].sort((a, b) => a - b)[sw * 4]!
  const cols = new Uint32Array(sw)
  const rows = new Uint32Array(sh)
  data.forEach((v, i) => {
    if (v > tone * 0.78) return
    cols[i % sw]!++
    rows[Math.floor(i / sw)]!++
  })
  const span = (c: Uint32Array) => {
    const on = (n: number) => n >= 2
    return [c.findIndex(on), c.length - 1 - [...c].reverse().findIndex(on)] as const
  }
  const [x0, x1] = span(cols)
  const [y0, y1] = span(rows)
  const cw = Math.round(Math.max((x1 - x0) / fill, (((y1 - y0) / fill) * w) / h))
  const ch = Math.round((cw * h) / w)
  const ox = Math.round((x0 + x1 - cw) / 2)
  const oy = Math.round((y0 + y1 - ch) / 2)
  const sheet = await sharp({ create: { width: cw, height: ch, channels: 3, background: { r: tone, g: tone, b: tone } } })
    .composite([{ input: await sharp(src).flatten({ background: '#fff' }).greyscale().extract({
      left: Math.max(0, ox), top: Math.max(0, oy),
      width: Math.min(sw, ox + cw) - Math.max(0, ox), height: Math.min(sh, oy + ch) - Math.max(0, oy),
    }).png().toBuffer(), left: Math.max(0, -ox), top: Math.max(0, -oy) }])
    .png()
    .toBuffer()
  const at = (u: number, v: number) => [((u * sw - ox) / cw) * w, ((v * sh - oy) / ch) * h] as const
  return { g: await grey(sheet, w, h), at }
}

/** Paper that can be reached from the edge of the sheet without crossing a line: the space around the subject. */
function emptyPaper(g: Float32Array, bg: Buffer, w: number, h: number) {
  const seen = new Uint8Array(w * h)
  const light = (i: number) => 1 - g[i]! / (bg[i]! / 255) < 0.22
  const stack = [0, w - 1, (h - 1) * w, w * h - 1]
  while (stack.length) {
    const i = stack.pop()!
    if (seen[i] || !light(i)) continue
    seen[i] = 1
    const x = i % w
    if (x > 0) stack.push(i - 1)
    if (x < w - 1) stack.push(i + 1)
    if (i >= w) stack.push(i - w)
    if (i < w * (h - 1)) stack.push(i + w)
  }
  return seen
}

/** Turn a picture into ink density 0..1, the way an old press would. `k` is the pixel scale. */
async function print(src: string | Buffer, name: string, w: number, h: number, k: number, kind: 'hero' | 'plate') {
  const { g, at } = await centred(src, w, h, kind === 'hero' ? 0.86 : 0.8)
  const rand = rng(seedOf(name))

  // Make the paper of the source pure white: divide by a soft local maximum. This also removes stains and vignettes.
  const sw = 96
  const sh = Math.round((sw * h) / w)
  const max = new Float32Array(sw * sh)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = Math.min(sh - 1, Math.floor((y * sh) / h)) * sw + Math.min(sw - 1, Math.floor((x * sw) / w))
      max[i] = Math.max(max[i]!, g[y * w + x]!)
    }
  // Solid dark areas hold no paper, so there the overall paper tone is used.
  const tone = [...max].sort((a, b) => a - b)[Math.floor(max.length * 0.7)]!
  const base = Buffer.from(Uint8Array.from(max, (v) => Math.round(255 * Math.max(v, tone * 0.93))))
  const bg = await sharp(base, { raw: { width: sw, height: sh, channels: 1 } })
    .blur(3)
    .resize(w, h, { kernel: 'cubic', fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer()

  const wide = smoothNoise(w, h, 170 * k, rand)
  const fine = smoothNoise(w, h, 47 * k, rand)
  const wear = wide.map((v, i) => 0.62 * v + 0.38 * fine[i]!)
  const rough = smoothNoise(w, h, 2.2 * k, rand)
  const edge = smoothNoise(w, h, 26 * k, rand)
  const D = new Float32Array(w * h)
  const q = Math.PI / Math.SQRT2 / (4.4 * k) // halftone screen at 45 degrees, 4.4 px pitch
  const inset = 0.034 * w
  // Interference rings around the aperture of the furnace, spaced as in Newton's rings, carried only by the dot screen.
  const [ax, ay] = at(APERTURE[0], APERTURE[1])
  const ring = (x: number, y: number, n: number) => {
    const r = Math.hypot(x - ax, y - ay) / (w / 1536) + (n - 0.5) * 2.5
    const a = Math.atan2(y - ay, x - ax)
    const wave = 0.5 + 0.5 * Math.cos((Math.PI * 2 * r * r) / (92 * 92))
    const lobes = 0.3 + 0.7 * Math.pow(Math.abs(Math.sin(2 * a)), 1.3)
    return wave * lobes * step(50, 190, r) * 1.15 * Math.exp(-r / 250) * (1 - step(380, 560, r))
  }
  const empty = emptyPaper(g, bg, w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      let d = Math.pow(clamp((1 - g[i]! / (bg[i]! / 255) - 0.07) / 0.72), 0.92)
      const u = (x - w / 2) / (w / 2)
      const v = (y - h / 2) / (h / 2)
      // Fall away towards the margin, so the picture has no cut edge.
      const far = kind === 'hero' ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u, v) * 0.88
      d *= 1 - step(0.88, 0.99, far + (edge[i]! - 0.5) * 0.1)
      // Stains left on the empty paper are not part of the plate.
      if (empty[i]) d *= step(0.12, 0.3, d)
      // Halftone screen, mixed with noise so that it never looks computed.
      const dot = 0.5 - 0.25 * (Math.cos(2 * q * (x + y)) + Math.cos(2 * q * (x - y)))
      const t = 0.5 + (dot - 0.5) * 0.46 + (rand() - 0.5) * 0.2 + (rough[i]! - 0.5) * 0.24
      let ink = 0.74 * step(t - 0.2, t + 0.16, d) + 0.26 * d
      // The dot grid carries on, faintly, over the empty paper.
      if (empty[i]) {
        let faint = 0.05 * (1 - step(0.4, 0.95, far))
        if (kind === 'hero') faint += 0.85 * ring(x, y, edge[i]!) * (0.45 + 0.75 * fine[i]!)
        const on = step(0, 0.24, faint * 1.15 + (rand() - 0.5) * 0.16 - dot * 0.6)
        ink = Math.max(ink, on * Math.min(0.75, 0.14 + faint))
      }
      // Worn ink: some areas took less, small pinholes took none.
      ink *= 0.92 + 0.08 * step(0.25, 0.65, wear[i]!)
      if (rand() > 0.9988) ink *= 0.25
      if (rand() > 0.99975) ink = Math.max(ink, 0.5 * rand())
      if (kind === 'plate') {
        // The bite of the copper plate: an uneven line, and a trace of ink film inside it.
        const e = Math.min(x, y, w - 1 - x, h - 1 - y) - inset + (edge[i]! - 0.5) * 2.2 * k
        const bite = Math.max(0, 1 - Math.abs(e) / (0.9 * k)) * (0.1 + 0.42 * step(0.3, 0.75, wear[i]!))
        const film = e > 0 ? 0.05 * Math.exp(-e / (9 * k)) + 0.012 : 0
        if (e < 7 * k) ink *= step(1 * k, 7 * k, e) // no drawing beyond the copper
        ink = Math.max(ink, bite * step(0.15, 0.5, rough[i]!), film * (0.5 + rand()))
      }
      D[i] = clamp(ink)
    }
  return D
}

async function encode(file: string, buf: Buffer, w: number, h: number, channels: 3 | 4, budget = BUDGET) {
  let out: Buffer = Buffer.alloc(0)
  for (const quality of [...(budget < BUDGET ? [92] : []), 82, 74, 66, 58, 50, 42, 34]) {
    out = await sharp(buf, { raw: { width: w, height: h, channels } })
      .webp({ quality, alphaQuality: quality, effort: 6 })
      .toBuffer()
    if (out.length <= budget) break
  }
  fs.writeFileSync(file, out)
}

/** Save ink over paper, and the same print as ink on transparency, to lie over the paper texture. */
async function save(name: string, D: Float32Array, w: number, h: number, suffix = '', inkToo = true, budget = BUDGET) {
  const rand = rng(seedOf(name + suffix))
  const rgb = Buffer.alloc(w * h * 3)
  const rgba = Buffer.alloc(w * h * 4)
  for (let i = 0; i < D.length; i++) {
    const n = D[i]! > 0.04 ? (rand() - 0.5) * 5 : 0
    for (let c = 0; c < 3; c++) {
      const v = PAPER[c]! + (INK[c]! - PAPER[c]!) * D[i]! + n
      rgb[i * 3 + c] = Math.max(0, Math.min(255, Math.round(v)))
      rgba[i * 4 + c] = INK[c]!
    }
    rgba[i * 4 + 3] = Math.round(D[i]! * 255)
  }
  await encode(path.join(PLATES, `${name}${suffix}.webp`), rgb, w, h, 3, budget)
  if (inkToo) await encode(path.join(PLATES, `${name}-ink${suffix}.webp`), rgba, w, h, 4, budget)
}

async function printPaper(src: string | Buffer) {
  const N = 1024
  const g = await grey(src, N, N)
  // Keep only the fibre: subtract the slow changes in tone.
  const bytes = Buffer.from(Uint8Array.from(g, (v) => Math.round(v * 255)))
  const soft = await sharp(bytes, { raw: { width: N, height: N, channels: 1 } }).blur(24).greyscale().raw().toBuffer()
  let a: Float32Array = Float32Array.from(g, (v, i) => v - soft[i]! / 255)
  // Cross-blend with a copy shifted by half a sheet, on each axis, so that opposite edges meet.
  for (const axis of [0, 1]) {
    const o = new Float32Array(N * N)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const s = Math.sin((Math.PI * ((axis ? y : x) + 0.5)) / N)
        const wa = step(0.06, 0.34, s)
        const j = axis ? ((y + N / 2) % N) * N + x : y * N + ((x + N / 2) % N)
        o[y * N + x] = (a[y * N + x]! * wa + a[j]! * (1 - wa)) / Math.hypot(wa, 1 - wa)
      }
    a = o
  }
  let mean = 0
  for (const v of a) mean += v / a.length
  let sd = 0
  for (const v of a) sd += (v - mean) ** 2 / a.length
  sd = Math.sqrt(sd)
  const rgb = Buffer.alloc(N * N * 3)
  for (let i = 0; i < a.length; i++) {
    const n = Math.max(-3.2, Math.min(2.2, (a[i]! - mean) / sd)) * 3.5
    rgb[i * 3] = Math.round(PAPER[0] + n)
    rgb[i * 3 + 1] = Math.round(PAPER[1] + n * 1.02)
    rgb[i * 3 + 2] = Math.round(PAPER[2] + n * 1.12)
  }
  await encode(path.join(PLATES, 'paper-texture.webp'), rgb, N, N, 3, 220 * 1024)
}

// ---------------------------------------------------------------- drawn fallbacks

function pen(seed: string, wobble = 0.7) {
  const r = rng(seedOf(seed))
  const j = () => (r() - 0.5) * 2 * wobble
  const f = (n: number) => n.toFixed(1)
  const line = (x1: number, y1: number, x2: number, y2: number, sw = 1.2) => {
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 40))
    let d = `M${f(x1 + j())} ${f(y1 + j())}`
    for (let i = 1; i <= n; i++) d += `L${f(x1 + ((x2 - x1) * i) / n + j())} ${f(y1 + ((y2 - y1) * i) / n + j())}`
    return `<path d="${d}" stroke-width="${(sw * (0.8 + r() * 0.4)).toFixed(2)}"/>`
  }
  const arc = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = Math.PI * 2, sw = 1.2) => {
    const n = Math.max(12, Math.ceil(((a1 - a0) * Math.max(rx, ry)) / 14))
    let d = ''
    for (let i = 0; i <= n; i++) {
      const t = a0 + ((a1 - a0) * i) / n
      d += `${i ? 'L' : 'M'}${f(cx + Math.cos(t) * rx + j() * 0.5)} ${f(cy + Math.sin(t) * ry + j() * 0.5)}`
    }
    return `<path d="${d}" stroke-width="${sw}"/>`
  }
  /** Parallel ruled lines over a box, to be used under a clip path. */
  const hatch = (x: number, y: number, w: number, h: number, gap: number, deg: number, sw = 0.9) => {
    const R = Math.hypot(w, h) / 2
    const a = (deg * Math.PI) / 180
    const [c, n] = [Math.cos(a), Math.sin(a)]
    let s = ''
    for (let o = -R; o <= R; o += gap) {
      const px = x + w / 2 - n * o
      const py = y + h / 2 + c * o
      s += line(px - c * R, py - n * R, px + c * R, py + n * R, sw)
    }
    return s
  }
  const stipple = (n: number, at: () => [number, number]) => {
    let s = ''
    for (let i = 0; i < n; i++) {
      const [x, y] = at()
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${(0.6 + r() * 0.8).toFixed(2)}" fill="#000" stroke="none"/>`
    }
    return s
  }
  const stand = (x: number, y0: number, y1: number, w = 46) =>
    line(x - 5, y0, x - 5, y1, 1.6) +
    line(x + 5, y0, x + 5, y1, 1.6) +
    line(x + 2, y0, x + 2, y1, 0.8) +
    arc(x, y1 + 8, w, 10, Math.PI, Math.PI * 2, 1.8) +
    line(x - w, y1 + 8, x + w, y1 + 8, 2)
  return { r, line, arc, hatch, stipple, stand }
}

const svg = (w: number, h: number, body: string, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
  `<rect width="${w}" height="${h}" fill="#fff"/><defs>${defs}</defs>` +
  `<g fill="none" stroke="#000" stroke-linecap="round">${body}</g></svg>`

const TAU = Math.PI * 2

const FALLBACK: Record<string, () => string> = {
  'hero-hohlraum'() {
    const p = pen('hero')
    const [x, y, w, h, t] = [300, 360, 720, 300, 44] as const
    let b = `<g clip-path="url(#wall)">${p.hatch(x, y, w, h, 8, 45)}</g>`
    b += `<g clip-path="url(#in)">${p.hatch(x, y, w, h, 6, 0, 1.5)}${p.hatch(x, y, w, h, 6, 60, 1.3)}${p.hatch(x, y, w, h, 7, -40, 1.1)}</g>`
    for (const q of [0, t])
      b += `<rect x="${x + q}" y="${y + q}" width="${w - 2 * q}" height="${h - 2 * q}" stroke-width="2"/>`
    for (let i = 0; i < 27; i++)
      for (const cy of [y + t / 2, y + h - t / 2]) {
        const cx = x + 36 + i * 25
        b += `<circle cx="${cx}" cy="${cy}" r="8" fill="#fff" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="2.4" fill="#000"/>`
      }
    for (let i = 1; i < 5; i++) {
      const dx = x + t + i * 126
      b += p.line(dx, y + t, dx, y + 130, 4) + p.line(dx, y + h - 130, dx, y + h - t, 4)
    }
    const mid = y + h / 2
    b += `<rect x="${x + w - t - 2}" y="${mid - 12}" width="${t + 5}" height="24" fill="#fff" stroke="none"/>`
    for (let i = -5; i <= 5; i++) b += p.line(x + t + 80, mid + i * 0.6, 1290, mid + i * 3.1, 0.9)
    b += p.line(1290, 400, 1290, 496, 5) + p.line(1290, 524, 1290, 620, 5) + p.arc(1290, mid, 12, 112, 0, TAU, 1.4)
    b += p.stand(1290, 622, 770) + p.stand(440, y + h, 770, 64) + p.stand(880, y + h, 770, 64)
    b += p.line(560, 200, 560, y + t + 30, 1.6) + p.line(572, 200, 572, y + t + 30, 1.6)
    b += p.arc(566, 200, 6, 6, Math.PI, TAU, 1.6) + p.arc(566, y + t + 38, 10, 12, 0, TAU, 1.6)
    for (let i = 0; i < 24; i++) b += p.line(574, 212 + i * 6, i % 5 ? 580 : 588, 212 + i * 6, 0.9)
    b += `<path d="M760 464C760 300 780 260 850 240S960 220 980 180" stroke-width="1.5"/>`
    b += `<path d="M768 464C768 310 792 272 858 252S972 232 992 186" stroke-width="1.5"/>`
    b += p.line(180, 780, 1400, 780, 1.2)
    const hole = `M${x + t} ${y + t}v${h - 2 * t}h${w - 2 * t}v${-(h - 2 * t)}z`
    const defs =
      `<clipPath id="wall"><path clip-rule="evenodd" d="M${x} ${y}h${w}v${h}h${-w}z${hole}"/></clipPath>` +
      `<clipPath id="in"><path d="${hole}"/></clipPath>`
    return svg(1536, 1024, b, defs)
  },

  'plate-spectroscope'() {
    const p = pen('spec')
    let b = p.arc(470, 520, 170, 170, 0, TAU, 2) + p.arc(470, 520, 160, 160, 0, TAU, 0.8)
    b += `<g clip-path="url(#d)">${p.hatch(300, 350, 340, 340, 9, 30, 0.6)}</g>`
    b += `<path d="M470 430L555 575H385Z" fill="#fff" stroke-width="2.4"/><g clip-path="url(#pr)">${p.hatch(385, 430, 170, 145, 6, 60, 0.8)}</g>`
    for (const s of [-1, 1]) b += p.line(110, 545 + s * 26, 320, 524 + s * 26, 2)
    b += p.line(110, 519, 110, 571, 2.4) + p.line(320, 498, 320, 550, 2.4) + p.line(110, 545, 428, 505, 1.4)
    for (let i = 0; i < 12; i++) {
      const a = -0.1 + i * 0.045
      b += p.line(512, 505 + i, 500 + 345 * Math.cos(a), 510 + 345 * Math.sin(a), 1)
    }
    b += p.arc(500, 510, 345, 345, -0.16, 0.5, 2) + p.arc(500, 510, 372, 372, -0.16, 0.5, 1.2)
    for (let i = 0; i <= 44; i++) {
      const a = -0.15 + i * 0.0147
      const q = 346 + (i % 5 ? 12 : 24)
      b += p.line(500 + 346 * Math.cos(a), 510 + 346 * Math.sin(a), 500 + q * Math.cos(a), 510 + q * Math.sin(a), 0.9)
    }
    const defs =
      '<clipPath id="d"><circle cx="470" cy="520" r="160"/></clipPath>' +
      '<clipPath id="pr"><path d="M470 430L555 575H520L470 490Z"/></clipPath>'
    return svg(1024, 1024, b, defs)
  },

  'plate-cavity'() {
    const p = pen('cav')
    const [c, R, r] = [512, 300, 244] as const
    let b = `<g clip-path="url(#w)">${p.hatch(c - R, c - R, 2 * R, 2 * R, 8, 45)}</g>`
    b += p.arc(c, c, R, R, 0.075, TAU - 0.075, 2.2) + p.arc(c, c, r, r, 0.04, TAU - 0.04, 2.2)
    b += `<path d="M${c + r - 4} ${c - 9}L${c + R + 4} ${c - 22}V${c + 22}L${c + r - 4} ${c + 9}Z" fill="#fff" stroke="none"/>`
    for (const s of [-1, 1]) b += p.line(c + r, c + s * 9, c + R, c + s * 22, 2)
    // One ray, reflected by the true law of reflection.
    let px = c + r
    let py: number = c
    let a = Math.PI - 0.31
    b += p.line(c + R + 120, c - (R + 120 - r) * Math.tan(0.31), px, py, 1.2)
    for (let i = 0; i < 26; i++) {
      const L = -2 * ((px - c) * Math.cos(a) + (py - c) * Math.sin(a))
      const qx = px + Math.cos(a) * L
      const qy = py + Math.sin(a) * L
      b += p.line(px, py, qx, qy, Math.max(0.4, 1.4 - i * 0.04))
      a = 2 * Math.atan2(qy - c, qx - c) - a + Math.PI
      px = qx
      py = qy
    }
    b += p.stipple(5200, () => {
      const q = r * Math.pow(p.r(), 0.22)
      const t = p.r() * TAU
      return [c + q * Math.cos(t), c + q * Math.sin(t)]
    })
    b += p.arc(c, c, 372, 372, 0, TAU, 1.2) + p.line(c - 420, c, c + 420, c, 0.7) + p.line(c, c - 420, c, c + 420, 0.7)
    for (let i = 0; i < 180; i++) {
      const t = (i * Math.PI) / 90
      const q = 372 + (i % 10 ? 8 : 20)
      b += p.line(c + 372 * Math.cos(t), c + 372 * Math.sin(t), c + q * Math.cos(t), c + q * Math.sin(t), 0.9)
    }
    const ring = (n: number) => `M${c - n} ${c}a${n} ${n} 0 1 0 ${2 * n} 0a${n} ${n} 0 1 0 ${-2 * n} 0z`
    return svg(1024, 1024, b, `<clipPath id="w"><path clip-rule="evenodd" d="${ring(R)}${ring(r)}"/></clipPath>`)
  },

  'plate-apparatus'() {
    const p = pen('app')
    let b = p.line(110, 790, 914, 790, 1.6)
    b += `<path d="M230 300C150 320 140 450 225 500V560H255V500C340 450 330 320 250 300V260H230Z" stroke-width="2"/>`
    b += `<g clip-path="url(#tube)">${p.hatch(250, 290, 90, 230, 5, 78, 0.6)}</g>`
    b += p.line(240, 230, 240, 350, 2) + p.line(215, 350, 265, 350, 3)
    b += p.line(240, 420, 240, 600, 2) + p.arc(240, 420, 26, 10, Math.PI, TAU, 2.4)
    b += p.stand(350, 260, 776, 60) + p.line(250, 545, 350, 545, 5)
    b += p.line(555, 220, 555, 700, 1.8) + p.line(573, 220, 573, 700, 1.8) + p.arc(564, 220, 9, 9, Math.PI, TAU, 1.8)
    b += `<circle cx="564" cy="712" r="17" fill="#000"/>` + p.line(564, 400, 564, 700, 5)
    for (let i = 0; i < 46; i++) b += p.line(576, 250 + i * 9, i % 5 ? 586 : 598, 250 + i * 9, 0.9)
    b += p.line(540, 730, 540, 776, 2) + p.line(588, 730, 588, 776, 2) + p.line(520, 780, 608, 780, 6)
    for (let i = 0; i < 42; i++) b += p.arc(770, 500 + i * 6, 84, 15, 0, Math.PI, 1.5)
    b += p.arc(770, 490, 92, 18, 0, TAU, 2) + p.arc(770, 760, 100, 20, 0, TAU, 2)
    b += p.line(686, 490, 686, 760, 1.6) + p.line(854, 490, 854, 760, 1.6)
    b += `<g clip-path="url(#coil)">${p.hatch(800, 490, 60, 270, 4, 88, 0.7)}</g>`
    for (const x of [725, 815]) b += p.line(x, 420, x, 485, 6) + `<circle cx="${x}" cy="412" r="13" stroke-width="2" fill="#fff"/>`
    const defs =
      '<clipPath id="tube"><path d="M250 300C330 320 340 450 255 500Z"/></clipPath>' +
      '<clipPath id="coil"><rect x="810" y="495" width="44" height="262"/></clipPath>'
    return svg(1024, 1024, b, defs)
  },

  'paper-texture'() {
    const r = rng(1900)
    let b = '<rect width="1024" height="1024" fill="#ccc" stroke="none"/>'
    for (let y = 0; y < 1024; y += 7) b += `<path d="M0 ${y + r()}H1024" stroke="#777" stroke-width=".6" opacity=".25"/>`
    for (let i = 0; i < 5200; i++) {
      const [x, y, a, l] = [r() * 1024, r() * 1024, r() * TAU, 4 + r() * 22]
      const n = (v: number) => v.toFixed(1)
      const mid = `${n(Math.cos(a) * l + r() * 6)} ${n(Math.sin(a) * l)}`
      const end = `${n(Math.cos(a + 0.4) * l * 1.6)} ${n(Math.sin(a + 0.4) * l * 1.6)}`
      b += `<path d="M${n(x)} ${n(y)}q${mid} ${end}" stroke="${r() > 0.5 ? '#555' : '#fff'}" stroke-width=".7" opacity="${(0.1 + r() * 0.4).toFixed(2)}"/>`
    }
    return svg(1024, 1024, b)
  },
}

// ---------------------------------------------------------------- marks

const MARK = path.join(PLATES, 'logo-mark.svg')
const MARK_SMALL = path.join(PLATES, 'logo-mark-small.svg')

const inner = (f: string) =>
  fs
    .readFileSync(f, 'utf8')
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>.*?<\/title>/, '')

function tile(size: number, mark: string, scale: number, bg: string | null, fg: string) {
  const m = size * scale
  const o = (size - m) / 2
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      (bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : '') +
      `<g color="${fg}" fill="${fg}" transform="translate(${o} ${o}) scale(${m / 64})">${mark.replaceAll('currentColor', fg)}</g></svg>`,
  )
}

function ico(pngs: { size: number; data: Buffer }[]) {
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pngs.length, 4)
  let off = head.length
  pngs.forEach(({ size, data }, i) => {
    const p = 6 + i * 16
    head[p] = size
    head[p + 1] = size
    head.writeUInt16LE(1, p + 4)
    head.writeUInt16LE(32, p + 6)
    head.writeUInt32LE(data.length, p + 8)
    head.writeUInt32LE(off, p + 12)
    off += data.length
  })
  return Buffer.concat([head, ...pngs.map((x) => x.data)])
}

async function marks() {
  const big = inner(MARK)
  const small = inner(MARK_SMALL)
  // Drawn large and scaled down, so that thin strokes keep an even weight.
  const at = (n: number, m: string, s: number, bg: string | null) =>
    sharp(tile(n * 8, m, s, bg, INK_HEX)).resize(n, n, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer()
  const write = async (n: string, b: Promise<Buffer>) => fs.writeFileSync(path.join(PUBLIC, n), await b)
  const sizes = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await at(size, small, 1, null) })))
  fs.writeFileSync(path.join(PUBLIC, 'favicon.ico'), ico(sizes))
  await write('icon-192.png', at(192, big, 0.94, null))
  await write('icon-512.png', at(512, big, 0.94, null))
  await write('apple-touch-icon.png', at(180, big, 0.74, PAPER_HEX))
  // Maskable icons may be cut to a circle 80% wide, so the mark stays well inside it.
  await write('icon-maskable-192.png', at(192, big, 0.6, PAPER_HEX))
  await write('icon-maskable-512.png', at(512, big, 0.6, PAPER_HEX))
  const css = `g{color:${INK_HEX}}@media(prefers-color-scheme:dark){g{color:${PAPER_HEX}}}`
  fs.writeFileSync(
    path.join(PUBLIC, 'icon.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>${css}</style><g>${small.trim()}</g></svg>\n`,
  )
  console.log('  marks: done')
}

// ---------------------------------------------------------------- og

async function og() {
  const out = path.join(PUBLIC, 'og.png')
  const data = (n: string) => `data:image/webp;base64,${fs.readFileSync(path.join(PLATES, n)).toString('base64')}`
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planck-og-'))
  try {
    const html = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=block">
<style>
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;overflow:hidden;position:relative;background:url(${data('paper-texture.webp')}) 0 0/700px;color:${INK_HEX};font-family:'Instrument Serif',Georgia,serif}
img{position:absolute;width:1120px;left:104px;top:-296px}
h1{position:absolute;left:62px;bottom:90px;font-size:208px;line-height:.8;font-weight:400;letter-spacing:-.035em}
p{position:absolute;left:72px;bottom:44px;font-size:33px;line-height:1;font-style:italic}
</style><img src="${data('hero-hohlraum-ink@2x.webp')}"><h1>Planck.fun</h1><p>Energy comes in quanta. So do beginnings.</p>`
    const page = path.join(tmp, 'og.html')
    fs.writeFileSync(page, html)
    const raw = path.join(tmp, 'og.png')
    if (fs.existsSync(RENDER_PY)) {
      const cmd = [RENDER_PY, page, '--width', '1200', '--height', '630', '--scale', '2', '--wait', '9000', '--out', raw]
      spawnSync('python', cmd, { stdio: 'ignore', timeout: 90_000 })
    }
    const png = { palette: true, colours: 32, dither: 0.4, compressionLevel: 9, effort: 10 }
    if (fs.existsSync(raw)) {
      await sharp(raw).resize(1200, 630).png(png).toFile(out)
    } else {
      console.log('  og: no browser, composing with sharp')
      const text = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><g fill="${INK_HEX}" font-family="Instrument Serif, Georgia, serif">` +
          '<text x="62" y="540" font-size="196" letter-spacing="-7">Planck.fun</text>' +
          '<text x="74" y="588" font-size="33" font-style="italic">Energy comes in quanta. So do beginnings.</text></g></svg>',
      )
      const art = await sharp(path.join(PLATES, 'hero-hohlraum-ink.webp'))
        .resize({ width: 1096 })
        .extract({ left: 0, top: 278, width: 1096, height: 400 })
        .png()
        .toBuffer()
      await sharp(path.join(PLATES, 'paper-texture.webp'))
        .resize(1200, 1200)
        .extract({ left: 0, top: 0, width: 1200, height: 630 })
        .composite([{ input: art, left: 104, top: 0 }, { input: text }])
        .png(png)
        .toFile(out)
    }
    console.log('  og: done')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- run

async function plate(a: Asset) {
  let src: string | Buffer | undefined = flag('--force') ? undefined : original(a.name)
  if (!src && !flag('--process-only')) src = await generate(a)
  if (a.kind === 'concept') return
  src ??= original(a.name)
  if (!src) {
    if (fs.existsSync(path.join(PLATES, `${a.name}.webp`)) && !flag('--force'))
      return void console.log(`  ${a.name}: kept the existing file`)
    console.log(`  ${a.name}: drawing the fallback`)
    src = Buffer.from(FALLBACK[a.name]!())
  }
  if (a.kind === 'paper') await printPaper(src)
  else if (a.kind === 'hero') {
    await save(a.name, await print(src, a.name, 1536, 1024, 1, 'hero'), 1536, 1024)
    await save(a.name, await print(src, a.name, 3072, 2048, 2, 'hero'), 3072, 2048, '@2x', true, 900 * 1024)
  } else {
    await save(a.name, await print(src, a.name, 1200, 1200, 1.17, 'plate'), 1200, 1200)
    await save(a.name, await print(src, a.name, 480, 480, 0.75, 'plate'), 480, 480, '-thumb', false, 60 * 1024)
  }
  console.log(`  ${a.name}: printed`)
}

async function main() {
  fs.mkdirSync(PLATES, { recursive: true })
  const jobs: [string, () => Promise<void>][] = [
    ...ASSETS.map((a): [string, () => Promise<void>] => [a.name, () => plate(a)]),
    ['marks', marks],
    ['og', og],
  ]
  const todo = only ? jobs.filter(([n]) => n === only) : jobs
  if (todo.length === 0) console.log(`Unknown asset "${only}". Use one of: ${jobs.map(([n]) => n).join(', ')}`)
  for (const [n, run] of todo) {
    try {
      await run()
    } catch (e) {
      console.log(`  ${n}: ${(e as Error).message}`)
    }
  }
  console.log(`Image API calls: ${calls}`)
}

void main()
