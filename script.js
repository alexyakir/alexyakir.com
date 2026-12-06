import { animate, circOut, easeOut, stagger } from "https://cdn.jsdelivr.net/npm/motion@12/+esm";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHoverFine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const phoneQuery = window.matchMedia("(max-width: 1200px)");
const root = document.documentElement;

if (new URLSearchParams(location.search).get("optical") === "css") root.dataset.opticalDriver = "css";

if ("scrollRestoration" in history) history.scrollRestoration = "manual";

const toggle = document.querySelector(".theme-toggle");

function syncPressed() {
  if (toggle) toggle.setAttribute("aria-pressed", root.dataset.theme === "dark" ? "true" : "false");
}
syncPressed();

if (toggle) {
  toggle.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) {}
    syncPressed();
    const alphaPx = parseFloat(getComputedStyle(root).getPropertyValue("--ruler-alpha"));
    cachedRulerAlpha = Number.isFinite(alphaPx) ? alphaPx : (next === "dark" ? 0.24 : 0.13);
    const restPx = parseFloat(getComputedStyle(root).getPropertyValue("--ruler-rest-alpha"));
    cachedRulerRestAlpha = Number.isFinite(restPx) ? restPx : (next === "dark" ? 0.12 : 0.07);
    syncEntryVideos();
  });
}

// Years of experience — counted inclusively from the first year of practice
// (2013 → 14 in 2026), so the intro never goes stale. The number in the markup
// is the no-JS fallback; this overwrites it from the visitor's clock at runtime.
const yearsSince = (start) => new Date().getFullYear() - start + 1;
for (const el of document.querySelectorAll("[data-years-since]")) {
  el.textContent = String(yearsSince(Number(el.dataset.yearsSince)));
}

// The boot plays like the site being plugged in: the identity links speak
// in, then the small tick lights up, and that is the cue for the intro to
// read itself out. Only once it has finished do the other entries come in.
const WORD_LEAD_MS = 150;
const WORD_STEP_MS = 60;
const BREATH_MS = 180;

// The intro reads itself out, one whole word at a time at speaking pace,
// with a breath after punctuation. Each word gets its moment as --word-at,
// counted from the start of the speaking phase. Runs after the years are
// filled in, so the number is one of the words. Returns how long it takes.
const introSpokenMs = (() => {
  const text = document.querySelector(".cv-intro__text");
  if (!text || matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  let at = WORD_LEAD_MS;
  let lastWordAt = at;
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const pieces = node.textContent.split(/(\s+)/);
    const fragment = document.createDocumentFragment();
    for (const piece of pieces) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) { fragment.append(piece); continue; }
      const word = document.createElement("span");
      word.className = "cv-intro__word";
      word.textContent = piece;
      word.style.setProperty("--word-at", `${at}ms`);
      fragment.append(word);
      lastWordAt = at;
      at += WORD_STEP_MS + (/[,.:;]$/.test(piece) ? BREATH_MS : 0);
    }
    node.replaceWith(fragment);
  }
  return lastWordAt;
})();

// ── Unified Zero-Thrash Geometry Cache ────────────────────────────────────
// All DOM geometry (dialY, line-height, lamp coords, and each entry's
// document-relative top and height) is measured ONLY inside measureLayout()
// on ResizeObserver / fonts.ready / load. The 120Hz scroll rAF loop performs
// zero DOM layout reads.
const targets = [...document.querySelectorAll(".cv-intro, .cv-entry")];
const lampEl = document.querySelector(".theme-toggle__lamp");
const detentEl = document.querySelector(".dial-ruler__detent");
// The small tick says one thing: a new entry has landed on the dial. It
// stays quiet when the same entry lands again (a bounce, a snap back), so
// this remembers which entry it last ticked for. The boot ticks for the
// intro when the site is plugged in.
let tickedEntryIdx = -1;

let cachedDialY = 200;
let cachedTickY = 180;
let cachedLhPx = 27;
let cachedRulerAlpha = 0.13;
let cachedRulerRestAlpha = 0.07;
let lampCx = 0;
let lampCy = 0;

const entryCache = targets.map((el) => ({
  el,
  docTop: 0,
  titleDocTop: 0,
  height: 0,
  prevSigned: null,
  prevBright: -1,
  prevAngle: -999,
}));

function measureLayout() {
  const scrollY = window.scrollY;
  const rootStyle = getComputedStyle(root);
  const dialPx = targets[0] ? parseFloat(getComputedStyle(targets[0]).scrollMarginTop) : NaN;
  cachedDialY = Number.isFinite(dialPx) && dialPx > 0 ? dialPx : window.innerHeight * 0.42;
  const alphaPx = parseFloat(rootStyle.getPropertyValue("--ruler-alpha"));
  cachedRulerAlpha = Number.isFinite(alphaPx) ? alphaPx : 0.13;
  const restAlpha = parseFloat(rootStyle.getPropertyValue("--ruler-rest-alpha"));
  cachedRulerRestAlpha = Number.isFinite(restAlpha) ? restAlpha : 0.07;


  if (targets[0]) {
    cachedLhPx = parseFloat(getComputedStyle(targets[0]).lineHeight) || 27;
  }

  if (lampEl) {
    const lr = lampEl.getBoundingClientRect();
    lampCx = lr.left + lr.width * 0.5;
    lampCy = lr.top + lr.height * 0.5;
    cachedTickY = lampCy;
  } else {
    cachedTickY = cachedDialY - cachedLhPx + 10;
  }

  const isBooting = root.hasAttribute("data-boot");
  // Phone boot slides sideways. The 16px correction is for the wide page's
  // vertical rise, and would lift every measurement on the phone.
  const bootOffset = isBooting && !phoneLayout() ? 16 : 0;

  for (let i = 0; i < entryCache.length; i++) {
    const item = entryCache[i];
    const r = item.el.getBoundingClientRect();
    // The intro has no boot rise; it reads itself in place.
    const rise = item.el.classList.contains("cv-intro") ? 0 : bootOffset;
    item.docTop = r.top + scrollY - rise;
    item.titleDocTop = item.docTop;
    item.height = r.height;
  }
}

