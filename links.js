// Links in titles and running text ignite under a mouse. One small WebGL canvas serves
// every link: it moves into the hovered entry, sits under the link, and
// takes over the link's tile while it is lit.
// The tile gets lighter, a soft light follows the cursor, the text glows,
// and the tile stretches right over the next word to show an arrow.
// The canvas is built and drawn once while the page is idle, so the first
// hover is already warm.

const canHoverFine = matchMedia("(hover: hover) and (pointer: fine)").matches;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;

const links = [...document.querySelectorAll(".cv-entry__title a, .cv-entry__body a")];

const CANVAS_W = 600;
const CANVAS_H = 180;
const MARGIN = 40;
const MAX_LINE_RECTS = 3;
const LIFT_MS = 240;
const ARROW_EM = 0.4;
const ARROW_GAP_EM = 0.32;
const ARROW_DROP_EM = 0.07;
const ARROW_RAISE_PX = 1;
const ARROW_END_ROOM_PX = 2;

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 uSize;
uniform float uDpr;
uniform vec4 uRect[${MAX_LINE_RECTS}];
uniform int uCount;
uniform vec4 uLast;
uniform vec2 uPointer;
uniform float uK;
uniform float uDark;
uniform float uRadius;
uniform float uSquircle;
uniform vec3 uSurface;
uniform vec3 uInk;
uniform float uTileRest;
uniform float uTileLit;
uniform float uStretch;
uniform float uArrowSize;
uniform float uArrowLeft;
uniform float uArrowDrop;

float tileDistance(vec2 p, vec4 r) {
  vec2 half_ = r.zw * 0.5;
  vec2 center = r.xy + half_;
  float radius = min(uRadius, min(half_.x, half_.y));
  vec2 q = abs(p - center) - half_ + radius;
  vec2 m = max(q, 0.0);
  float corner = uSquircle > 0.5 ? pow(pow(m.x, 4.0) + pow(m.y, 4.0), 0.25) : length(m);
  return corner + min(max(q.x, q.y), 0.0) - radius;
}

