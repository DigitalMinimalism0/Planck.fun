/**
 * Planck.fun images.   pnpm assets:gen [--only <name>] [--force] [--process-only]
 *
 * 1. Ask the OpenAI Images API for a picture. Originals stay in ~/Pictures/gpt-image.
 * 2. Make it ink on paper: pure white ground, cropped, small WebP files in apps/web/public/art.
 *
 * --only          one asset: any name below or "marks" (favicon and app icons). The link picture og.jpg comes from brand/banner.
 * --force         call the API even if an original exists
 * --process-only  never call the API
 *
 * OPENAI_API_KEY is read from the global environment and never written anywhere.
 */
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
const ART = path.join(PUBLIC, 'art')
const REFS = path.join(ROOT, 'design-references')
const ORIGINALS = process.env.GPT_IMAGE_OUT || path.join(os.homedir(), 'Pictures', 'gpt-image')
const MAX_CALLS = 10
const BLUE = '#0F3FE0'

const args = process.argv.slice(2)
const flag = (f: string) => args.includes(f)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined

type Asset = { name: string; prompt: string; size: '1536x1024' | '1024x1024'; refs?: string[] }

const STYLE = 'Scan of a 1930s black-and-white photographic plate from a physics laboratory, printed in pure black ink on plain white paper: heavy silver grain, soft airbrushed edges dissolving into scattered specks, slightly uneven exposure, dust. No colour, no lettering, no numbers, no border, no logo. Use the attached pictures only for grain, tone and print quality; do not copy their composition. '