measureLayout();
document.fonts?.ready?.then(() => {
  measureLayout();
  window.dispatchEvent(new CustomEvent("cv:layout"));
});

// Module-level hover state. The ruler-hover module owns updates; the lamp's
// updateFalloff reads it to add a tiny --bright floor on the hovered entry
// (a hint of warmth on hover, never enough to compete with the dialed entry).
const hovered = new WeakSet();
const HOVER_BRIGHT_FLOOR = 0.18;

function currentIndex() {
  const y = cachedDialY;
  const scrollY = window.scrollY;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < entryCache.length; i++) {
    const d = Math.abs(entryCache[i].titleDocTop - scrollY - y);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

// Programmatic-scroll flag. Set true before any scrollTo we initiate
// (arrow-key, click-to-dial, idle-snap) so the idle-snap watcher doesn't
// re-trigger on the scrollend that fires when our own smooth-scroll
// finishes. Cleared on the next scrollend after we set it.
let programmaticScroll = false;

function phoneLayout() {
  return phoneQuery.matches;
}

// On the phone the opening is a rest at scroll 0. Docking the intro title
// on the lamp would scroll the name off the top.
function snapPointFor(i) {
  const item = entryCache[i];
  if (!item) return 0;
  if (phoneLayout() && i === 0) return 0;
  return Math.max(0, item.titleDocTop - cachedDialY);
}

function homeLeaveY() {
  if (entryCache.length < 2) return 48;
  const project = Math.max(0, entryCache[1].titleDocTop - cachedDialY);
  return Math.max(48, project * 0.5);
}

function nearestProjectTop(scrollY) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 1; i < entryCache.length; i++) {
    const p = snapPointFor(i);
    const d = Math.abs(p - scrollY);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

function phoneRestTop(scrollY) {
  if (scrollY < homeLeaveY()) return 0;
  return nearestProjectTop(scrollY);
}

function scrollToIndex(i) {
  if (!entryCache.length) return;
  const clamped = Math.max(0, Math.min(entryCache.length - 1, i));
  const item = entryCache[clamped];
  if (!item) return;
  const top = snapPointFor(clamped);
  programmaticScroll = true;
  window.scrollTo({ top, behavior: "smooth" });
}

window.addEventListener("keydown", (e) => {
  if (phoneLayout()) return;
  const t = e.target;
  if (t && t.matches && t.matches("input, textarea, [contenteditable]")) return;

  const step = e.key === "ArrowDown" || e.key === "PageDown" ? 1
             : e.key === "ArrowUp"   || e.key === "PageUp"   ? -1
             : 0;
  if (!step) return;

  e.preventDefault();
  scrollToIndex(currentIndex() + step);
});

function initLamp() {
  let raf = 0;

  const DIAL_THRESHOLD = 20;
  const DIAL_VELOCITY_MAX = 0.4;

  const BLOOM_PEAK = 0.7;
  const CURSOR_PEAK = 0.22;
  const CURSOR_RADIUS = 400;
  const V_PEAK = 2.5;
  const LERP_UP = 0.22;
  const LERP_DOWN = 0.10;
  const IDLE_MS = 140;
  const DETENT_DAMPING = 0.05;
  const VEL_SMOOTHING = 0.55;
  const BRIGHT_RANGE_LH = 3;

  let prevDialedIdx = null;
  let ackedIdx = -1;
  let userEngaged = false;

  // Sub-pixel docking error (fractional dial-y, rounded scroll offsets) counts
  // as fully dialed so a docked entry always lands at exactly --bright: 1.
  function brightFromDistance(d, range) {
    if (d < 1) return 1;
    if (d >= range) return 0;
    const t = 1 - d / range;
    return t * t;
  }

  let lampIntensity = 0;
  let scrollBloom = 0;
  let cursorBloom = 0;
  let velEMA = 0;
  let lastScrollY = window.scrollY;
  let lastScrollT = performance.now();
  let scrollIdleTimer = 0;

  const canVibrate = "vibrate" in navigator;
  let detentAnim = null;

  function detentPulse() {
    if (!detentEl || reduced) return;
    detentAnim?.stop?.();
    detentAnim = animate(
      detentEl,
      { opacity: [null, 1, 0] },
      { duration: 0.6, times: [0, 0.12, 1], ease: [circOut, easeOut] }
    );
  }

  function sampleScrollVelocity() {
    const now = performance.now();
    const y = window.scrollY;
    const dy = Math.abs(y - lastScrollY);
    const dt = Math.max(1, now - lastScrollT);
    velEMA = velEMA * VEL_SMOOTHING + (dy / dt) * (1 - VEL_SMOOTHING);
    lastScrollY = y;
    lastScrollT = now;
    scrollBloom = BLOOM_PEAK * circOut(Math.min(1, velEMA / V_PEAK));

    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(() => {
      scrollIdleTimer = 0;
      velEMA = 0;
      scrollBloom = 0;
      schedule();
    }, IDLE_MS);
  }

  // Ticks only when the entry on the dial is a new one.
  function tickFor(idx) {
    if (idx === tickedEntryIdx || phoneLayout()) return;
    tickedEntryIdx = idx;
    detentPulse();
  }

  function detent() {
    if (canVibrate) navigator.vibrate(3);
    velEMA *= DETENT_DAMPING;
    scrollBloom = 0;
  }

  function updateCursorBloom(clientX, clientY) {
    if (!lampEl) { cursorBloom = 0; return; }
    const dx = clientX - lampCx;
    const dy = clientY - lampCy;
    const dist = Math.hypot(dx, dy);
    const t = Math.max(0, 1 - dist / CURSOR_RADIUS);
    cursorBloom = CURSOR_PEAK * t * t;
  }

  function updateFalloff() {
    raf = 0;
    const scrollY = window.scrollY;
    const dial = cachedDialY;
    const lampY = cachedTickY;
    const brightRange = cachedLhPx * BRIGHT_RANGE_LH;

    let closestIdx = -1;
    let closestDist = Infinity;
    let zeroCrossedIdx = -1;

    for (let i = 0; i < entryCache.length; i++) {
      const item = entryCache[i];
      const signed = (item.titleDocTop - scrollY) - dial;
      const d = Math.abs(signed);

      // Zero-crossing detection across the focal horizon (--dial-y) for
      // stepped mouse-wheel parity on Windows/Linux and deliberate trackpad pass.
      if (item.prevSigned !== null && item.prevSigned !== signed) {
        if ((item.prevSigned > 0 && signed <= 0) || (item.prevSigned < 0 && signed >= 0)) {
          zeroCrossedIdx = i;
        }
      }
      item.prevSigned = signed;

      if (d < closestDist) {
        closestDist = d;
        closestIdx = i;
      }
    }

    const dialedIdx = (closestDist <= DIAL_THRESHOLD && velEMA < DIAL_VELOCITY_MAX)
      ? closestIdx
      : (zeroCrossedIdx !== -1 && velEMA < DIAL_VELOCITY_MAX ? zeroCrossedIdx : -1);

    if (dialedIdx !== prevDialedIdx) {
      if (prevDialedIdx !== null && dialedIdx !== -1) {
        if (!phoneLayout() && dialedIdx !== tickedEntryIdx) detent();
        tickFor(dialedIdx);
        ackedIdx = dialedIdx;
      }
      prevDialedIdx = dialedIdx;
    }

    // Also acknowledge when motion settles at rest (boot or after fast flick snap).
    if (dialedIdx !== ackedIdx) {
      if (dialedIdx === -1) ackedIdx = -1;
      else if (velEMA === 0) {
        tickFor(dialedIdx);
        ackedIdx = dialedIdx;
      }
    }

    const cssOpticalDriver =
      root.dataset.opticalDriver === "css" &&
      typeof CSS !== "undefined" &&
      CSS.supports("animation-timeline: view()");

    for (let i = 0; i < entryCache.length; i++) {
      const item = entryCache[i];
      const el = item.el;
      const d = Math.abs((item.titleDocTop - scrollY) - dial);

      const isAcked = i === ackedIdx;
      el.classList.toggle("is-acked", isAcked);
      if (isAcked) el.classList.remove("is-lit-hold");

      if (cssOpticalDriver) {
        if (item.prevBright !== -1) {
          item.prevBright = -1;
          item.prevAngle = -999;
          el.style.removeProperty("--bright");
          el.style.removeProperty("--lit-angle");
        }
        continue;
      }

      const proximity = brightFromDistance(d, brightRange);
      const pinned = el.classList.contains("is-lit-hold");
      const hoverFloor = hovered.has(el) ? HOVER_BRIGHT_FLOOR : 0;
      // Top-of-Page Clamp: when window.scrollY <= 0 (including iOS top
      // rubber-band overscroll), clamp the first entry (#about) at --bright: 1.
      const topClamp = (i === 0 && scrollY <= 0) ? 1 : 0;
      const bright = pinned ? 1 : Math.max(proximity, hoverFloor, topClamp);

      if (Math.abs(bright - item.prevBright) > 0.002) {
        item.prevBright = bright;
        el.style.setProperty("--bright", bright.toFixed(3));
      }

      const centreY = (item.docTop - scrollY) + item.height * 0.5;
      const lampRel = Math.max(-1, Math.min(1, (centreY - lampY) / 350));
      const angle = 90 + lampRel * 45;
      if (Math.abs(angle - item.prevAngle) > 0.2) {
        item.prevAngle = angle;
        el.style.setProperty("--lit-angle", `${angle.toFixed(1)}deg`);
      }
    }

    const lampTarget = Math.max(scrollBloom, cursorBloom);
    const diff = lampTarget - lampIntensity;
    if (Math.abs(diff) > 0.002) {
      const rate = diff > 0 ? LERP_UP : LERP_DOWN;
      lampIntensity += diff * rate;
      root.style.setProperty("--lamp-intensity", lampIntensity.toFixed(3));
      schedule();
    } else if (lampIntensity !== lampTarget) {
      lampIntensity = lampTarget;
      root.style.setProperty("--lamp-intensity", lampIntensity.toFixed(3));
    }
  }

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(updateFalloff);
  }

  // Idle-snap: every rest position has an entry on the dial. A stepped mouse
  // wheel fires scrollend after each notch, so snapping straight to the
  // nearest entry dragged the reader back to the one they were leaving and the
  // page could not be wheeled past the intro. Instead, wait for the input to go
  // quiet, and when the nearest entry is still the one the gesture started on
  // but the reader moved past SNAP_INTENT_PX, step to its neighbour in the
  // direction they scrolled.
  const SCROLLEND_FALLBACK_MS = 160;
  const SNAP_IDLE_MS = 140;
  const SNAP_INTENT_PX = 12;
  let scrollEndTimer = 0;
  let snapTimer = 0;
  let restIdx = currentIndex();
  let restScrollY = window.scrollY;

  function markRest() {
    restIdx = currentIndex();
    restScrollY = window.scrollY;
  }

  function snapToNearest() {
    snapTimer = 0;
    if (!entryCache.length) return;
    if (phoneLayout()) return;
    const scrollY = window.scrollY;
    const moved = scrollY - restScrollY;
    let idx = currentIndex();
    if (idx === restIdx && Math.abs(moved) >= SNAP_INTENT_PX) {
      idx = Math.max(0, Math.min(entryCache.length - 1, restIdx + Math.sign(moved)));
    }
    const top = Math.max(0, entryCache[idx].titleDocTop - cachedDialY);
    restIdx = idx;
    restScrollY = top;
    if (Math.abs(top - scrollY) < 1) return;
    programmaticScroll = true;
    window.scrollTo({ top, behavior: "smooth" });
  }

  function armSnap(delay) {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(snapToNearest, delay);
  }

  function onScrollEnd() {
    if (programmaticScroll) {
      programmaticScroll = false;
      markRest();
      return;
    }
    armSnap(SNAP_IDLE_MS);
  }

  // Wheel or touch is the reader taking over an in-flight smooth scroll.
  // Wheel also re-arms the snap with a longer delay: at the end of the page
  // the wheel no longer scrolls, so no scrollend would ever arrive to settle
  // an overshoot. While a finger is down nothing snaps.
  window.addEventListener("wheel", () => {
    programmaticScroll = false;
    armSnap(SNAP_IDLE_MS + 120);
  }, { passive: true });
  window.addEventListener("touchstart", () => {
    programmaticScroll = false;
    clearTimeout(snapTimer);
  }, { passive: true });
  window.addEventListener("touchend", () => armSnap(SNAP_IDLE_MS + 120), { passive: true });

  const hasScrollEnd = "onscrollend" in window;
  if (hasScrollEnd) {
    window.addEventListener("scrollend", onScrollEnd, { passive: true });
  }

  window.addEventListener("scroll", () => {
    if (!programmaticScroll) {
      userEngaged = true;
      clearTimeout(snapTimer);
    }
    sampleScrollVelocity();
    schedule();
    if (!hasScrollEnd) {
      clearTimeout(scrollEndTimer);
      scrollEndTimer = setTimeout(onScrollEnd, SCROLLEND_FALLBACK_MS);
    }
  }, { passive: true });

  window.addEventListener("resize", () => {
    measureLayout();
    schedule();
  });

  window.visualViewport?.addEventListener("resize", () => {
    measureLayout();
    schedule();
  });

  if (canHoverFine) {
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      updateCursorBloom(e.clientX, e.clientY);
      schedule();
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", () => {
      cursorBloom = 0;
      schedule();
    });
  }

  window.addEventListener("cv:hoverchange", schedule);
  window.addEventListener("cv:layout", schedule);

  updateFalloff();

  function dockNearest() {
    measureLayout();
    if (!entryCache.length) return;
    if (phoneLayout()) {
      markRest();
      updateFalloff();
      return;
    }
    const scrollY = window.scrollY;
    const dial = cachedDialY;
    let bestSigned = 0;
    let bestDist = Infinity;
    for (let i = 0; i < entryCache.length; i++) {
      const signed = (entryCache[i].titleDocTop - scrollY) - dial;
      const d = Math.abs(signed);
      if (d < bestDist) {
        bestDist = d;
        bestSigned = signed;
      }
    }
    if (bestDist >= 1) {
      programmaticScroll = true;
      window.scrollTo({ top: Math.max(0, scrollY + bestSigned), left: 0, behavior: "instant" });
      requestAnimationFrame(() => { programmaticScroll = false; });
    }
    markRest();
    updateFalloff();
  }

  function ensureDialed() {
    if (userEngaged || window.scrollY > 2) {
      userEngaged = true;
      return;
    }
    dockNearest();
  }

  requestAnimationFrame(ensureDialed);
  if (document.readyState !== "complete") {
    window.addEventListener("load", ensureDialed, { once: true });
  }
  for (const m of document.querySelectorAll(".cv-entry video, .cv-entry img")) {
    if (m.tagName === "VIDEO") m.addEventListener("loadedmetadata", ensureDialed, { once: true });
    else if (!m.complete)     m.addEventListener("load",           ensureDialed, { once: true });
  }
  setTimeout(ensureDialed, 600);

  let reflowTimer = 0;
  function onReflow() {
    measureLayout();
    window.dispatchEvent(new CustomEvent("cv:layout"));
    schedule();
    clearTimeout(reflowTimer);
    reflowTimer = setTimeout(() => {
      if (velEMA !== 0 || programmaticScroll) return;
      dockNearest();
    }, 120);
  }
  if ("ResizeObserver" in window) {
    new ResizeObserver(onReflow).observe(document.body);
  }
}

