/*
  An ASCII renderer. Every figure of the duel is a solid model, a cloud of small
  points with a normal and a colour each. The clouds are lit and drawn into a
  picture as coarse as a terminal; then each character cell picks, among the 95
  printable ASCII characters, the one whose ink is distributed most like the
  light in that cell. Nothing on the canvas is a line or a shape: only characters.

  Used by the duel and by the page of the arena (js/arena.js). Plain WebGL2, no libraries.

    const R = RndDuel.ascii.create(canvas, { rows })        null without WebGL2
    R.resize(w, h, dpr)          size in CSS pixels
    R.begin(view)                view: { k, ox, oy, leanX, leanY }: world -> screen
    R.model(mesh, matrix, o)     o: { tint, flash, fade, clip, grey 0..1 (one tone only) }
    R.points(list)               loose points: sparks, trails, cracks
    R.put / R.text               single characters, on the same grid
    R.word                       a line of characters twice as large
    R.end()

  World units are the game's (y down). Models are written in voxels (y up).
*/
(function () {
  "use strict";
  const D = (window.RndDuel = window.RndDuel || {});
  if (D.ascii) return;

  const FACE = '"IBM Plex Mono", ui-monospace, Consolas, monospace';
  const SX = 4, SY = 6;                   // picture samples per character cell
  const LV = 6;                           // light levels in the glyph table (LV^6 entries)

  // ---- matrices: column-major, like WebGL -------------------------------------
  const M = {
    id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    },
    chain() { let m = arguments[0]; for (let i = 1; i < arguments.length; i++) m = M.mul(m, arguments[i]); return m; },
    move: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z || 0, 1]),
    scale: (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y == null ? x : y, 0, 0, 0, 0, z == null ? x : z, 0, 0, 0, 0, 1]),
    rx(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    ry(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
    rz(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    // columns given as vectors: where x, y and z of the model go
    basis: (x, y, z, p) => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]),
    at: (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
  };

  // ---- models --------------------------------------------------------------------
  // cloud([x0, x1, y0, y1, z0, z1], f): keeps the surface of the solid f(x, y, z),
  // which returns null outside and [r, g, b] or [r, g, b, glow 0..1] inside.
  // The points are worked out the first time somebody asks for them, or ahead of time by work(ms).
  const pending = [];
  function cloud(box, f, o) {
    let made = null; const get = () => made || (made = build(box, f, o)), m = { size: (o && o.size) || 1, get data() { return get().data; }, get n() { return get().n; }, get ready() { return !!made; } };
    pending.push(m);
    return m;
  }
  // the same model in other colours: change(points) gets a copy of them. Made when it is needed, like the others
  function recolour(mesh, change) {
    let made = null; const m = { size: mesh.size, get data() { if (!made) { made = mesh.data.slice(); change(made); } return made; }, get n() { return mesh.n; }, get ready() { return !!made; } };
    pending.push(m);
    return m;
  }
  function work(ms) { const t0 = performance.now(); while (pending.length && performance.now() - t0 < ms) { const m = pending.shift(); if (!m.ready) void m.data; } return pending.length; }
  function build(box, f, o) {
    o = o || {};
    const [x0, x1, y0, y1, z0, z1] = box, pad = 2;
    const nx = x1 - x0 + 1 + pad * 2, ny = y1 - y0 + 1 + pad * 2, nz = z1 - z0 + 1 + pad * 2;
    const occ = new Uint8Array(nx * ny * nz), col = new Array(nx * ny * nz);
    const id = (x, y, z) => (x - x0 + pad) + nx * ((y - y0 + pad) + ny * (z - z0 + pad));
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = f(x, y, z);
      if (c) { const i = id(x, y, z); occ[i] = 1; col[i] = c; }
    }
    const out = [], ox = 1, oy = nx, oz = nx * ny;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = id(x, y, z);
      if (!occ[i] || (occ[i - ox] && occ[i + ox] && occ[i - oy] && occ[i + oy] && occ[i - oz] && occ[i + oz])) continue;
      let gx = 0, gy = 0, gz = 0, full = 0;
      for (let c = -2; c <= 2; c++) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++)
        if (occ[i + a + b * oy + c * oz]) { gx -= a; gy -= b; gz -= c; full++; }
      const l = Math.hypot(gx, gy, gz) || 1, c = col[i];
      const ao = Math.max(0.35, Math.min(1, 1 - (full / 125 - 0.5) * 2.2));   // hollows are darker
      out.push(x, y, z, gx / l, gy / l, gz / l, c[0] * ao, c[1] * ao, c[2] * ao, c[3] || 0);
    }
    return { data: out, n: out.length / 10, size: o.size || 1 };
  }

  const STRIDE = 20;
  function pack(list, n, buf) {
    const b = buf || new ArrayBuffer(n * STRIDE), f = new Float32Array(b), s = new Int8Array(b), u = new Uint8Array(b);
    for (let i = 0, j = 0; i < n; i++, j += 10) {
      f[i * 5] = list[j]; f[i * 5 + 1] = list[j + 1]; f[i * 5 + 2] = list[j + 2];
      const q = i * STRIDE + 12;
      s[q] = list[j + 3] * 127; s[q + 1] = list[j + 4] * 127; s[q + 2] = list[j + 5] * 127;
      u[q + 4] = list[j + 6]; u[q + 5] = list[j + 7]; u[q + 6] = list[j + 8]; u[q + 7] = list[j + 9] * 255;
    }
    return b;
  }

  // ---- shaders ---------------------------------------------------------------------
  const VS_POINT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;
