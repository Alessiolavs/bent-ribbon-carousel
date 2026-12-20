/*!
 * Bent ribbon carousel — by Alessio Lavigna (https://alessiolavigna.com)
 * MIT License. Please credit the creator in your legal pages with a link to https://alessiolavigna.com
 *
 * An endless image strip that bends with speed (forward: waist in, backward: waist out),
 * flat dark ASCII characters on the lightest parts of each photo, edges that fray into characters,
 * an animated page transition and a detail view. A "+" button switches between the ASCII version
 * and a clean version without characters. No libraries: WebGL 2 for the strip and the transition,
 * canvas 2D for the characters in the detail.
 *
 * Configure with window.BENT_RIBBON = { items, about, transition, ascii, settings, edge } before this script
 * (see demo/index.html and README.md).
 */
(() => {
  // ---------- settings ----------
  const CFG = window.BENT_RIBBON || {};
  const T = { cell: 4, contrast: 1, bright: .07, amount: .27, alpha: .2, bend: .16, sense: 2.2, stiff: 90, damp: 13, auto: .12, glide: 1.35, ...CFG.settings };
  // edge: how the photo frays into characters past the top and bottom edge of the strip
  //   eIn: start, in characters inside the edge · eOut: end, in characters outside the edge
  //   eDark: how much further the dark parts reach · eJit: random grain · eBand: width of the character band
  const E = { eIn: 0, eOut: 12, eDark: 1.5, eJit: .3, eBand: .27, ...CFG.edge };
  // page transition: 1 Unroll, 2 Wave (default), 3 Resolution
  const TRANS = [1, 2, 3].includes(CFG.transition) ? CFG.transition : 2;
  // 1 = ASCII version, 0 = clean version (the "+" button bottom right switches it)
  let asciiOn = CFG.ascii === false ? 0 : 1;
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
    uniform float edge;        // 1: the photo frays into characters past the edge, 0: clean edge
    uniform float eIn, eOut, eDark, eJit, eBand;
    uniform float gone;        // 0..1: the strip melts into characters while the detail is open
    out vec4 color;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      // strip edge: a parabola across the screen, 0 at the sides, largest at the centre
      float xn = screenX / view.x * 2. - 1.;
      float limit = box.z - curve * (1. - xn * xn);
      // with the frayed edge the characters reach past the edge, so the quad keeps that room too
      float inside = clamp((limit + edge * cell * eOut - abs(local.y)) / fwidth(local.y) + .5, 0., 1.);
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
      float gi = min(glyphs - 1., floor(lum * glyphs));          // light = denser character
      float zone = step(1. - amount, lum);                       // only the lightest parts
      // mouse: near the pointer whole characters disappear, with a fixed random grain
      vec2 cs = vec2(box.x + box.y * .5 + centre.x, view.y * .5 + centre.y);
      float near = mouse.z * (1. - smoothstep(90., 230., length(cs - mouse.xy)));
      near = step(hash(id * 1.7 + seed * 13.), near);
      zone *= 1. - reveal;                                       // from the list: all fade together
      float a = textureLod(atlas, vec2((gi + inCell.x) / glyphs, inCell.y), glyphLod).a;
      vec3 c = mix(photo, vec3(0.), step(.5, a) * alpha * (1. - near) * zone);   // flat dark characters
      float m = 1.;
      if (edge > .5) {
        // frayed edge: near the edge the photo turns into characters in its own colours;
        // the dark parts resist and reach further, every cell has a fixed random grain
        float e = limit - abs(local.y);   // distance from the edge, px (inside > 0)
        float band = clamp((cell * eIn - e) / (cell * max(eIn + eOut, 1.)), 0., 1.);
        float t = band - (1. - lum) * eDark + (hash(id * 3.7 + seed) - .5) * eJit + gone * 1.8;
        float gm = min(glyphs - 1., floor((1. - lum) * (glyphs - 1.)) + 1.);   // never the space
        float am = step(.5, textureLod(atlas, vec2((gm + inCell.x) / glyphs, inCell.y), glyphLod).a);
        m = t <= 0. ? 1. : step(t, eBand) * am;
        if (t > 0.) c = photo;
      }
      color = vec4(c * m * inside, m * inside);
    }`);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return; }
  gl.useProgram(prog);
  const U = Object.fromEntries('view box curve cover coverRatio reveal atlas cell glyphs glyphLod contrast bright amount alpha seed mouse edge eIn eOut eDark eJit eBand gone'.split(' ').map(n => [n, gl.getUniformLocation(prog, n)]));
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
  // transition state shared with the strip: melt (gone), cards sliding away (slide), hidden card, click point
  let goneGoal = 0, goneK = 0, slideGoal = 0, slideK = 0, slideCx = 0, slideOff = 0, hideIdx = null, lastClick = null, openMode = TRANS;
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
    // transition 1: the other cards slide away to the sides and the strip bends with them
    slideK += Math.sign(slideGoal - slideK) * Math.min(Math.abs(slideGoal - slideK), reduced.matches ? 1 : dt / (FLY / 1000));
    const so = (slideK < .5 ? 4 * slideK ** 3 : 1 - Math.pow(-2 * slideK + 2, 3) / 2) * W * 1.15;
    const slideSpeed = (so - slideOff) / Math.max(.001, dt) / cw; slideOff = so;
    const goal = reduced.matches ? 0 : half * T.bend * 2 * Math.tanh((speed + slideSpeed * .5) * T.sense / 2);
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
    gl.uniform1f(U.contrast, T.contrast); gl.uniform1f(U.bright, T.bright); gl.uniform1f(U.amount, T.amount); gl.uniform1f(U.alpha, T.alpha * asciiOn);
    gl.uniform1f(U.edge, asciiOn); gl.uniform1f(U.eIn, E.eIn); gl.uniform1f(U.eOut, E.eOut); gl.uniform1f(U.eDark, E.eDark); gl.uniform1f(U.eJit, E.eJit); gl.uniform1f(U.eBand, E.eBand);
    goneK += Math.sign(goneGoal - goneK) * Math.min(Math.abs(goneGoal - goneK), reduced.matches ? 1 : dt / .7);
    gl.uniform1f(U.gone, goneK * goneK * (3 - 2 * goneK));
    // the clean version has no characters to melt into: the strip fades instead
    canvas.style.opacity = asciiOn ? 1 : 1 - goneK;
    const first = Math.floor(position / cw), count = Math.ceil(W / cw) + 1;
    const seen = new Set();
    gl.activeTexture(gl.TEXTURE0);
    for (let k = first; k <= first + count; k++) {
      const c = cards[((k % N) + N) % N];
      if (!c.cover || c.i === hideIdx) continue;
      if (!seen.has(c)) {
        seen.add(c);
        if (c.video && c.m.readyState >= 2) { gl.bindTexture(gl.TEXTURE_2D, c.cover); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c.m); }
        const g = c.i === listHover ? 1 : 0;
        c.level += Math.sign(g - c.level) * Math.min(Math.abs(g - c.level), reduced.matches ? 1 : dt / (1600 / 3));
      }
      let x = k * cw - position; const bh = 2 * (half + margin), ir = c.w / c.h;
      if (slideOff) x += x + cw / 2 < slideCx ? -slideOff : slideOff;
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
      lastClick = { x: e.clientX, y: e.clientY };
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
    // tap or click on a name: its card scrolls to the centre and the project opens (phones have no hover)
    li.onclick = () => {
      if (openIdx != null || flying) return;
      const i = Number(li.dataset.i), k0 = Math.round((position + W / 2 - cw / 2) / cw), cur = ((k0 % N) + N) % N;
      let d = i - cur; if (d > N / 2) d -= N; if (d < -N / 2) d += N;
      glide = 0; target = (k0 + d) * cw - (W / 2 - cw / 2); lastClick = null;
      setTimeout(() => { if (openIdx == null && !flying) { position = target; openDetail(i, k0 + d); } }, reduced.matches ? 0 : 450);
    };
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
    if (!asciiOn) { dg.setTransform(1, 0, 0, 1, 0, 0); dg.clearRect(0, 0, dcv.width, dcv.height); return; }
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
    dg.fillStyle = `rgba(0,0,0,${T.alpha})`;
    dg.font = `700 ${cell * .8}px ui-monospace, Menlo, Consolas, monospace`; dg.textAlign = 'center'; dg.textBaseline = 'middle';
    const n = RAMP.length;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const p = (y * cols + x) * 4;
      let lum = (.299 * data[p] + .587 * data[p + 1] + .114 * data[p + 2]) / 255;
      lum = Math.min(1, Math.max(0, (lum - .5) * T.contrast + .5 + T.bright));
      if (lum < 1 - T.amount) continue;   // only the lightest parts
      if (asciiShow < 1 && cellHash(x, y) >= asciiShow) continue;
      const ch = RAMP[Math.min(n - 1, Math.floor(lum * n))];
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

  // ---------- page transition: a full-screen WebGL canvas, shown only while it runs ----------
  // 1 Unroll · 2 Wave · 3 Resolution. One continuous movement, no pause; the first frame matches the card
  // and the last frame matches the real detail page, so the hand-over is invisible.
  const fly = (() => {
    const cv = document.createElement('canvas'); cv.className = 'fly'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv);
    const g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!g) return { ok: false };
    const p = g.createProgram();
    const add = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) console.error(g.getShaderInfoLog(o)); g.attachShader(p, o); };
    add(g.VERTEX_SHADER, `#version 300 es
      in vec2 uv; uniform vec2 view; out vec2 q;
      void main(){ q = uv * view; gl_Position = vec4(uv.x * 2. - 1., 1. - uv.y * 2., 0., 1.); }`);
    add(g.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec2 q;
      uniform vec2 view; uniform vec4 img; uniform vec2 coverRatio;   // img: where the photo sits (left, top, width, height)
      uniform sampler2D cover, atlas;
      uniform int mode;
      uniform vec4 shape; uniform vec2 bend, front;                   // mask; edge curve; wave: position and curve
      uniform float bandIn, bandOut, scramble, tick, cell, cellA, photoMix, glyphs, glyphLod, glyphLodA, ov;
      uniform float contrast, bright, amount, alpha, eDark, eJit, eBand, seed;
      out vec4 color;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float glyph(float gi, vec2 inC, float lod){ return step(.5, textureLod(atlas, vec2((gi + inC.x) / glyphs, inC.y), lod).a); }
      vec2 uvAt(vec2 p){ return clamp((p - img.zw * .5) / img.zw * coverRatio + .5, 0., 1.); }
      float luma(vec3 c){ return clamp((dot(c, vec3(.299, .587, .114)) - .5) * contrast + .5 + bright, 0., 1.); }
      void main(){
        // e: distance from the edge of the mask in px (inside > 0)
        float e;
        if (mode == 2) { float yn = q.y / view.y * 2. - 1.; e = front.x - front.y * (1. - yn * yn) - q.x; }
        else if (mode == 1) { vec2 d = q - shape.xy; float xn = clamp(d.x / max(shape.z, 1.) * 2. - 1., -1., 1.);
          e = min(min(d.x, shape.z - d.x), min(d.y, shape.w - bend.x * (1. - xn * xn) - d.y)); }
        else { vec2 hs = shape.zw * .5, d = q - shape.xy - hs, n = clamp(d / max(hs, vec2(1.)), -1., 1.);
          e = min(hs.y - bend.x * (1. - n.x * n.x) - abs(d.y), hs.x - bend.y * (1. - n.y * n.y) - abs(d.x)); }
        float wi = cell * bandIn, wo = cell * bandOut;
        if (e < -wo - 1.) discard;
        vec2 lp = q - img.xy;
        float inImg = step(0., lp.x) * step(0., lp.y) * step(lp.x, img.z) * step(lp.y, img.w);
        vec3 photo = texture(cover, uvAt(lp)).rgb;
        vec2 id = floor(lp / cell), inC = fract(lp / cell);
        vec2 texel = vec2(textureSize(cover, 0)) * coverRatio / img.zw;
        float mt = max(texel.x, texel.y);
        float lum = luma(textureLod(cover, uvAt((id + .5) * cell), log2(max(mt * cell, 1.))).rgb);
        // scramble: cells change character at every tick; when it stops, the edge settles first
        float edgeN = clamp(e / (.5 * min(img.z, img.w)), 0., 1.);
        float scr = step(.55 * hash(id * 5.1 + seed) + .45 * (1. - edgeN), scramble);
        float rnd = 1. + floor(hash(id + tick * 1.37) * (glyphs - 1.));
        float gi = mix(min(glyphs - 1., floor(lum * glyphs)), rnd, scr);
        float gm = mix(min(glyphs - 1., floor((1. - lum) * (glyphs - 1.)) + 1.), rnd, scr);
        float b = wi + wo < .5 ? 0. : clamp((wi - e) / (wi + wo), 0., 1.);
        if (mode == 2 && inImg < .5) {
          // wave outside the photo: only light grey changing characters
          float t2 = b > 0. ? b * 1.2 - .2 + (hash(id * 3.7 + seed) - .5) * .5 : -1.;
          float g2 = t2 > 0. && t2 < .95 ? glyph(rnd, inC, glyphLod) * .28 : 0.;
          color = vec4(vec3(.067) * g2, g2); return;
        }
        // light overlay on the dark parts, as on the strip
        float gch = gi < .5 ? 0. : glyph(gi, inC, glyphLod);
        vec3 c = mix(photo, vec3(0.), gch * alpha * step(1. - amount, lum) * ov);
        float base = 1.;
        if (mode == 3 && photoMix < 1.) {
          // resolution: the photo is made of big characters in its own colours that shrink
          vec2 idA = floor(lp / cellA), inA = fract(lp / cellA);
          vec3 ca = textureLod(cover, uvAt((idA + .5) * cellA), log2(max(mt * cellA, 1.))).rgb;
          float gA = min(glyphs - 1., floor((1. - luma(ca)) * (glyphs - 1.)) + 1.);
          gA = mix(gA, 1. + floor(hash(idA + tick * 1.37) * (glyphs - 1.)), step(hash(idA * 5.1 + seed), scramble));
          float aA = glyph(gA, inA, glyphLodA);
          c = mix(ca, c, photoMix); base = mix(aA, 1., photoMix);
        }
        // edge: the photo frays into characters (same rule as the strip); dark parts reach further
        float m;
        if (wi + wo < .5) m = clamp(e + .5, 0., 1.);
        else {
          float t = b > 0. ? b - (1. - lum) * eDark + (hash(id * 3.7 + seed) - .5) * eJit : -1.;
          m = t <= 0. ? 1. : step(t, eBand) * glyph(gm, inC, glyphLod);
          if (t > 0.) c = photo;
        }
        color = vec4(c * m * base, m * base);
      }`);
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) { console.error(g.getProgramInfoLog(p)); return { ok: false }; }
    g.useProgram(p);
    const u = Object.fromEntries('view img coverRatio cover atlas mode shape bend front bandIn bandOut scramble tick cell cellA photoMix glyphs glyphLod glyphLodA ov contrast bright amount alpha eDark eJit eBand seed'.split(' ').map(n => [n, g.getUniformLocation(p, n)]));
    g.uniform1i(u.cover, 0); g.uniform1i(u.atlas, 1);
    {
      const RAMP = ' .,:;-~=+*xX#%@', G = 64;
      const at = document.createElement('canvas'); at.width = G * RAMP.length; at.height = G;
      const ax = at.getContext('2d');
      ax.fillStyle = '#fff'; ax.font = `700 ${G * .8}px ui-monospace, Menlo, Consolas, monospace`; ax.textAlign = 'center'; ax.textBaseline = 'middle';
      [...RAMP].forEach((ch, i) => ax.fillText(ch, i * G + G / 2, G * .55));
      g.activeTexture(g.TEXTURE1);
      const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, at);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.generateMipmap(g.TEXTURE_2D);
      g.activeTexture(g.TEXTURE0);
      g.uniform1f(u.glyphs, RAMP.length);
    }
    const vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, vb);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(p, 'uv'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);

    // ---- helpers ----
    const bez = (x1, y1, x2, y2) => x => { let lo = 0, hi = 1, t = x;
      for (let i = 0; i < 22; i++) { t = (lo + hi) / 2; const cx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t; if (cx < x) lo = t; else hi = t; }
      return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t; };
    const ease = bez(.45, 0, .2, 1);   // the site's easing
    const cl = x => Math.min(1, Math.max(0, x)), sstep = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const lerpR = (a, b, t) => ({ left: a.left + (b.left - a.left) * t, top: a.top + (b.top - a.top) * t, width: a.width + (b.width - a.width) * t, height: a.height + (b.height - a.height) * t });
    const grow = (r, m) => ({ left: r.left, top: r.top - m, width: r.width, height: r.height + 2 * m });
    const mid = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    const dot0 = (pc, w = 0, h = 0) => ({ left: pc.x - w / 2, top: pc.y - h / 2, width: w, height: h });
    // spring for the edge curves: follows the movement, wobbles a little on arrival and stops
    const spring = () => ({ x: 0, v: 0 });
    const spr = (s, goal, dt) => { s.v += ((goal - s.x) * 150 - s.v * 15) * dt; s.x += s.v * dt; };
    const calm = s => Math.abs(s.x) < .002 && Math.abs(s.v) < .03;
    let raf = 0, hideRaf = 0, tx = null, cellPx = 4, dpr = 1, c0 = null;
    const setImg = r => { const ir = c0.w / c0.h; g.uniform4f(u.img, r.left, r.top, r.width, r.height); g.uniform2f(u.coverRatio, Math.min(1, r.width / r.height / ir), Math.min(1, ir * r.height / r.width)); };
    const bands = (bi, bo) => { g.uniform1f(u.bandIn, Math.max(0, bi) * asciiOn); g.uniform1f(u.bandOut, Math.max(0, bo) * asciiOn); };
    const setCellA = v => { g.uniform1f(u.cellA, v); g.uniform1f(u.glyphLodA, Math.max(0, Math.log2(64 / (v * dpr)))); };
    const clipHome = (x, cp) => { const VW = innerWidth + 60, VH = innerHeight; x = Math.min(VW, x);
      page.style.clipPath = `path("M ${x} 0 Q ${x - 2 * cp} ${VH / 2} ${x} ${VH} L ${VW} ${VH} L ${VW} 0 Z")`; };

    function prep(c, mode, seed) {
      cancelAnimationFrame(raf); cancelAnimationFrame(hideRaf); c0 = c;
      if (tx) g.deleteTexture(tx);
      tx = g.createTexture(); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tx);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c.m);
      if (c.video) g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      else { g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.generateMipmap(g.TEXTURE_2D); }
      dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); g.viewport(0, 0, cv.width, cv.height);
      cellPx = T.cell * (mobile.matches ? .78 : 1);
      g.uniform2f(u.view, innerWidth, innerHeight); g.uniform1f(u.cell, cellPx); setCellA(cellPx);
      g.uniform1f(u.glyphLod, Math.max(0, Math.log2(64 / (cellPx * dpr))));
      g.uniform1f(u.contrast, T.contrast); g.uniform1f(u.bright, T.bright); g.uniform1f(u.amount, T.amount); g.uniform1f(u.alpha, T.alpha * asciiOn);
      g.uniform1f(u.eDark, E.eDark); g.uniform1f(u.eJit, E.eJit); g.uniform1f(u.eBand, E.eBand); g.uniform1f(u.seed, seed);
      g.uniform1i(u.mode, mode); g.uniform1f(u.photoMix, 1); g.uniform1f(u.scramble, 0); g.uniform1f(u.ov, 1);
      g.uniform2f(u.bend, 0, 0); g.uniform2f(u.front, -1e5, 0); bands(0, 0);
      cv.style.display = 'block';
    }
    function loop(dur, fn, done) {
      const t0 = performance.now(); let prev = t0;
      const step = now => {
        const dt = Math.min(.04, Math.max(0, now - prev) / 1000); prev = now;
        const el = now - t0, pr = cl(el / dur);
        const fin = fn(pr, dt) && pr >= 1 || (pr >= 1 && el > dur + 700);
        g.uniform1f(u.tick, Math.floor(el / 45));
        if (c0.video && c0.m.readyState >= 2) g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c0.m);
        g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        if (fin) { done(); hideRaf = requestAnimationFrame(() => { cv.style.display = 'none'; }); return; }
        raf = requestAnimationFrame(step);
      };
      step(t0);
    }

    // ---- open ----
    function open(c, idx, mode, lv, done) {
      const to = panelRect(), cardR = fromRect, seed = about ? .37 : c.i * .618 + .37;
      const bIn0 = about ? 0 : E.eIn, bOut0 = about ? 0 : E.eOut, ov0 = 1 - lv;
      const s = spring(), s2 = spring();
      prep(c, mode, seed);
      if (mode === 1) {
        // 1 · Unroll: the card widens and unrolls downwards; the fold is a curved band of characters.
        // The other cards slide away to the sides along the curve of the strip.
        hideIdx = idx; slideCx = cardR.left + cardR.width / 2; slideGoal = 1; goneGoal = 0;
        document.body.classList.add('detail-open');
        const imgFrom = about ? cardR : grow(cardR, margin);
        loop(FLY * 1.1, (pr, dt) => {
          const eX = ease(cl(pr / .72)), pY = cl((pr - .12) / .88), eY = ease(pY), bump = Math.sin(Math.PI * pY);
          const sh = lerpR(cardR, to, eX), im = lerpR(imgFrom, to, eX);
          const hv = Math.min(cardR.height + (to.height - cardR.height) * eY, im.top + im.height - sh.top);
          spr(s, .2 * bump, dt);
          const fin = pr >= 1 && calm(s);
          setImg(im); g.uniform4f(u.shape, sh.left, sh.top, sh.width, hv); g.uniform2f(u.bend, fin ? 0 : s.x * hv, 0);
          bands(bIn0 * (1 - eY) + 8 * bump, bOut0 * (1 - eY) + 16 * bump);
          g.uniform1f(u.scramble, Math.pow(bump, .6) * (1 - sstep(.7, 1, pY)));
          g.uniform1f(u.ov, ov0 + (1 - ov0) * eY);
          return fin;
        }, done);
      } else if (mode === 2) {
        // 2 · Wave: a curved front of characters crosses the screen; the detail is behind it, the home ahead
        setImg(to);
        const VW = innerWidth, VH = innerHeight, dur = FLY * 1.35; let eP = 0;
        loop(dur, (pr, dt) => {
          const e = ease(pr), v = (e - eP) / Math.max(dt, .001) * dur / 1000; eP = e;
          spr(s, .09 * v, dt);
          // the detail text comes in once the wave has passed the left column, not at the end
          if (pr > .3) document.body.classList.add('detail-shown');
          const fin = pr >= 1 && calm(s), bump = Math.sin(Math.PI * pr), bi = 14 + 6 * bump, bo = 14 + 10 * bump;
          const cp = fin ? 0 : s.x * VH, fx = -14 * cellPx - 4 + (VW + 28 * cellPx + 8) * e;
          bands(bi, bo); g.uniform2f(u.front, fx, cp); clipHome(fx + bo * cellPx * asciiOn, cp);
          g.uniform1f(u.scramble, 1 - sstep(.75, 1, pr));
          return fin;
        }, () => { page.style.clipPath = 'inset(0 0 0 100%)'; document.body.classList.add('detail-open'); goneK = goneGoal = 1; done(); });
      } else {
        // 3 · Resolution: a curved mask opens from the click; inside, characters shrink from 40 px to 4 px and become the photo
        goneGoal = 1; document.body.classList.add('detail-open');
        const pc = about ? mid(aboutRect()) : (lastClick || mid(cardR));
        const s0 = dot0(pc), i0 = dot0(pc, to.width, to.height);
        loop(FLY * 1.2, (pr, dt) => {
          const e = ease(pr), sh = lerpR(s0, to, e), bump = Math.sin(Math.PI * pr);
          spr(s, .14 * bump, dt); spr(s2, .14 * Math.sin(Math.PI * Math.min(1, pr * 1.2)), dt);
          const fin = pr >= 1 && calm(s) && calm(s2);
          setImg(lerpR(i0, to, e)); g.uniform4f(u.shape, sh.left, sh.top, sh.width, sh.height);
          g.uniform2f(u.bend, fin ? 0 : s.x * sh.height, fin ? 0 : s2.x * sh.width);
          bands(4 * bump, 6 * bump);
          setCellA(40 * Math.pow(cellPx / 40, ease(cl((pr - .05) / .8))));
          g.uniform1f(u.photoMix, sstep(.75, 1, pr)); g.uniform1f(u.ov, sstep(.75, 1, pr));
          g.uniform1f(u.scramble, .7 * bump);
          return fin;
        }, done);
      }
    }

    // ---- close: the same transition in reverse ----
    function close(c, mode, back, done) {
      const from = panelRect(), seed = about ? .37 : c.i * .618 + .37;
      const bIn1 = about ? 0 : E.eIn, bOut1 = about ? 0 : E.eOut;
      const s = spring(), s2 = spring();
      prep(c, mode, seed);
      document.body.classList.remove('detail-open');
      if (mode === 1) {
        slideGoal = 0; goneGoal = 0;
        const imgTo = about ? back : grow(back, margin);
        loop(FLY * 1.1, (pr, dt) => {
          const pY = cl(pr / .88), eY = ease(pY), eX = ease(cl((pr - .28) / .72)), bump = Math.sin(Math.PI * pY);
          const sh = lerpR(from, back, eX), im = lerpR(from, imgTo, eX);
          const hv = Math.min(from.height + (back.height - from.height) * eY, im.top + im.height - sh.top);
          spr(s, -.2 * bump, dt);
          const fin = pr >= 1 && calm(s);
          setImg(im); g.uniform4f(u.shape, sh.left, sh.top, sh.width, hv); g.uniform2f(u.bend, fin ? 0 : s.x * hv, 0);
          bands(bIn1 * eY + 8 * bump, bOut1 * eY + 16 * bump);
          g.uniform1f(u.scramble, Math.pow(bump, .6) * (1 - sstep(.7, 1, pY)));
          return fin;
        }, done);
      } else if (mode === 2) {
        goneK = goneGoal = 0; hideIdx = null;
        setImg(from);
        const VW = innerWidth, VH = innerHeight, dur = FLY * 1.35; let eP = 0;
        loop(dur, (pr, dt) => {
          const e = ease(pr), v = (e - eP) / Math.max(dt, .001) * dur / 1000; eP = e;
          spr(s, -.09 * v, dt);
          const fin = pr >= 1 && calm(s), bump = Math.sin(Math.PI * pr), bi = 14 + 6 * bump, bo = 14 + 10 * bump;
          const cp = fin ? 0 : s.x * VH, fx = VW + 14 * cellPx + 4 - (VW + 28 * cellPx + 8) * e;
          bands(bi, bo); g.uniform2f(u.front, fx, cp); clipHome(fx + bo * cellPx * asciiOn, cp);
          g.uniform1f(u.scramble, 1 - sstep(.75, 1, pr));
          return fin;
        }, done);
      } else {
        goneGoal = 0;
        const pc = mid(back), s1 = dot0(pc), i1 = dot0(pc, from.width, from.height);
        loop(FLY * 1.2, (pr, dt) => {
          const e = ease(pr), sh = lerpR(from, s1, e), bump = Math.sin(Math.PI * pr);
          spr(s, -.14 * bump, dt); spr(s2, -.14 * Math.sin(Math.PI * Math.min(1, pr * 1.2)), dt);
          const fin = pr >= 1 && calm(s) && calm(s2);
          setImg(lerpR(from, i1, e)); g.uniform4f(u.shape, sh.left, sh.top, sh.width, sh.height);
          g.uniform2f(u.bend, fin ? 0 : s.x * sh.height, fin ? 0 : s2.x * sh.width);
          bands(4 * bump, 6 * bump);
          setCellA(cellPx * Math.pow(40 / cellPx, ease(cl(pr / .8))));
          g.uniform1f(u.photoMix, 1 - sstep(0, .25, pr)); g.uniform1f(u.ov, 1 - sstep(0, .25, pr));
          g.uniform1f(u.scramble, .7 * bump);
          return fin;
        }, done);
      }
    }
    return { ok: true, open, close };
  })();


  // ---------- About: the same detail page, with a portrait that starts from the menu entry ----------
  const AB = CFG.about || {};
  const aboutLink = document.getElementById('about'), dtextEl = document.getElementById('dtext');
  const projText = dtextEl ? dtextEl.textContent : '';
  let aboutImg = null, about = false, openCard = null;
  const aboutRect = () => { const r = aboutLink.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  if (aboutLink && AB.src) {
    aboutImg = new Image(); aboutImg.src = AB.src;
    aboutLink.onclick = async e => {
      e.preventDefault();
      if (openIdx != null || flying) return;
      await aboutImg.decode().catch(() => {});
      about = true; openDetail(-1, 0);
    };
  }
  document.getElementById('projects')?.addEventListener('click', e => e.preventDefault());

  function openDetail(idx, k) {
    flying = true; openIdx = idx; glide = 0; target = position;
    fromRect = about ? aboutRect() : cardRect(k);
    const c = about ? { m: aboutImg, w: aboutImg.naturalWidth, h: aboutImg.naturalHeight, level: 0 } : cards[idx];
    if (c.video) { dvid.src = c.m.currentSrc || c.m.src; dvid.currentTime = c.m.currentTime; dvid.play().catch(() => {}); dvid.style.display = 'block'; dpic.style.display = 'none'; }
    else { dpic.src = c.m.src; dpic.style.display = 'block'; dvid.style.display = 'none'; dvid.pause(); }
    document.getElementById('dtitle').textContent = about ? (AB.title || 'About') : items[idx]?.textContent || ITEMS[idx].title || '';
    if (dtextEl) dtextEl.textContent = about ? (AB.text || '') : (ITEMS[idx].text || projText);
    openCard = c;
    const to = panelRect(), lv = c.level * c.level * (3 - 2 * c.level);
    // animated transition: the real page takes over on the last frame
    if (fly.ok && !reduced.matches) {
      openMode = TRANS;
      dimg.style.display = 'none';
      fly.open(c, idx, openMode, lv, () => {
        Object.assign(dimg.style, px(to), { display: 'block' }); startAscii(c, 1);
        document.body.classList.add('detail-shown'); flying = false; document.querySelector('.back').focus({ preventScroll: true });
      });
      return;
    }
    // without WebGL or with "reduce motion": a simple flight
    hideIdx = idx; goneGoal = 1;
    startAscii(c, 1 - lv);
    fadeAscii(0, FLY * .5);
    Object.assign(dimg.style, px(fromRect), { display: 'block' });
    document.body.classList.add('detail-open');
    const a = dimg.animate([px(fromRect), px(to)], { duration: reduced.matches ? 1 : FLY, easing: FLY_EASE, fill: 'forwards' });
    a.finished.then(() => { Object.assign(dimg.style, px(to)); a.cancel(); fadeAscii(1, 600); document.body.classList.add('detail-shown'); flying = false; document.querySelector('.back').focus({ preventScroll: true }); });
  }
  function closeDetail() {
    if (openIdx == null || flying) return;
    flying = true;
    document.body.classList.remove('detail-shown');
    // back to the same card, where it is now on the strip
    const k = Math.round((fromRect.left - ribbon.getBoundingClientRect().left + position) / cw);
    const back = about ? aboutRect() : cardRect(k);
    const end = lvl => {
      stopAscii(); dimg.style.display = 'none';
      if (!about) cards[openIdx].level = lvl;
      hideIdx = null; goneGoal = 0; slideGoal = 0; page.style.clipPath = '';
      const wasAbout = about; about = false;
      openIdx = null; flying = false; resumeAt = performance.now() + 1100; (wasAbout ? aboutLink : ribbon).focus({ preventScroll: true });
    };
    if (fly.ok && !reduced.matches) {
      fly.close(openCard, openMode, back, () => end(0));
      stopAscii(); dimg.style.display = 'none'; dvid.pause();
      return;
    }
    goneGoal = 0;
    const a = dimg.animate([px(panelRect()), px(back)], { duration: reduced.matches ? 1 : FLY, easing: FLY_EASE, fill: 'forwards' });
    fadeAscii(0, FLY * .45);
    setTimeout(() => document.body.classList.remove('detail-open'), reduced.matches ? 0 : FLY * .35);
    a.finished.then(() => { a.cancel(); end(1); });   // characters come back slowly on the card
  }

  // ---------- "+" button bottom right: ASCII version or clean version ----------
  {
    const plus = document.querySelector('.plus'), opts = document.querySelector('.opts');
    if (plus && opts) {
      opts.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(Number(x.dataset.a) === asciiOn)));
      plus.onclick = () => { const open = opts.hidden; opts.hidden = !open; plus.setAttribute('aria-expanded', String(open)); plus.classList.toggle('on', open); };
      opts.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        asciiOn = Number(b.dataset.a);
        opts.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        if (asciiCard && !asciiCard.video) drawAscii();
      };
    }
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