// Just play. iOS rejects the first attempt until a finger is down, so the
// same call runs once now and again on the first touch. No view checks.
const entryVideos = [...document.querySelectorAll(".cv-entry__video")];

function videoMatchesTheme(v) {
  const theme = root.dataset.theme === "light" ? "light" : "dark";
  if (v.classList.contains("cv-entry__video--dark")) return theme === "dark";
  if (v.classList.contains("cv-entry__video--light")) return theme === "light";
  return true;
}

function syncEntryVideos() {
  for (const v of entryVideos) {
    v.muted = true;
    v.playsInline = true;
    if (!videoMatchesTheme(v)) {
      v.pause();
      continue;
    }
    const pending = v.play();
    if (pending) pending.catch(() => {});
  }
}

syncEntryVideos();
window.addEventListener("touchstart", syncEntryVideos, { capture: true, passive: true });
window.addEventListener("pointerdown", syncEntryVideos, { capture: true, passive: true });

// The bar is fixed to the bottom on every width. Hoist it out of the intro
// so that stacking context cannot paint later entries over it.
const socialBar = document.querySelector(".social-bar");

function syncSocialDock() {
  if (!socialBar) return;
  socialBar.classList.remove("is-docked");
  socialBar.style.transform = "";
  if (socialBar.parentElement !== document.body) document.body.appendChild(socialBar);
}