float linkDistance(vec2 p, float stretch) {
  float d = 1e5;
  for (int i = 0; i < ${MAX_LINE_RECTS}; i++) {
    if (i < uCount - 1) d = min(d, tileDistance(p, uRect[i]));
  }
  return min(d, tileDistance(p, uLast + vec4(0.0, 0.0, stretch, 0.0)));
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  float grow = 1.0 - pow(1.0 - uK, 3.0);
  float d = linkDistance(p, uStretch * grow);
  float edge = 0.5 / uDpr + 0.2;
  float inside = smoothstep(edge, -edge, d);

  vec2 toPointer = p - uPointer;
  float near = exp(-dot(toPointer, toPointer) / (2.0 * 34.0 * 34.0));

  vec3 tile = mix(uSurface, uInk, mix(uTileRest, uTileLit, uK));
  tile = mix(tile, vec3(1.0), near * mix(0.3, 0.07, uDark));

  float show = smoothstep(0.35, 1.0, uK);
  vec2 arrowAt = vec2(uArrowLeft, uLast.y + uLast.w * 0.5 - uArrowSize * 0.5 + uArrowDrop) + (1.0 - show) * vec2(-2.0, 2.0);
  vec2 a = p - arrowAt;
  float s = uArrowSize;
  float line = min(segment(a, vec2(0.0, s), vec2(s, 0.0)),
               min(segment(a, vec2(s * 0.3, 0.0), vec2(s, 0.0)), segment(a, vec2(s, 0.0), vec2(s, s * 0.7))));
  float stroke = 0.7;
  float arrow = smoothstep(stroke + edge, stroke - edge, line) * show;
  tile = mix(tile, uInk, arrow);

  float alpha = inside * uK;
  gl_FragColor = vec4(tile * alpha, alpha);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function readColor(probe, value) {
  probe.style.color = value;
  return (getComputedStyle(probe).color.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map((n) => Number(n) / 255);
}

function initLinkGlow() {
  if (!canHoverFine || !links.length) return;

  let canvas = null;
  let gl = null;
  let u = null;
  let dpr = 1;
  let broken = false;

  let active = null;
  let entry = null;
  let offsetX = 0;
  let offsetY = 0;
  let rects = new Float32Array(MAX_LINE_RECTS * 4);
  let count = 0;
  let box = [0, 0, 0, 0];
  let radius = 6;
  let lastLine = [0, 0, 0, 0];
  let stretch = 0;
  let arrowSize = 9;
  let arrowLeft = 0;
  let arrowDrop = 0;
  let palette = { surface: [0, 0, 0], ink: [1, 1, 1], rest: 0.14, lit: 0.22, dark: 1 };
  const squircle = CSS.supports("corner-shape", "squircle");
  const probe = document.createElement("span");
  probe.hidden = true;

  let k = 0;
  let target = 0;
  let pointerX = 0;
  let pointerY = 0;
  let aimX = 0;
  let aimY = 0;
  let last = 0;
  let raf = 0;
  const lowerTimers = new Map();

  function build() {
    if (canvas || broken) return !!canvas;
    try {
      const el = document.createElement("canvas");
      dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = CANVAS_W * dpr;
      el.height = CANVAS_H * dpr;
      el.className = "link-glow";
      el.setAttribute("aria-hidden", "true");
      const context = el.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
      if (!context) throw new Error("no webgl");
      const program = context.createProgram();
      context.attachShader(program, compile(context, context.VERTEX_SHADER, VERTEX));
      context.attachShader(program, compile(context, context.FRAGMENT_SHADER, FRAGMENT));
      context.linkProgram(program);
      if (!context.getProgramParameter(program, context.LINK_STATUS)) throw new Error(context.getProgramInfoLog(program));
      context.useProgram(program);
      const quad = context.createBuffer();
      context.bindBuffer(context.ARRAY_BUFFER, quad);
      context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), context.STATIC_DRAW);
      const aPos = context.getAttribLocation(program, "aPos");
      context.enableVertexAttribArray(aPos);
      context.vertexAttribPointer(aPos, 2, context.FLOAT, false, 0, 0);
      const names = ["uSize", "uDpr", "uRect", "uCount", "uLast", "uPointer", "uK", "uDark", "uRadius", "uSquircle",
        "uSurface", "uInk", "uTileRest", "uTileLit", "uStretch", "uArrowSize", "uArrowLeft", "uArrowDrop"];
      u = Object.fromEntries(names.map((name) => [name, context.getUniformLocation(program, name)]));
      context.viewport(0, 0, el.width, el.height);
      el.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        broken = true;
        root.classList.remove("has-link-glow");
        el.remove();
      });
      canvas = el;
      gl = context;
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      document.body.append(probe);
      links[0].closest(".cv-intro, .cv-entry")?.append(canvas);
      root.classList.add("has-link-glow");
      return true;
    } catch (error) {
      broken = true;
      return false;
    }
  }

  function draw() {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (k <= 0) return;
    gl.uniform2f(u.uSize, CANVAS_W, CANVAS_H);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform4fv(u.uRect, rects);
    gl.uniform1i(u.uCount, count);
    gl.uniform4f(u.uLast, lastLine[0], lastLine[1], lastLine[2], lastLine[3]);
    gl.uniform3fv(u.uSurface, palette.surface);
    gl.uniform3fv(u.uInk, palette.ink);
    gl.uniform1f(u.uTileRest, palette.rest);
    gl.uniform1f(u.uTileLit, palette.lit);
    gl.uniform1f(u.uStretch, stretch);
    gl.uniform1f(u.uArrowSize, arrowSize);
    gl.uniform1f(u.uArrowLeft, arrowLeft);
    gl.uniform1f(u.uArrowDrop, arrowDrop);
    gl.uniform2f(u.uPointer, pointerX, pointerY);
    gl.uniform1f(u.uK, k);
    gl.uniform1f(u.uDark, palette.dark);
    gl.uniform1f(u.uRadius, radius);
    gl.uniform1f(u.uSquircle, squircle ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function measure() {
    const entryBox = entry.getBoundingClientRect();
    const lines = [...active.getClientRects()].slice(0, MAX_LINE_RECTS);
    const left = Math.min(...lines.map((r) => r.left));
    const top = Math.min(...lines.map((r) => r.top));
    offsetX = Math.round(left - entryBox.left - MARGIN);
    offsetY = Math.round(top - entryBox.top - MARGIN);
    canvas.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
    const x0 = entryBox.left + offsetX;
    const y0 = entryBox.top + offsetY;
    rects = new Float32Array(MAX_LINE_RECTS * 4);
    lines.forEach((r, i) => rects.set([r.left - x0, r.top - y0, r.width, r.height], i * 4));
    count = lines.length;
    box = [
      Math.min(...lines.map((r) => r.left - x0)),
      Math.min(...lines.map((r) => r.top - y0)),
      Math.max(...lines.map((r) => r.right - x0)),
      Math.max(...lines.map((r) => r.bottom - y0)),
    ];
    const style = getComputedStyle(active);
    radius = parseFloat(style.borderTopLeftRadius) || 6;
    const em = parseFloat(style.fontSize) || 18;
    const padRight = parseFloat(style.paddingRight) || 0;
    const end = lines[lines.length - 1];
    lastLine = [end.left - x0, end.top - y0, end.width, end.height];
    arrowSize = Math.round(em * ARROW_EM);
    stretch = em * ARROW_GAP_EM * 2 + arrowSize - padRight + ARROW_END_ROOM_PX;
    arrowLeft = end.right - x0 - padRight + em * ARROW_GAP_EM;
    arrowDrop = em * ARROW_DROP_EM - ARROW_RAISE_PX;
    const rootStyle = getComputedStyle(root);
    palette = {
      surface: readColor(probe, "var(--surface)"),
      ink: readColor(probe, "var(--text-lit)"),
      rest: parseFloat(rootStyle.getPropertyValue("--link-tile")) || 0.1,
      lit: parseFloat(rootStyle.getPropertyValue("--link-tile-lit")) || 0.16,
      dark: root.dataset.theme === "dark" ? 1 : 0,
    };
  }

  function aimAt(event) {
    if (reduced) {
      aimX = (box[0] + box[2]) / 2;
      aimY = (box[1] + box[3]) / 2;
      return;
    }
    const entryBox = entry.getBoundingClientRect();
    aimX = event.clientX - entryBox.left - offsetX;
    aimY = event.clientY - entryBox.top - offsetY;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const settle = target > k ? 0.07 : 0.1;
    k += (target - k) * (1 - Math.exp(-dt / settle));
    const follow = 1 - Math.exp(-dt / 0.06);
    pointerX += (aimX - pointerX) * follow;
    pointerY += (aimY - pointerY) * follow;
    if (target === 0 && k < 0.004) {
      k = 0;
      draw();
      raf = 0;
      return;
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  function run() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function raise(link) {
    clearTimeout(lowerTimers.get(link));
    link.classList.add("is-raised");
    link.getBoundingClientRect();
    link.classList.add("is-lit");
  }

  function lower(link) {
    link.classList.remove("is-lit");
    clearTimeout(lowerTimers.get(link));
    lowerTimers.set(link, setTimeout(() => {
      link.classList.remove("is-raised");
    }, LIFT_MS + 40));
  }

  function enter(link, event) {
    if (!build()) return;
    if (active && active !== link) {
      lower(active);
      k = 0;
    }
    active = link;
    entry = link.closest(".cv-intro, .cv-entry");
    if (canvas.parentNode !== entry) entry.append(canvas);
    measure();
    aimAt(event);
    if (k < 0.05) {
      pointerX = aimX;
      pointerY = aimY;
    }
    target = 1;
    raise(link);
    run();
  }

  function leave(link) {
    if (link !== active) return;
    target = 0;
    lower(link);
    run();
  }

  for (const link of links) {
    link.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") enter(link, event);
    });
    link.addEventListener("pointermove", (event) => {
      if (link === active && target === 1) aimAt(event);
    });
    link.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") leave(link);
    });
  }

  window.addEventListener("resize", () => {
    if (active && target === 1) measure();
  });

  const warm = () => build();
  const whenIdle = window.requestIdleCallback
    ? () => requestIdleCallback(warm, { timeout: 2500 })
    : () => setTimeout(warm, 800);
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}

