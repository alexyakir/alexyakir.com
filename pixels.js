// The portrait is built from its own pixels, and it comes apart as the page
// scrolls. At the top nearly every pixel is in place. Scrolling down breaks
// the face up until it leaves the screen in pieces, and a few of the pieces
// travel along with the reader, more of them the further down the page.
// Scrolling back up brings them home. Every now and then, and whenever a mouse
// rests on the face, the face pulls its loose pixels in.
//
// Every pixel is a solid square. None is ever see-through, because a gray
// square next to a solid one looks like a smudge. Where a pixel has to go
// away, it gets smaller instead.
//
// Two canvases. The portrait canvas sits in the page and is only redrawn
// when a pixel leaves or lands, so the face scrolls like any picture. The
// field canvas is fixed behind the page and draws the loose pixels.
// Until this script runs, and for readers who ask for less motion, the
// portrait is a plain image with every pixel in place.

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const words = document.querySelectorAll(".cv-id__name, .cv-id__line, .cv-entry__head, .cv-entry__body, .cv-clients, .signup");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// How broken up things are is one number, set by the scroll position: 0 at
// the top, 1 as the face leaves the screen, 2 at the end of the page. A pixel
// is loose while that number is above its own breaking point.
const ALWAYS_LOOSE = -1;
const FACE_GONE = 1;
const PAGE_END = 2;
const BREAKING_SLACK = 0.03;

// Crumbs stay near the face. Roamers wander the whole page.
const RESTLESS_CRUMBS = 4;
const ROAMERS_AT_TOP = { min: 4, max: 7, pageAreaEach: 180000 };
const ROAMERS_AT_END = 3;
const ROAMERS_LEAVING_WITH_FACE = 0.5;

const CLOUD_AT_TOP = [5, 22];
const CLOUD_WHEN_GONE = [16, 125];
// Next to a square of the drawing.
const ROAMER_SIZES = [2 / 3, 2 / 3, 1];

const AIR_SPEED = 7;
const WANDER_SPEED = 9;
const SPEED_MAX = 900;

const PULL_EVERY_MS = [8000, 17000];
const PULL_SHARE = [0.35, 0.8];
const PULL_STAGGER_S = 0.9;
const REST_AT_HOME_S = [2, 7];
const FIRST_LEAVE_S = [0.4, 4];
const REACTION_S = [0, 0.28];

const CALM_FRAME_MS = 30;
const CALM_SPEED = 40;
const EDGE_PX = 40;
const OFF_PAGE_PX = 12;
const WORDS_CLEARANCE_PX = 18;

const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffled = (list) => list
  .map((item) => ({ item, order: Math.random() }))
  .sort((a, b) => a.order - b.order)
  .map(({ item }) => item);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (from, to, amount) => from + (to - from) * amount;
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
  return { cols, rows, cells: loosestFirst(cells, cols, rows) };
}

// The back of the head and the neck come off first and the glasses last, with
// enough chance in it that the edge of the break is ragged.
function loosestFirst(cells, cols, rows) {
  const hold = ({ x, y }) => Math.hypot((x / cols - 0.32) * 1.1, y / rows - 0.55);
  return cells
    .map((cell) => ({ cell, looseness: hold(cell) + bell() * 0.22 }))
    .sort((a, b) => b.looseness - a.looseness)
    .map(({ cell }) => cell);
}

