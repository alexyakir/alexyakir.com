// The portrait is built from its own pixels, and a few of them are loose.
// Loose pixels leave a hole in the face, drift around the page, and every
// now and then the face pulls some of them back into place. Resting a mouse
// on the face, or focusing it, pulls all of them in.
//
// Two canvases. The portrait canvas sits in the page and is only redrawn
// when a pixel leaves or lands, so the face scrolls like any picture. The
// field canvas is fixed behind the page and draws the few loose squares.
// Until this script runs, and for readers who ask for less motion, the
// portrait is a plain image with every pixel in place.

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const words = document.querySelectorAll(".cv-id__name, .cv-id__line, .cv-entry__head, .cv-entry__body, .cv-clients, .signup");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const CRUMBS = 12;
const DRIFTERS_MIN = 7;
const DRIFTERS_MAX = 18;
const PAGE_AREA_PER_DRIFTER = 65000;
const CRUMB_REACH = [4, 20];
// In px. A square is this big while loose, and shrinks to the size of the
// drawing's own squares as it lands.
const CRUMB_SIZES = [1, 1, 2];
const DRIFTER_SIZES = [2, 2, 3];

const LEAVE_SPEED_MAX = 95;
const PULL_SPEED_MAX = 1100;
const PULL_EVERY_MS = [9000, 16000];
const PULL_SHARE = 0.6;
const PULL_STAGGER_S = 0.9;
const HOLD_S = [2.5, 6];
const FIRST_LEAVE_S = [0.6, 4.5];

const CALM_FRAME_MS = 30;
const EDGE_FADE_PX = 70;
const OFF_PAGE_PX = 12;
const WORDS_CLEARANCE_PX = 18;

const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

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
  return { cols, rows, cells, loosest: loosestCells(cells, cols, rows) };
}