uniform mat4 uM; uniform vec4 uV, uCam, uClip; uniform vec3 uCen, uTint; uniform float uS, uFlash, uFade, uLoose, uGrey;
out vec3 vC;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec4 w = uM * vec4(aP, 1.);
  if (w.x < uClip.x || w.y < uClip.y || w.x > uClip.z || w.y > uClip.w || hash(aP) < uFade) { gl_Position = vec4(3.); gl_PointSize = 1.; return; }
  float k = 1. / (1. - w.z * uCam.z);
  vec2 p = uCen.xy + (w.xy - uCen.xy) * k + uCam.xy * w.z;
  gl_Position = vec4(p.x * uV.x + uV.z, p.y * uV.y + uV.w, clamp(-w.z * .0011, -.98, .98), 1.);
  gl_PointSize = max(1., uS * k);
  vec3 n = normalize(mat3(uM) * aN.xyz + vec3(0., 0., 1e-4));
  float key = max(dot(n, vec3(-.46, -.66, .59)), 0.), fill = max(dot(n, vec3(.80, -.10, .59)), 0.);
  float turn = 1. - clamp(n.z, 0., 1.);
  float rim = turn * turn * (.22 + .55 * max(dot(n, vec3(.60, -.70, -.2)), 0.));
  float l = .17 + key * .82 + fill * .22 + rim;
  if (uLoose > .5) l = 1.;
  vec3 c = mix(aC.rgb, vec3(dot(aC.rgb, vec3(.34, .5, .16))), uGrey) * uTint;
  vC = mix(c * l, c, aC.a * (1. - uGrey));
  vC = mix(vC, vec3(1.), uFlash);
}`;
  const FS_POINT = `#version 300 es
precision mediump float; in vec3 vC; out vec4 o;
void main() { o = vec4(vC, 1.); }`;
  const VS_FULL = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  // darkens whatever lies just behind a nearer edge, so an arm reads apart from the chest
  const FS_INK = `#version 300 es