initLinkGlow();

// A small picture of the site a link leads to, shown above the link while a
// mouse rests on it. One card serves every link: it opens after a short
// pause, and moving straight to another link slides it there. The picture
// only repeats what the link already says, so it stays out of the reading
// order.
const PREVIEWS_WITH_DARK = new Set(["functional-ui-kit", "html-css-course"]);
const PREVIEW_W = 320;
const PREVIEW_H = 168;
const PREVIEW_GAP = 14;
const OPEN_DELAY_MS = 220;
const CLOSE_DELAY_MS = 90;
const FORGET_MS = 260;

function previewSrc(name) {
  const theme = root.dataset.theme === "dark" && PREVIEWS_WITH_DARK.has(name) ? "dark" : "light";
  return `images/previews/${name}-${theme}.webp`;
}

function initLinkPreview() {
  const previewed = links.filter((link) => link.dataset.preview);
  if (!canHoverFine || !previewed.length) return;

  const card = document.createElement("div");
  card.className = "link-preview";
  card.setAttribute("aria-hidden", "true");
  const shot = document.createElement("img");
  shot.className = "link-preview__shot";
  shot.alt = "";
  shot.decoding = "async";
  card.append(shot);
  document.body.append(card);

  let shown = null;
  let pending = null;
  let openTimer = 0;
  let closeTimer = 0;
  let forgetTimer = 0;
  let recentlyOpen = false;

  function place(link, travel) {
    const lines = [...link.getClientRects()];
    const left = Math.min(...lines.map((r) => r.left));
    const right = Math.max(...lines.map((r) => r.right));
    const top = Math.min(...lines.map((r) => r.top));
    const bottom = Math.max(...lines.map((r) => r.bottom));
    const roomAbove = top - PREVIEW_GAP - PREVIEW_H;
    const below = roomAbove < 8;
    const x = Math.round(Math.min(Math.max(8, (left + right) / 2 - PREVIEW_W / 2), innerWidth - PREVIEW_W - 8));
    const y = Math.round(below ? bottom + PREVIEW_GAP : top - PREVIEW_GAP - PREVIEW_H);
    if (!travel) card.classList.add("is-instant");
    card.style.setProperty("--x", `${x}px`);
    card.style.setProperty("--y", `${y}px`);
    card.style.setProperty("--origin-y", below ? "0%" : "100%");
    if (!travel) {
      card.getBoundingClientRect();
      card.classList.remove("is-instant");
    }
  }

  async function show(link) {
    const travel = recentlyOpen && !reduced;
    const src = previewSrc(link.dataset.preview);
    if (!shot.src.endsWith(src)) {
      shot.src = src;
      try { await shot.decode(); } catch (error) {}
      if (pending !== link) return;
    }
    shown = link;
    place(link, travel);
    card.classList.add("is-open");
    recentlyOpen = true;
    clearTimeout(forgetTimer);
  }

  function hide() {
    shown = null;
    card.classList.remove("is-open");
    clearTimeout(forgetTimer);
    forgetTimer = setTimeout(() => { recentlyOpen = false; }, FORGET_MS);
  }

  for (const link of previewed) {
    link.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(closeTimer);
      clearTimeout(openTimer);
      pending = link;
      if (recentlyOpen) show(link);
      else openTimer = setTimeout(() => show(link), OPEN_DELAY_MS);
    });
    link.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(openTimer);
      pending = null;
      clearTimeout(closeTimer);
      closeTimer = setTimeout(hide, CLOSE_DELAY_MS);
    });
    link.addEventListener("click", () => {
      clearTimeout(openTimer);
      hide();
    });
  }

  window.addEventListener("scroll", () => {
    if (shown) place(shown, false);
  }, { passive: true });

  const warm = () => {
    for (const link of previewed) {
      const image = new Image();
      image.decoding = "async";
      image.src = previewSrc(link.dataset.preview);
    }
  };
  const whenIdle = window.requestIdleCallback
    ? () => requestIdleCallback(warm, { timeout: 3000 })
    : () => setTimeout(warm, 1200);
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}

initLinkPreview();
