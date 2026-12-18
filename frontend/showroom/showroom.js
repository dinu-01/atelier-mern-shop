import './showroom.css';
import { DATA, ASSETS as MEN_ASSETS, WOMEN_ASSETS, KIDS_ASSETS } from './scene-data.js';
const requestedFlow = new URLSearchParams(location.search).get('flow');
const flow = ['men', 'women', 'kids'].includes(requestedFlow) ? requestedFlow : 'men';
const women = flow === 'women',
  kids = flow === 'kids';
const ASSETS = { ...MEN_ASSETS, ...(women ? WOMEN_ASSETS : kids ? KIDS_ASSETS : {}) };
const theme = {
  men: { title: 'MEN’S FLOW', number: '01', collection: 'men’s', subtitle: 'WALK. DISCOVER. WEAR.' },
  women: { title: 'WOMEN’S FLOW', number: '02', collection: 'women’s', subtitle: 'WALK. DISCOVER. WEAR.' },
  kids: {
    title: 'CHILDREN’S FLOW',
    number: '03',
    collection: 'children’s',
    subtitle: 'PLAY. EXPLORE. GROW.',
  },
}[flow];
if (flow !== 'men') {
  document.documentElement.dataset.flow = flow;
  document.title = 'ATELIER — ' + theme.title;
  document.querySelector('.top .mini').textContent = theme.title;
  document.querySelector('.intro .mini').textContent = 'FLOW ' + theme.number;
  document.querySelector('.intro h1').textContent = theme.title;
  document.querySelector('.intro p').textContent = theme.subtitle;
  document.getElementById('loader').textContent = 'ENTERING ' + theme.title;
}
const $ = (id) => document.getElementById(id),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  money = (v) => 'Rs. ' + v.toLocaleString('en-LK');
const cv = $('view'),
  rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let current = 0,
  target = 0,
  yaw = 0,
  yawTarget = 0,
  hover = -1,
  renderer = null,
  raf = 0;
const { W, H, D } = DATA;
let products = [],
  rows = 1,
  length = 2 * D,
  maxTravel = D;
let enabled = true,
  fallbackMode = false,
  loading = false,
  last = 0,
  glCanvas = null,
  switching = false;
let pageProgress = 0,
  focusIndex = -1,
  initialFocus;