const ASSETS: Asset[] = [
  {
    name: 'hero',
    size: '1536x1024',
    refs: ['c9efc48a4cf0d08bff4ead49135a4bff.jpg', 'e262d117a2714338aedec9094d2110d9.jpg'],
    prompt: STYLE + 'Subject: the electron cloud of a hydrogen atom as it would look if it could be photographed, very large, filling the frame and cropped by the right edge. Two dense dark lobes above and below a bright pinpoint nucleus, wrapped by a thinner ring-shaped cloud around the waist, matter made entirely of fine grain, darker rims and translucent inside like X-ray film. Three hair-thin white ellipses, drawn exactly, pass around it like orbits. The left third of the frame is empty white paper with only sparse specks.',
  },
  {
    name: 'vault',
    size: '1536x1024',
    refs: ['c9efc48a4cf0d08bff4ead49135a4bff.jpg', 'c1dc1fa217fb2d948178ca48e840568e.jpg'],
    prompt: STYLE + 'Subject: a Hohlraum, a thick hollow sphere cut open to show its inside, with a single very small hole in the wall. One thin ray of light enters the hole and is trapped, bouncing between the inner walls in many fine white straight lines until it fills the cavity with a soft glow. The wall is dense black grain. Seen straight from the side, centred, lots of white space around.',
  },
  {
    name: 'collapse',
    size: '1536x1024',
    refs: ['e262d117a2714338aedec9094d2110d9.jpg', 'c1dc1fa217fb2d948178ca48e840568e.jpg'],
    prompt: STYLE + 'Subject: the moment a quantum wave collapses to a point: wide concentric interference rings, broken and arc-shaped, dense on the left, dissolving into loose specks to the right, and one single perfectly sharp black dot in the empty white area at the right. Nothing else.',
  },
  {
    name: 'steps',
    size: '1536x1024',
    refs: ['c9efc48a4cf0d08bff4ead49135a4bff.jpg', 'e262d117a2714338aedec9094d2110d9.jpg'],
    prompt: STYLE + 'A contact sheet of exactly three separate objects in one row, equal size, wide white gaps between them, none touching. Left: a blank thick coin seen at three quarters, forming out of a cloud of grains, its left half still loose particles. Middle: a hollow sphere with one small round hole, seen from slightly above, a short stream of grains falling into the hole. Right: an old metal key standing upright whose bow is a set of concentric diffraction arcs and whose teeth are a row of thin spectral lines.',
  },
  {
    name: 'icons',
    size: '1024x1024',
    refs: ['8e5daffd0d912c9cc0fc05a636adc791.jpg', '4894edb4a58c1c58c06087dd99892e80.jpg'],
    prompt: 'A 3 by 3 sheet of nine small pictograms, all the same visual size, each centred in its own invisible cell with generous white space, no lines between the cells. Stipple drawing: every pictogram is built only from solid pure black round dots of three sizes on pure white, like a halftone screen, bold and readable when small, all in the same hand. Row one: a coin shown face on with a shaded half; a hollow sphere with a small hole; a key standing upright. Row two: a magnifying lens over parallel lines; a prism splitting a ray; a wave packet. Row three: a wallet; an atom with two orbits; an hourglass. No text, no numbers, no grey, no background texture.',
  },
  {
    name: 'blue',
    size: '1536x1024',
    refs: ['4894edb4a58c1c58c06087dd99892e80.jpg', '1fcffca3bc899ea9fe4d352faa2a82ea.jpg'],
    prompt: 'Poster paper printed in one spot colour: a soft cloudy field of cobalt blue and pale sky blue fading into white, like misty airbrush, with a clean dot-matrix halftone screen over it. In the dots, large and slightly off centre to the right, the shape of an electron cloud with two lobes and a ring, made visible only by the size of the white dots. Creased matte paper, visible print grain, calm and luminous. Left half quiet and almost plain. No lettering, no logo.',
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
    quality: 'high',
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
  const models = [...new Set([process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-sunburst', 'gpt-image-2.6-flare'])]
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
      const note = { prompt: a.prompt, model, size: a.size, refs: a.refs, usage: json.usage }
      fs.writeFileSync(file.replace(/png$/, 'txt'), JSON.stringify(note, null, 2))
      console.log(`  ${a.name}: ${model}, ${Math.round((Date.now() - t) / 1000)}s, ${JSON.stringify(json.usage ?? {})}`)
      return file
    } catch (e) {
      console.log(`  ${a.name}: ${model} failed: ${(e as Error).message || (e as NodeJS.ErrnoException).code}`)
      return
    }
  }
}

// ---------------------------------------------------------------- ink on paper

/** Black on pure white, so that the picture can be multiplied onto the paper. */
const ink = (src: string) => sharp(src).flatten({ background: '#fff' }).greyscale().linear(255 / 234, -13)
const webp = async (s: sharp.Sharp, name: string, quality: number) => {
  const f = path.join(ART, `${name}.webp`)
  await s.webp({ quality, effort: 6 }).toFile(f)
  console.log(`  ${name}.webp ${Math.round(fs.statSync(f).size / 1024)} KB`)
}
const cut = async (src: string, left: number, top: number, width: number, height: number) =>
  sharp(await ink(src).extract({ left, top, width, height }).png().toBuffer())

const ICONS = ['coin', 'vault', 'key', 'verify', 'prism', 'wave', 'wallet', 'atom', 'time']

const PRINT: Record<string, (src: string) => Promise<void>> = {
  async hero(src) {
    await webp(ink(src), 'hero', 52)
    await webp((await cut(src, 420, 0, 1116, 1024)).resize(640, 588), 'hero-s', 40)
  },
  vault: async (src) => webp((await cut(src, 256, 0, 1024, 1024)).resize(900), 'vault', 52),
  async collapse(src) {
    // the single dot of the picture is drawn by the page instead
    const dot = { input: { create: { width: 60, height: 60, channels: 3 as const, background: '#fff' } }, left: 1297, top: 482 }
    const clean = await sharp(await ink(src).png().toBuffer()).composite([dot]).png().toBuffer()
    await webp(sharp(clean), 'wave', 44)
    await webp(sharp(await sharp(clean).extract({ left: 0, top: 100, width: 1100, height: 825 }).png().toBuffer()).resize(640, 480), 'wave-s', 34)
  },
  blue: async (src) => webp(sharp(src), 'blue', 58),
  async steps(src) {
    for (const [i, x] of [0, 515, 1015].entries())
      await webp((await cut(src, x, 60, 505, 860)).resize(560, 560, { fit: 'contain', background: '#fff' }), `step-${i + 1}`, 50)
  },
  async icons(src) {
    const flat = await sharp(src).flatten({ background: '#fff' }).greyscale().negate().png().toBuffer()
    for (const [i, name] of ICONS.entries()) {
      const cell = { left: Math.round(((i % 3) * 1024) / 3) + 2, top: Math.round((Math.floor(i / 3) * 1024) / 3) + 8, width: 336, height: 330 }
      const one = await sharp(flat).extract(cell).png().toBuffer()
      const alpha = await sharp(await sharp(one).trim({ background: '#000', threshold: 60 }).png().toBuffer())
        .resize(256, 256, { fit: 'contain', background: '#000' }).extend({ top: 4, bottom: 4, left: 4, right: 4, background: '#000' }).greyscale().raw().toBuffer()
      const ground = sharp({ create: { width: 264, height: 264, channels: 3, background: '#0B0D12' } })
      await ground.joinChannel(alpha, { raw: { width: 264, height: 264, channels: 1 } }).webp({ quality: 60, alphaQuality: 70, effort: 6 }).toFile(path.join(ART, `i-${name}.webp`))
    }
    console.log('  nine icons')
  },
}

// ---------------------------------------------------------------- favicon, app icons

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
  const mark = fs.readFileSync(path.join(PUBLIC, 'icon.svg'), 'utf8').replace(/<style>.*?<\/style>/, '').replace('<svg ', '<svg color="#fff" ')
  const tile = (size: number, pad: number) =>
    sharp({ create: { width: size, height: size, channels: 4, background: BLUE } })
      .composite([{ input: Buffer.from(mark.replace('<svg ', `<svg width="${Math.round(size * (1 - 2 * pad))}" height="${Math.round(size * (1 - 2 * pad))}" `)) }])
      .png().toBuffer()
  for (const [n, s, p] of [['icon-512', 512, 0.125], ['icon-192', 192, 0.125], ['apple-touch-icon', 180, 0.125], ['icon-maskable-512', 512, 0.2], ['icon-maskable-192', 192, 0.2]] as const)
    fs.writeFileSync(path.join(PUBLIC, `${n}.png`), await tile(s, p))
  fs.writeFileSync(path.join(PUBLIC, 'favicon.ico'), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await tile(size, 0.06) })))))
  console.log('  icons: done')
}

// ---------------------------------------------------------------- run

async function make(a: Asset) {
  let src = flag('--force') ? undefined : original(a.name)
  if (!src && !flag('--process-only')) src = await generate(a)
  src ??= original(a.name)
  if (!src) return void console.log(`  ${a.name}: no original, kept the existing files`)
  await PRINT[a.name]!(src)
}

async function main() {
  fs.mkdirSync(ART, { recursive: true })
  const jobs: [string, () => Promise<void>][] = [...ASSETS.map((a): [string, () => Promise<void>] => [a.name, () => make(a)]), ['marks', marks]]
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
