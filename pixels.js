// The portrait is built from its own pixels. As the page scrolls down, the top
// edge of the screen hits the face like a blade: it knocks the pixels loose,
// pushes them down ahead of it, and gathers them along the edge, where most of
// them slowly soak in. Scrolling back up, each pixel flies home once its place
// in the face is far enough below the edge.
//
// A few pixels are loose all the time and wander the page, more of them the
// further down the reader is. Every now and then, and whenever a mouse rests
// on the face, the face pulls them in.
//
// Every pixel is a solid square. None is ever see-through, because a gray
// square next to a solid one looks like a smudge. Where a pixel has to go
// away, it gets smaller instead.
//
// Three canvases. The portrait canvas sits in the page and is only redrawn
// when a pixel leaves or lands, so the face scrolls like any picture. The
// field canvas is fixed behind the page and draws the loose pixels. The edge
// canvas is fixed in front of it and draws the ones the edge has swept up.
// Until this script runs, and for readers who ask for less motion, the
// portrait is a plain image with every pixel in place.

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const words = document.querySelectorAll(".cv-id__name, .cv-id__line, .cv-entry__head, .cv-entry__body, .cv-clients, .signup");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// A pixel is a little bigger off the face than on it, next to a square of the
// drawing.
const LOOSE_SIZE = 1.5;
const ROAMER_SIZES = [1, 1.5, 1.5];

// Crumbs stay near the face. Roamers wander the whole page.
const RESTLESS_CRUMBS = 7;
const CRUMB_REACH = [5, 22];
const ROAMERS_AT_TOP = { min: 4, max: 8, pageAreaEach: 160000 };
const ROAMERS_AT_END = 3;
// When a roamer leaves: always out, as the edge hits the face, or, for a
// number, that far down the rest of the page.
const ALWAYS = -1;
const WHEN_HIT = 0;
const ROAMERS_LEAVING_WHEN_HIT = 0.5;

// The edge. Speeds are in px per second.
const EDGE_PULL = 900;
const EDGE_PULL_SPEED_MAX = 700;
const HIT_SPEED_MAX = 1400;
const HIT_DOWN = [0.08, 0.36];
const HIT_SIDEWAYS = 0.22;
const BOUNCE_FROM = 90;
const BOUNCE = [0.15, 0.4];
const PILE_ROWS = 2;
const SLIDE = 340;
// How far the pile pushes into the face ahead of the edge itself. At 1 the
// pile would feed itself and take the whole face at once.
const PILE_PUSH = 0.5;
const SOAKS_IN = 0.7;
const SOAK_AFTER_S = [0.8, 5];
const SOAK_SPEED = 5;
// Swept pixels cover whatever scrolls under the edge itself. Any lower, they
// keep off the words like the others.
const EDGE_BAND_PX = 20;
// How far below the edge a pixel's place must be before it flies home.
const CLEAR_OF_EDGE_PX = [8, 44];

const AIR_SPEED = 7;
const WANDER_SPEED = 9;
const CARRIED_SPEED_MAX = 300;

const PULL_EVERY_MS = [8000, 17000];
const PULL_SHARE = [0.35, 0.8];
const PULL_STAGGER_S = 0.9;
const REST_AT_HOME_S = [2, 7];
const FIRST_LEAVE_S = [0.4, 4];
const REACTION_S = [0, 0.28];

const CALM_FRAME_MS = 30;
const CALM_SPEED = 40;
const BOTTOM_EDGE_PX = 40;
const OFF_PAGE_PX = 12;
const WORDS_CLEARANCE_PX = 18;