const send = (type, payload = {}) => parent.postMessage({ type, ...payload }, location.origin);
function openProduct(p) {
  if (p) send('atelier-showroom-open', { id: p.id, focusId: products[focusIndex]?.id });
}
function fallback() {
  pause();
  renderer = null;
  fallbackMode = true;
  send('atelier-showroom-error');
}
function prepareImage(image, colourHex) {
  const ratio = Math.min(
    1,
    (innerWidth < 700 ? 640 : 1024) / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const w = Math.max(1, Math.round(image.naturalWidth * ratio));
  const h = Math.max(1, Math.round(image.naturalHeight * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, w, h);
  let pixels;
  try {
    pixels = ctx.getImageData(0, 0, w, h);
  } catch {
    return image;
  }
  const d = pixels.data,
    n = w * h;
  let transparent = false;
  for (let i = 3; i < d.length; i += 4)
    if (d[i] < 20) {
      transparent = true;
      break;
    }
  const dark =
    /^#[0-9a-f]{6}$/i.test(colourHex || '') &&
    [1, 3, 5].map((i) => parseInt(colourHex.slice(i, i + 2), 16)).reduce((a, b) => a + b, 0) / 3 < 125;
  const white = (i) => d[4 * i] >= 248 && d[4 * i + 1] >= 248 && d[4 * i + 2] >= 248 && d[4 * i + 3] > 245;
  if (!transparent && dark && white(0) && white(w - 1) && white(n - w) && white(n - 1)) {
    const visited = new Uint8Array(n),
      queue = new Int32Array(n);
    let head = 0,
      tail = 0;
    const push = (i) => {
      if (!visited[i] && white(i)) {
        visited[i] = 1;
        queue[tail++] = i;
      }
    };
    for (let x = 0; x < w; x++) {
      push(x);
      push(n - w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (head < tail) {
      const i = queue[head++],
        x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < n - w) push(i + w);
    }
    if (tail > n * 0.08 && tail < n * 0.8) {
      for (let i = 0; i < tail; i++) d[queue[i] * 4 + 3] = 0;
      ctx.putImageData(pixels, 0, 0);
      transparent = true;
    }
  }
  if (!transparent) return canvas;
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 25) {
        minX = Math.min(x, minX);
        minY = Math.min(y, minY);
        maxX = Math.max(x, maxX);
        maxY = Math.max(y, maxY);
      }
  if (maxX < minX || maxY < minY) return image;
  minX = Math.max(0, minX - 3);
  minY = Math.max(0, minY - 3);
  maxX = Math.min(w - 1, maxX + 3);
  maxY = Math.min(h - 1, maxY + 3);
  const crop = document.createElement('canvas');
  crop.width = maxX - minX + 1;
  crop.height = maxY - minY + 1;
  crop.getContext('2d').drawImage(canvas, minX, minY, crop.width, crop.height, 0, 0, crop.width, crop.height);
  return crop;
}
function initGL() {
  glCanvas = document.createElement('canvas');
  glCanvas.className = 'hardware-view';
  glCanvas.setAttribute('aria-hidden', 'true');
  cv.before(glCanvas);
  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    software(new Error('WebGL context lost'));
  });
  const gl = glCanvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) throw Error('WebGL unavailable');
  const vs = `attribute vec3 pos;attribute vec2 uv;uniform vec3 cam;uniform vec2 ang;uniform vec2 scale;varying vec2 v;varying float dist;void main(){vec3 q=pos-cam;float x=cos(ang.x)*q.x-sin(ang.x)*q.z;float z=sin(ang.x)*q.x+cos(ang.x)*q.z;float y=q.y;float y2=cos(ang.y)*y-sin(ang.y)*z;float z2=sin(ang.y)*y+cos(ang.y)*z;dist=-z2;gl_Position=vec4(x*scale.x,y2*scale.y,-1.004*z2-.2004,-z2);v=uv;}`;
  const fs = `precision mediump float;uniform sampler2D tex;uniform float opacity;uniform float bright;varying vec2 v;varying float dist;void main(){vec4 c=texture2D(tex,v);if(c.a<.045)discard;vec3 rgb=c.rgb*bright;float fog=smoothstep(17.0,45.0,dist);gl_FragColor=vec4(mix(rgb,vec3(.14,.12,.10),fog),c.a*opacity);}`;
  function shader(t, s) {
    const sh = gl.createShader(t);
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const pr = gl.createProgram();
  gl.attachShader(pr, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const loc = {};
  for (const x of ['cam', 'ang', 'scale', 'tex', 'opacity', 'bright']) loc[x] = gl.getUniformLocation(pr, x);
  for (const x of ['pos', 'uv']) loc[x] = gl.getAttribLocation(pr, x);
  gl.enableVertexAttribArray(loc.pos);
  gl.enableVertexAttribArray(loc.uv);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0.095, 0.08, 0.065, 1);
  gl.uniform1i(loc.tex, 0);
  const tex = {};
  function load(name) {
    return new Promise((res, rej) => {
      const im = new Image();
      const done = (im) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        tex[name] = t;
        res();
      };
      if (prepared.has(name)) {
        try {
          done(prepared.get(name));
        } catch (e) {
          rej(e);
        }
      } else {
        im.onload = () => {
          try {
            done(im);
          } catch (e) {
            rej(e);
          }
        };
        im.onerror = rej;
        im.src = ASSETS[name];
      }
    });
  }
  const batches = new Map();
  function addQuad(arr, p) {
    const uv = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) arr.push(...p[k], ...uv[k]);
  }
  function buffer(data, name, id = -1) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { b, n: data.length / 5, name, id };
  }
  for (let r = 0; r <= rows; r++)
    for (const s of DATA.surfaces) {
      if (!batches.has(s.mat)) batches.set(s.mat, []);
      addQuad(
        batches.get(s.mat),
        s.p.map((v) => [v[0], v[1], v[2] - r * D]),
      );
    }
  batches.set('end', []);
  addQuad(batches.get('end'), [
    [-W, H, -length],
    [W, H, -length],
    [W, 0, -length],
    [-W, 0, -length],
  ]);
  const solids = [...batches].map(([n, v]) => buffer(v, n + '.jpg'));
  const garments = [],
    shadows = [],
    hit = [];
  for (let i = 0; i < products.length; i++) {
    const p = products[i],
      side = i % 2 ? 1 : -1,
      z = -centerZ(i),
      center = [side * (W - 0.21), 1.67, z],
      angle = -side * (Math.PI / 2 - 0.34),
      hh = 1.12,
      ww = hh * p.ratio;
    const right = [Math.cos(angle), 0, -Math.sin(angle)],
      norm = [Math.sin(angle), 0, Math.cos(angle)];
    function point(u, v, depth = 0) {
      return [
        center[0] + right[0] * u + norm[0] * depth,
        center[1] + v,
        center[2] + right[2] * u + norm[2] * depth,
      ];
    }
    const arr = [];
    const steps = 10;
    function vertex(u, v) {
      const b = 0.075 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      return [...point((u - 0.5) * ww, (0.5 - v) * hh, b), u, v];
    }
    for (let y = 0; y < steps; y++)
      for (let x = 0; x < steps; x++) {
        const u = x / steps,
          v = y / steps,
          U = (x + 1) / steps,
          V = (y + 1) / steps;
        const pts = [vertex(u, v), vertex(U, v), vertex(U, V), vertex(u, V)];
        for (const k of [0, 1, 2, 0, 2, 3]) arr.push(...pts[k]);
      }
    garments.push(buffer(arr, p.image, i));
    hit.push({ center, normal: norm, right, ww, hh });
    const sh = [];
    const xx = side * (W - 0.009);
    addQuad(sh, [
      [xx, 2.38, z + 0.78],
      [xx, 2.38, z - 0.78],
      [xx, 0.88, z - 0.78],
      [xx, 0.88, z + 0.78],
    ]);
    shadows.push(buffer(sh, 'shadow.png', i));
  }
  function draw(b, opacity = 1, bright = 1) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.b);
    gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 20, 12);
    gl.bindTexture(gl.TEXTURE_2D, tex[b.name]);
    gl.uniform1f(loc.opacity, opacity);
    gl.uniform1f(loc.bright, bright);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  }
  let cam = [0, 1.65, -0.25],
    sx = 1,
    sy = 1;
  function resize() {
    const d = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.5 : 1.75),
      w = Math.round(innerWidth * d),
      h = Math.round(innerHeight * d);
    if (glCanvas.width !== w || glCanvas.height !== h) {
      glCanvas.width = w;
      glCanvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const aspect = w / h;
    sy = viewScale(aspect);
    sx = sy / aspect;
  }
  function frame() {
    resize();
    cam = [0, 1.65, -0.25 - current];
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(loc.cam, cam);
    gl.uniform2f(loc.ang, yaw, 0);
    gl.uniform2f(loc.scale, sx, sy);
    for (const b of solids) draw(b);
    gl.depthMask(false);
    for (const b of shadows) draw(b, 0.8);
    gl.depthMask(true);
    for (const b of garments) draw(b, 1, b.id === hover ? 1.12 : 1);
  }
  function pick(x, y) {
    const nx = (x / innerWidth) * 2 - 1,
      ny = 1 - (y / innerHeight) * 2;
    const vx = nx / sx,
      vy = ny / sy,
      vz = -1,
      dx = Math.cos(yaw) * vx + Math.sin(yaw) * vz,
      dz = -Math.sin(yaw) * vx + Math.cos(yaw) * vz;
    let best = Infinity,
      idx = -1;
    for (let i = 0; i < hit.length; i++) {
      const h = hit[i],
        n = h.normal,
        den = n[0] * dx + n[2] * dz;
      if (Math.abs(den) < 1e-5) continue;
      const t = (n[0] * (h.center[0] - cam[0]) + n[2] * (h.center[2] - cam[2])) / den;
      if (t <= 0 || t > best) continue;
      const rx = cam[0] + dx * t - h.center[0],
        ry = cam[1] + vy * t - h.center[1],
        rz = cam[2] + dz * t - h.center[2];
      if (alphaHit(i, (rx * h.right[0] + rz * h.right[2]) / h.ww + 0.5, 0.5 - ry / h.hh)) {
        best = t;
        idx = i;
      }
    }
    return idx;
  }
  return Promise.all(Object.keys(ASSETS).map(load)).then(() => ({ frame, pick }));
}
function initSoftware() {
  const ctx = cv.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  const images = {};
  const load = Object.entries(ASSETS).map(
    ([k, src]) =>
      new Promise((resolve, reject) => {
        if (prepared.has(k)) {
          images[k] = prepared.get(k);
          resolve();
          return;
        }
        const im = new Image();
        im.onload = () => {
          images[k] = im;
          resolve();
        };
        im.onerror = reject;
        im.src = src;
      }),
  );
  const faces = [],
    hit = [];
  function add(mat, p, sub = 1, id = -1, opacity = 1) {
    const lerp = (u, v) =>
      p[0].map(
        (_, i) =>
          (1 - u) * (1 - v) * p[0][i] + u * (1 - v) * p[1][i] + u * v * p[2][i] + (1 - u) * v * p[3][i],
      );
    for (let y = 0; y < sub; y++)
      for (let x = 0; x < sub; x++) {
        const u = x / sub,
          v = y / sub,
          U = (x + 1) / sub,
          V = (y + 1) / sub;
        faces.push({
          mat,
          id,
          opacity,
          v: [
            [u, v],
            [U, v],
            [U, V],
            [u, V],
          ].map(([u, v]) => [...lerp(u, v), u, v]),
        });
      }
  }
  for (let r = 0; r <= rows; r++)
    for (const s of DATA.surfaces) {
      const pts = s.p.map((v) => [v[0], v[1], v[2] - r * D]);
      add(
        s.mat + '.jpg',
        pts,
        ['limestone', 'marble', 'ceiling'].includes(s.mat) ? (innerWidth < 700 ? 5 : 8) : 1,
      );
    }
  add(
    'end.jpg',
    [
      [-W, H, -length],
      [W, H, -length],
      [W, 0, -length],
      [-W, 0, -length],
    ],
    6,
  );
  for (let i = 0; i < products.length; i++) {
    const p = products[i],
      side = i % 2 ? 1 : -1,
      z = -centerZ(i),
      center = [side * (W - 0.21), 1.67, z],
      angle = -side * (Math.PI / 2 - 0.34),
      hh = 1.12,
      ww = hh * p.ratio,
      right = [Math.cos(angle), 0, -Math.sin(angle)],
      norm = [Math.sin(angle), 0, Math.cos(angle)];
    const point = (u, v) => [center[0] + right[0] * u, center[1] + v, center[2] + right[2] * u];
    add(
      p.image,
      [point(-ww / 2, hh / 2), point(ww / 2, hh / 2), point(ww / 2, -hh / 2), point(-ww / 2, -hh / 2)],
      6,
      i,
    );
    hit.push({ center, normal: norm, right, ww, hh });
    const xx = side * (W - 0.009);
    add(
      'shadow.png',
      [
        [xx, 2.38, z + 0.78],
        [xx, 2.38, z - 0.78],
        [xx, 0.88, z - 0.78],
        [xx, 0.88, z + 0.78],
      ],
      3,
      -1,
      0.8,
    );
  }
  let cw = 1,
    ch = 1,
    focal = 1,
    camZ = -0.25,
    lastC = NaN,
    lastY = NaN,
    lastHover = -2;
  function clip(poly) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length],
        ai = a[2] >= 0.16,
        bi = b[2] >= 0.16;
      if (ai) out.push(a);
      if (ai !== bi) {
        const t = (0.16 - a[2]) / (b[2] - a[2]);
        out.push(a.map((v, k) => v + t * (b[k] - v)));
      }
    }
    return out;
  }
  function tri(im, a, b, c, opacity) {
    const ax = a[0],
      ay = a[1],
      bx = b[0],
      by = b[1],
      cx = c[0],
      cy = c[1],
      u0 = a[3] * im.width,
      v0 = a[4] * im.height,
      u1 = b[3] * im.width,
      v1 = b[4] * im.height,
      u2 = c[3] * im.width,
      v2 = c[4] * im.height;
    const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (Math.abs(d) < 1e-6) return;
    const A = ((bx - ax) * (v2 - v0) - (cx - ax) * (v1 - v0)) / d,
      C = ((cx - ax) * (u1 - u0) - (bx - ax) * (u2 - u0)) / d,
      B = ((by - ay) * (v2 - v0) - (cy - ay) * (v1 - v0)) / d,
      Dd = ((cy - ay) * (u1 - u0) - (by - ay) * (u2 - u0)) / d;
    ctx.save();
    ctx.beginPath();
    const mx = (ax + bx + cx) / 3,
      my = (ay + by + cy) / 3;
    for (const [i, p] of [
      [0, a],
      [1, b],
      [2, c],
    ]) {
      const dx = p[0] - mx,
        dy = p[1] - my,
        dl = Math.hypot(dx, dy) || 1;
      ctx[i ? 'lineTo' : 'moveTo'](p[0] + (dx / dl) * 1.5, p[1] + (dy / dl) * 1.5);
    }
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = opacity;
    ctx.setTransform(A, B, C, Dd, ax - A * u0 - C * v0, ay - B * u0 - Dd * v0);
    ctx.drawImage(im, 0, 0);
    ctx.restore();
  }
  function frame() {
    const w = innerWidth,
      h = innerHeight,
      dpr = Math.min(devicePixelRatio || 1, 1.25),
      nw = Math.round(w * dpr),
      nh = Math.round(h * dpr),
      changed = cv.width !== nw || cv.height !== nh;
    if (!changed && current === lastC && yaw === lastY && lastHover === hover) return;
    lastC = current;
    lastY = yaw;
    lastHover = hover;
    if (changed) {
      cv.width = nw;
      cv.height = nh;
    }
    cw = nw;
    ch = nh;
    focal = (ch / 2) * viewScale(w / h);
    camZ = -0.25 - current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d1915';
    ctx.fillRect(0, 0, cw, ch);
    const cs = Math.cos(yaw),
      sn = Math.sin(yaw),
      visible = [];
    for (const f of faces) {
      if (f.v.every((v) => v[2] < camZ - 35) || f.v.every((v) => v[2] > camZ + 3)) continue;
      let vs = f.v.map(([x, y, z, u, v]) => {
        z -= camZ;
        return [cs * x - sn * z, y - 1.65, -(sn * x + cs * z), u, v];
      });
      vs = clip(vs);
      if (vs.length < 3) continue;
      const depth = vs.reduce((s, v) => s + v[2], 0) / vs.length;
      vs = vs.map(([x, y, z, u, v]) => [cw / 2 + (x * focal) / z, ch / 2 - (y * focal) / z, z, u, v]);
      if (
        vs.every((v) => v[0] < 0) ||
        vs.every((v) => v[0] > cw) ||
        vs.every((v) => v[1] < 0) ||
        vs.every((v) => v[1] > ch)
      )
        continue;
      visible.push({ f, vs, depth });
    }
    // Coplanar shadows and garments belong over the wall, even where the
    // average depth of a large wall triangle crosses a smaller garment face.
    const layer = f => f.id >= 0 ? 2 : f.mat === 'shadow.png' ? 1 : 0;
    visible.sort((a, b) => layer(a.f) - layer(b.f) || b.depth - a.depth);
    for (const { f, vs } of visible) {
      for (let i = 1; i < vs.length - 1; i++) tri(images[f.mat], vs[0], vs[i], vs[i + 1], f.opacity);
    }
  }
  function pick(x, y) {
    const dx0 = ((x / innerWidth - 0.5) * cw) / focal,
      dy = ((0.5 - y / innerHeight) * ch) / focal,
      dx = Math.cos(yaw) * dx0 - Math.sin(yaw),
      dz = -Math.sin(yaw) * dx0 - Math.cos(yaw);
    let best = Infinity,
      idx = -1;
    for (let i = 0; i < hit.length; i++) {
      const h = hit[i],
        n = h.normal,
        den = n[0] * dx + n[2] * dz;
      if (Math.abs(den) < 1e-5) continue;
      const t = (n[0] * h.center[0] + n[2] * (h.center[2] - camZ)) / den;
      if (t <= 0 || t > best) continue;
      const rx = dx * t - h.center[0],
        ry = 1.65 + dy * t - h.center[1],
        rz = camZ + dz * t - h.center[2];
      if (alphaHit(i, (rx * h.right[0] + rz * h.right[2]) / h.ww + 0.5, 0.5 - ry / h.hh)) {
        idx = i;
        best = t;
      }
    }
    return idx;
  }
  return Promise.all(load).then(() => ({ frame, pick }));
}

