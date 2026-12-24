// The portrait is made of particles. Every filled square of the drawing is
// one, with its own place in the face. While the face is on screen they are
// all in place and nothing floats.
//
// As the page scrolls down, the top edge of the screen hits the face. Each
// particle leaves from its own place at the moment the edge gets to it. How
// fast the page was moving decides how hard it is thrown, and so how far it
// gets before it starts to float. Scrolling back up, it returns to its place
// once that is clear of the edge.
//
// No particle is ever made up, moved unseen or hidden: whatever floats came
// out of the face, and is on its way from or to its place there.
//
// A particle is the same solid square on the face and off it. On the face all
// are fully lit. Off it each has its own lightness, most of them dim and a few
// bright, and it gets there and back gradually.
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

// Particles far away hardly follow the page's scroll, so they stay on the
// screen for the whole page. The others are close, and leave with the page.
const FAR = { min: 40, max: 150, screenAreaEach: 9000 };
const FAR_DEPTH = [0, 0.05];
const NEAR_DEPTH = [0.3, 0.95];

// The hit, in px and seconds. A particle bounces off the edge with a share of
// the edge's speed. What it is thrown with, divided by its drag, is how far it
// gets.
const EDGE_SPEED_MAX = 2200;
const EDGE_SPEED_SMOOTHING = 0.4;
const BOUNCE = [0.12, 1.5];
const SLOWEST_THROW = [20, 170];
const FAR_THROW = 2;
const DRAG = [1.1, 2.8];
const SPREAD = 1.1;
// A hard hit also shakes loose particles just ahead of the edge.
const SHAKE_PX = 16;

// Floating. No particle settles on words, where it would read as a typo. One
// that would is thrown another way and a bit further.
const WORDS_CLEARANCE_PX = 6;
const AIM_TRIES = 8;
const AIM_FURTHER = 1.22;
const DRIFT_SPEED = [1, 6];
const AIR_REACH_PX = 5;

// Going back. It is quick, so the face follows the hand: each row comes
// together as soon as the edge is off it. The clearance stays below the
// portrait's distance from the top of the page, so at the top every particle
// is home.
const CLEAR_OF_EDGE_PX = [1, 10];
const REACTION_S = [0, 0.04];
const PULL_STRENGTH = [20, 38];
const CURVE = 6;
// Close enough and slow enough to take its place.
const LANDING = { px: 2, speed: 160 };

// Lightness off the face, from 0 (the page color) to 1 (fully lit).
const LIGHT = [0.1, 0.95];
const FEW_ARE_BRIGHT = 2.6;
const DIMMING_SPEED = 1.6;
const LIGHTING_SPEED = 14;
const SHADES = 255;

const CALM_FRAME_MS = 30;
const CALM_SPEED = 45;
const OFF_SCREEN_PX = 6;

const between = (min, max) => min + Math.random() * (max - min);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// Random numbers that gather around zero, so most are small and a few large.
const bell = () => Math.random() + Math.random() + Math.random() - 1.5;

// The colors from the page color to the ink, as solid colors.
function makeShades() {
  const { color, backgroundColor } = getComputedStyle(document.body);
  const [page, ink] = [backgroundColor, color].map((text) => text.match(/[\d.]+/g).slice(0, 3).map(Number));
  return Array.from({ length: SHADES + 1 }, (_, i) =>
    `rgb(${page.map((from, c) => Math.round(from + (ink[c] - from) * (i / SHADES))).join(", ")})`);
}

// Reads which squares of the drawing are filled, and with how much ink. Ink is
// solid, and the skin of the light face is the faintest tint of it. The image
// is the only copy of the drawing.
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
      const tone = data[(y * cols + x) * 4 + 3] / 255;
      if (tone) cells.push({ x, y, tone });
    }
  }
  return { cols, rows, cells };
}