syncSocialDock();

// The phone portrait scatter. The avatar rests on screen as it was drawn.
// Now and then its white pixels burst outward and snap back into place,
// and the name and title lean right to give them room. On load the same
// thing plays in reverse: the pixels gather into the face.
// The pixels move on the drawing's own 100 by 100 grid, one grid pixel at a
// time, so they stay crisp pixel art in flight. That grid (wider than the
// avatar, so pixels can fly past its edge) is then scaled up to the canvas
// the same way the browser scales the picture. At rest the two match, and
// the picture fades only in the first sliver of the burst and the last
// sliver of the landing, so the swap cannot be seen. Without WebGL, or with reduced motion, the picture stays.
let portraitReady = Promise.resolve(null);

if (!reduced) {
  const ART_GRID = 100;
  const CANVAS_OVER_AVATAR = 2.2;
  const FLIGHT_GRID = Math.round(ART_GRID * CANVAS_OVER_AVATAR);
  const FLIGHT_MARGIN = (FLIGHT_GRID - ART_GRID) / 2;
  const SWAP_WITHIN = 0.15;
  const POINT_FLOATS = 5;
  const TEXT_LEAN_PX = 20;
  const FLY_OUT = { duration: 0.24, ease: [0.16, 1, 0.3, 1] };
  const SNAP_BACK = { duration: 0.42, ease: [0.83, 0, 0.17, 1] };
  const GATHER = { duration: 0.7, ease: [0.83, 0, 0.17, 1] };
  const REST_MIN_MS = 3500;
  const REST_RANDOM_MS = 6000;
  const FIRST_REST_MS = 2500;

  // Each pixel flies out from the face's middle, farther the farther out it
  // sits, with its own random reach and a little sideways drift, and lands
  // on a whole grid pixel.
  const PIXEL_VERTEX = `
    attribute vec2 home;
    attribute vec2 drift;
    attribute float shade;
    uniform float uAmount;
    varying float vShade;
    void main() {
      vShade = shade;
      vec2 fromMiddle = home - vec2(0.5);
      vec2 flown = home + (fromMiddle * 0.8 + drift) * uAmount;
      vec2 onGrid = floor(${FLIGHT_MARGIN.toFixed(1)} + flown * ${ART_GRID.toFixed(1)}) + 0.5;
      vec2 clip = onGrid / ${FLIGHT_GRID.toFixed(1)} * 2.0 - 1.0;
      gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
      gl_PointSize = 1.0;
    }
  `;
  const PIXEL_FRAGMENT = `
    precision mediump float;
    varying float vShade;
    void main() { gl_FragColor = vec4(vec3(vShade), 1.0); }
  `;
  const SCALE_VERTEX = `
    attribute vec2 corner;
    varying vec2 uv;
    void main() {
      uv = corner * 0.5 + 0.5;
      gl_Position = vec4(corner, 0.0, 1.0);
    }
  `;
  // Near home the grid is scaled smoothly, like the picture; in flight
  // each pixel is a sharp square.
  const SCALE_FRAGMENT = `
    precision mediump float;
    uniform sampler2D uFlight;
    uniform float uAmount;
    varying vec2 uv;
    void main() {
      vec4 smoothed = texture2D(uFlight, uv);
      vec2 cell = (floor(uv * ${FLIGHT_GRID.toFixed(1)}) + 0.5) / ${FLIGHT_GRID.toFixed(1)};
      vec4 sharpened = texture2D(uFlight, cell);
      gl_FragColor = mix(smoothed, sharpened, smoothstep(0.1, 0.4, uAmount));
    }
  `;

  const picture = document.querySelector(".cv-id__avatar");
  const toggle = picture?.closest(".theme-toggle");
  const identity = picture?.closest(".cv-id");

  // Reads the drawing at the middle of each of its own pixels.
  function litPixelsOf(image) {
    const size = image.naturalWidth;
    const reader = document.createElement("canvas");
    reader.width = reader.height = size;
    const context = reader.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, size, size);
    const middleOf = (cell) => Math.floor((cell + 0.5) * size / ART_GRID);
    const points = [];
    for (let y = 0; y < ART_GRID; y++) {
      for (let x = 0; x < ART_GRID; x++) {
        const shade = data[(middleOf(y) * size + middleOf(x)) * 4];
        if (shade < 128) continue;
        const angle = Math.random() * Math.PI * 2;
        const reach = 0.04 + Math.random() * 0.22;
        points.push(
          (x + 0.5) / ART_GRID, (y + 0.5) / ART_GRID,
          Math.cos(angle) * reach, Math.sin(angle) * reach,
          shade / 255,
        );
      }
    }
    return new Float32Array(points);
  }

  async function startPortraitScatter() {
    if (!picture || !toggle || !identity || !phoneLayout()) return null;
    await picture.decode().catch(() => {});
    if (!picture.naturalWidth) return null;

    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { antialias: false, alpha: true });
    if (!gl) return null;

    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    const link = (vertex, fragment) => {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
    };
    const pixelProgram = link(PIXEL_VERTEX, PIXEL_FRAGMENT);
    const scaleProgram = link(SCALE_VERTEX, SCALE_FRAGMENT);
    if (!pixelProgram || !scaleProgram) return null;

    const points = litPixelsOf(picture);
    const pointCount = points.length / POINT_FLOATS;
    const pointBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    const cornerBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const home = gl.getAttribLocation(pixelProgram, "home");
    const drift = gl.getAttribLocation(pixelProgram, "drift");
    const shade = gl.getAttribLocation(pixelProgram, "shade");
    const corner = gl.getAttribLocation(scaleProgram, "corner");
    const uAmount = gl.getUniformLocation(pixelProgram, "uAmount");
    const uScaleAmount = gl.getUniformLocation(scaleProgram, "uAmount");

    // The flight grid lives in a small texture the size of the grid.
    const flightTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, flightTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FLIGHT_GRID, FLIGHT_GRID, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const flightGrid = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, flightGrid);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, flightTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    canvas.className = "cv-id__scatter";
    canvas.setAttribute("aria-hidden", "true");

    let visible = false;
    let restTimer = 0;
    let busy = false;

    function fitToBox() {
      const scale = window.devicePixelRatio || 1;
      const box = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(box.width * scale));
      const height = Math.max(1, Math.round(box.height * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    }

    // One number says how far apart the face is: 0 is the drawing, 1 is
    // fully scattered. Everything follows it: the squares, the picture
    // underneath and the lean of the name and title.
    function scatterTo(amount) {
      gl.clearColor(0, 0, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (amount > 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, flightGrid);
        gl.viewport(0, 0, FLIGHT_GRID, FLIGHT_GRID);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(pixelProgram);
        gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
        const stride = POINT_FLOATS * 4;
        gl.enableVertexAttribArray(home);
        gl.enableVertexAttribArray(drift);
        gl.enableVertexAttribArray(shade);
        gl.vertexAttribPointer(home, 2, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(drift, 2, gl.FLOAT, false, stride, 8);
        gl.vertexAttribPointer(shade, 1, gl.FLOAT, false, stride, 16);
        gl.uniform1f(uAmount, amount);
        gl.drawArrays(gl.POINTS, 0, pointCount);
        gl.disableVertexAttribArray(home);
        gl.disableVertexAttribArray(drift);
        gl.disableVertexAttribArray(shade);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(scaleProgram);
        gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
        gl.enableVertexAttribArray(corner);
        gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1f(uScaleAmount, amount);
        gl.bindTexture(gl.TEXTURE_2D, flightTexture);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disableVertexAttribArray(corner);
      }
      const swapped = Math.min(1, amount / SWAP_WITHIN);
      picture.style.opacity = amount > 0 ? String(1 - swapped) : "";
      identity.style.setProperty("--scatter-lean", `${(amount * TEXT_LEAN_PX).toFixed(2)}px`);
    }

    function restThenBurst(ms) {
      clearTimeout(restTimer);
      restTimer = setTimeout(burst, ms);
    }

    async function burst() {
      const quiet = visible && !document.hidden && !root.hasAttribute("data-boot");
      if (!quiet || busy) return restThenBurst(1000);
      busy = true;
      await animate(0, 1, { ...FLY_OUT, onUpdate: scatterTo });
      await animate(1, 0, { ...SNAP_BACK, onUpdate: scatterTo });
      scatterTo(0);
      busy = false;
      restThenBurst(REST_MIN_MS + Math.random() * REST_RANDOM_MS);
    }

    async function gather() {
      busy = true;
      scatterTo(1);
      await animate(1, 0, { ...GATHER, onUpdate: scatterTo });
      scatterTo(0);
      busy = false;
    }

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      clearTimeout(restTimer);
      picture.style.opacity = "";
      identity.style.removeProperty("--scatter-lean");
      canvas.remove();
    });

    picture.after(canvas);
    fitToBox();
    new ResizeObserver(fitToBox).observe(canvas);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(canvas);
    restThenBurst(FIRST_REST_MS);
    return { gather };
  }

  portraitReady = startPortraitScatter().catch(() => null);
}