// Page scroll controls distance. A side turn finds a real garment on that wall.
// Mobile panning and ray picking share the very same camera and projection.
const rowOf = (i) => Math.floor(i / 2) + 1;
const wall = (i) => (i % 2 ? -1 : 1); // Positive yaw looks to the left.
const centerZ = (i) => (rowOf(i) + 0.45) * D;
const nowRow = () => clamp(Math.ceil(target / D - 0.015), 1, rows);
function viewScale(aspect) {
  // Keep the first pair inside a narrow viewport, then zoom in as the camera turns.
  const forward = Math.min(1 / Math.tan(((aspect < 1 ? 78 : 61) * Math.PI) / 360), aspect / 0.77);
  const closeUp = Math.min(innerHeight < 420 ? 1.52 : 1.96, aspect * 2.7);
  return forward + (closeUp - forward) * clamp(Math.abs(yaw) / 1.1, 0, 1);
}
function faceAngle(i) {
  return wall(i) * Math.atan2(W - 0.21, centerZ(i) - 0.25 - current);
}
function clearHover() {
  hover = -1;
  cv.style.cursor = '';
  $('tip').hidden = true;
}
function selectPiece(index) {
  focusIndex = index;
  const product = products[index];
  $('intro').hidden = !!product;
  $('product').hidden = !product;
  $('hint').hidden = !!product;
  $('left').setAttribute('aria-pressed', String(!!product && wall(index) === 1));
  $('right').setAttribute('aria-pressed', String(!!product && wall(index) === -1));
  if (product) {
    $('product-name').textContent = product.name;
    $('price').textContent = money(product.price);
  }
  clearHover();
}
function lookForward() {
  selectPiece(-1);
  yawTarget = 0;
  resume();
}
function goTo(stop, index = -1) {
  if (!renderer) return;
  if (stop < 0 || stop > rows || !products.length) {
    send('atelier-showroom-walk', { progress: stop <= 0 ? -1 : 2 });
    return;
  }
  selectPiece(index);
  yawTarget = 0;
  target = stop * D;
  send('atelier-showroom-walk', { progress: stop / rows });
  resume();
}
function turn(side) {
  if (!renderer || !products.length) return;
  const column = side === 1 ? 0 : 1;
  if (products.length <= column) return lookForward();
  const row = Math.min(nowRow(), Math.ceil((products.length - column) / 2));
  goTo(row, (row - 1) * 2 + column);
}
function step(dir) {
  if (focusIndex >= 0) {
    const i = focusIndex + dir;
    if (products[i]) return goTo(rowOf(i), i);
    return goTo(dir > 0 ? rows + 1 : 0);
  }
  const z = target / D;
  const dest = dir > 0 ? Math.floor(z + 0.005) + 1 : Math.ceil(z - 0.005) - 1;
  // The buttons offer an alternate route through every item, including odd rows.
  if (dest > 0 && dest <= rows && products.length) {
    const left = (dest - 1) * 2;
    return goTo(dest, dir > 0 ? left : Math.min(left + 1, products.length - 1));
  }
  goTo(dest);
}
function scrollToProgress(progress) {
  progress = clamp(progress, 0, 1);
  pageProgress = progress;
  if (!renderer) return;
  const z = progress * maxTravel;
  // Rounding to a physical page pixel must not cancel a turn made with buttons.
  if (Math.abs(z - target) < 0.012) return;
  if (down) down.axis = 'y';
  if (focusIndex >= 0) selectPiece(-1);
  clearHover();
  target = z;
  // Keep the last garment in sight instead of walking into an empty end wall.
  const end = clamp((z - maxTravel + D * 0.84) / (D * 0.84), 0, 1);
  yawTarget = products.length ? end * end * (3 - 2 * end) * 1.1 : 0;
  if (end === 1 && products.length) selectPiece((rows - 1) * 2);
  resume();
}
function renderHUD() {
  const percentage = Math.round((current / maxTravel) * 100);
  const label = products.length + (products.length === 1 ? ' PIECE' : ' PIECES') + ' / ' + percentage + '%';
  if ($('count').textContent !== label) $('count').textContent = label;
  $('fill').style.transform = 'scaleX(' + current / maxTravel + ')';
  $('intro').style.opacity = String(clamp(1 - current / 1.9 - Math.abs(yaw) * 2, 0, 1));
}
function loop(t) {
  raf = 0;
  const dt = clamp((t - last) / 1000, 0.001, 0.065);
  last = t;
  const damping = rm ? 1 : 1 - Math.exp(-dt * (down?.axis === 'x' ? 32 : 14));
  current += (target - current) * damping;
  if (Math.abs(target - current) < 0.002) current = target;
  if (focusIndex >= 0) yawTarget = faceAngle(focusIndex);
  yaw += (yawTarget - yaw) * damping;
  if (Math.abs(yawTarget - yaw) < 0.0005) yaw = yawTarget;
  try {
    renderer.frame();
  } catch (e) {
    if (glCanvas) software(e);
    else fallback();
    return;
  }
  renderHUD();
  // Idle galleries must not keep the GPU or the software renderer busy.
  if (current !== target || yaw !== yawTarget) raf = requestAnimationFrame(loop);
}
function pause() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}
function resume() {
  if (enabled && !document.hidden && renderer && !fallbackMode && !raf) {
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
}
function start(r) {
  renderer = r;
  current = target = pageProgress * maxTravel;
  const saved = products.findIndex((p) => p.id === initialFocus);
  selectPiece(saved);
  yaw = yawTarget = saved >= 0 ? faceAngle(saved) : 0;
  $('left').disabled = products.length < 1;
  $('right').disabled = products.length < 2;
  $('front').parentElement.hidden = !products.length;
  $('hint').hidden = !products.length || saved >= 0;
  r.frame();
  renderHUD();
  $('loader').hidden = true;
  resume();
}
function software(e) {
  if (switching) return;
  switching = true;
  pause();
  initialFocus = products[focusIndex]?.id;
  renderer = null;
  console.warn('Using software 3D renderer', e);
  glCanvas?.remove();
  glCanvas = null;
  try {
    initSoftware().then(start).catch(fallback);
  } catch {
    fallback();
  }
}

// Exact visible pixels win. Around small or transparent silhouettes, accept
// the nearest projected garment within a finger-sized target, never a blank wall.
function pickTouch(x, y) {
  const exact = renderer.pick(x, y);
  if (exact >= 0) return exact;
  const focal = (innerHeight * viewScale(innerWidth / innerHeight)) / 2;
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  let best = Infinity,
    result = -1;
  for (let i = 0; i < products.length; i++) {
    const px = -wall(i) * (W - 0.21),
      depth = centerZ(i) - 0.25 - current;
    const dz = depth * cs - px * sn;
    if (dz <= 0.75) continue;
    const sx = innerWidth / 2 + ((cs * px + sn * depth) * focal) / dz;
    const sy = innerHeight / 2 - (0.02 * focal) / dz;
    const hw =
      (0.56 * products[i].ratio * focal * Math.abs(Math.sin(0.34) * depth + Math.cos(0.34) * (W - 0.21))) /
      (dz * dz);
    const hh = (0.56 * focal) / dz;
    if (sx + hw < 0 || sx - hw > innerWidth) continue;
    const dx = Math.abs(x - sx),
      dy = Math.abs(y - sy);
    if (dx > Math.max(24, hw + 9) || dy > Math.max(24, hh + 9)) continue;
    const score = Math.hypot(dx, dy);
    if (score < best) {
      best = score;
      result = i;
    }
  }
  return result;
}
let down = null;
cv.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) {
    cancelDrag();
    return;
  }
  if (e.button !== 0 || !renderer || !products.length) return;
  const touch = e.pointerType !== 'mouse';
  down = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    start: yaw,
    axis: null,
    touch,
    hit: touch ? pickTouch(e.clientX, e.clientY) : renderer.pick(e.clientX, e.clientY),
  };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', (e) => {
  if (!renderer || fallbackMode) return;
  if (down) {
    if (e.pointerId !== down.id) return;
    const dx = e.clientX - down.x,
      dy = e.clientY - down.y;
    if (!down.axis) {
      if (Math.hypot(dx, dy) < (down.touch ? 10 : 5)) return;
      down.axis = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y';
      if (down.axis === 'x') selectPiece(-1);
    }
    if (down.axis === 'x') {
      yawTarget = clamp(down.start + (dx / innerWidth) * 3.1, -1.42, 1.42);
      resume();
    }
    return;
  }
  if (e.pointerType !== 'mouse' || !matchMedia('(hover: hover)').matches) return;
  const h = renderer.pick(e.clientX, e.clientY);
  if (h !== hover) {
    hover = h;
    resume();
  }
  cv.style.cursor = h >= 0 ? 'pointer' : '';
  const tip = $('tip');
  tip.hidden = h < 0;
  if (h >= 0) {
    const small = document.createElement('small');
    small.textContent = money(products[h].price) + ' · View product';
    tip.replaceChildren(document.createTextNode(products[h].name), small);
    tip.style.left = clamp(e.clientX + 15, 4, innerWidth - 210) + 'px';
    tip.style.top = Math.min(e.clientY + 15, innerHeight - 85) + 'px';
  }
});
cv.addEventListener('pointerup', (e) => {
  if (!down || down.id !== e.pointerId || !renderer) return;
  const gesture = down;
  down = null;
  const dx = e.clientX - gesture.x,
    dy = e.clientY - gesture.y;
  if (gesture.axis === 'x') {
    if (
      Math.abs(yawTarget) < 0.24 ||
      (Math.abs(gesture.start) > 0.75 &&
        Math.sign(dx) !== Math.sign(gesture.start) &&
        Math.abs(yawTarget) < 0.6)
    )
      lookForward();
    else turn(Math.sign(yawTarget));
  } else if (!gesture.axis && Math.hypot(dx, dy) < (gesture.touch ? 10 : 5)) {
    const index =
      gesture.hit >= 0
        ? gesture.hit
        : gesture.touch
          ? pickTouch(e.clientX, e.clientY)
          : renderer.pick(e.clientX, e.clientY);
    if (index >= 0) openProduct(products[index]);
  }
});
function cancelDrag() {
  if (down?.axis === 'x') lookForward();
  down = null;
}
cv.addEventListener('pointercancel', cancelDrag);
cv.addEventListener('lostpointercapture', cancelDrag);
cv.addEventListener('pointerleave', () => {
  if (!down && hover >= 0) {
    clearHover();
    resume();
  }
});
window.addEventListener('keydown', (e) => {
  if (fallbackMode || !renderer || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.tagName === 'BUTTON' && ['Enter', ' '].includes(e.key)) return;
  const actions = {
    ArrowLeft: () => turn(1),
    ArrowRight: () => turn(-1),
    Escape: lookForward,
    ArrowUp: () => step(-1),
    ArrowDown: () => step(1),
    PageUp: () => step(-1),
    PageDown: () => step(1),
    Home: () => goTo(0),
    End: () => goTo(rows),
    ' ': () => step(e.shiftKey ? -1 : 1),
    Enter: () => openProduct(products[focusIndex]),
  };
  if (Object.hasOwn(actions, e.key)) {
    e.preventDefault();
    actions[e.key]();
  }
});
$('left').onclick = () => turn(1);
$('right').onclick = () => turn(-1);
$('front').onclick = lookForward;
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('product').onclick = () => openProduct(products[focusIndex]);
window.addEventListener('resize', resume);
window.addEventListener('pagehide', pause);
window.addEventListener('pageshow', resume);
document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
const prepared = new Map(),
  alphaCache = new Map();
