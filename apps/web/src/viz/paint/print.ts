/** The pixel print, alive: the same cells as art/make.py, drawn on the graphics chip. Light runs outward from the coin and follows the pointer. */
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAG = `precision highp float;
uniform sampler2D m; uniform vec2 size, cells, ptr, coin; uniform float t, dpr, near;
float b2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}
float b4(vec2 a){return b2(.5*a)*.25+b2(a);}
float b8(vec2 a){return b4(.5*a)*.25+b2(a);}
void main(){
  vec2 px=vec2(gl_FragCoord.x,size.y*dpr-gl_FragCoord.y)/dpr, c=floor(px/3.), f=px-c*3.;
  float l=texture2D(m,(c+.5)/cells).r;
  float q=length(c-coin), w=sin(q*.11-t*1.35)*.5+.5;
  float lit=smoothstep(.02,.35,l)*(1.-smoothstep(.75,1.,l));
  l+=lit*(w-.5)*.17;
  l+=exp(-pow(length(px-ptr)/84.,2.))*near*(.1+.5*l*(1.-l));
  float v=l<.014?0.:floor(clamp(l,0.,1.)*6.+b8(c)*.98)/6.;
  vec3 bg=vec3(27.,31.,176.)/255., mid=vec3(104.,112.,232.)/255., hi=vec3(240.,241.,255.)/255.;
  vec3 col=v<.5?mix(bg,mid,v*2.):mix(mid,hi,v*2.-1.);
  float seam=step(2.5,max(f.x,f.y));
  gl_FragColor=vec4(mix(col,bg,seam*.38),1.);
}`;

export interface PrintOptions { cols: number; rows: number; coin: [number, number] }
export function mountPrint(canvas: HTMLCanvasElement, map: HTMLImageElement, o: PrintOptions, onReady: () => void): () => void {
  // Without a graphics chip the picture would be drawn by the processor, many times a second. The still one stays then.
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  if (!gl) return () => {};
  const info = gl.getExtension('WEBGL_debug_renderer_info'); // some browsers hand out a software renderer all the same
  if (info && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return () => {}; }
  const sh = (k: number, s: string) => { const x = gl.createShader(k)!; gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return () => {};
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, map);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const u = (n: string) => gl.getUniformLocation(pr, n), W = o.cols * 3, H = o.rows * 3, dpr = Math.min(2, Math.ceil(devicePixelRatio || 1));
  canvas.width = W * dpr; canvas.height = H * dpr; gl.viewport(0, 0, W * dpr, H * dpr);
  gl.uniform2f(u('size'), W, H); gl.uniform2f(u('cells'), o.cols, o.rows); gl.uniform2f(u('coin'), o.coin[0], o.coin[1]); gl.uniform1f(u('dpr'), dpr);
  const ut = u('t'), up = u('ptr'), un = u('near');
  let raf = 0, seen = false, near = 0, want = 0, x = W / 2, y = H / 2, tx = x, ty = y, last = 0, first = true;
  const frame = (now: number) => {
    raf = seen ? requestAnimationFrame(frame) : 0;
    if (now - last < 30) return; // about 30 pictures a second are enough
    last = now; near += (want - near) * 0.12; x += (tx - x) * 0.2; y += (ty - y) * 0.2;
    gl.uniform1f(ut, now / 1000); gl.uniform2f(up, x, y); gl.uniform1f(un, near); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (first) { first = false; onReady(); }
  };
  const io = new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (seen && !raf) raf = requestAnimationFrame(frame); }); io.observe(canvas);
  const box = canvas.parentElement!;
  const move = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); tx = e.clientX - r.left; ty = e.clientY - r.top; if (!want) { x = tx; y = ty; } want = e.pointerType === 'mouse' ? 1 : 0; }, out = () => { want = 0; };
  box.addEventListener('pointermove', move); box.addEventListener('pointerleave', out);
  return () => { seen = false; cancelAnimationFrame(raf); io.disconnect(); box.removeEventListener('pointermove', move); box.removeEventListener('pointerleave', out); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}
