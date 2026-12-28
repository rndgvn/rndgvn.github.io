/* rnd · the knight, a voxel figure in plain WebGL, no libraries.
   Drag, or use the arrow keys, to turn him; double click to set him straight.
   Without JavaScript or WebGL the picture inside .knight__stage stays. */
(function () {
  "use strict";
  var STEEL = [80, 79, 93], LITE = [122, 120, 135], DARK = [46, 45, 55], MAIL = [34, 33, 40], VOID = [8, 8, 10],
      IVORY = [236, 232, 222], AMBER = [201, 161, 90], BRASS = [164, 128, 68], CAPE = [58, 52, 62], LEATHER = [72, 54, 40];
  function hash(x, y, z) { var s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
  function ell(x, y, z, a, b, c, rx, ry, rz) { x = (x - a) / rx; y = (y - b) / ry; z = (z - c) / rz; return x * x + y * y + z * z <= 1; }
  function limb(x, y, z, a, b, r) {
    var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], p = [x - a[0], y - a[1], z - a[2]];
    var t = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    if (t < 0 || t > 1) return -1;
    var e = [p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t];
    return e[0] * e[0] + e[1] * e[1] + e[2] * e[2] <= r * r ? t : -1;
  }

  function helmMix(x, y, z) { // frontale dell'elmo 3, con pennacchio, perni e fascia sulla cupola
    var ax = Math.abs(x);
    if (y >= 46 && y <= 67) {
      if (ell(ax, y, z, 8.8, 57, 0, 1.8, 2.5, 2.5)) return BRASS;
      var low = y < 52 ? (52 - y) * .25 : 0;
      if (ell(x, Math.max(y, 55), z - low, 0, 55, 0, 8.7, 11, 9.2)) {
        if (z >= 4) {
          var eye = y >= 55 && ax <= 6.5 && y <= 57 + ax * .25, slit = y < 56 && ax <= 1.2 + (52 - y) * .12;
          if (eye || slit) return z >= 6 ? null : VOID;
          if ((y >= 54 && ax <= 7.5 && y <= 58.4 + ax * .25) || (y < 56 && ax <= 2.4 + (52 - y) * .12)) return BRASS;
        }
        if (ax <= 1 && z > 0 && y > 58) return AMBER;
        return y > 60 ? STEEL : LITE;
      }
    }
    var cr = Math.sqrt((y - 57) * (y - 57) + z * z), a = Math.atan2(y - 57, -z);
    if (ax <= 1.6 && cr > 7 && a > -.7 && a < 1.95) {
      var len = 14 + 3.2 * Math.cos(a * 1.1) + (hash(0, Math.round(a * 9), 1) - .5) * 1.5;
      if (cr <= len) return cr > len - 2.4 ? IVORY : AMBER;
    }
  }

  var KNIGHT = { helm: helmMix, eyeY: 56.5, eye: function (x, y, z) { var a = Math.abs(x); return z === 0 && a >= 2 && a <= 5 && y >= -.5 && y <= (a > 3 ? 1 : .5) ? AMBER : null; }, eyeZ: 6, arms: [[[-13, 40, 1], [-15, 32, 5], [-2, 31, 11]], [[13, 40, 1], [15, 32, 5], [2, 33, 11]]], sword: { x: 0, z: 12, guard: 27, tip: 0, up: -1 }, liscio: true };

  function make(V) {
    return function (x, y, z) {
      var ax = Math.abs(x), h = V.helm(x, y, z), i, t;
      if (h !== undefined) return h;
      // spada
      var s = V.sword, dx = Math.abs(x - s.x), dz = Math.abs(z - s.z), k = (y - s.guard) * s.up;
      if (dz <= 1 && dx <= 5 && k >= 0 && k <= 1) return dx >= 5 ? AMBER : BRASS;
      if (dx + dz <= 1.5 && k < 0 && k >= -6) return LEATHER;
      if (dx + dz <= 2 && k < -6 && k >= -9) return AMBER;
      var L = (s.tip - s.guard) * s.up;
      if (k > 1 && k <= L && dz <= .5 && dx <= Math.min(2, (L - k) * .6)) return dx < 1 ? (k < L * .72 ? AMBER : LITE) : IVORY;
      // scudo
      if (V.shield) {
        var X = x + 15, Y = y - 27, w = Y > 0 ? 9 : 9 * Math.sqrt(Math.max(0, 1 - Y * Y / 300)), zs = 13 - Math.round(X * X * .035);
        if (Y <= 11 && Y >= -17 && Math.abs(X) <= w && (z === zs || z === zs - 1)) {
          if (Math.abs(X) > w - 1.6 || Y >= 10) return BRASS;
          if (Math.abs(X) + Math.abs(Y - 1) <= 4.5) return AMBER;
          return X < 0 === Y > 1 ? DARK : IVORY;
        }
      }
      // braccia
      for (i = 0; i < 2; i++) {
        var A = V.arms[i];
        if (ell(x, y, z, A[2][0], A[2][1], A[2][2], 2.9, 2.9, 2.9)) return DARK;
        if (ell(x, y, z, A[1][0], A[1][1], A[1][2], 3.7, 3.5, 3.7)) return ell(x, y, z, A[1][0], A[1][1], A[1][2], 1.4, 9, 9) ? BRASS : LITE;
        t = limb(x, y, z, A[1], A[2], 3.1); if (t >= 0) return t > .62 && t < .78 ? BRASS : STEEL;
        t = limb(x, y, z, A[0], A[1], 2.8); if (t >= 0) return MAIL;
      }
      // spallacci a lamelle
      for (i = 0; i < 3; i++) if (y >= 41 - i * 3 && ell(ax, y, z, 13.5 + i * .5, 41 - i * 3, 0, 5.8 - i * .5, 5.4, 6.8 - i * .5)) return y === 41 - i * 3 ? (i ? DARK : BRASS) : i ? STEEL : LITE;
      // gorgiera e petto
      if (y >= 43 && y <= 46 && x * x / 64 + z * z / 56 <= 1) return y === 46 ? BRASS : DARK;
      if (y >= 29 && y <= 44) {
        var hw = 9 + (y - 29) * .2 - (y > 41 ? (y - 41) * 1.2 : 0), dp = 6 + Math.sin((y - 29) / 15 * 3.1) * 1.8;
        if (x * x / (hw * hw) + z * z / (dp * dp) <= 1) {
          if (y <= 31) return z > 0 && ax <= 2 ? AMBER : LEATHER;
          if (z > 0 && ax < 1) return LITE;
          return z > 0 && Math.abs(ax - (y - 31) * .55) < .7 ? DARK : STEEL;
        }
        if (z > 0 && ax < 1 && z <= dp + 1 && y > 32 && y < 42) return LITE;
      }
      // tabarro e falde
      if (!V.liscio && y >= 11 && y <= 28 && ax <= 4.5 && z === 8) return ax >= 4 || y === 11 ? BRASS : Math.abs(x) + Math.abs(y - 20) <= 2 ? AMBER : IVORY;
      if (y >= 20 && y <= 29) {
        var f = 9.2 + (29 - y) * .28;
        if (x * x / (f * f) + z * z / 49 <= 1 && x * x / ((f - 2) * (f - 2)) + z * z / 25 > 1) return (y - 20) % 3 === 0 ? DARK : STEEL;
      }
      // gambe
      if (ell(ax, y, z, 5.5, 14, 1.5, 3.9, 3.2, 4.4)) return LITE;
      if (y >= 14 && y <= 28 && (ax - 5.2) * (ax - 5.2) + z * z <= 13) return MAIL;
      if (y >= 3 && y < 14 && (ax - 5.6) * (ax - 5.6) + z * z <= (y > 9 ? 13 : 10.5)) return ax > 5 && ax < 6 && z > 0 ? LITE : STEEL;
      if (y >= -1 && y <= 3 && ell(ax, Math.max(y, 0), z, 5.8, 0, 2, 3.9, 4, 6.6)) return y === -1 ? DARK : z > 4 && y > 1 ? LITE : STEEL;
      // mantello
      if (y <= 44 && y >= -3) {
        var cw = 11 + (44 - y) * .13, zz = -8 - (44 - y) * .11 + Math.sin(x * .75) * 1.1 + (x * x) * .018;
        if (ax <= cw && z <= zz + 1 && z > zz - 1.2) {
          if (y < 8 && hash(Math.floor(x / 2), Math.floor(y / 3), 5) > .3 + (y + 3) * .075) return null;
          return ax > cw - 1.2 ? BRASS : CAPE;
        }
      }
      return null;
    };
  }
  function box(a, b, c) { return function (x, y, z) { return Math.abs(x) <= a && Math.abs(y) <= b && Math.abs(z) <= c ? AMBER : null; }; }

  var F = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  function mesh(f, B, glow) {
    var o = [], memo = {};
    function g(x, y, z) { var k = (x + 40) + (y + 40) * 128 + (z + 40) * 16384; return k in memo ? memo[k] : (memo[k] = f(x, y, z)); }
    for (var x = -B[0]; x <= B[0]; x++) for (var y = B[1]; y <= B[2]; y++) for (var z = -B[3]; z <= B[3]; z++) {
      var c = g(x, y, z); if (!c) continue;
      var j = glow ? 1 : .975 + hash(x, y, z) * .05;
      F.forEach(function (n) {
        if (g(x + n[0], y + n[1], z + n[2])) return;
        var u = n[0] ? [0,1,0] : [1,0,0], v = n[2] ? [0,1,0] : [0,0,1], q = [];
        [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(function (k) {
          var X = x + n[0], Y = y + n[1], Z = z + n[2], ao = 1;
          if (!glow) {
            var s1 = g(X + u[0]*k[0], Y + u[1]*k[0], Z + u[2]*k[0]) ? 1 : 0, s2 = g(X + v[0]*k[1], Y + v[1]*k[1], Z + v[2]*k[1]) ? 1 : 0;
            var s3 = g(X + u[0]*k[0] + v[0]*k[1], Y + u[1]*k[0] + v[1]*k[1], Z + u[2]*k[0] + v[2]*k[1]) ? 1 : 0;
            ao = [1, .8, .64, .5][s1 && s2 ? 3 : s1 + s2 + s3];
          }
          var p = [x + (n[0] + u[0]*k[0] + v[0]*k[1]) / 2, y + (n[1] + u[1]*k[0] + v[1]*k[1]) / 2, z + (n[2] + u[2]*k[0] + v[2]*k[1]) / 2];
          q.push([p[0], p[1], p[2], n[0], n[1], n[2], c[0] / 255 * j, c[1] / 255 * j, c[2] / 255 * j, ao]);
        });
        [0,1,2,0,2,3].forEach(function (i) { o.push.apply(o, q[i]); });
      });
    }
    return new Float32Array(o);
  }

  var VS = "attribute vec3 p,n,c;attribute float a;uniform vec2 r;uniform vec3 t,s;uniform float asp,spin;varying vec3 C,N,W;varying float A;" +
    "vec3 ry(vec3 v,float g){float k=cos(g),h=sin(g);return vec3(k*v.x+h*v.z,v.y,k*v.z-h*v.x);}vec3 rx(vec3 v,float g){float k=cos(g),h=sin(g);return vec3(v.x,k*v.y-h*v.z,h*v.y+k*v.z);}" +
    "void main(){vec3 w=ry(p*s,spin)+t;W=w;C=c;A=a;N=rx(ry(ry(n,spin),r.x),r.y);vec3 v=rx(ry(w-vec3(0.,35.,0.),r.x),r.y);float d=150.-v.z;gl_Position=vec4(v.x*3.25/asp,v.y*3.25,(d-150.)*1.6,d);}";
  var FS = "precision mediump float;varying vec3 C,N,W;varying float A;uniform float glow;uniform vec3 e,k;" +
    "void main(){if(glow>.5){gl_FragColor=vec4(C*(1.05+.22*max(N.y,0.)-.2*max(abs(N.x)-.3,0.)),1.);return;}vec3 n=normalize(N);" +
    "float l=.4+.55*max(dot(n,normalize(vec3(-.45,.65,.7))),0.)+.3*max(dot(n,normalize(vec3(.95,.25,-.35))),0.);" +
    "vec3 am=vec3(.95,.66,.27);vec3 q=W-e;float g=.7/(1.+dot(q,q)*.045);q=W-k;g+=.8/(1.+dot(q,q)*.03);" +
    "gl_FragColor=vec4(C*l*A*1.12+am*g*(.10+C*.5)*A,1.);}";

  function start(el) {
    var cv = document.createElement("canvas"), gl = cv.getContext("webgl", { antialias: true, alpha: true });
    if (!gl) return;
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(P, o); }
    var P = gl.createProgram(); sh(gl.VERTEX_SHADER, VS); sh(gl.FRAGMENT_SHADER, FS); gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) return;
    gl.useProgram(P); gl.enable(gl.DEPTH_TEST);
    var U = {}; ["r","t","s","asp","spin","glow","e","k"].forEach(function (k) { U[k] = gl.getUniformLocation(P, k); });
    function buf(m) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m, gl.STATIC_DRAW); return { b: b, n: m.length / 10 }; }
    var V = KNIGHT, M = buf(mesh(make(V), [27, -4, 74, 20])), EY = buf(mesh(V.eye, [8, -2, 2, 2], 1)), CU = buf(mesh(box(2, 2, 2), [3, -3, 3, 3], 1));
    function draw(m, t, s, spin, glow) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.b);
      [["p",3,0],["n",3,12],["c",3,24],["a",1,36]].forEach(function (a) { var i = gl.getAttribLocation(P, a[0]); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, a[1], gl.FLOAT, false, 40, a[2]); });
      gl.uniform3fv(U.t, t); gl.uniform3fv(U.s, s); gl.uniform1f(U.spin, spin); gl.uniform1f(U.glow, glow); gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    var still = matchMedia("(prefers-reduced-motion: reduce)").matches || el.hasAttribute("data-ferma");
    var yaw0 = +(el.getAttribute("data-giro") || -.42), yaw = yaw0, pit = .13, ty = yaw, tp = pit, on = true, raf = 0;
    function frame(ms) {
      raf = 0;
      var T = still ? 0 : ms / 1000, d = Math.min(2, window.devicePixelRatio || 1), w = Math.round(el.clientWidth * d), h = Math.round(el.clientHeight * d);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      yaw += (ty - yaw) * .08; pit += (tp - pit) * .08;
      var f = 0, b = T % 4.7, bl = !still && b > 4.5 ? .14 : 1, cube = V.cube ? [V.cube[0], V.cube[1] + Math.sin(T * 1.9) * .8, V.cube[2]] : [0, -900, 0];
      gl.uniform2f(U.r, yaw, pit); gl.uniform1f(U.asp, w / h); gl.uniform3f(U.e, 0, V.eyeY, V.eyeZ + 3); gl.uniform3fv(U.k, cube);
      draw(M, [0, f, 0], [1, 1, 1], 0, 0); draw(EY, [0, V.eyeY + f, V.eyeZ], [1, bl, 1], 0, 1); if (V.cube) draw(CU, cube, [1, 1, 1], .5 + T * .7, 1);
      if (on && !still) raf = requestAnimationFrame(frame);
    }
    el.textContent = ""; cv.style.cssText = "display:block;width:100%;height:100%"; cv.setAttribute("aria-hidden", "true"); el.appendChild(cv); el.parentNode.classList.add("is-live");
    // si gira trascinandolo (mouse o dito) o con le frecce; resta dove lo lasci, doppio clic per raddrizzarlo
    var drag = null;
    function turn(y, p) {
      ty = y; tp = Math.max(-.35, Math.min(.7, p));
      if (still) { yaw = ty; pit = tp; if (!raf) raf = requestAnimationFrame(frame); }
    }
    el.style.cursor = "grab"; el.style.touchAction = "pan-y"; el.style.userSelect = el.style.webkitUserSelect = "none";
    if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
    el.setAttribute("role", "img");
    if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", document.documentElement.lang === "it" ? "Cavaliere 3D: trascina o usa le frecce per girarlo" : "3D knight: drag it or use the arrow keys to turn it");
    el.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, a: ty, b: tp };
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      el.style.cursor = "grabbing";
    });
    el.addEventListener("pointermove", function (e) {
      if (drag && e.pointerId === drag.id) turn(drag.a + (e.clientX - drag.x) * .011, drag.b + (e.clientY - drag.y) * .006);
    });
    function drop(e) { if (drag && e.pointerId === drag.id) { drag = null; el.style.cursor = "grab"; } }
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (k) { el.addEventListener(k, drop); });
    el.addEventListener("dblclick", function () { turn(yaw0 + Math.round((ty - yaw0) / 6.283185) * 6.283185, .13); });
    el.addEventListener("keydown", function (e) {
      var k = { ArrowLeft: [-.25, 0], ArrowRight: [.25, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }[e.key];
      if (k) { e.preventDefault(); turn(ty + k[0], tp + k[1]); }
    });
    if (!still && window.IntersectionObserver) new IntersectionObserver(function (x) { on = x[0].isIntersecting; if (on && !raf) raf = requestAnimationFrame(frame); }).observe(el);
    if (still) addEventListener("resize", function () { frame(0); });
    frame(0);
  }
  Array.prototype.forEach.call(document.querySelectorAll(".knight__stage"), start);
})();