function alphaHit(i, u, v) {
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  const p = products[i],
    im = prepared.get(p.image);
  if (!im) return false;
  try {
    let a = alphaCache.get(p.image);
    if (!a) {
      a = im.getContext('2d').getImageData(0, 0, im.width, im.height);
      alphaCache.set(p.image, a);
    }
    return a.data[(Math.floor(v * a.height) * a.width + Math.floor(u * a.width)) * 4 + 3] > 32;
  } catch {
    return true;
  }
}

async function loadProduct(p, i) {
  try {
    const im = new Image();
    if (new URL(p.frontImage, location.href).origin !== location.origin && !p.frontImage.startsWith('data:'))
      im.crossOrigin = 'anonymous';
    await new Promise((ok, no) => {
      const timer = setTimeout(() => no(Error('Image timeout')), 12000);
      im.onload = () => {
        clearTimeout(timer);
        ok();
      };
      im.onerror = () => {
        clearTimeout(timer);
        no(Error('Image unavailable'));
      };
      im.src = p.frontImage;
    });
    const image = prepareImage(im, p.colourHex);
    const key = 'live-' + i;
    prepared.set(key, image);
    ASSETS[key] = p.frontImage;
    return { ...p, image: key, ratio: image.width / image.height };
  } catch (e) {
    console.warn('Product front image unavailable:', p.id);
    send('atelier-showroom-image-error', { id: p.id });
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 640;
    const x = c.getContext('2d');
    x.fillStyle = '#332a21';
    x.fillRect(10, 10, 492, 620);
    x.strokeStyle = '#c7a879';
    x.lineWidth = 3;
    x.strokeRect(12, 12, 488, 616);
    x.fillStyle = '#f5f1e9';
    x.textAlign = 'center';
    x.font = '26px Georgia';
    x.fillText('ATELIER', 256, 220);
    x.font = '20px Arial';
    x.fillText('IMAGE UNAVAILABLE', 256, 290);
    x.font = '17px Arial';
    x.fillText('View product', 256, 350);
    const key = 'live-' + i;
    prepared.set(key, c);
    ASSETS[key] = '';
    return { ...p, image: key, ratio: c.width / c.height, missingImage: true };
  }
}