// Boot machine. The one place that knows which phase the opening is in.
// It writes the phase to data-boot and CSS only paints what each phase
// looks like; nothing else decides.
//   parked   – set by the page head, everything waits
//   waking   – the identity links speak in one by one
//   speaking – the small tick lights up, the intro reads itself out,
//              then its logos fade in together
//   settling – the other entries stagger in
//   (none)   – ready
// The page holds still until the intro is done: no scroll, no clicks, no
// keys. While settling, any scroll or key skips to ready.
if (!reduced && root.hasAttribute("data-boot")) {
  const LOCKED_PHASES = new Set(["parked", "waking", "speaking"]);
  const PAUSE_BETWEEN_PHASES_MS = 150;
  const LOGOS_BEFORE_SETTLING_MS = 300;
  const BOOT_SAFETY_MS = 6000;
  const PORTRAIT_WAIT_MS = 400;

  const phoneBoot = phoneLayout();
  const firstItem = entryCache[0];
  const ease = [0.16, 1, 0.3, 1];
  const running = [];
  let finished = false;

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const play = (...args) => {
    const animation = animate(...args);
    running.push(animation);
    return animation;
  };

  function enterPhase(phase) {
    if (finished) return false;
    root.setAttribute("data-boot", phase);
    document.body.inert = LOCKED_PHASES.has(phase);
    return true;
  }

  // The wide page docks the intro on the lamp before the sequence. On the
  // phone that scroll would start with the name already gone.
  if (!phoneBoot && firstItem) {
    const scrollTarget = Math.max(0, firstItem.titleDocTop - cachedDialY);
    if (scrollTarget !== window.scrollY) window.scrollTo(0, scrollTarget);
  }
  // The lamp is not wired up until the boot ends, so light the intro now
  // or its words appear dimmed and only brighten at the end.
  if (firstItem) {
    tickedEntryIdx = 0;
    firstItem.el.classList.add("is-acked");
    firstItem.el.style.setProperty("--bright", "1");
  }

  // Gives each visible identity line its moment, top to bottom, the same
  // way the intro's words get theirs. On the phone the links under the lamp
  // are gone, so the picture, name and title stand in. Returns how long the
  // links take to arrive.
  function cueIdentity() {
    const visible = [...document.querySelectorAll(".cv-id__avatar, .cv-id__line, .cv-id__tagline")]
      .filter((el) => el.getClientRects().length > 0)
      .sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return ra.top - rb.top || ra.left - rb.left;
      });
    visible.forEach((el, i) => {
      el.style.setProperty("--word-at", `${WORD_LEAD_MS + i * WORD_STEP_MS}ms`);
    });
    return WORD_LEAD_MS + Math.max(0, visible.length - 1) * WORD_STEP_MS;
  }

  function plugIn() {
    const rulerAlpha = parseFloat(
      getComputedStyle(root).getPropertyValue("--ruler-alpha")
    ) || 0.13;
    if (detentEl && !phoneBoot) {
      play(detentEl,
        { opacity: [0, 1, 1, 0] },
        { duration: 1.0, times: [0, 0.06, 0.45, 1], ease: easeOut });
    }
    play(".dial-ruler",
      { clipPath: ["inset(0% 0% 100% 0%)", "inset(0% 0% 0% 0%)"] },
      { duration: 0.9, delay: 0.15, ease });
    play(".dial-ruler__track",
      { opacity: [0, rulerAlpha, rulerAlpha, cachedRulerRestAlpha] },
      { duration: 1.4, delay: 0.15, times: [0, 0.2, 0.7, 1], ease });
  }

  // The logos and the other entries come in the same gentle way.
  const arrival = phoneBoot
    ? { keyframes: { opacity: [0, 1], x: [-12, 0] }, duration: 0.5, step: 0.06 }
    : { keyframes: { opacity: [0, 1], y: [16, 0] }, duration: 0.55, step: 0.05 };

  function showLogos() {
    play(".cv-clients", arrival.keyframes, { duration: arrival.duration, ease });
  }

  function settle() {
    return play(".cv-entry", arrival.keyframes,
      { duration: arrival.duration, delay: stagger(arrival.step), ease });
  }

  function skipToReady() { finishBoot(); }

  function finishBoot() {
    if (finished) return;
    finished = true;
    running.forEach((animation) => animation.stop());
    root.removeAttribute("data-boot");
    document.body.inert = false;
    document.querySelectorAll(
      ".theme-toggle__lamp, .cv-id__avatar, .cv-id__line, .cv-id__tagline, .social-bar, .cv-clients, .cv-entry, .dial-ruler__track, .dial-ruler"
    ).forEach((n) => {
      n.style.opacity = "";
      n.style.transform = "";
      n.style.filter = "";
      n.style.clipPath = "";
      n.style.willChange = "";
    });
    window.removeEventListener("wheel", skipToReady);
    window.removeEventListener("touchstart", skipToReady);
    window.removeEventListener("keydown", skipToReady);
    measureLayout();
    initLamp();
    syncEntryVideos();
    syncSocialDock();
  }

  // On the phone the portrait gathers itself from scattered pixels while
  // the name and title speak in. If it is not ready in time, the picture
  // simply appears with the others.
  async function gatherPortrait() {
    if (!phoneBoot) return;
    const portrait = await Promise.race([portraitReady, wait(PORTRAIT_WAIT_MS).then(() => null)]);
    if (portrait && !finished) await portrait.gather();
  }

  async function runBoot() {
    const identitySpokenMs = cueIdentity();
    const gathering = gatherPortrait();
    enterPhase("waking");
    await Promise.all([wait(identitySpokenMs + PAUSE_BETWEEN_PHASES_MS), gathering]);

    if (!enterPhase("speaking")) return;
    plugIn();
    await wait(introSpokenMs + PAUSE_BETWEEN_PHASES_MS);
    if (finished) return;
    showLogos();
    await wait(LOGOS_BEFORE_SETTLING_MS);

    if (!enterPhase("settling")) return;
    window.addEventListener("wheel", skipToReady, { passive: true });
    window.addEventListener("touchstart", skipToReady, { passive: true });
    window.addEventListener("keydown", skipToReady);
    await settle().finished;
    finishBoot();
  }

  runBoot().catch(finishBoot);
  setTimeout(finishBoot, BOOT_SAFETY_MS);
} else {
  root.removeAttribute("data-boot");
  measureLayout();
  initLamp();
  syncEntryVideos();
  syncSocialDock();
}

