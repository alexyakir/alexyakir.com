// The portrait is made of particles. Every filled square of the drawing is
// one, with its own place in the face. While the face is on screen they are
// all in place and nothing floats.
//
// As the page scrolls down, the top edge of the screen hits the face. The
// particles it touches scatter and keep drifting, as they would in space. Most
// of them leave the screen, and a few keep floating on it. Scrolling back up,
// each particle flies back to its place once that place is clear of the edge.
//
// A particle is the same solid square on the face and off it.
//
// Two canvases. The portrait canvas sits in the page and is only redrawn when
// a particle leaves or lands, so the face scrolls like any picture. The field
// canvas is fixed behind the page and draws the scattered ones. Until this
// script runs, and for readers who ask for less motion, the portrait is a
// plain image.

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const words = document.querySelectorAll(".cv-id__name, .cv-id__line, .cv-entry__head, .cv-entry__body, .cv-clients, .signup");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// How many keep floating on the screen after the rest have drifted off it.
const STAYING = { min: 30, max: 130, screenAreaEach: 10000 };

// The hit, in px and seconds. It reaches a little ahead of the edge, so the
// face breaks up unevenly instead of along a straight line. Few particles get
// thrown hard and most only a little.
const HIT_REACH_PX = 26;
const THROW_SPEED = [12, 330];
const THROW_FROM_SCROLL = 0.35;
const SCROLL_SPEED_MAX = 1400;
const DRAG = [0.7, 2.4];

// The drift that is left once the throw wears off.
const STAYING_SPEED = [2, 9];
const LEAVING_SPEED = [9, 42];
const AIR_SPEED = 3;

// How much of the page's scroll a scattered particle follows.
const STAYING_DEPTH = [0.04, 0.3];
const LEAVING_DEPTH = [0.25, 0.9];

// Going back. HIT_REACH_PX and this together stay below the portrait's
// distance from the top of the page, so at the top every particle is home.
const CLEAR_OF_EDGE_PX = [6, 32];
const REACTION_S = [0, 0.7];
const PULL_STRENGTH = [3, 7.5];
const CURVE = 1.6;

const CALM_FRAME_MS = 30;
const CALM_SPEED = 45;
const OFF_SCREEN_PX = 6;
const WORDS_CLEARANCE_PX = 4;

const between = (min, max) => min + Math.random() * (max - min);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// Random numbers that gather around zero, so most are small and a few large.
const bell = () => Math.random() + Math.random() + Math.random() - 1.5;

// Reads which squares of the drawing are filled. The image is the only copy
// of the drawing.
function readArt(image) {
  const cols = image.naturalWidth;
  const rows = image.naturalHeight;
  const reader = document.createElement("canvas");
  reader.width = cols;
  reader.height = rows;
  const context = reader.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, cols, rows);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (data[(y * cols + x) * 4 + 3] > 128) cells.push({ x, y });
    }
  }
  return { cols, rows, cells };
}