async function receive({ items, progress, focusId }) {
  if (loading || renderer || fallbackMode) return;
  loading = true;
  pageProgress = clamp(Number(progress) || 0, 0, 1);
  initialFocus = focusId;
  const ids = new Set();
  const next = (Array.isArray(items) ? items : []).filter(
    (p) => p && p.id && p.slug && p.frontImage && !ids.has(p.id) && ids.add(p.id),
  );
  try {
    for (let i = 0; i < next.length; i += 4) {
      products.push(...(await Promise.all(next.slice(i, i + 4).map((p, j) => loadProduct(p, i + j)))));
    }
    if (!products.length) $('intro').querySelector('p').textContent = 'NEW PIECES COMING SOON';
    rows = Math.max(1, Math.ceil(products.length / 2));
    length = (rows + 1) * D;
    maxTravel = rows * D;
    try {
      initGL().then(start).catch(software);
    } catch (e) {
      software(e);
    }
  } catch {
    fallback();
  }
}
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.source !== parent || !e.data) return;
  const m = e.data;
  if (m.type === 'atelier-showroom-ping') send('atelier-showroom-ready');
  if (m.type === 'atelier-showroom-products') receive(m);
  if (m.type === 'atelier-showroom-progress' && Number.isFinite(m.progress)) scrollToProgress(m.progress);
  if (m.type === 'atelier-showroom-visibility') {
    enabled = !!m.visible;
    if (enabled) resume();
    else {
      cancelDrag();
      clearHover();
      pause();
    }
  }
});
send('atelier-showroom-ready');