const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffled = (list) => list
  .map((item) => ({ item, order: Math.random() }))
  .sort((a, b) => a.order - b.order)
  .map(({ item }) => item);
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
  const edge = document.createElement("canvas");
  edge.className = "pixel-edge";
  for (const canvas of [field, edge]) canvas.setAttribute("aria-hidden", "true");
  const faceContext = face.getContext("2d");
  const fieldLayer = { canvas: field, context: field.getContext("2d"), painted: [] };
  const edgeLayer = { canvas: edge, context: edge.getContext("2d"), painted: [] };
  if (!faceContext || !fieldLayer.context || !edgeLayer.context) return;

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
  let pixels = [];
  // How many swept pixels are stacked at each step along the edge.
  let pile = [];
  let pileRows = PILE_ROWS;

  // ── Where things are ────────────────────────────────────────────────────

  const homeX = (p) => faceLeft + p.home.x * cell;
  const homeY = (p) => faceDocTop - lastScrollY + p.home.y * cell;
  const step = () => LOOSE_SIZE * cell;
  const columnAt = (x) => clamp(Math.round(x / step()), 0, pile.length - 1);
  const pileFront = (p) => pile[columnAt(homeX(p))] * step() * PILE_PUSH;

  function faceOnScreen() {
    const top = faceDocTop - lastScrollY;
    return top + art.rows * cell > 0 && top < fieldH;
  }

  // 0 while the face is on screen, 1 at the end of the page.
  function pageProgress() {
    const faceGone = faceDocTop + art.rows * cell;
    return clamp((lastScrollY - faceGone) / Math.max(1, pageScroll - faceGone), 0, 1);
  }

  // ── Changing state ──────────────────────────────────────────────────────

  function leaveFace(p) {
    p.x = homeX(p);
    p.y = homeY(p);
    p.vx = 0;
    p.vy = 0;
    p.size = cell;
    faceStale = true;
  }

  // Thrown out, then slowed by the air.
  function letGo(p) {
    p.state = "loose";
    if (p.temper.roams) {
      p.vx = (between(0, fieldW) - p.x) * p.drag;
      p.vy = (between(0, fieldH) - p.y) * p.drag;
      return;
    }
    const outward = Math.atan2(p.home.y / art.rows - 0.5, p.home.x / art.cols - 0.5);
    const angle = outward + bell() * 2;
    const speed = between(...CRUMB_REACH) * p.drag;
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed;
  }

  // The edge runs into a pixel. The faster the scroll, the harder the hit.
  function sweep(p, hitSpeed) {
    p.state = "swept";
    p.y = Math.max(0, p.y);
    p.vx += bell() * (40 + hitSpeed * HIT_SIDEWAYS);
    p.vy = between(8, 45) + hitSpeed * between(...HIT_DOWN);
    p.rested = 0;
    p.soaking = false;
    p.lean = p.x + bell() * art.cols * cell * 0.4 < faceLeft + art.cols * cell * 0.5 ? -1 : 1;
    p.soakAfter = Math.random() < SOAKS_IN ? between(...SOAK_AFTER_S) : Infinity;
  }

  // The page was opened further down, so the edge has long done its work.
  function startSwept(p) {
    leaveFace(p);
    sweep(p, 0);
    p.x = clamp(p.x + bell() * Math.min(420, fieldW), 0, fieldW - step());
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.size = step();
    if (p.soakAfter === Infinity) return;
    p.soaking = true;
    p.y = -step();
  }

  function pull(p, delay) {
    p.state = "pulled";
    p.wait = delay;
    p.age = 0;
  }

  function land(p) {
    p.state = "home";
    p.wait = between(...REST_AT_HOME_S);
    faceStale = true;
    if (p.temper.leaves !== ALWAYS) return;
    // A different pixel gets restless next time.
    const other = pick(pixels);
    if (other.state !== "home" || !canBeRestless(other.home) || other.temper.leaves === ALWAYS) return;
    [p.temper, other.temper] = [other.temper, p.temper];
    other.wait = p.wait;
  }

  function attract(share) {
    for (const p of pixels) {
      if (p.state === "loose" && Math.random() < share) pull(p, Math.random() * PULL_STAGGER_S);
    }
  }

  // ── Movement ────────────────────────────────────────────────────────────

  function moveLoose(p, dt, seconds, hitSpeed) {
    const { roams } = p.temper;
    // Each pixel changes its mind on its own, on top of the shared air.
    const change = Math.sqrt(dt) * WANDER_SPEED * 1.8;
    p.wanderX += bell() * change - p.wanderX * 0.5 * dt;
    p.wanderY += bell() * change - p.wanderY * 0.5 * dt;
    const air = airAt(p.x, p.y + lastScrollY * 0.3, seconds);
    const carried = roams ? AIR_SPEED : AIR_SPEED * 0.4;
    const settle = 1 - Math.exp(-dt * p.drag);
    p.vx += (air.x * carried + p.wanderX - p.vx) * settle;
    p.vy += (air.y * carried + p.wanderY - p.vy) * settle;

    if (!roams) {
      // Free to move near the face, and eased back when it strays.
      const dx = homeX(p) - p.x;
      const dy = homeY(p) - p.y;
      const distance = Math.hypot(dx, dy) || 1;
      const strayed = distance - p.reach;
      if (strayed > 0) {
        p.vx += (dx / distance) * strayed * 3 * dt;
        p.vy += (dy / distance) * strayed * 3 * dt;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += (p.temper.size * cell - p.size) * (1 - Math.exp(-dt * 0.9));

    if (!roams) return;
    if (p.x < -OFF_PAGE_PX) p.x += fieldW + 2 * OFF_PAGE_PX;
    else if (p.x > fieldW + OFF_PAGE_PX) p.x -= fieldW + 2 * OFF_PAGE_PX;
    if (p.y > fieldH + OFF_PAGE_PX) p.y = 0;
    if (p.y >= 0) return;
    // The edge hits roamers too. Some get past it and come back in from below,
    // so that they don't all end up at the top.
    if (hitSpeed && Math.random() < 0.5) {
      p.y = fieldH + OFF_PAGE_PX;
      return;
    }
    p.y = 0;
    p.vy = Math.abs(p.vy) * 0.4 + between(10, 40) + hitSpeed * between(...HIT_DOWN);
    p.vx += bell() * hitSpeed * HIT_SIDEWAYS;
  }

  // The pull builds up, and each pixel answers it with its own strength. Some
  // swing a little past their place before they settle into it.
  function movePulled(p, dt) {
    p.age += dt;
    const dx = homeX(p) - p.x;
    const dy = homeY(p) - p.y;
    const distance = Math.hypot(dx, dy);
    if ((distance < 1 && Math.hypot(p.vx, p.vy) < 60) || p.age > 4) {
      land(p);
      return;
    }
    const strength = p.strength * Math.min(1, 0.15 + p.age * 1.1);
    const slowing = Math.exp(-2 * p.grip * strength * dt);
    p.vx = (p.vx + dx * strength * strength * dt) * slowing;
    p.vy = (p.vy + dy * strength * strength * dt) * slowing;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += (cell - p.size) * (1 - Math.exp(-dt * 4));
  }

  // Counts the pile, nearest to the edge first, and gives every swept pixel
  // the row it can rest on.
  function stackPile() {
    pile.fill(0);
    const swept = pixels.filter((p) => p.state === "swept" && !p.soaking).sort((a, b) => a.y - b.y);
    pileRows = Math.max(PILE_ROWS, Math.ceil(swept.length / (pile.length * 0.6)));
    for (const p of swept) {
      const column = columnAt(p.x);
      p.row = pile[column];
      if (p.y <= (p.row + 2) * step()) pile[column] += 1;
    }
  }

  // The edge draws swept pixels up against itself. They bounce, stack, slide
  // off the top of the pile to wherever it is lower, and soak in.
  function moveSwept(p, dt) {
    p.size += (step() - p.size) * (1 - Math.exp(-dt * 6));
    if (p.soaking) {
      p.y = Math.max(-step(), p.y - SOAK_SPEED * dt);
      return;
    }
    p.vy = Math.max(p.vy - EDGE_PULL * dt, -EDGE_PULL_SPEED_MAX);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const right = fieldW - step();
    if (p.x < 0 || p.x > right) {
      p.x = clamp(p.x, 0, right);
      p.vx *= -0.5;
      p.lean *= -1;
    }
    const rest = p.row * step();
    if (p.y > rest) return;
    if (p.vy < -BOUNCE_FROM) {
      p.y = rest;
      p.vy *= -between(...BOUNCE);
      return;
    }
    p.vy = 0;
    p.y += (rest - p.y) * (1 - Math.exp(-dt * 16));

    const column = columnAt(p.x);
    const before = pile[column - 1] ?? Infinity;
    const after = pile[column + 1] ?? Infinity;
    if (p.row > Math.min(before, after)) p.vx += (before < after ? -1 : before > after ? 1 : p.lean) * SLIDE * dt;
    else if (p.row >= pileRows) p.vx += p.lean * SLIDE * dt;
    p.vx *= Math.exp(-dt * 3.5);
    if (Math.abs(p.vx) > 8) return;
    p.x += (column * step() - p.x) * (1 - Math.exp(-dt * 10));
    p.rested += dt;
    if (p.rested > p.soakAfter) p.soaking = true;
  }

  // Scrolling moves what belongs to the face along with the page. A roamer
  // moves less, as if further away, and coasts on for a moment. What the edge
  // has swept up stays at the edge.
  function carry(p, scrolled) {
    if (p.state === "swept") return;
    if (p.state === "loose" && p.temper.roams) {
      p.y -= scrolled * p.depth;
      p.vy = clamp(p.vy - scrolled * p.depth * 0.8, -CARRIED_SPEED_MAX, CARRIED_SPEED_MAX);
      return;
    }
    p.y -= scrolled;
    if (p.state === "loose") p.vy = clamp(p.vy + scrolled * p.lag, -CARRIED_SPEED_MAX, CARRIED_SPEED_MAX);
  }

  // Whether the edge has reached a pixel, or is far enough away again.
  function decide(p, dt, hitSpeed, progress) {
    const { roams, leaves } = p.temper;
    const place = homeY(p);
    const isHit = place < pileFront(p);
    const isClear = place > pileFront(p) + p.clearance;

    if (p.state === "home") {
      if (isHit) {
        leaveFace(p);
        if (roams && leaves === WHEN_HIT) letGo(p);
        else sweep(p, hitSpeed);
      } else if (leaves === ALWAYS && !attending) {
        p.wait -= dt;
        if (p.wait > 0) return;
        leaveFace(p);
        letGo(p);
      }
      return;
    }
    if (p.state === "swept") {
      if (isClear) pull(p, between(...REACTION_S));
      else if (roams && leaves > WHEN_HIT && progress > leaves) letGo(p);
      return;
    }
    if (p.state === "pulled") {
      if (isHit) sweep(p, hitSpeed);
      return;
    }
    if (!roams) {
      if (isHit) sweep(p, hitSpeed);
    } else if (leaves === WHEN_HIT && isClear) {
      pull(p, between(...REACTION_S));
    } else if (leaves > WHEN_HIT && progress < leaves - 0.02) {
      // Back to the edge, which holds on to it until its place is clear.
      sweep(p, 0);
      p.vy = 0;
    }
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

  // A speck on top of a letter reads as a typo, so loose pixels shrink away as
  // they come up to any words, and grow back on the other side.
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

  function wipe({ context, painted }) {
    for (const [x, y, size] of painted) context.clearRect(x - 1, y - 1, size + 2, size + 2);
    painted.length = 0;
    context.fillStyle = ink;
  }

  function drawLoose() {
    wipe(fieldLayer);
    wipe(edgeLayer);
    for (const p of pixels) {
      if (p.state === "home" || p.y <= -step() || p.y > fieldH) continue;
      const swept = p.state === "swept";
      const atEdge = swept && p.y < EDGE_BAND_PX;
      const shown = atEdge ? 1 : clearOfWords(p) * clamp((fieldH - p.y) / BOTTOM_EDGE_PX, 0, 1);
      const size = Math.round(Math.round(p.size * shown) * scale);
      if (!size) continue;
      const { context, painted } = swept ? edgeLayer : fieldLayer;
      const x = Math.round(p.x * scale);
      const y = Math.round(p.y * scale);
      context.fillRect(x, y, size, size);
      painted.push([x, y, size]);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const scrollY = Math.max(0, window.scrollY);
    const scrolled = scrollY - lastScrollY;
    if (calm && !scrolled && now - last < CALM_FRAME_MS) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    const seconds = now / 1000;
    const hitSpeed = dt ? clamp(scrolled / dt, 0, HIT_SPEED_MAX) : 0;
    last = now;
    lastScrollY = scrollY;
    calm = true;

    const progress = pageProgress();
    if (now > nextPullAt) {
      nextPullAt = now + between(...PULL_EVERY_MS);
      if (faceOnScreen()) attract(between(...PULL_SHARE));
    }
    if (attending) attract(1);

    stackPile();
    for (const p of pixels) {
      if (scrolled && p.state !== "home") carry(p, scrolled);
      decide(p, dt, hitSpeed, progress);
      if (p.state === "home") continue;
      if (p.state === "swept") moveSwept(p, dt);
      else if (p.state === "loose") moveLoose(p, dt, seconds, hitSpeed);
      else if (p.wait > 0) p.wait -= dt;
      else movePulled(p, dt);
      if (calm && !p.soaking && Math.abs(p.vx) + Math.abs(p.vy) > CALM_SPEED) calm = false;
    }
    if (faceStale) drawFace();
    drawLoose();
  }

  // ── Setup ───────────────────────────────────────────────────────────────

  // Never the glasses, the nose or the mouth.
  const canBeRestless = ({ x, y }) => Math.hypot((x / art.cols - 0.35) * 1.1, y / art.rows - 0.58) > 0.4;

  function makePixels() {
    const area = field.clientWidth * field.clientHeight;
    const atTop = clamp(Math.round(area / ROAMERS_AT_TOP.pageAreaEach), ROAMERS_AT_TOP.min, ROAMERS_AT_TOP.max);
    const restless = shuffled(art.cells.filter(canBeRestless)).slice(0, RESTLESS_CRUMBS + atTop);
    const others = shuffled(art.cells.filter((home) => !restless.includes(home)));
    const tempers = new Map(art.cells.map((home) => [home, { roams: false, leaves: WHEN_HIT, size: LOOSE_SIZE }]));
    for (const home of restless) tempers.set(home, { roams: false, leaves: ALWAYS, size: LOOSE_SIZE });
    for (const home of restless.slice(0, atTop)) {
      tempers.set(home, { roams: true, leaves: ALWAYS, size: pick(ROAMER_SIZES) });
    }
    for (const home of others.slice(0, atTop * (ROAMERS_AT_END - 1))) {
      const leaves = Math.random() < ROAMERS_LEAVING_WHEN_HIT ? WHEN_HIT : between(0.05, 1);
      tempers.set(home, { roams: true, leaves, size: pick(ROAMER_SIZES) });
    }
    return art.cells.map((home) => ({
      home,
      temper: tempers.get(home),
      state: "home",
      wait: between(...FIRST_LEAVE_S),
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      wanderX: 0,
      wanderY: 0,
      row: 0,
      reach: between(...CRUMB_REACH),
      drag: between(0.7, 2.2),
      lag: between(0.1, 1.3),
      depth: between(0.12, 0.6),
      strength: between(3, 8),
      grip: between(0.7, 1),
      clearance: between(...CLEAR_OF_EDGE_PX),
    }));
  }

  // The two themes are two drawings, so the pixels are made anew. Roamers stay
  // where they are on the page and only change color.
  function useTheme() {
    const roaming = pixels.filter((p) => p.temper.roams && p.state === "loose");
    art = arts[root.dataset.theme] ?? arts.dark;
    ink = getComputedStyle(root).getPropertyValue("--ink").trim();
    pixels = makePixels();
    for (const p of pixels) if (homeY(p) < 0) startSwept(p);
    const byLeaving = (a, b) => a.temper.leaves - b.temper.leaves;
    const newRoamers = pixels.filter((p) => p.temper.roams).sort(byLeaving);
    roaming
      .sort(byLeaving)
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
    for (const layer of [fieldLayer, edgeLayer]) {
      layer.canvas.width = Math.round(layer.canvas.clientWidth * scale);
      layer.canvas.height = Math.round(layer.canvas.clientHeight * scale);
      layer.painted.length = 0;
    }
    pile = new Array(Math.max(1, Math.floor(fieldW / step()))).fill(0);
    drawFace();
    drawLoose();
  }

  document.body.prepend(field);
  document.body.append(edge);
  portrait.append(face);
  measure();
  useTheme();
  drawFace();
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
