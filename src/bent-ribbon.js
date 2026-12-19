/*!
 * Bent ribbon carousel — by Alessio Lavigna (https://alessiolavigna.com)
 * MIT License. Please credit the creator in your legal pages with a link to https://alessiolavigna.com
 *
 * An endless image strip that bends with speed (forward: waist in, backward: waist out),
 * flat white ASCII characters on the darkest parts of each photo, and a detail view where the
 * image flies from its card to a panel. No libraries: WebGL 2 for the strip, canvas 2D for the detail.
 *
 * Configure with window.BENT_RIBBON = { items: [{ src, title, video }], settings: { ... } } before this script.
 */
(() => {
  // ---------- settings ----------
  const CFG = window.BENT_RIBBON || {};
  const T = { cell: 4, contrast: 1, bright: .07, amount: .27, alpha: .49, bend: .16, sense: 2.2, stiff: 90, damp: 13, auto: .12, glide: 1.35, ...CFG.settings };
  // items: [{ src: 'media/01.webp', title: 'Project', video: false }]
  const ITEMS = (CFG.items || []).filter(it => it && it.src);
  const N = ITEMS.length;
  if (!N) return;
  const NAMES = [];
  // list: 3 names per column, at most 5 columns (the first 15 projects)
  ITEMS.slice(0, 15).forEach((it, i) => { if (i % 3 === 0) NAMES.push([]); NAMES[NAMES.length - 1].push(it.title || 'Project ' + (i + 1)); });
  const page = document.querySelector('.page'), ribbon = document.getElementById('ribbon');
  const mobile = matchMedia('(max-width:700px) and (orientation:portrait)');
  const tablet = matchMedia('(min-width:701px) and (max-width:1100px) and (orientation:portrait)');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');

  // list: entry i belongs to card i
  const listEl = document.getElementById('list'), items = [];
  NAMES.forEach(col => {
    const ul = document.createElement('ul');
    col.forEach(n => { const li = document.createElement('li'); li.textContent = n; li.dataset.i = items.length % N; items.push(li); ul.append(li); });
    listEl.append(ul);
  });
  // one dot that slides from name to name
  const dot = document.createElement('span'); dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true'); listEl.append(dot);
  let dotKey = '';

  // ---------- WebGL ----------
  const canvas = document.createElement('canvas'); ribbon.append(canvas);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) { ribbon.textContent = 'WebGL 2 is not available in this browser.'; return; }
  const prog = gl.createProgram();
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); gl.attachShader(prog, s); };
  sh(gl.VERTEX_SHADER, `#version 300 es
    in vec2 uv;
    uniform vec2 view;      // canvas in px
    uniform vec4 box;       // card: left x, width, half strip height, room for the curve
    out vec2 local; out float screenX;
    void main(){
      float x = box.x + uv.x * box.y;
      float y = (uv.y * 2. - 1.) * (box.z + box.w);
      local = vec2(x - box.x - box.y * .5, y);
      screenX = x;
      gl_Position = vec4(x / view.x * 2. - 1., -y / view.y * 2., 0., 1.);
    }`);
  sh(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    in vec2 local; in float screenX;
    uniform vec2 view;
    uniform vec4 box;
    uniform float curve;       // >0 waist in, <0 waist out (px at the centre)
    uniform sampler2D cover;
    uniform vec2 coverRatio;
    uniform float reveal;
    uniform sampler2D atlas;   // characters in a row, lightest to densest
    uniform float cell, glyphs, glyphLod;
    uniform float contrast, bright, amount, alpha, seed;
    uniform vec3 mouse;        // x, y in the canvas, strength 0..1
    out vec4 color;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      // strip edge: a parabola across the screen, 0 at the sides, largest at the centre
      float xn = screenX / view.x * 2. - 1.;
      float limit = box.z - curve * (1. - xn * xn);
      float inside = clamp((limit - abs(local.y)) / fwidth(local.y) + .5, 0., 1.);
      if (inside <= 0.) discard;
      // image covers the whole card: the content is never distorted
      vec2 size = vec2(box.y, 2. * (box.z + box.w));
      vec3 photo = texture(cover, local / size * coverRatio + .5).rgb;
      // ASCII: grid attached to the image; each cell takes the light at its centre
      vec2 sp = local + size * .5;
      vec2 id = floor(sp / cell), inCell = fract(sp / cell);
      vec2 centre = (id + .5) * cell - size * .5;
      vec2 texel = vec2(textureSize(cover, 0)) * coverRatio / size;
      vec3 cc = textureLod(cover, centre / size * coverRatio + .5, log2(max(texel.x, texel.y) * cell)).rgb;
      float lum = clamp((dot(cc, vec3(.299, .587, .114)) - .5) * contrast + .5 + bright, 0., 1.);
      float gi = min(glyphs - 1., floor((1. - lum) * glyphs));   // dark = denser character
      float zone = step(1. - amount, 1. - lum);                  // only the darkest parts
      // mouse: near the pointer whole characters disappear, with a fixed random grain
      vec2 cs = vec2(box.x + box.y * .5 + centre.x, view.y * .5 + centre.y);
      float near = mouse.z * (1. - smoothstep(90., 230., length(cs - mouse.xy)));
      near = step(hash(id * 1.7 + seed * 13.), near);
      zone *= 1. - reveal;                                       // from the list: all fade together
      float a = textureLod(atlas, vec2((gi + inCell.x) / glyphs, inCell.y), glyphLod).a;
      vec3 c = mix(photo, vec3(1.), step(.5, a) * alpha * (1. - near) * zone);   // flat white
      color = vec4(c * inside, inside);
    }`);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return; }
  gl.useProgram(prog);
  const U = Object.fromEntries('view box curve cover coverRatio reveal atlas cell glyphs glyphLod contrast bright amount alpha seed mouse'.split(' ').map(n => [n, gl.getUniformLocation(prog, n)]));
  gl.uniform1i(U.cover, 0); gl.uniform1i(U.atlas, 2);

  // ASCII glyph atlas, drawn once on a canvas
  const RAMP = ' .,:;-~=+*xX#%@', GLYPH = 64;
  {
    const at = document.createElement('canvas'); at.width = GLYPH * RAMP.length; at.height = GLYPH;
    const ax = at.getContext('2d');
    ax.fillStyle = '#fff'; ax.font = `700 ${GLYPH * .8}px ui-monospace, Menlo, Consolas, monospace`; ax.textAlign = 'center'; ax.textBaseline = 'middle';
    [...RAMP].forEach((ch, i) => ax.fillText(ch, i * GLYPH + GLYPH / 2, GLYPH * .55));
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, at);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(U.glyphs, RAMP.length);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'uv'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const tex = (img, video) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (video) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);   // video changes every frame: no mipmaps
    else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    return t;
  };
  const load = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = src; });
  const loadVideo = (src, poster) => new Promise(r => {
    const v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = 'auto'; if (poster) v.poster = poster;
    v.onloadeddata = () => r(v); v.src = src; v.play().catch(() => {});
  });
  const cards = Array.from({ length: N }, (_, i) => ({ i, cover: null, level: 0 }));
  Promise.all(cards.map(async c => {
    const it = ITEMS[c.i], video = it.video || /\.(mp4|webm|mov)$/i.test(it.src);
    if (video) { const v = await loadVideo(it.src, it.poster); c.m = v; c.video = true; c.w = v.videoWidth; c.h = v.videoHeight; }
    else { const m = await load(it.src); c.m = m; c.w = m.naturalWidth; c.h = m.naturalHeight; }
    c.cover = tex(c.m, c.video);
  })).then(() => requestAnimationFrame(frame));

  // ---------- layout (Figma board 1512 × 982) ----------
  let W = 0, H = 0, cw = 0, half = 0, margin = 0, dpr = 1;
  function layout() {
    const pw = page.clientWidth, ph = page.clientHeight, s = Math.min(pw / 1512, ph / 982);
    if (mobile.matches) { half = Math.min(ph * .2, pw * .42); cw = half * 2 * 855 / 554; }
    else if (tablet.matches) { half = Math.min(ph * .17, pw * .3); cw = half * 2 * 855 / 454; }
    else { half = 454 * s / 2; cw = 855.05 * s; }          // strip 454 tall, cards 855 wide
    margin = half * .45;                                     // room for the outward curve
    const h = 2 * (half + margin);
    if (mobile.matches) ribbon.style.top = (ph - 2 * half - ph * .06 - margin) + 'px';
    else if (tablet.matches) ribbon.style.top = (ph - 2 * half - ph * .08 - margin) + 'px';
    else ribbon.style.top = ((376.7 + 150) * s - margin) + 'px';
    ribbon.style.height = h + 'px';
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = pw; H = h;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  layout(); addEventListener('resize', layout); mobile.addEventListener('change', layout); tablet.addEventListener('change', layout);

  // ---------- motion ----------
  let position = 0, target = 0, glide = 0, pointer = null, moved = false, held = false, resumeAt = 0;
  let curve = 0, curveVel = 0, cursor = null, listHover = null, listLi = null, prev = performance.now();
  let openIdx = null, flying = false, mouseK = 0, mouseXY = { x: -9999, y: -9999 };
  function advance(d) { target = position + Math.max(-W, Math.min(W, target - position + d)); resumeAt = performance.now() + 1100; }

  function cardAt(x, y) {
    if (x == null) return null;
    const xn = x / W * 2 - 1, limit = half - curve * (1 - xn * xn);
    if (Math.abs(y - H / 2) > limit) return null;
    const k = Math.floor((x + position) / cw);
    return ((k % N) + N) % N;
  }

  function frame(now) {
    const dt = Math.min((now - prev) / 1000, .04); prev = now;
    if (glide) { const d = Math.exp(-T.glide * dt); target += glide * (1 - d) / T.glide; glide *= d; if (Math.abs(glide) < 3) glide = 0; }
    const hovering = openIdx == null && held && cursor && cardAt(cursor.x, cursor.y) != null;
    window.__cardHover = hovering && !pointer;
    if (openIdx == null && !glide && !pointer && !hovering && listHover == null && now > resumeAt && !reduced.matches) target += cw * T.auto * dt;
    const last = position;
    position += (target - position) * -Math.expm1(-(pointer ? 22 : 10) * dt);
    // speed → target curve; a spring follows it (forward = waist in)
    const speed = (position - last) / Math.max(.001, dt) / cw;
    const goal = reduced.matches ? 0 : half * T.bend * 2 * Math.tanh(speed * T.sense / 2);
    curveVel += ((goal - curve) * T.stiff - curveVel * T.damp) * dt;
    curve += curveVel * dt;
    curve = Math.max(-margin * .98, Math.min(half * .9, curve));

    // active entry: hovered name, hovered card, or the card in the centre
    const active = listHover != null ? listHover : (held && !pointer && cursor ? cardAt(cursor.x, cursor.y) : null);
    const on = active != null ? active : (((Math.floor((W / 2 + position) / cw)) % N) + N) % N;
    const onLi = listLi || items.find(x => Number(x.dataset.i) === on && x.offsetParent);
    items.forEach(li => li.classList.toggle('on', li === onLi));
    if (onLi) {
      const key = onLi.offsetLeft + ',' + onLi.offsetTop;
      if (key !== dotKey) {
        if (!dotKey) { dot.style.transition = 'none'; requestAnimationFrame(() => dot.style.transition = ''); }
        dot.style.transform = 'translate(' + onLi.offsetLeft + 'px,' + onLi.offsetTop + 'px)';
        dot.style.opacity = 1; dotKey = key;
      }
    } else dot.style.opacity = 0;

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.view, W, H);
    gl.uniform1f(U.curve, curve);
    const cellPx = T.cell * (mobile.matches ? .78 : 1);
    gl.uniform1f(U.cell, cellPx);
    gl.uniform1f(U.glyphLod, Math.max(0, Math.log2(GLYPH / (cellPx * dpr))));
    mouseK += ((held && cursor && !pointer && openIdx == null ? 1 : 0) - mouseK) * (1 - Math.exp(-8 * dt));
    if (cursor) mouseXY = cursor;
    gl.uniform3f(U.mouse, mouseXY.x, mouseXY.y, mouseK);
    gl.uniform1f(U.contrast, T.contrast); gl.uniform1f(U.bright, T.bright); gl.uniform1f(U.amount, T.amount); gl.uniform1f(U.alpha, T.alpha);
    const first = Math.floor(position / cw), count = Math.ceil(W / cw) + 1;
    const seen = new Set();
    gl.activeTexture(gl.TEXTURE0);
    for (let k = first; k <= first + count; k++) {
      const c = cards[((k % N) + N) % N];
      if (!c.cover || c.i === openIdx) continue;
      if (!seen.has(c)) {
        seen.add(c);
        if (c.video && c.m.readyState >= 2) { gl.bindTexture(gl.TEXTURE_2D, c.cover); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c.m); }
        const g = c.i === listHover ? 1 : 0;
        c.level += Math.sign(g - c.level) * Math.min(Math.abs(g - c.level), reduced.matches ? 1 : dt / (1600 / 3));
      }
      const x = k * cw - position, bh = 2 * (half + margin), ir = c.w / c.h;
      gl.uniform4f(U.box, x, cw, half, margin);
      gl.uniform2f(U.coverRatio, Math.min(1, cw / bh / ir), Math.min(1, ir * bh / cw));
      gl.uniform1f(U.reveal, c.level * c.level * (3 - 2 * c.level));
      gl.uniform1f(U.seed, c.i * .618 + .37);
      gl.bindTexture(gl.TEXTURE_2D, c.cover);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    requestAnimationFrame(frame);
  }

  // ---------- input ----------
  const rel = e => { const r = ribbon.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  ribbon.onpointerenter = e => { if (e.pointerType === 'mouse') { held = true; cursor = rel(e); } };
  ribbon.onpointerleave = () => { held = false; cursor = null; };
  ribbon.onpointerdown = e => {
    if (pointer || e.button !== 0) return;
    pointer = { id: e.pointerId, last: e.clientX, start: e.clientX, time: e.timeStamp, v: 0 };
    glide = 0; target = position; moved = false; ribbon.setPointerCapture(e.pointerId);
  };
  ribbon.onpointermove = e => {
    if (e.pointerType === 'mouse') cursor = rel(e);
    if (pointer?.id !== e.pointerId) return;
    if (!moved && Math.abs(e.clientX - pointer.start) <= 6) return;
    moved = true; ribbon.classList.add('drag');
    const d = (pointer.last - e.clientX) * 1.25, el = Math.max(1, e.timeStamp - pointer.time);
    pointer.v += (d * 1000 / el - pointer.v) * -Math.expm1(-el / 42);
    advance(d); pointer.last = e.clientX; pointer.time = e.timeStamp;
  };
  ribbon.onpointerup = ribbon.onpointercancel = ribbon.onlostpointercapture = e => {
    if (pointer?.id !== e.pointerId) return;
    if (moved && e.type === 'pointerup' && !reduced.matches) { const l = pointer.v * Math.exp(-(e.timeStamp - pointer.time) / 75), lim = cw * 5; glide = lim * Math.tanh(l / lim); }
    // click without dragging on a card: open the detail
    if (!moved && e.type === 'pointerup' && openIdx == null && !flying) {
      const p = rel(e), idx = cardAt(p.x, p.y);
      if (idx != null) openDetail(idx, Math.floor((p.x + position) / cw));
    }
    pointer = null; ribbon.classList.remove('drag');
  };
  page.addEventListener('wheel', e => {
    if (e.ctrlKey) return; e.preventDefault(); glide = 0;
    const u = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    advance((e.deltaX + e.deltaY) * u);
  }, { passive: false });
  ribbon.onkeydown = e => {
    const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (s) { e.preventDefault(); glide = 0; target = (Math.round(target / cw) + s) * cw; resumeAt = performance.now() + 1800; }
  };
  // list ↔ cards: hovering a name scrolls its card to the centre
  items.forEach(li => {
    li.onpointerenter = () => {
      listHover = Number(li.dataset.i); listLi = li;
      const k = Math.round((position + W / 2 - cw / 2) / cw), cur = ((k % N) + N) % N;
      let d = listHover - cur; if (d > N / 2) d -= N; if (d < -N / 2) d += N;
      glide = 0; target = (k + d) * cw - (W / 2 - cw / 2);
    };
    li.onpointerleave = () => { listHover = null; listLi = null; resumeAt = performance.now() + 1100; };
  });

  // ---------- detail: the image flies from its card to the panel (760 ms) ----------
  const dimg = document.querySelector('.dimg'), dpic = dimg.querySelector('img'), dvid = dimg.querySelector('video');
  const FLY = 760, FLY_EASE = 'cubic-bezier(.45,0,.2,1)';
  let fromRect = null;
  const panelRect = () => {
    const pw = page.clientWidth, ph = page.clientHeight;
    if (mobile.matches || tablet.matches) return { left: 0, top: 0, width: pw, height: Math.round(ph * .62) };
    const left = pw * .25 + 89 * pw / 1512;
    return { left, top: 0, width: pw - left, height: ph };
  };
  const cardRect = k => {
    const r = ribbon.getBoundingClientRect();
    return { left: r.left + k * cw - position, top: r.top + margin, width: cw, height: 2 * half };
  };
  const px = o => ({ left: o.left + 'px', top: o.top + 'px', width: o.width + 'px', height: o.height + 'px' });

  // ASCII in the detail: same rules as the strip, on a canvas over the photo
  const dcv = dimg.querySelector('canvas'), dg = dcv.getContext('2d');
  const sm = document.createElement('canvas'), smx = sm.getContext('2d', { willReadFrequently: true });
  let asciiRaf = 0, asciiCard = null, asciiShow = 1, showRaf = 0, dMouse = null, dPending = 0;
  const cellHash = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
  const dNear = (cx, cy, x, y) => {
    if (!dMouse) return 0;
    const t = Math.min(1, Math.max(0, (Math.hypot(cx - dMouse.x, cy - dMouse.y) - 90) / 140));
    return 1 - t * t * (3 - 2 * t) > cellHash(x * 1.7 + 3.1, y * 1.7 + 7.7) ? 1 : 0;   // fixed random grain
  };
  function drawAscii() {
    const c = asciiCard; if (!c) return;
    const rect = panelRect(), d = Math.min(devicePixelRatio || 1, 2);
    const cell = T.cell * (mobile.matches ? .78 : 1);
    const cols = Math.ceil(rect.width / cell), rows = Math.ceil(rect.height / cell);
    if (sm.width !== cols || sm.height !== rows) { sm.width = cols; sm.height = rows; }
    const s = Math.max(cols / c.w, rows / c.h), dw = c.w * s, dh = c.h * s;
    smx.drawImage(c.m, (cols - dw) / 2, (rows - dh) / 2, dw, dh);
    const data = smx.getImageData(0, 0, cols, rows).data;
    const W2 = Math.round(rect.width * d), H2 = Math.round(rect.height * d);
    if (dcv.width !== W2 || dcv.height !== H2) { dcv.width = W2; dcv.height = H2; }
    dg.setTransform(d, 0, 0, d, 0, 0); dg.clearRect(0, 0, rect.width, rect.height);
    dg.fillStyle = `rgba(255,255,255,${T.alpha})`;
    dg.font = `700 ${cell * .8}px ui-monospace, Menlo, Consolas, monospace`; dg.textAlign = 'center'; dg.textBaseline = 'middle';
    const n = RAMP.length;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const p = (y * cols + x) * 4;
      let lum = (.299 * data[p] + .587 * data[p + 1] + .114 * data[p + 2]) / 255;
      lum = Math.min(1, Math.max(0, (lum - .5) * T.contrast + .5 + T.bright));
      if (lum > T.amount) continue;
      if (asciiShow < 1 && cellHash(x, y) >= asciiShow) continue;
      const ch = RAMP[Math.min(n - 1, Math.floor((1 - lum) * n))];
      if (ch === ' ' || dNear(x * cell + cell / 2, y * cell + cell / 2, x, y)) continue;
      dg.fillText(ch, x * cell + cell / 2, y * cell + cell * .55);
    }
    if (c.video) asciiRaf = requestAnimationFrame(drawAscii);
  }
  // dissolve: cells appear or disappear one by one, in random order
  function fadeAscii(to, ms) {
    cancelAnimationFrame(showRaf);
    const from = asciiShow, t0 = performance.now(), dur = reduced.matches ? 1 : ms;
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      asciiShow = from + (to - from) * p;
      if (asciiCard && !asciiCard.video) drawAscii();
      if (p < 1) showRaf = requestAnimationFrame(step);
    };
    showRaf = requestAnimationFrame(step);
  }
  function startAscii(c, show) { cancelAnimationFrame(asciiRaf); asciiCard = c; asciiShow = show; drawAscii(); }
  function stopAscii() { cancelAnimationFrame(asciiRaf); asciiCard = null; }
  addEventListener('pointermove', e => {
    const shown = document.body.classList.contains('detail-shown') && asciiCard && e.pointerType === 'mouse';
    const r = dimg.getBoundingClientRect();
    const next = shown && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
    if (!next && !dMouse) return;
    dMouse = next;
    if (asciiCard && !asciiCard.video && !dPending) dPending = requestAnimationFrame(() => { dPending = 0; drawAscii(); });
  });

  function openDetail(idx, k) {
    flying = true; openIdx = idx; glide = 0; target = position;
    fromRect = cardRect(k);
    const c = cards[idx];
    if (c.video) { dvid.src = c.m.currentSrc || c.m.src; dvid.currentTime = c.m.currentTime; dvid.play().catch(() => {}); dvid.style.display = 'block'; dpic.style.display = 'none'; }
    else { dpic.src = c.m.src; dpic.style.display = 'block'; dvid.style.display = 'none'; dvid.pause(); }
    document.getElementById('dtitle').textContent = items[idx].textContent;
    // ASCII: shown on the card, dissolved during the flight, back in the detail
    startAscii(c, 1 - c.level * c.level * (3 - 2 * c.level));
    fadeAscii(0, FLY * .5);
    Object.assign(dimg.style, px(fromRect), { display: 'block' });
    document.body.classList.add('detail-open');
    const to = panelRect();
    const a = dimg.animate([px(fromRect), px(to)], { duration: reduced.matches ? 1 : FLY, easing: FLY_EASE, fill: 'forwards' });
    a.finished.then(() => { Object.assign(dimg.style, px(to)); a.cancel(); fadeAscii(1, 600); document.body.classList.add('detail-shown'); flying = false; document.querySelector('.back').focus({ preventScroll: true }); });
  }
  function closeDetail() {
    if (openIdx == null || flying) return;
    flying = true;
    document.body.classList.remove('detail-shown');
    const k = Math.round((fromRect.left - ribbon.getBoundingClientRect().left + position) / cw);
    const a = dimg.animate([px(panelRect()), px(cardRect(k))], { duration: reduced.matches ? 1 : FLY, easing: FLY_EASE, fill: 'forwards' });
    fadeAscii(0, FLY * .45);
    setTimeout(() => document.body.classList.remove('detail-open'), reduced.matches ? 0 : FLY * .35);
    a.finished.then(() => {
      a.cancel(); stopAscii(); dimg.style.display = 'none';
      cards[openIdx].level = 1;   // characters come back slowly on the card
      openIdx = null; flying = false; resumeAt = performance.now() + 1100; ribbon.focus({ preventScroll: true });
    });
  }
  document.querySelector('.back').onclick = closeDetail;
  addEventListener('keydown', e => { if (e.key === 'Escape') closeDetail(); });
  addEventListener('resize', () => {
    if (openIdx != null && !flying) Object.assign(dimg.style, px(panelRect()));
    if (asciiCard && !asciiCard.video) drawAscii();
  });

  // ---------- cursor ----------
  {
    const fine = matchMedia('(hover:hover) and (pointer:fine)');
    const cur = document.querySelector('.cursor'), fill = cur.firstChild, label = cur.lastChild;
    const REST = 10, DELAY = 300, REVEAL = 350, LH = 29, GAP = 8;
    const c = { x: 0, y: 0, w: REST, h: REST };
    let mouse = null, since = 0;
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      if (!mouse) { c.x = e.clientX - REST / 2; c.y = e.clientY - REST / 2; }
      mouse = { x: e.clientX, y: e.clientY }; cur.classList.add('on');
    });
    document.documentElement.addEventListener('pointerleave', () => cur.classList.remove('on'));
    const ease = t => 1 - Math.pow(1 - t, 3), cl = (v, a, b) => Math.min(b, Math.max(a, v));
    const step = now => {
      requestAnimationFrame(step);
      if (!fine.matches || !mouse) { cur.classList.remove('on'); return; }
      const want = window.__cardHover;
      if (want && !since) since = now;
      if (!want) since = 0;
      const t = since ? now - since - DELAY : -1;
      let tx, ty, tw, th;
      if (t >= 0) { tw = label.offsetWidth + 16; th = LH; tx = mouse.x - tw / 2; ty = mouse.y - GAP - th; }
      else { tw = th = REST; tx = mouse.x - REST / 2; ty = mouse.y - REST / 2; }
      const kp = reduced.matches ? 1 : .14, ks = reduced.matches ? 1 : .24;
      c.x += (tx - c.x) * kp; c.y += (ty - c.y) * kp; c.w += (tw - c.w) * ks; c.h += (th - c.h) * ks;
      const settled = Math.abs(c.w - tw) < .8 && Math.abs(c.h - th) < .8;
      const r = t >= 0 ? cl(t / REVEAL, 0, 1) : 0;
      fill.style.transform = 'scale(' + ease(r) + ')';
      label.style.opacity = t >= 0 ? cl((r - .2) / .6, 0, 1) : 0;
      cur.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px)';
      cur.style.width = c.w + 'px'; cur.style.height = c.h + 'px';
      cur.style.borderRadius = t >= 0 && settled ? '6px' : '3px';
    };
    requestAnimationFrame(step);
  }
})();