// Hover warmth — a mouse resting on an undialed entry lifts it to
// HOVER_BRIGHT_FLOOR. No outline or frame: the text itself warms.
function initHoverWarmth() {
  if (!canHoverFine) return;
  let hoveredIdx = -1;

  function setHovered(idx) {
    if (idx === hoveredIdx) return;
    if (hoveredIdx !== -1) hovered.delete(entryCache[hoveredIdx].el);
    hoveredIdx = idx;
    if (idx !== -1) hovered.add(entryCache[idx].el);
    window.dispatchEvent(new CustomEvent("cv:hoverchange"));
  }

  entryCache.forEach((item, idx) => {
    item.el.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      setHovered(idx);
    });
    item.el.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      if (e.relatedTarget?.closest?.(".cv-intro, .cv-entry")) return;
      setHovered(-1);
    });
  });

  window.addEventListener("scroll", () => {
    if (hoveredIdx !== -1) setHovered(-1);
  }, { passive: true });
}

initHoverWarmth();

// Click-to-dial
{
  const HOLD_TIMEOUT_MS = 1500;
  let holdTimer = 0;

  entryCache.forEach((item, i) => {
    item.el.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      if (item.el.classList.contains("is-acked")) return;

      clearTimeout(holdTimer);
      entryCache.forEach((x) => x.el.classList.remove("is-lit-hold"));
      item.el.classList.add("is-lit-hold");
      scrollToIndex(i);
      holdTimer = setTimeout(
        () => item.el.classList.remove("is-lit-hold"),
        HOLD_TIMEOUT_MS
      );
    });
  });
}