// Slow currents that change from place to place and over time, so pixels near
// each other drift alike and the page as a whole never repeats.
function airAt(x, y, seconds) {
  return {
    x: Math.sin(y * 0.011 + seconds * 0.23) + 0.7 * Math.sin(y * 0.023 - x * 0.013 + seconds * 0.37 + 1.7),
    y: Math.cos(x * 0.009 - seconds * 0.19) + 0.7 * Math.sin(x * 0.021 + y * 0.017 - seconds * 0.31 + 4),
  };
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
  let pageScroll = 1;
  let fieldW = 0;
  let fieldH = 0;
  let scale = 1;
  let faceStale = true;
  let wordBoxes = [];
  let attending = false;
  let nextPullAt = performance.now() + between(...PULL_EVERY_MS);
  let lastScrollY = window.scrollY;
  let last = 0;
  let calm = true;
  let painted = [];
  let pixels = [];

  // ── Where things are ────────────────────────────────────────────────────

  const homeX = (p) => faceLeft + p.home.x * cell;
  const homeY = (p) => faceDocTop - lastScrollY + p.home.y * cell;

  function faceOnScreen() {
    const top = faceDocTop - lastScrollY;
    return top + art.rows * cell > 0 && top < fieldH;
  }

  function brokenness() {
    const faceTravel = faceDocTop + art.rows * cell * 0.5;
    if (lastScrollY <= faceTravel) return clamp(lastScrollY / faceTravel, 0, 1);
    return FACE_GONE + clamp((lastScrollY - faceTravel) / Math.max(1, pageScroll - faceTravel), 0, 1);
  }

  const cloudReach = (p, broken) =>
    mix(mix(...CLOUD_AT_TOP, p.reach), mix(...CLOUD_WHEN_GONE, p.reach), Math.min(1, broken));

  // ── Leaving and landing ─────────────────────────────────────────────────

  function leave(p, broken) {
    p.state = "loose";
    p.x = homeX(p);
    p.y = homeY(p);
    p.size = cell;
    faceStale = true;
    if (faceOnScreen()) launch(p, broken);
    else scatter(p, broken);
  }

  // Thrown off the face, then slowed by the air.
  function launch(p, broken) {
    if (p.temper.roams) {
      p.vx = (between(0, fieldW) - p.x) * p.drag;
      p.vy = (between(0, fieldH) - p.y) * p.drag;
      return;
    }
    const outward = Math.atan2(p.home.y / art.rows - 0.5, p.home.x / art.cols - 0.5);
    const angle = outward + bell() * 2;
    const speed = cloudReach(p, broken) * p.drag * between(0.3, 1.3);
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed;
  }

  // Nobody saw it leave, so it is simply already out there.
  function scatter(p, broken) {
    p.vx = 0;
    p.vy = 0;
    if (p.temper.roams) {
      p.x = between(0, fieldW);
      p.y = between(0, fieldH);
      p.size = 0;
      return;
    }
    const angle = between(0, Math.PI * 2);
    const distance = cloudReach(p, broken);
    p.x += Math.cos(angle) * distance;
    p.y += Math.sin(angle) * distance;
  }

  function pull(p, delay) {
    if (p.state !== "loose") return;
    p.state = "pulled";
    p.wait = delay;
    p.age = 0;
  }

  function land(p, rest) {
    p.state = "home";
    p.wait = rest;
    faceStale = true;
    if (p.temper.breaksAt !== ALWAYS_LOOSE) return;
    // A different pixel gets restless next time.
    const other = pick(pixels.slice(0, pixels.length / 2));
    if (other.state !== "home" || other.temper.breaksAt === ALWAYS_LOOSE) return;
    [p.temper, other.temper] = [other.temper, p.temper];
    other.wait = rest;
  }

  function attract(share) {
    for (const p of pixels) {
      if (Math.random() < share) pull(p, Math.random() * PULL_STAGGER_S);
    }
  }

  // ── Movement ────────────────────────────────────────────────────────────

  function moveLoose(p, dt, seconds, broken) {
    // Each pixel changes its mind on its own, on top of the shared air.
    const change = Math.sqrt(dt) * WANDER_SPEED * 1.8;
    p.wanderX += bell() * change - p.wanderX * 0.5 * dt;
    p.wanderY += bell() * change - p.wanderY * 0.5 * dt;
    const air = airAt(p.x, p.y + lastScrollY * 0.3, seconds);
    const carried = p.temper.roams ? AIR_SPEED : AIR_SPEED * 0.4;
    const settle = 1 - Math.exp(-dt * p.drag);
    p.vx += (air.x * carried + p.wanderX - p.vx) * settle;
    p.vy += (air.y * carried + p.wanderY - p.vy) * settle;

    if (!p.temper.roams) {
      // Free to roam inside the cloud, and eased back when it strays out.
      const dx = homeX(p) - p.x;
      const dy = homeY(p) - p.y;
      const distance = Math.hypot(dx, dy) || 1;
      const strayed = distance - cloudReach(p, broken);
      if (strayed > 0) {
        p.vx += (dx / distance) * strayed * 3 * dt;
        p.vy += (dy / distance) * strayed * 3 * dt;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const ease = 1 - Math.exp(-dt * 0.9);
    p.size += (p.temper.size * cell - p.size) * ease;

    // Off one side of the page and back in from the other.
    if (p.temper.roams) {
      if (p.x < -OFF_PAGE_PX) p.x += fieldW + 2 * OFF_PAGE_PX;
      else if (p.x > fieldW + OFF_PAGE_PX) p.x -= fieldW + 2 * OFF_PAGE_PX;
      if (p.y < -OFF_PAGE_PX) p.y += fieldH + 2 * OFF_PAGE_PX;
      else if (p.y > fieldH + OFF_PAGE_PX) p.y -= fieldH + 2 * OFF_PAGE_PX;
    }
  }

  // The pull builds up, and each pixel answers it with its own strength. Some
  // swing a little past their place before they settle into it.
  function movePulled(p, dt, seconds, broken) {
    if (p.wait > 0) {
      p.wait -= dt;
      moveLoose(p, dt, seconds, broken);
      return;
    }
    p.age += dt;
    const dx = homeX(p) - p.x;
    const dy = homeY(p) - p.y;
    const distance = Math.hypot(dx, dy);
    if ((distance < 1 && Math.hypot(p.vx, p.vy) < 60) || p.age > 4) {
      land(p, between(...REST_AT_HOME_S));
      return;
    }
    const strength = p.strength * Math.min(1, 0.15 + p.age * 1.1);
    const slowing = Math.exp(-2 * p.grip * strength * dt);
    p.vx = (p.vx + dx * strength * strength * dt) * slowing;
    p.vy = (p.vy + dy * strength * strength * dt) * slowing;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const near = 1 - Math.exp(-dt * 4);
    p.size += (cell - p.size) * near;
  }

  // Scrolling carries a crumb along with the face, a beat late. A roamer moves
  // less than the page, as if further away, and coasts on for a moment.
  function carry(p, scrolled) {
    if (p.temper.roams && p.state === "loose") {
      p.y -= scrolled * p.depth;
      p.vy = clamp(p.vy - scrolled * p.depth * 0.8, -SPEED_MAX / 3, SPEED_MAX / 3);
    } else {
      p.y -= scrolled;
      if (p.state === "loose") p.vy = clamp(p.vy + scrolled * p.lag, -SPEED_MAX / 3, SPEED_MAX / 3);
    }
  }

  // ── Drawing ─────────────────────────────────────────────────────────────

  function drawFace() {
    faceStale = false;
    faceContext.clearRect(0, 0, face.width, face.height);
    faceContext.fillStyle = ink;
    const step = cell * scale;
    for (const { state, home } of pixels) {
      if (state !== "home") continue;
      const x = Math.round(home.x * step);
      const y = Math.round(home.y * step);
      faceContext.fillRect(x, y, Math.round((home.x + 1) * step) - x, Math.round((home.y + 1) * step) - y);
    }
  }

  // A speck on top of a letter reads as a typo, so loose pixels
  // shrink away as they come up to any words, and grow back on the other side.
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
      if (p.state === "home" || p.y < -OFF_PAGE_PX || p.y > fieldH) continue;
      const shown = clearOfWords(p) * clamp((fieldH - p.y) / EDGE_PX, 0, 1);
      const size = Math.round(Math.round(p.size * shown) * scale);
      if (!size) continue;
      const x = Math.round(p.x * scale);
      const y = Math.round(p.y * scale);
      fieldContext.fillRect(x, y, size, size);
      painted.push([x, y, size]);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const scrollY = window.scrollY;
    const scrolled = scrollY - lastScrollY;
    if (calm && !scrolled && now - last < CALM_FRAME_MS) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    const seconds = now / 1000;
    last = now;
    lastScrollY = scrollY;
    calm = true;

    const broken = brokenness();
    const onScreen = faceOnScreen();
    if (now > nextPullAt) {
      nextPullAt = now + between(...PULL_EVERY_MS);
      if (onScreen) attract(between(...PULL_SHARE));
    }
    if (attending) attract(1);

    for (const p of pixels) {
      const { breaksAt, roams } = p.temper;
      if (p.state === "home") {
        if (attending || broken <= breaksAt) continue;
        // Scrolling cuts a rest at home short.
        if (scrolled && breaksAt !== ALWAYS_LOOSE) p.wait = Math.min(p.wait, between(...REACTION_S));
        p.wait -= dt;
        if (p.wait > 0) continue;
        leave(p, broken);
      } else if (scrolled) {
        carry(p, scrolled);
      }

      if (p.state === "loose" && broken < breaksAt - BREAKING_SLACK) {
        if (onScreen) pull(p, between(...REACTION_S));
        else if (roams) {
          p.size -= cell * dt * 1.5;
          if (p.size <= 0) land(p, 0);
          continue;
        }
      }
      if (p.state === "pulled") movePulled(p, dt, seconds, broken);
      else if (roams || onScreen) moveLoose(p, dt, seconds, broken);
      if (calm && p.state !== "home" && Math.abs(p.vx) + Math.abs(p.vy) > CALM_SPEED) calm = false;
    }
    if (faceStale) drawFace();
    drawField();
  }

  // ── Setup ───────────────────────────────────────────────────────────────

  function makePixels() {
    const area = field.clientWidth * field.clientHeight;
    const atTop = clamp(Math.round(area / ROAMERS_AT_TOP.pageAreaEach), ROAMERS_AT_TOP.min, ROAMERS_AT_TOP.max);
    const roamerBreaks = Array.from({ length: atTop * ROAMERS_AT_END }, (_, i) => {
      if (i < atTop) return ALWAYS_LOOSE;
      return Math.random() < ROAMERS_LEAVING_WITH_FACE ? between(0, FACE_GONE) : between(FACE_GONE, PAGE_END);
    });
    // The restless ones are spread over the looser half of the face, so that
    // no single part, such as the ear, goes missing. The rest of the roamers
    // come from anywhere in the face.
    const total = art.cells.length;
    const restless = shuffled(Array.from({ length: Math.floor(total / 2) }, (_, i) => i))
      .slice(0, RESTLESS_CRUMBS + atTop);
    const tempers = Array.from({ length: total }, (_, i) =>
      ({ roams: false, breaksAt: mix(0.02, 0.92, i / total), size: 1 }));
    const others = shuffled(tempers.map((_, i) => i).filter((i) => !restless.includes(i)));
    for (const i of restless) tempers[i].breaksAt = ALWAYS_LOOSE;
    roamerBreaks.forEach((breaksAt, i) => {
      const at = i < atTop ? restless[i] : others[i];
      tempers[at] = { roams: true, breaksAt, size: pick(ROAMER_SIZES) };
    });
    return art.cells.map((home, i) => ({
      home,
      temper: tempers[i],
      state: "home",
      wait: tempers[i].breaksAt === ALWAYS_LOOSE ? between(...FIRST_LEAVE_S) : 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      wanderX: 0,
      wanderY: 0,
      reach: Math.random() ** 2,
      drag: between(0.7, 2.2),
      lag: between(0.1, 1.3),
      depth: between(0.12, 0.6),
      strength: between(3, 8),
      grip: between(0.7, 1),
    }));
  }

  // The two themes are two drawings, so the pixels are made anew. Roamers stay
  // where they are on the page and only change color.
  function useTheme() {
    const roaming = pixels.filter((p) => p.temper.roams && p.state !== "home");
    art = arts[root.dataset.theme] ?? arts.dark;
    ink = getComputedStyle(root).getPropertyValue("--ink").trim();
    pixels = makePixels();
    const newRoamers = pixels
      .filter((p) => p.temper.roams)
      .sort((a, b) => a.temper.breaksAt - b.temper.breaksAt);
    roaming
      .sort((a, b) => a.temper.breaksAt - b.temper.breaksAt)
      .slice(0, newRoamers.length)
      .forEach(({ x, y, vx, vy, size }, i) =>
        Object.assign(newRoamers[i], { state: "loose", x, y, vx, vy, size }));
    faceStale = true;
  }

  function measure() {
    scale = Math.min(3, window.devicePixelRatio || 1);
    const box = portrait.getBoundingClientRect();
    faceLeft = box.left + window.scrollX;
    faceDocTop = box.top + window.scrollY;
    cell = box.width / art.cols;
    pageScroll = root.scrollHeight - window.innerHeight;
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

  document.body.prepend(field);
  portrait.append(face);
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