async function startPixels() {
  const images = Object.fromEntries(
    [...portrait.querySelectorAll("img")].map((image) => [image.dataset.theme, image]));
  // The image for the other theme is not displayed, so load both explicitly.
  await Promise.all(Object.values(images).map((image) => image.decode()));
  const arts = Object.fromEntries(
    Object.entries(images).map(([theme, image]) => [theme, readArt(image)]));

  const face = document.createElement("canvas");
  face.className = "portrait__pixels";
  const field = document.createElement("canvas");
  field.className = "pixel-field";
  field.setAttribute("aria-hidden", "true");
  const faceContext = face.getContext("2d");
  const fieldContext = field.getContext("2d");
  if (!faceContext || !fieldContext) return;

  let art = arts[root.dataset.theme] ?? arts.dark;
  let ink = "";
  let cell = 1;
  let faceLeft = 0;
  let faceDocTop = 0;
  let fieldW = 0;
  let fieldH = 0;
  let scale = 1;
  let faceStale = true;
  let wordBoxes = [];
  let painted = [];
  let lastScrollY = Math.max(0, window.scrollY);
  let last = 0;
  let calm = true;
  let pixels = [];

  const homeX = (p) => faceLeft + p.home.x * cell;
  const homeY = (p) => faceDocTop - lastScrollY + p.home.y * cell;
  const isHit = (p) => homeY(p) < p.reach;
  const isClear = (p) => homeY(p) > p.reach + p.clearance;

  // ── Changing state ──────────────────────────────────────────────────────

  function setDrift(p, angle) {
    const speed = between(...(p.stays ? STAYING_SPEED : LEAVING_SPEED));
    p.driftX = Math.cos(angle) * speed;
    p.driftY = Math.sin(angle) * speed;
  }

  // The edge comes from above, so it throws particles down and outward. A
  // faster scroll throws them harder.
  function scatter(p, scrolled, scrollSpeed) {
    if (p.state === "home") {
      p.x = homeX(p);
      // Where on its way the edge met this particle.
      p.y = Math.max(0, homeY(p) + scrolled * Math.random());
      p.vx = 0;
      p.vy = 0;
      faceStale = true;
    }
    p.state = "loose";
    p.away = false;
    const angle = Math.atan2(between(-0.25, 1), (p.home.x / art.cols - 0.5) * 1.5 + bell() * 1.2);
    const [slowest, fastest] = THROW_SPEED;
    const speed = slowest + (fastest - slowest) * Math.random() ** 3
      + scrollSpeed * THROW_FROM_SCROLL * Math.random() ** 2;
    p.vx += Math.cos(angle) * speed;
    p.vy += Math.sin(angle) * speed;
    setDrift(p, angle + bell() * 0.8);
  }

  // The page was opened further down, long after the hit.
  function startScattered(p) {
    p.state = "loose";
    p.away = !p.stays;
    p.x = between(0, fieldW);
    p.y = p.stays ? between(0, fieldH) : -OFF_SCREEN_PX;
    setDrift(p, between(0, Math.PI * 2));
    p.vx = p.driftX;
    p.vy = p.driftY;
  }

  // Sent off to one side, so it curves in instead of flying a straight line.
  function pull(p) {
    p.state = "pulled";
    p.away = false;
    p.wait = between(...REACTION_S);
    p.age = 0;
    const curve = bell() * CURVE;
    p.vx += (homeY(p) - p.y) * curve;
    p.vy -= (homeX(p) - p.x) * curve;
  }

  function land(p) {
    p.state = "home";
    faceStale = true;
  }

  // ── Movement ────────────────────────────────────────────────────────────

  function moveLoose(p, dt, seconds) {
    const settle = 1 - Math.exp(-dt * p.drag);
    // Slow currents that change from place to place, so that no path is a
    // ruler-straight line.
    const airX = Math.sin(p.y * 0.011 + seconds * 0.23) * AIR_SPEED;
    const airY = Math.cos(p.x * 0.009 - seconds * 0.19) * AIR_SPEED;
    p.vx += (p.driftX + airX - p.vx) * settle;
    p.vy += (p.driftY + airY - p.vy) * settle;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  // Off one side of the screen. Staying particles come back in on the other
  // side, and the rest wait where they left.
  function leaveScreen(p) {
    const width = fieldW + 2 * OFF_SCREEN_PX;
    const height = fieldH + 2 * OFF_SCREEN_PX;
    const outX = p.x < -OFF_SCREEN_PX ? -1 : p.x > fieldW + OFF_SCREEN_PX ? 1 : 0;
    const outY = p.y < -OFF_SCREEN_PX ? -1 : p.y > fieldH + OFF_SCREEN_PX ? 1 : 0;
    if (!outX && !outY) return;
    if (p.stays) {
      p.x -= outX * width;
      p.y -= outY * height;
      return;
    }
    p.x = clamp(p.x, -OFF_SCREEN_PX, fieldW + OFF_SCREEN_PX);
    p.y = clamp(p.y, -OFF_SCREEN_PX, fieldH + OFF_SCREEN_PX);
    p.vx = 0;
    p.vy = 0;
    p.away = true;
  }

  // The pull builds up, and each particle answers it with its own strength.
  // Some swing a little past their place before they settle into it.
  function movePulled(p, dt) {
    p.age += dt;
    const dx = homeX(p) - p.x;
    const dy = homeY(p) - p.y;
    if ((Math.hypot(dx, dy) < 1 && Math.hypot(p.vx, p.vy) < 60) || p.age > 4) {
      land(p);
      return;
    }
    const strength = p.strength * Math.min(1, 0.2 + p.age * 1.1);
    const slowing = Math.exp(-2 * p.grip * strength * dt);
    p.vx = (p.vx + dx * strength * strength * dt) * slowing;
    p.vy = (p.vy + dy * strength * strength * dt) * slowing;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  // ── Drawing ─────────────────────────────────────────────────────────────

  function drawFace() {
    faceStale = false;
    faceContext.clearRect(0, 0, face.width, face.height);
    faceContext.fillStyle = ink;
    const square = cell * scale;
    for (const { state, home } of pixels) {
      if (state !== "home") continue;
      const x = Math.round(home.x * square);
      const y = Math.round(home.y * square);
      faceContext.fillRect(x, y, Math.round((home.x + 1) * square) - x, Math.round((home.y + 1) * square) - y);
    }
  }

  // A speck that rests on a letter reads as a typo. One that flies past does
  // not.
  function isOnWords(p) {
    if (Math.abs(p.vx) + Math.abs(p.vy) > CALM_SPEED) return false;
    const docY = p.y + lastScrollY;
    return wordBoxes.some((box) => p.x > box.left && p.x < box.right && docY > box.top && docY < box.bottom);
  }

  function drawField() {
    for (const [x, y, size] of painted) fieldContext.clearRect(x, y, size, size);
    painted = [];
    fieldContext.fillStyle = ink;
    const size = Math.max(1, Math.round(cell * scale));
    for (const p of pixels) {
      if (p.state === "home" || p.away || isOnWords(p)) continue;
      const x = Math.round(p.x * scale);
      const y = Math.round(p.y * scale);
      fieldContext.fillRect(x, y, size, size);
      painted.push([x, y, size]);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const scrollY = Math.max(0, window.scrollY);
    const scrolled = scrollY - lastScrollY;
    if (calm && !scrolled && now - last < CALM_FRAME_MS) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    const scrollSpeed = dt ? clamp(scrolled / dt, 0, SCROLL_SPEED_MAX) : 0;
    last = now;
    lastScrollY = scrollY;
    calm = true;

    for (const p of pixels) {
      if (p.state === "home") {
        if (!isHit(p)) continue;
        scatter(p, scrolled, scrollSpeed);
      } else if (p.state === "pulled" && isHit(p)) {
        scatter(p, scrolled, scrollSpeed);
      } else if (p.state === "loose" && isClear(p)) {
        pull(p);
      }

      if (p.away) continue;
      if (p.state === "loose") {
        p.y -= scrolled * p.depth;
        moveLoose(p, dt, now / 1000);
        leaveScreen(p);
      } else if (p.wait > 0) {
        p.wait -= dt;
      } else {
        movePulled(p, dt);
      }
      if (calm && (p.state === "pulled" || Math.abs(p.vx) + Math.abs(p.vy) > CALM_SPEED)) calm = false;
    }
    if (faceStale) drawFace();
    drawField();
  }

  // ── Setup ───────────────────────────────────────────────────────────────

  function makePixels() {
    const staying = clamp((fieldW * fieldH) / STAYING.screenAreaEach, STAYING.min, STAYING.max);
    return art.cells.map((home) => {
      const stays = Math.random() < staying / art.cells.length;
      return {
        home,
        stays,
        state: "home",
        away: false,
        wait: 0,
        age: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        driftX: 0,
        driftY: 0,
        reach: HIT_REACH_PX * Math.random() ** 3,
        clearance: between(...CLEAR_OF_EDGE_PX),
        drag: between(...DRAG),
        depth: between(...(stays ? STAYING_DEPTH : LEAVING_DEPTH)),
        strength: between(...PULL_STRENGTH),
        grip: between(0.75, 1),
      };
    });
  }

  // The two themes are two drawings, so the particles are made anew. The ones
  // floating on the screen stay where they are and only change color.
  function useTheme() {
    const floating = pixels.filter((p) => p.state !== "home" && !p.away);
    art = arts[root.dataset.theme] ?? arts.dark;
    ink = getComputedStyle(root).getPropertyValue("--ink").trim();
    pixels = makePixels();
    const scattered = pixels.filter(isHit);
    scattered.forEach(startScattered);
    scattered
      .sort((a, b) => b.stays - a.stays)
      .slice(0, floating.length)
      .forEach((p, i) => {
        const { x, y, vx, vy } = floating[i];
        Object.assign(p, { x, y, vx, vy, away: false });
      });
    faceStale = true;
  }

  function measure() {
    scale = Math.min(3, window.devicePixelRatio || 1);
    const box = portrait.getBoundingClientRect();
    faceLeft = box.left + window.scrollX;
    faceDocTop = box.top + window.scrollY;
    cell = box.width / art.cols;
    wordBoxes = [...words].map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return {
        left: left - WORDS_CLEARANCE_PX,
        right: right + WORDS_CLEARANCE_PX,
        top: top + window.scrollY - WORDS_CLEARANCE_PX,
        bottom: bottom + window.scrollY + WORDS_CLEARANCE_PX,
      };
    });
    face.width = Math.round(box.width * scale);
    face.height = Math.round(box.height * scale);
    fieldW = field.clientWidth;
    fieldH = field.clientHeight;
    field.width = Math.round(fieldW * scale);
    field.height = Math.round(fieldH * scale);
    painted = [];
    drawFace();
    drawField();
  }

  document.body.prepend(field);
  portrait.append(face);
  measure();
  useTheme();
  drawFace();
  portrait.classList.add("is-live");

  const resized = new ResizeObserver(measure);
  resized.observe(field);
  resized.observe(document.body);

  new MutationObserver(useTheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  requestAnimationFrame(frame);
}

if (portrait && !reducedMotion.matches) startPixels();