if (!reduced) {
  const track = [...document.querySelectorAll(".dial-ruler__track")];
  const FADE_IN_MS = 220;
  const FADE_OUT_MS = 180;
  const IDLE_MS = 220;

  if (track.length) {
    let current = null;
    let idleTimer = 0;
    let shown = false;

    function fadeIn() {
      if (shown) return;
      shown = true;
      root.setAttribute("data-scrolling", "");
      current?.stop();
      current = animate(
        track,
        { opacity: cachedRulerAlpha },
        { duration: FADE_IN_MS / 1000, ease: circOut }
      );
    }

    function fadeOut() {
      if (!shown) return;
      shown = false;
      root.removeAttribute("data-scrolling");
      current?.stop();
      current = animate(
        track,
        { opacity: cachedRulerRestAlpha },
        { duration: FADE_OUT_MS / 1000, ease: easeOut }
      );
    }

    window.addEventListener("scroll", () => {
      if (root.hasAttribute("data-boot")) return;
      fadeIn();
      clearTimeout(idleTimer);
      idleTimer = setTimeout(fadeOut, IDLE_MS);
    }, { passive: true });
  }
}

// Spatial tooltip. One window for every icon: it travels and resizes, and
// the label strip counter-slides so the word stays put inside the window.
// First hover waits briefly and appears in place. Moving across the bar
// animates immediately. Keyboard placement does not travel.
(() => {
  const bar = document.querySelector(".social-bar");
  if (!bar) return;
  const links = [...bar.querySelectorAll(".social-bar__link")];
  const labels = [...bar.querySelectorAll(".social-bar__tip-label")];
  const tip = bar.querySelector(".social-bar__tip");
  if (!tip || !links.length || links.length !== labels.length) return;

  const OPEN_DELAY = 90;
  const CLOSE_DELAY = 50;
  const FORGET_MS = 160;

  let openIndex = -1;
  let pending = -1;
  let enterTimer = 0;
  let leaveTimer = 0;
  let forgetTimer = 0;

  function place(index, travel) {
    const linkBox = links[index].getBoundingClientRect();
    const barBox = bar.getBoundingClientRect();
    const width = Math.ceil(labels[index].getBoundingClientRect().width);
    let shift = 0;
    for (let j = 0; j < index; j++) shift -= labels[j].offsetWidth;
    const center = linkBox.left + linkBox.width / 2 - barBox.left;
    const x = Math.round(center - width / 2);

    if (!travel) tip.classList.add("is-instant");
    tip.style.setProperty("--x", `${x}px`);
    tip.style.setProperty("--w", `${width}px`);
    tip.style.setProperty("--shift", `${shift}px`);
    if (!travel) {
      tip.getBoundingClientRect();
      tip.classList.remove("is-instant");
    }
  }

  function show(index, viaPointer) {
    clearTimeout(leaveTimer);
    clearTimeout(forgetTimer);
    const canSlide = openIndex >= 0 && openIndex !== index && viaPointer && !reduced;
    openIndex = index;
    place(index, canSlide);
    tip.classList.add("is-open");
  }

  function hide(forgetNow) {
    tip.classList.remove("is-open");
    clearTimeout(forgetTimer);
    if (forgetNow) openIndex = -1;
    else forgetTimer = setTimeout(() => { openIndex = -1; }, FORGET_MS);
  }

  if (canHoverFine) {
    links.forEach((link, index) => {
      link.addEventListener("pointerenter", () => {
        clearTimeout(leaveTimer);
        pending = index;
        if (openIndex >= 0) {
          clearTimeout(enterTimer);
          enterTimer = 0;
          show(index, true);
          return;
        }
        if (enterTimer) return;
        enterTimer = setTimeout(() => {
          enterTimer = 0;
          if (pending >= 0) show(pending, true);
        }, OPEN_DELAY);
      });
    });

    bar.addEventListener("pointerleave", () => {
      clearTimeout(enterTimer);
      enterTimer = 0;
      pending = -1;
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => {
        if (bar.matches(":focus-within")) return;
        hide(false);
      }, CLOSE_DELAY);
    });
  }

  bar.addEventListener("focusin", (event) => {
    const link = event.target.closest(".social-bar__link");
    if (!link || !bar.contains(link)) return;
    const index = links.indexOf(link);
    if (index < 0) return;
    clearTimeout(enterTimer);
    enterTimer = 0;
    clearTimeout(leaveTimer);
    show(index, false);
  });

  bar.addEventListener("focusout", (event) => {
    if (bar.contains(event.relatedTarget)) return;
    if (canHoverFine && bar.matches(":hover")) return;
    clearTimeout(enterTimer);
    enterTimer = 0;
    hide(false);
  });

  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!tip.classList.contains("is-open") && !enterTimer) return;
    clearTimeout(enterTimer);
    enterTimer = 0;
    pending = -1;
    clearTimeout(leaveTimer);
    hide(true);
  });

  function follow() {
    if (openIndex >= 0 && tip.classList.contains("is-open")) place(openIndex, false);
  }

  window.addEventListener("resize", follow);
  document.fonts?.ready.then(follow);
})();
