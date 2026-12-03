/**
 * The large ink pictures, alive. WebGL 2, no library. The picture itself is the texture, so nothing is drawn that was
 * not printed: rings travel outward, the pointer scatters the grain, a click gathers every grain at one point and the
 * picture then spreads out again from there.
 */
const FS = `#version 300 es
precision highp float;
uniform vec2 res, src, hit; uniform float dpr, t, amt, gone, back, fade, cloud; uniform vec4 rect; uniform vec3 ptr; uniform vec4 rip[4]; uniform sampler2D tex;
out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, res.y * dpr - gl_FragCoord.y), p = px / dpr, q = p;
  float a = h1(px), b = h1(px + 71.3), c = h1(px + 193.7), u = rect.w / 1024.;
  vec2 d = p - src; float r = length(d); vec2 n = d / max(r, 1.);
  if (cloud < .5) q -= n * amt * 11. * u * sin(r * .0235 / u - t * 1.15) * smoothstep(0., 160. * u, r);
  else { float w = amt * .035 * sin(t * .55 - r * .006 / u); q = src + mat2(cos(w), -sin(w), sin(w), cos(w)) * (p - src) * (1. + amt * .012 * sin(t * .9 - r * .012 / u)); }
  q += (vec2(h1(px + floor(t * 7.)), h1(px + 9. + floor(t * 7.))) - .5) * .7 * amt;
  vec2 e = p - ptr.xy; float s = ptr.z * exp(-dot(e, e) / 14000.);
  q += (vec2(a, b) - .5) * 150. * s - e * .38 * s;
  float extra = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 k = rip[i]; if (k.w <= 0.) continue;
    vec2 m = p - k.xy; float l = length(m), f = k.z * 470., w = 46. + k.z * 42., x = (l - f) / w, g = k.w * exp(-x * x) * exp(-k.z * 1.15);
    q -= m / max(l, 1.) * g * 34. * cos(x * 3.2);
    extra += g * (.5 + .5 * cos(x * 5.2)) * .95;
  }
  vec2 v = (q - rect.xy) / rect.zw;
  float ink = 1. - texture(tex, v).r;
  ink *= mix(1., smoothstep(0., .22, (p.x - rect.x) / rect.z), fade);
  float see = step(gone, c + .001);
  if (back > 0.) see = max(see, step(c * 170., back - length(p - hit)));
  ink = max(ink * see, step(a, extra) * .82 * step(.001, extra));
  o = vec4(vec3(1. - clamp(ink, 0., 1.)), 1.);
}`;
const PV = `#version 300 es
in vec4 at; uniform vec2 res, hit; uniform float dpr, in_, dot; uniform vec4 rect;
out float k_;
void main() {
  vec2 h = rect.xy + at.xy * rect.zw; float D = length(res);
  float k = clamp(in_ * 1.55 - length(h - hit) / D * .42 - at.w * .13, 0., 1.); k = k * k * (3. - 2. * k) * k;
  vec2 m = hit - h; vec2 q = h + m * k + vec2(-m.y, m.x) * sin(k * 3.1416) * (at.z - .5) * .5;
  if (dot > 0.) q = hit;
  gl_Position = vec4(q.x / res.x * 2. - 1., 1. - q.y / res.y * 2., 0, 1); gl_PointSize = dpr * (dot > 0. ? dot : mix(1.2, 2.3, at.z)); k_ = dot;
}`;
const PF = `#version 300 es
precision highp float; in float k_; out vec4 o;
void main() { vec2 c = gl_PointCoord - .5; if (k_ > 0. && dot(c, c) > .25) discard; o = vec4(.043, .051, .07, 1.); }`;
const VS = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 0, 1); }`;

export interface WaveHooks { onFound?: (x: number, y: number) => void; onRest?: () => void; onReady?: () => void }
export interface Wave { move(x: number, y: number): void; leave(): void; measure(x: number, y: number): boolean; destroy(): void }
const IN = 0.62, HOLD = 0.42;

export function mountWave(canvas: HTMLCanvasElement, img: HTMLImageElement, art: 'wave' | 'cloud', hooks: WaveHooks): Wave | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const build = (v: string, f: string) => {
    const p = gl.createProgram()!;
    for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const x = gl.createShader(k)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    gl.bindAttribLocation(p, 0, 'at'); gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  const A = build(VS, FS), B = build(PV, PF); if (!A || !B) return null;
  const loc = (p: WebGLProgram) => { const m = new Map<string, WebGLUniformLocation | null>(); return (n: string) => { if (!m.has(n)) m.set(n, gl.getUniformLocation(p, n)); return m.get(n)!; }; };
  const a = loc(A), b = loc(B);

  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);

  // the grains stand where the picture is dark; made on the first click only
  let N = 0; const vao = gl.createVertexArray();
  const grains = () => {
    if (N) return;
    const sw = 220, sh = Math.round((sw * img.naturalHeight) / img.naturalWidth), c = document.createElement('canvas'); c.width = sw; c.height = sh;
    const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, sw, sh); const d = x.getImageData(0, 0, sw, sh).data, want = innerWidth < 700 ? 14_000 : 34_000, p: number[] = [];
    for (let i = 0; i < want * 12 && p.length < want * 4; i++) { const u = Math.random(), v = Math.random(); if (d[(Math.floor(v * sh) * sw + Math.floor(u * sw)) * 4]! / 255 < Math.random() * 0.97) p.push(u, v, Math.random(), Math.random()); }
    N = p.length / 4; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  };

  let W = 0, H = 0, dpr = 1, cap = Math.min(1.5, devicePixelRatio || 1), rect = [0, 0, 1, 1], src = [0, 0], raf = 0, last = 0, t = 0, amt = 0, seen = true, dead = false, slow = 0, calm = false, first = true;
  const ptr = { x: -999, y: -999, tx: 0, ty: 0, s: 0, on: false }, rip: number[][] = [], hit = { x: 0, y: 0, at: -1, told: false };
  const size = () => {
    const r = canvas.getBoundingClientRect(), i = img.getBoundingClientRect(); if (!r.width || !i.width) return;
    W = r.width; H = r.height; dpr = cap; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const k = Math.max(i.width / img.naturalWidth, i.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k, left = getComputedStyle(img).objectPosition.startsWith('0');
    rect = [i.left - r.left + (left ? 0 : (i.width - w) / 2), i.top - r.top + (i.height - h) / 2, w, h];
    src = art === 'wave' ? [rect[0]! - w * 0.005, rect[1]! + h * 0.49] : [rect[0]! + w * (img.naturalWidth > 700 ? 0.7 : 0.588), rect[1]! + h * 0.488];
    kick();
  };
  const draw = () => {
    const now = t; let gone = 0, back = 0, dot = 0, k = 0;
    if (hit.at >= 0) {
      const s = now - hit.at;
      if (s < IN + HOLD) { gone = Math.min(1.01, s / 0.11); k = Math.min(1, s / IN); dot = s > IN * 0.7 ? Math.min(11, (s - IN * 0.7) * 60) : 0; }
      else { const o = s - IN - HOLD; gone = 1.01; back = o * 820 + o * o * 300; dot = Math.max(0, 11 - o * 16); if (!hit.told) { hit.told = true; rip.push([hit.x, hit.y, now, 1.25]); hooks.onFound?.(hit.x, hit.y); } if (back > Math.hypot(W, H) + 180) { hit.at = -1; gone = 0; hooks.onRest?.(); } }
    }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(A); gl.bindVertexArray(null);
    gl.uniform2f(a('res'), W, H); gl.uniform2f(a('src'), src[0]!, src[1]!); gl.uniform2f(a('hit'), hit.x, hit.y); gl.uniform1f(a('dpr'), dpr); gl.uniform1f(a('t'), now); gl.uniform1f(a('amt'), amt);
    gl.uniform1f(a('gone'), gone); gl.uniform1f(a('back'), back); gl.uniform1f(a('fade'), art === 'cloud' && innerWidth > 700 ? 1 : 0); gl.uniform1f(a('cloud'), art === 'cloud' ? 1 : 0); gl.uniform4fv(a('rect'), rect); gl.uniform3f(a('ptr'), ptr.x, ptr.y, ptr.s);
    while (rip.length && now - rip[0]![2]! > 4) rip.shift();
    while (rip.length > 4) rip.shift();
    const f = new Float32Array(16); rip.forEach((r, i) => f.set([r[0]!, r[1]!, now - r[2]!, r[3]!], i * 4)); gl.uniform4fv(a('rip'), f);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (hit.at >= 0 && N) {
      gl.useProgram(B); gl.bindVertexArray(vao); gl.uniform2f(b('res'), W, H); gl.uniform2f(b('hit'), hit.x, hit.y); gl.uniform1f(b('dpr'), dpr); gl.uniform1f(b('in_'), k); gl.uniform4fv(b('rect'), rect);
      if (k < 1 && !back) { gl.uniform1f(b('dot'), 0); gl.drawArrays(gl.POINTS, 0, N); }
      if (dot > 0) { gl.uniform1f(b('dot'), dot); gl.drawArrays(gl.POINTS, 0, 1); }
      gl.bindVertexArray(null);
    }
  };
  const lively = () => hit.at >= 0 || rip.length > 0 || ptr.on || ptr.s > 0.01;
  const loop = (ms: number) => {
    raf = 0; if (dead || !seen || document.hidden) { last = 0; return; }
    const busy = lively(), gap = ms - last;
    if (last && !busy && gap < 38) { kick(); return; } // an idle plate runs at about 24 pictures a second
    const dt = last ? Math.min(0.06, gap / 1000) : 0.016; last = ms; t += dt;
    amt += ((calm ? 0 : 1) - amt) * Math.min(1, dt * 1.2);
    ptr.x += (ptr.tx - ptr.x) * Math.min(1, dt * 12); ptr.y += (ptr.ty - ptr.y) * Math.min(1, dt * 12); ptr.s += ((ptr.on && hit.at < 0 ? 1 : 0) - ptr.s) * Math.min(1, dt * 5);
    // a weak machine gets fewer pixels, then a still picture that only answers to a touch
    if (busy ? gap > 48 : gap > 90) { if (++slow > 14) { slow = 0; if (cap > 0.8) { cap = cap > 1 ? 1 : 0.7; size(); } else calm = true; } } else if (slow) slow -= 0.5;
    draw(); if (first) { first = false; hooks.onReady?.(); }
    if (!(calm && !busy && amt < 0.01)) kick();
  };
  const kick = () => { if (!raf && !dead && seen) raf = requestAnimationFrame(loop); };
  const ro = new ResizeObserver(size); ro.observe(canvas);
  const io = new IntersectionObserver((e) => { seen = e[e.length - 1]!.isIntersecting; last = 0; kick(); }); io.observe(canvas);
  const vis = () => { last = 0; kick(); }; document.addEventListener('visibilitychange', vis);
  size();
  return {
    move(x, y) { if (!ptr.on && ptr.s < 0.05) { ptr.x = x; ptr.y = y; } ptr.tx = x; ptr.ty = y; ptr.on = true; kick(); },
    leave() { ptr.on = false; kick(); },
    measure(x, y) { if (hit.at >= 0) return false; grains(); hit.x = x; hit.y = y; hit.at = t; hit.told = false; kick(); return true; },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