// Pixels come off the back of the head and the end of the neck, never the
// eyes or the mouth.
function loosestCells(cells, cols, rows) {
  const BACK_DEPTH = 5;
  const NECK_FROM = 0.86;
  const lastInRow = new Map();
  for (const cell of cells) lastInRow.set(cell.y, Math.max(cell.x, lastInRow.get(cell.y) ?? 0));
  return cells.filter(({ x, y }) =>
    y > rows * NECK_FROM || (x > cols * 0.55 && lastInRow.get(y) - x < BACK_DEPTH));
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

  let art = null;
  let ink = "";
  let cell = 1;
  let faceLeft = 0;
  let faceDocTop = 0;
  let fieldW = 0;
  let fieldH = 0;
  let scale = 1;
  let faceStale = true;
  let wordBoxes = [];
  let attending = false;
  let nextPullAt = performance.now() + between(...PULL_EVERY_MS);
  let lastScrollY = window.scrollY;
  let last = 0;
  let painted = [];

  const pixels = [];

  // ── Where things are ────────────────────────────────────────────────────

  const homeX = (p) => faceLeft + p.home.x * cell;
  const homeY = (p) => faceDocTop - lastScrollY + p.home.y * cell;

  function freeHome() {
    const taken = new Set(pixels.map((p) => p.home));
    return pick(art.loosest.filter((candidate) => !taken.has(candidate)));
  }

  // A crumb stays by the head, out from the side it broke off. Its place is
  // kept relative to the face so it scrolls along with it.
  function crumbSpot(home) {
    const outX = home.x / art.cols - 0.5;
    const outY = home.y / art.rows - 0.5;
    const length = Math.hypot(outX, outY) || 1;
    const reach = between(...CRUMB_REACH);
    return {
      x: home.x * cell + (outX / length) * reach + between(-4, 4),
      y: home.y * cell + (outY / length) * reach + between(-4, 4),
    };
  }

  function leaveFrom(p) {
    p.state = "loose";
    p.x = homeX(p);
    p.y = homeY(p);
    p.vx = 0;
    p.vy = 0;
    p.size = cell;
    p.alpha = 1;
    p.settled = false;
    p.spot = p.crumb ? crumbSpot(p.home) : { x: between(0, fieldW), y: between(0, fieldH) };
    faceStale = true;
  }

  function pull(p, delay) {
    if (p.state !== "loose") return;
    p.state = "pulled";
    p.wait = delay;
    p.age = 0;
    p.swirl = between(-0.55, 0.55);
  }

  function land(p) {
    p.state = "home";
    p.wait = between(...HOLD_S);
    faceStale = true;
  }

  // ── Movement ────────────────────────────────────────────────────────────

  function moveLoose(p, dt, now) {
    let aimX;
    let aimY;
    if (p.crumb) {
      aimX = faceLeft + p.spot.x + Math.cos(now * 0.0004 * p.pace + p.phase) * 3;
      aimY = faceDocTop - lastScrollY + p.spot.y + Math.sin(now * 0.0005 * p.pace + p.phase) * 3;
    } else {
      p.heading += between(-0.6, 0.6) * dt;
      p.spot.x += Math.cos(p.heading) * p.drift * dt;
      p.spot.y += Math.sin(p.heading) * p.drift * dt;
      aimX = p.spot.x;
      aimY = p.spot.y;
    }
    const dx = aimX - p.x;
    const dy = aimY - p.y;
    const distance = Math.hypot(dx, dy) || 1;
    const speed = Math.min(LEAVE_SPEED_MAX, distance * 0.7);
    const steer = 1 - Math.exp(-dt * 1.6);
    p.vx += ((dx / distance) * speed - p.vx) * steer;
    p.vy += ((dy / distance) * speed - p.vy) * steer;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (distance < 30) p.settled = true;

    const ease = 1 - Math.exp(-dt * 0.8);
    p.size += (p.looseSize - p.size) * ease;
    p.alpha += (p.looseAlpha - p.alpha) * ease;

    // Off one side of the page and back in from the other.
    if (!p.crumb && p.settled) {
      const wrapX = p.x < -OFF_PAGE_PX ? 1 : p.x > fieldW + OFF_PAGE_PX ? -1 : 0;
      const wrapY = p.y < -OFF_PAGE_PX ? 1 : p.y > fieldH + OFF_PAGE_PX ? -1 : 0;
      const jumpX = wrapX * (fieldW + 2 * OFF_PAGE_PX);
      const jumpY = wrapY * (fieldH + 2 * OFF_PAGE_PX);
      p.x += jumpX;
      p.spot.x += jumpX;
      p.y += jumpY;
      p.spot.y += jumpY;
    }
  }

  function movePulled(p, dt, now) {
    if (p.wait > 0) {
      p.wait -= dt;
      p.state = "loose";
      moveLoose(p, dt, now);
      p.state = "pulled";
      return;
    }
    p.age += dt;
    const dx = homeX(p) - p.x;
    const dy = homeY(p) - p.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.min(PULL_SPEED_MAX, 40 + 620 * p.age * p.age);
    if (distance <= speed * dt + 1) {
      land(p);
      return;
    }
    // A slight curve in, straightening out as it gets close.
    const curve = p.swirl * Math.min(1, distance / 260);
    const ux = dx / distance;
    const uy = dy / distance;
    const steer = 1 - Math.exp(-dt * 9);
    p.vx += ((ux - uy * curve) * speed - p.vx) * steer;
    p.vy += ((uy + ux * curve) * speed - p.vy) * steer;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const near = 1 - Math.exp(-dt * 4);
    p.size += (cell - p.size) * near;
    p.alpha += (1 - p.alpha) * near;
  }

  function faceOnScreen() {
    const top = faceDocTop - lastScrollY;
    return top + art.rows * cell > 0 && top < fieldH;
  }

  function attract(share) {
    for (const p of pixels) {
      if (Math.random() < share) pull(p, Math.random() * PULL_STAGGER_S);
    }
  }

  // ── Drawing ─────────────────────────────────────────────────────────────

  function drawFace() {
    faceStale = false;
    const away = new Set(pixels.filter((p) => p.state !== "home").map((p) => p.home));
    faceContext.clearRect(0, 0, face.width, face.height);
    faceContext.fillStyle = ink;
    const step = cell * scale;
    for (const square of art.cells) {
      if (away.has(square)) continue;
      const x = Math.round(square.x * step);
      const y = Math.round(square.y * step);
      faceContext.fillRect(x, y, Math.round((square.x + 1) * step) - x, Math.round((square.y + 1) * step) - y);
    }
  }

  // A resting speck on top of a letter reads as a typo, so loose pixels fade
  // out as they come up to any words, and back in on the other side.
  function clearOfWords(p) {
    const docY = p.y + lastScrollY;
    let clearance = WORDS_CLEARANCE_PX;
    for (const box of wordBoxes) {
      const dx = Math.max(box.left - p.x, 0, p.x - box.right);
      const dy = Math.max(box.top - docY, 0, docY - box.bottom);
      clearance = Math.min(clearance, Math.hypot(dx, dy));
    }
    return clearance / WORDS_CLEARANCE_PX;
  }

  function drawField() {
    for (const [x, y, size] of painted) fieldContext.clearRect(x - 1, y - 1, size + 2, size + 2);
    painted = [];
    fieldContext.fillStyle = ink;
    for (const p of pixels) {
      if (p.state === "home") continue;
      const size = Math.max(1, Math.round(p.size * scale));
      const x = Math.round(p.x * scale);
      const y = Math.round(p.y * scale);
      const visible = p.state === "loose" ? clearOfWords(p) : 1;
      fieldContext.globalAlpha = p.alpha * visible * Math.max(0, Math.min(1, (fieldH - p.y) / EDGE_FADE_PX));
      fieldContext.fillRect(x, y, size, size);
      painted.push([x, y, size]);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const scrollY = window.scrollY;
    const scrolled = scrollY - lastScrollY;
    const busy = scrolled !== 0 || pixels.some((p) => p.state === "pulled");
    if (!busy && now - last < CALM_FRAME_MS) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    lastScrollY = scrollY;

    if (now > nextPullAt) {
      nextPullAt = now + between(...PULL_EVERY_MS);
      if (faceOnScreen()) attract(PULL_SHARE);
    }
    if (attending) attract(1);

    for (const p of pixels) {
      if (p.state === "home") {
        if (attending) continue;
        p.wait -= dt;
        if (p.wait > 0) continue;
        p.home = freeHome();
        leaveFrom(p);
      }
      // Drifters move less than the page as it scrolls, as if further away.
      if (scrolled) {
        const shift = scrolled * (p.crumb || p.state === "pulled" ? 1 : p.depth);
        p.y -= shift;
        if (!p.crumb) p.spot.y -= shift;
      }
      if (p.state === "pulled") movePulled(p, dt, now);
      else moveLoose(p, dt, now);
    }
    if (faceStale) drawFace();
    drawField();
  }

  // ── Setup ───────────────────────────────────────────────────────────────

  function useTheme() {
    art = arts[root.dataset.theme] ?? arts.dark;
    ink = getComputedStyle(root).getPropertyValue("--ink").trim();
    for (const p of pixels) p.home = null;
    for (const p of pixels) p.home = freeHome();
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
      return { left, right, top: top + window.scrollY, bottom: bottom + window.scrollY };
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

  function addPixel(crumb) {
    pixels.push({
      crumb,
      home: null,
      state: "home",
      wait: between(...FIRST_LEAVE_S),
      looseSize: pick(crumb ? CRUMB_SIZES : DRIFTER_SIZES),
      looseAlpha: crumb ? between(0.55, 1) : between(0.25, 0.7),
      depth: between(0.15, 0.6),
      drift: between(2.5, 7),
      heading: between(0, Math.PI * 2),
      phase: between(0, Math.PI * 2),
      pace: between(0.6, 1.4),
    });
  }

  document.body.prepend(field);
  portrait.append(face);
  const area = field.clientWidth * field.clientHeight;
  const drifters = Math.max(DRIFTERS_MIN, Math.min(DRIFTERS_MAX, Math.round(area / PAGE_AREA_PER_DRIFTER)));
  for (let i = 0; i < CRUMBS; i++) addPixel(true);
  for (let i = 0; i < drifters; i++) addPixel(false);
  useTheme();
  measure();
  portrait.classList.add("is-live");

  const resized = new ResizeObserver(measure);
  resized.observe(field);
  resized.observe(document.body);

  new MutationObserver(useTheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  const attend = (on) => () => { attending = on; };
  portrait.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") attending = true;
  });
  portrait.addEventListener("pointerleave", attend(false));
  portrait.addEventListener("focus", () => { attending = portrait.matches(":focus-visible"); });
  portrait.addEventListener("blur", attend(false));
  // A press is also the theme switch, so the face gathers itself in its new
  // colors. This is what a finger gets in place of the hover.
  portrait.addEventListener("click", () => attract(1));

  requestAnimationFrame(frame);
}

if (portrait && !reducedMotion.matches) startPixels();