async function startPixels() {
  const images = Object.fromEntries(
    [...portrait.querySelectorAll("img")].map((image) => [image.dataset.theme, image]));
  // The image for the other theme is not displayed, so load both explicitly.
  async function readArts() {
    await Promise.all(Object.values(images).map((image) => image.decode()));
    return Object.fromEntries(
      Object.entries(images).map(([theme, image]) => [theme, readArt(image)]));
  }
  let arts = await readArts();

  const face = document.createElement("canvas");
  face.className = "portrait__pixels";
  const field = document.createElement("canvas");
  field.className = "pixel-field";
  field.setAttribute("aria-hidden", "true");
  const faceContext = face.getContext("2d");
  const fieldContext = field.getContext("2d");
  if (!faceContext || !fieldContext) return;

  let art = arts[root.dataset.theme] ?? arts.dark;
  let shades = [];
  let cell = 1;
  let faceLeft = 0;
  let faceDocTop = 0;
  let fieldW = 0;
  let fieldH = 0;
  let scale = 1;
  let faceStale = true;
  let painted = [];
  let wordBoxes = [];
  let lastScrollY = Math.max(0, window.scrollY);
  let last = 0;
  let calm = true;
  let edgeSpeed = 0;
  let pixels = [];

  const homeX = (p) => faceLeft + p.home.x * cell;
  const homeY = (p) => faceDocTop - lastScrollY + p.home.y * cell;
  const isClear = (p) => homeY(p) > p.clearance;

  // ── Changing state ──────────────────────────────────────────────────────

  function isOnWords(x, y) {
    const docY = y + lastScrollY;
    return wordBoxes.some((box) => x > box.left && x < box.right && docY > box.top && docY < box.bottom);
  }

  // Where a particle ends up floating, if the edge hits it at this speed. The
  // edge comes from above, so everything goes down and out to the sides.
  function aim(p, speed) {
    const side = (p.home.x / art.cols - 0.5) * 0.9;
    let distance = (p.slowest + speed * p.bounce) * (p.isFar ? FAR_THROW : 1) / p.drag;
    for (let tries = 0; tries < AIM_TRIES; tries++) {
      const angle = Math.PI / 2 - clamp(side + bell() * SPREAD, -1.5, 1.5);
      p.floatX = p.x + Math.cos(angle) * distance;
      p.floatY = p.y + Math.sin(angle) * distance;
      if (p.isFar) {
        p.floatX = clamp(p.floatX, 0, fieldW);
        p.floatY = clamp(p.floatY, 0, fieldH);
      }
      if (!isOnWords(p.floatX, p.floatY)) break;
      distance *= AIM_FURTHER;
    }
    const drift = between(0, Math.PI * 2);
    const driftSpeed = between(...DRIFT_SPEED);
    p.driftX = Math.cos(drift) * driftSpeed;
    p.driftY = Math.sin(drift) * driftSpeed;
  }

  function hit(p, dt) {
    p.state = "loose";
    p.x = homeX(p);
    p.y = homeY(p);
    let since = 0;
    if (p.y < 0) {
      // The edge got here between two frames. Go back to that moment, so the
      // particle leaves from the edge and is already on its way.
      since = Math.min(dt, -p.y / Math.max(1, edgeSpeed));
      p.y = 0;
    }
    aim(p, edgeSpeed);
    faceStale = true;
    moveLoose(p, since);
  }

  // The page was opened further down. Everything is where an ordinary scroll
  // would have left it by now.
  function startScattered(p) {
    p.state = "loose";
    p.x = homeX(p);
    p.y = 0;
    aim(p, 700);
    p.floatY += homeY(p) * p.depth;
    p.x = p.floatX;
    p.y = p.floatY;
    p.lit = p.light;
  }

  // Sent off to one side, so it curves in instead of flying a straight line.
  function pull(p) {
    p.state = "pulled";
    p.wait = between(...REACTION_S);
    p.age = 0;
    const curve = bell() * CURVE;
    p.vx = (homeY(p) - p.y) * curve;
    p.vy = (p.x - homeX(p)) * curve;
  }

  function land(p) {
    p.state = "home";
    p.lit = 1;
    faceStale = true;
  }

  // ── Movement ────────────────────────────────────────────────────────────

  // Slows down evenly toward the spot where it floats, which itself drifts.
  function moveLoose(p, dt) {
    p.floatX += p.driftX * dt;
    p.floatY += p.driftY * dt;
    if (p.isFar) {
      if (p.floatX < 0 || p.floatX > fieldW) p.driftX = Math.abs(p.driftX) * (p.floatX < 0 ? 1 : -1);
      if (p.floatY < 0 || p.floatY > fieldH) p.driftY = Math.abs(p.driftY) * (p.floatY < 0 ? 1 : -1);
    }
    const settle = 1 - Math.exp(-dt * p.drag);
    const seconds = last / 1000;
    const airX = Math.sin(p.floatY * 0.011 + seconds * 0.4 + p.drag * 9) * AIR_REACH_PX;
    const airY = Math.cos(p.floatX * 0.009 - seconds * 0.33 + p.drag * 7) * AIR_REACH_PX;
    p.vx = (p.floatX + airX - p.x) * p.drag;
    p.vy = (p.floatY + airY - p.y) * p.drag;
    p.lit += (p.light - p.lit) * (1 - Math.exp(-dt * DIMMING_SPEED));
    p.x += (p.floatX + airX - p.x) * settle;
    p.y += (p.floatY + airY - p.y) * settle;
  }

  // Each particle answers the pull with its own strength, and settles in its
  // place without swinging past it. This is the exact motion of a spring, so it
  // takes the same time on a slow screen as on a fast one.
  function movePulled(p, dt) {
    p.age += dt;
    const dx = homeX(p) - p.x;
    const dy = homeY(p) - p.y;
    if ((Math.hypot(dx, dy) < LANDING.px && Math.hypot(p.vx, p.vy) < LANDING.speed) || p.age > 2) {
      land(p);
      return;
    }
    p.lit += (1 - p.lit) * (1 - Math.exp(-dt * LIGHTING_SPEED));
    const strength = p.strength * Math.min(1, 0.6 + p.age * 5);
    const left = Math.exp(-strength * dt);
    const pushX = (p.vx - strength * dx) * dt;
    const pushY = (p.vy - strength * dy) * dt;
    p.x = homeX(p) + (pushX - dx) * left;
    p.y = homeY(p) + (pushY - dy) * left;
    p.vx = (p.vx - strength * pushX) * left;
    p.vy = (p.vy - strength * pushY) * left;
  }

  // ── Drawing ─────────────────────────────────────────────────────────────

  function drawFace() {
    faceStale = false;
    faceContext.clearRect(0, 0, face.width, face.height);
    const square = cell * scale;
    for (const { state, home } of pixels) {
      if (state !== "home") continue;
      faceContext.fillStyle = shades[Math.round(home.tone * SHADES)];
      const x = Math.round(home.x * square);
      const y = Math.round(home.y * square);
      faceContext.fillRect(x, y, Math.round((home.x + 1) * square) - x, Math.round((home.y + 1) * square) - y);
    }
  }

  function drawField() {
    for (const [x, y, size] of painted) fieldContext.clearRect(x, y, size, size);
    painted = [];
    const size = Math.max(1, Math.round(cell * scale));
    for (const p of pixels) {
      if (p.state === "home" || p.y < -OFF_SCREEN_PX || p.y > fieldH) continue;
      const x = Math.round(p.x * scale);
      const y = Math.round(p.y * scale);
      fieldContext.fillStyle = shades[Math.round(p.lit * p.home.tone * SHADES)];
      fieldContext.fillRect(x, y, size, size);
      painted.push([x, y, size]);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    // Zoomed, or moved to another screen.
    if ((window.devicePixelRatio || 1) !== scale) measure();
    const scrollY = Math.max(0, window.scrollY);
    const scrolled = scrollY - lastScrollY;
    if (calm && !scrolled && now - last < CALM_FRAME_MS) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    if (dt) edgeSpeed += (clamp(scrolled / dt, 0, EDGE_SPEED_MAX) - edgeSpeed) * EDGE_SPEED_SMOOTHING;
    const shake = SHAKE_PX * (edgeSpeed / EDGE_SPEED_MAX);
    last = now;
    lastScrollY = scrollY;
    calm = true;

    for (const p of pixels) {
      const isHit = scrolled > 0 && homeY(p) < shake * p.looseness;
      if (p.state === "home") {
        if (isHit || homeY(p) < 0) hit(p, dt);
        continue;
      }
      if (p.state === "loose") {
        p.y -= scrolled * p.depth;
        p.floatY -= scrolled * p.depth;
        if (isClear(p)) pull(p);
        else moveLoose(p, dt);
      } else if (homeY(p) < 0) {
        // Hit again on its way back: it turns around from where it is.
        p.state = "loose";
        aim(p, edgeSpeed);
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
    const far = clamp((fieldW * fieldH) / FAR.screenAreaEach, FAR.min, FAR.max);
    const isInk = (home) => home.tone === 1;
    const inked = art.cells.filter(isInk).length;
    return art.cells.map((home) => {
      // Skin is too faint to see in the distance.
      const isFar = isInk(home) && Math.random() < far / inked;
      return {
        home,
        isFar,
        state: "home",
        wait: 0,
        age: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        floatX: 0,
        floatY: 0,
        driftX: 0,
        driftY: 0,
        light: LIGHT[0] + (LIGHT[1] - LIGHT[0]) * Math.random() ** FEW_ARE_BRIGHT,
        lit: 1,
        // Most take little of the edge's speed, a few take a lot.
        bounce: BOUNCE[0] + (BOUNCE[1] - BOUNCE[0]) * Math.random() ** 2.2,
        slowest: between(...SLOWEST_THROW),
        looseness: Math.random() ** 2,
        drag: between(...DRAG),
        depth: between(...(isFar ? FAR_DEPTH : NEAR_DEPTH)),
        clearance: between(...CLEAR_OF_EDGE_PX),
        strength: between(...PULL_STRENGTH),
      };
    });
  }

  // The two themes are two drawings, so the particles are made anew. The ones
  // that are floating pass their positions on.
  function useTheme() {
    const floating = pixels.filter((p) => p.state !== "home");
    art = arts[root.dataset.theme] ?? arts.dark;
    shades = makeShades();
    pixels = makePixels();
    const scattered = pixels.filter((p) => homeY(p) < 0);
    scattered.forEach(startScattered);
    for (const isFar of [true, false]) {
      const before = floating.filter((p) => p.isFar === isFar);
      scattered
        .filter((p) => p.isFar === isFar)
        .slice(0, before.length)
        .forEach((p, i) => {
          const { x, y, floatX, floatY, depth, light, lit } = before[i];
          Object.assign(p, { x, y, floatX, floatY, depth, light, lit });
        });
    }
    faceStale = true;
  }

  // Makes a square a whole number of screen pixels, also on screens where the
  // size in style.css is not.
  function fitCell() {
    const density = window.devicePixelRatio || 1;
    portrait.style.removeProperty("--cell");
    const wanted = parseFloat(getComputedStyle(portrait).getPropertyValue("--cell"));
    const fitted = Math.max(1, Math.round(wanted * density)) / density;
    if (Math.abs(fitted - wanted) > 0.001) portrait.style.setProperty("--cell", `${fitted}px`);
  }

  function measure() {
    fitCell();
    scale = window.devicePixelRatio || 1;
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
  // The words move a little during the opening, so measure once they rest.
  Promise.allSettled(document.getAnimations().map((animation) => animation.finished)).then(measure);

  // The window moved to a screen that takes the other drawing.
  for (const image of Object.values(images)) {
    image.addEventListener("load", async () => {
      arts = await readArts();
      art = arts[root.dataset.theme] ?? arts.dark;
      measure();
      useTheme();
    });
  }

  new MutationObserver(useTheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  requestAnimationFrame(frame);
}

if (portrait && !reducedMotion.matches) startPixels();