precision highp float; uniform sampler2D uScene, uDepth; uniform ivec2 uMax; out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uScene, p, 0);
  if (c.a < .5) { o = vec4(0.); return; }
  float d = texelFetch(uDepth, p, 0).r, e = 0.;
  for (int i = 0; i < 12; i++) {
    int k = i & 3, r = 1 + i / 4;
    ivec2 q = p + (k == 0 ? ivec2(r, 0) : k == 1 ? ivec2(-r, 0) : k == 2 ? ivec2(0, r) : ivec2(0, -r));
    e = max(e, smoothstep(.0028, .0075, d - texelFetch(uDepth, clamp(q, ivec2(0), uMax), 0).r));
  }
  o = vec4(c.rgb * (1. - .80 * e), 1.);
}`;
  const FS_ASCII = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uScene, uAtlas, uLut, uText, uBig, uAtlas2;
uniform ivec2 uCell, uGrid, uGrid2; uniform vec2 uSize; uniform int uLutW, uH; uniform float uBack, uAlpha; uniform vec3 uPal[24];
out vec4 o;
const float LV = ${LV}.;
void main() {
  ivec2 px = ivec2(int(gl_FragCoord.x), uH - 1 - int(gl_FragCoord.y));
  ivec2 cell = px / uCell, q = px - cell * uCell;
  if (cell.x >= uGrid.x || cell.y >= uGrid.y) { o = vec4(0.); return; }
  vec3 sum = vec3(0.); float cov = 0., m = 0., v[6];
  for (int j = 0; j < 3; j++) for (int i = 0; i < 2; i++) {
    vec2 uv = (vec2(cell) * vec2(4., 6.) + vec2(1 + 2 * i, 1 + 2 * j)) / uSize;
    vec4 s = texture(uScene, vec2(uv.x, 1. - uv.y));
    float l = max(s.r, max(s.g, s.b));
    v[j * 2 + i] = l; m = max(m, l); sum += s.rgb; cov += s.a;
  }
  cov /= 6.;
  vec4 t = texelFetch(uText, cell, 0);
  int code = int(t.r * 255. + .5), mode = int(t.a * 255. + .5);
  float back = min(1., cov * 1.5) * uBack;
  vec3 col = vec3(0.); float ink = 0.;
  if (mode > 0 && (mode >= 2 || cov < .34)) {
    col = uPal[int(t.g * 255. + .5)]; float a = t.b;
    ink = texelFetch(uAtlas, ivec2(max(code - 32, 0) * uCell.x + q.x, q.y), 0).r * a;
    if (mode == 3) { ink = (1. - ink / max(a, .01)) * a; }
    if (mode == 4) back = max(back, .86);
  } else if (m > .012) {
    int id = 0; float w = 1.;
    for (int i = 0; i < 6; i++) {
      float x = pow(v[i] / m, 1.6) * pow(m, .82) * 1.05;      // sharpen inside the cell, lift the dark ones
      id += int(clamp(floor(x * (LV - 1.) + .5), 0., LV - 1.) * w); w *= LV;
    }
    int g = int(texelFetch(uLut, ivec2(id % uLutW, id / uLutW), 0).r * 255. + .5);
    ink = texelFetch(uAtlas, ivec2(g * uCell.x + q.x, q.y), 0).r;
    vec3 h = sum / max(sum.r, max(sum.g, sum.b));
    col = h * (.20 + .80 * pow(min(1., m), .66));
  }
  ivec2 big = px / (uCell * 2);
  if (big.x < uGrid2.x && big.y < uGrid2.y) {
    vec4 w = texelFetch(uBig, big, 0);
    if (w.a > 0.) {
      ivec2 r = px - big * uCell * 2;
      float a = w.b, k = texelFetch(uAtlas2, ivec2((int(w.r * 255. + .5) - 32) * uCell.x * 2 + r.x, r.y), 0).r * a;
      col = mix(col, uPal[int(w.g * 255. + .5)], step(.08, k)); ink = max(ink * (1. - .92 * a), k); back = max(back, .82 * a);
    }
  }
  float a = max(ink, back) * uAlpha;
  o = vec4(min(col, vec3(1.)) * ink * uAlpha, a);
}`;

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && window.console) console.warn("ascii: " + gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace(/\[0\]$/, ""); u[k] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }

  // ---- the glyph table: for every pattern of light in a cell, the closest character ----
  // LIGHT: how much of it each of the 95 characters puts in the six zones of its cell (2 across, 3 down),
  // one byte each, measured once on IBM Plex Mono 600. It is written here instead of being measured on the
  // visitor's machine because browsers that resist fingerprinting (Tor, LibreWolf, strict Firefox) answer
  // getImageData with a blank picture, and the whole duel turned into coloured squares.
  const LIGHT =
    "AAAAAAAAS0s3Nzk5mZkXFwAAdob9/lRDv6+j6pKXy33Q4FCOk0j5yIN6TU0LCwAAL2mdBzpraS8HnWs6FBTZ2TIyExOjoxkZAAAIDH87AABFRQAAAAAICDw8AJhTX6QBlJTq6mdnmnIupGCQhZtNmI5u" +
    "dZ453nlsPqbi7x5pmF6M2HJtcTj02Gdsr7wfskYbmprf33JynJWp+Tg+ERE6Ojw8ERE6Pn87AUTQYAVZAADQ0AAARAFg0FkFepZDdkUtipX//5l6d3no7l5irp3s3IB1kZDNIGJwrpXDz4FmqGPkXXxj" +
    "qGjkXFkAlYnXrnB9jo709F9fh4diYnFxSaYayXFdj5n/sV1oiwDJAHdpysH//1FRzXz1/1GCl5fPz2hosKbvll4AlpbQ0JDesKbx5V5knHOJvHlunp5iYi0thobDw2xslY7Lw0xMj47//35+mpGytmFn" +
    "l5OPji0tab+TUpFug2GaDY5imABfUwGkYYMNmmKOcnRzdwAAAAAAAGlpUBsAAAAAHxm26nqEriLe4n11Fx/UVGBrIq7i3nV9Ghr0x2Vja8mGh3J0HGHeye/0sSHf211dSlxckGGGNH0uwkS7qiT/sF1q" +
    "mFBfX3R0MSP//3FxJiHf211dGxvX12hoJyLe4uZ1Iifi3nXmMiqrbHlkHCHFw21si0jAVDxrHx/JyXF9IB/AuUZFKCf//3h4IyC2sV9nIB7CvK1WLy+EoYllXXZxgmB/SUlWVk9Pdl2CcX9gAACvrwAA";
  let table = null;
  function glyphTable() {
    if (table) return table;
    const raw = atob(LIGHT), vec = Float32Array.from({ length: 95 * 6 }, (_, i) => raw.charCodeAt(i) / 255);
    const cost = Float32Array.from({ length: 95 }, (_, g) => {
      const ch = String.fromCharCode(32 + g);
      return /[A-Za-z0-9]/.test(ch) ? (/[LJTY7VoOxXHM8]/.test(ch) ? 0.03 : 0.12) : 0;   // symbols first, letters when they clearly fit better
    });
    const N = Math.pow(LV, 6), lut = new Uint8Array(N), lv = LV - 1;
    for (let id = 0; id < N; id++) {
      let r = id; const a = r % LV / lv; r = (r / LV) | 0; const b = r % LV / lv; r = (r / LV) | 0; const e = r % LV / lv; r = (r / LV) | 0;
      const f = r % LV / lv; r = (r / LV) | 0; const h = r % LV / lv; r = (r / LV) | 0; const k = r / lv;
      let best = 1e9, bg = 0;
      for (let g = 0, q = 0; g < 95; g++, q += 6) {
        const d0 = vec[q] - a, d1 = vec[q + 1] - b, d2 = vec[q + 2] - e, d3 = vec[q + 3] - f, d4 = vec[q + 4] - h, d5 = vec[q + 5] - k;
        const s = d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3 + d4 * d4 + d5 * d5 + cost[g];
        if (s < best) { best = s; bg = g; }
      }
      lut[id] = bg;
    }
    table = lut;
    return table;
  }

  // ---- palette of the character layer -------------------------------------------------
  const PAL = {
    fg: [242, 240, 234], dim: [163, 161, 155], faint: [92, 91, 88], amber: [201, 161, 90], gold: [240, 200, 120],
    green: [111, 208, 140], ember: [236, 92, 52], blood: [170, 44, 30], white: [255, 255, 255], ash: [58, 57, 55],
    ice: [150, 200, 226], violet: [176, 140, 226], bg: [10, 10, 10]
  };
  const PAL_ID = {}, PAL_ARR = new Float32Array(24 * 3);
  Object.keys(PAL).forEach((k, i) => { PAL_ID[k] = i; for (let j = 0; j < 3; j++) PAL_ARR[i * 3 + j] = PAL[k][j] / 255; });

  const FAR = [-1e6, -1e6, 1e6, 1e6], WHITE = [1, 1, 1];

  function create(canvas, opts) {
    opts = opts || {};
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "default" });
    if (!gl) return null;
    const A = program(gl, VS_POINT, FS_POINT), K = program(gl, VS_FULL, FS_INK), B = program(gl, VS_FULL, FS_ASCII);
    if (!A || !K || !B) return null;
    const R = { gl, canvas, cols: 0, rows: 0, cw: 6, ch: 10, W: 0, H: 0, lost: false };
    const tex = (filter) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const tRaw = tex(gl.NEAREST), tDepth = tex(gl.NEAREST), tScene = tex(gl.LINEAR), tAtlas = tex(gl.NEAREST), tLut = tex(gl.NEAREST), tText = tex(gl.NEAREST), tBig = tex(gl.NEAREST), tAtlas2 = tex(gl.NEAREST);
    const fbo = gl.createFramebuffer(), fbo2 = gl.createFramebuffer(), empty = gl.createVertexArray();
    const LW = Math.ceil(Math.sqrt(Math.pow(LV, 6)));
    let text = null, big = null, c2 = 0, r2 = 0, fw = 0, fh = 0, view = null, dirty = true;

    function lay(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, STRIDE, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
    }
    const store = new Map();
    function upload(mesh) {
      let m = store.get(mesh);
      if (m) return m;
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, pack(mesh.data, mesh.n), gl.STATIC_DRAW);
      lay(buf); gl.bindVertexArray(null);
      m = { vao, n: mesh.n }; store.set(mesh, m);
      return m;
    }
    const MAXP = 6000, loose = { vao: gl.createVertexArray(), buf: gl.createBuffer(), raw: new ArrayBuffer(MAXP * STRIDE) };
    gl.bindVertexArray(loose.vao); gl.bindBuffer(gl.ARRAY_BUFFER, loose.buf); gl.bufferData(gl.ARRAY_BUFFER, MAXP * STRIDE, gl.DYNAMIC_DRAW); lay(loose.buf); gl.bindVertexArray(null);

    function setLut() {
      const t = glyphTable(), full = new Uint8Array(LW * LW); full.set(t);
      gl.bindTexture(gl.TEXTURE_2D, tLut);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, LW, LW, 0, gl.RED, gl.UNSIGNED_BYTE, full);
    }
    function setAtlas(target, w, h) {
      const c = document.createElement("canvas");
      c.width = w * 95; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = "#000"; x.fillRect(0, 0, c.width, h);
      x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = "600 " + (w / 0.6).toFixed(2) + "px " + FACE;
      for (let i = 0; i < 95; i++) { x.save(); x.beginPath(); x.rect(i * w, 0, w, h); x.clip(); const s = String.fromCharCode(32 + i), px = i * w + w / 2, py = h / 2 + h * 0.03; x.fillText(s, px, py); x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.25; x.fillText(s, px, py); x.restore(); }   // the second pass: a quarter brighter
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);   // straight to the card: the picture is never read back
    }

    R.resize = function (w, h, dpr) {
      dpr = dpr || Math.min(2, window.devicePixelRatio || 1);
      const css = opts.cell || Math.max(7, h / (opts.rows || 90));
      R.ch = Math.max(6, Math.round(css * dpr)); R.cw = Math.max(4, Math.round(R.ch * 0.6));
      R.W = w; R.H = h; R.dpr = dpr;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px"; canvas.style.height = h + "px";
      R.cols = Math.ceil(canvas.width / R.cw); R.rows = Math.ceil(canvas.height / R.ch);
      fw = R.cols * SX; fh = R.rows * SY;
      for (const t of [tRaw, tScene]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
      gl.bindTexture(gl.TEXTURE_2D, tDepth);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, fw, fh, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tRaw, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tDepth, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo2);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tScene, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      text = new Uint8Array(R.cols * R.rows * 4);
      gl.bindTexture(gl.TEXTURE_2D, tText);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, R.cols, R.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, text);
      c2 = Math.ceil(R.cols / 2); r2 = Math.ceil(R.rows / 2); big = new Uint8Array(c2 * r2 * 4);
      gl.bindTexture(gl.TEXTURE_2D, tBig);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, c2, r2, 0, gl.RGBA, gl.UNSIGNED_BYTE, big);
      dirty = true;
    };
    // size of a cell in CSS pixels
    R.cellW = () => R.cw / R.dpr;
    R.cellH = () => R.ch / R.dpr;

    R.begin = function (v) {
      view = Object.assign({ k: 1, ox: 0, oy: 0, leanX: 0, leanY: 0, depth: 1 / 1400 }, v);
      if (dirty) { setAtlas(tAtlas, R.cw, R.ch); setAtlas(tAtlas2, R.cw * 2, R.ch * 2); setLut(); dirty = false; }
      text.fill(0); big.fill(0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fw, fh);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(A.p);
      // CSS pixels of the grid (its last column and row may hang over the edge)
      const gw = (R.cols * R.cw) / R.dpr, gh = (R.rows * R.ch) / R.dpr, k = view.k;
      gl.uniform4f(A.u.uV, (2 * k) / gw, (-2 * k) / gh, (2 * view.ox) / gw - 1, 1 - (2 * view.oy) / gh);
      gl.uniform4f(A.u.uCam, view.leanX, view.leanY, view.depth, 0);
      gl.uniform3f(A.u.uCen, (R.W / 2 - view.ox) / k, (R.H / 2 - view.oy) / k, 0);
      R.unit = (k * fh) / gh;                             // picture samples per world unit
      R.unitX = (k * fw) / gw;
    };
    R.model = function (mesh, m, o) {
      if (!mesh || !mesh.n) return;
      o = o || {};
      const g = upload(mesh), t = o.tint || WHITE, c = o.clip || view.clip || FAR;
      const s = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]));   // world units per voxel
      gl.uniformMatrix4fv(A.u.uM, false, m);
      gl.uniform4f(A.u.uClip, c[0], c[1], c[2], c[3]);
      gl.uniform3f(A.u.uTint, t[0], t[1], t[2]);
      gl.uniform1f(A.u.uS, Math.ceil(s * mesh.size * Math.max(R.unit, R.unitX) * 1.25 + 0.4));
      gl.uniform1f(A.u.uFlash, o.flash || 0); gl.uniform1f(A.u.uFade, o.fade || 0); gl.uniform1f(A.u.uLoose, 0); gl.uniform1f(A.u.uGrey, o.grey || 0);
      gl.bindVertexArray(g.vao);
      gl.drawArrays(gl.POINTS, 0, g.n);
    };
    const I = M.id();
    // flat list of x, y, z, nx, ny, nz, r, g, b, glow (world units), drawn unlit
    R.points = function (list, size, clip) {
      const n = Math.min(MAXP, (list.length / 10) | 0); if (!n) return;
      pack(list, n, loose.raw);
      gl.bindVertexArray(loose.vao); gl.bindBuffer(gl.ARRAY_BUFFER, loose.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(loose.raw, 0, n * STRIDE));
      const c = clip || view.clip || FAR;
      gl.uniformMatrix4fv(A.u.uM, false, I); gl.uniform4f(A.u.uClip, c[0], c[1], c[2], c[3]);
      gl.uniform3f(A.u.uTint, 1, 1, 1); gl.uniform1f(A.u.uS, Math.max(1, Math.round((size || 2) * R.unit)));
      gl.uniform1f(A.u.uFlash, 0); gl.uniform1f(A.u.uFade, 0); gl.uniform1f(A.u.uLoose, 1); gl.uniform1f(A.u.uGrey, 0);
      gl.drawArrays(gl.POINTS, 0, n);
    };

    // characters straight on the grid. mode 1: behind the figures, 2: in front,
    // 3: in front, inverted (a filled block), 4: in front on a dark ground
    R.put = function (c, r, ch, color, a, mode) {
      if (c < 0 || r < 0 || c >= R.cols || r >= R.rows) return;
      const i = (r * R.cols + c) * 4, k = typeof ch === "number" ? ch : ch.charCodeAt(0);
      text[i] = k > 126 || k < 32 ? 63 : k; text[i + 1] = PAL_ID[color] || 0; text[i + 2] = a == null ? 255 : a * 255; text[i + 3] = mode || 2;
    };
    R.text = function (c, r, str, color, a, mode) {
      c = Math.round(c); r = Math.round(r);
      for (let i = 0; i < str.length; i++) R.put(c + i, r, str.charCodeAt(i), color, a, mode);
    };
    // a line of large characters centred on a world position (align -1: starts there, 1: ends there)
    R.word = function (x, y, str, color, a, align) {
      const c = Math.round(((x * view.k + view.ox) * R.dpr) / (R.cw * 2) - (align < 0 ? 0 : align > 0 ? str.length : str.length / 2));
      const r = Math.floor(((y * view.k + view.oy) * R.dpr) / (R.ch * 2));
      if (r < 0 || r >= r2) return;
      for (let i = 0; i < str.length; i++) {
        const q = c + i, k = str.charCodeAt(i);
        if (q < 0 || q >= c2) continue;
        const j = (r * c2 + q) * 4;
        big[j] = k > 126 || k < 32 ? 63 : k; big[j + 1] = PAL_ID[color] || 0; big[j + 2] = a == null ? 255 : a * 255; big[j + 3] = 255;
      }
    };
    // world position -> column and row
    R.col = (x) => Math.floor(((x * view.k + view.ox) * R.dpr) / R.cw);
    R.row = (y) => Math.floor(((y * view.k + view.oy) * R.dpr) / R.ch);

    R.end = function (o) {
      o = o || {};
      gl.bindVertexArray(empty);
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo2);
      gl.useProgram(K.p);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tDepth);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tRaw);
      gl.uniform1i(K.u.uScene, 0); gl.uniform1i(K.u.uDepth, 1); gl.uniform2i(K.u.uMax, fw - 1, fh - 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(B.p);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tAtlas2);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tBig);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, c2, r2, gl.RGBA, gl.UNSIGNED_BYTE, big);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tText);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, R.cols, R.rows, gl.RGBA, gl.UNSIGNED_BYTE, text);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tLut);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tAtlas);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tScene);
      gl.uniform1i(B.u.uScene, 0); gl.uniform1i(B.u.uAtlas, 1); gl.uniform1i(B.u.uLut, 2); gl.uniform1i(B.u.uText, 3);
      gl.uniform1i(B.u.uBig, 4); gl.uniform1i(B.u.uAtlas2, 5); gl.uniform2i(B.u.uGrid2, c2, r2);
      gl.uniform2i(B.u.uCell, R.cw, R.ch); gl.uniform2i(B.u.uGrid, R.cols, R.rows); gl.uniform2f(B.u.uSize, fw, fh);
      gl.uniform1i(B.u.uLutW, LW); gl.uniform1i(B.u.uH, canvas.height);
      gl.uniform1f(B.u.uBack, o.back == null ? 0.8 : o.back); gl.uniform1f(B.u.uAlpha, o.alpha == null ? 1 : o.alpha);
      gl.uniform3fv(B.u.uPal, PAL_ARR);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    R.dispose = function () { const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); R.lost = true; });
    // the real typeface may arrive after the first frame: draw the characters again with it
    if (document.fonts && document.fonts.load) document.fonts.load('600 20px "IBM Plex Mono"').then(() => { dirty = true; }, () => {});
    return R;
  }

  // true when this browser can draw the duel at all
  function supported() {
    try { const c = document.createElement("canvas"), g = c.getContext("webgl2"); if (!g) return false; const x = g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); return true; } catch (e) { return false; }
  }

  D.ascii = { create, cloud, recolour, work, M, PAL, supported, rgb: (name) => PAL[name] || PAL.fg };
})();
