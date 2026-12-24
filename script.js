const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHoverFine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const root = document.documentElement;

// The portrait is the theme switch.
const portrait = document.querySelector(".portrait");

function syncPressed() {
  portrait?.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
}
syncPressed();

portrait?.addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch (e) {}
  syncPressed();
  syncEntryVideos();
});

// The tick marks are brighter while the page is moving.
(() => {
  if (reduced) return;
  const IDLE_MS = 220;
  let idleTimer = 0;
  window.addEventListener("scroll", () => {
    root.toggleAttribute("data-scrolling", true);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => root.toggleAttribute("data-scrolling", false), IDLE_MS);
  }, { passive: true });
})();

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

// The opening (see style.css) never holds the reader up. Any scroll, touch,
// press or key ends it, and so does arriving partway down the page.
(() => {
  if (reduced) return;
  const OPENING = new Set(["word-in", "unroll", "light-up", "rise-in", "rise", "rise-from-below", "uncover-now"]);
  const READER_ACTS = ["wheel", "touchmove", "pointerdown", "keydown", "scroll"];
  function endOpening() {
    READER_ACTS.forEach((type) => window.removeEventListener(type, endOpening));
    for (const animation of document.getAnimations()) {
      if (OPENING.has(animation.animationName)) animation.finish();
    }
  }
  READER_ACTS.forEach((type) => window.addEventListener(type, endOpening, { passive: true }));
  if (window.scrollY > 0) endOpening();
})();

// Each picture is under a sheet of the page color until it has loaded, so it
// fades in instead of popping in. The opening gives every entry its turn; a
// picture that is ready sooner waits for it.
(() => {
  if (reduced) return;
  function whenLoaded(medium) {
    return new Promise((resolve) => {
      let picture = medium;
      if (medium.tagName === "VIDEO") {
        if (medium.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return resolve();
        medium.addEventListener("loadeddata", resolve, { once: true });
        picture = new Image();
        picture.src = medium.poster;
      }
      if (picture.complete) return resolve();
      picture.addEventListener("load", resolve, { once: true });
      picture.addEventListener("error", resolve, { once: true });
    });
  }
  for (const stage of document.querySelectorAll(".cv-entry__stage")) {
    const theme = root.dataset.theme === "light" ? "light" : "dark";
    const medium = stage.querySelector(`[class*="--${theme}"]`) ?? stage.querySelector("img, video");
    whenLoaded(medium).then(() => {
      const rise = stage.getAnimations().find((animation) => animation.animationName === "rise");
      const wait = rise ? rise.effect.getTiming().delay - rise.currentTime : 0;
      stage.style.setProperty("--wait", `${Math.max(0, wait)}ms`);
      stage.classList.add("is-ready");
    });
  }
})();

// On a phone, no paragraph of an entry ends on a short last line. CSS asks for
// this too (text-wrap: balance), but Safari on the iPhone left some of them
// uneven. So each paragraph gets the narrowest width that still takes the same
// number of lines, which evens the lines out in any browser.
(() => {
  const phone = window.matchMedia("(max-width: 540px)");
  const paragraphs = [...document.querySelectorAll(".cv-entry__body")].flatMap((body) => {
    const beats = body.querySelectorAll(".cv-entry__beat");
    return beats.length ? [...beats] : [body];
  });

  function evenOut(paragraph) {
    paragraph.style.maxWidth = "";
    if (!phone.matches) return;
    const height = paragraph.offsetHeight;
    if (height < parseFloat(getComputedStyle(paragraph).lineHeight) * 1.5) return;
    let fits = Math.ceil(paragraph.getBoundingClientRect().width);
    const unbroken = [...paragraph.querySelectorAll("a, .keep-together")];
    let tooNarrow = Math.max(0, ...unbroken.map((part) => Math.ceil(part.getBoundingClientRect().width) - 1));
    while (fits - tooNarrow > 1) {
      const width = Math.floor((fits + tooNarrow) / 2);
      paragraph.style.maxWidth = `${width}px`;
      if (paragraph.offsetHeight > height) tooNarrow = width;
      else fits = width;
    }
    paragraph.style.maxWidth = `${fits}px`;
  }

  let evenedAt = 0;
  function evenAll() {
    if (window.innerWidth === evenedAt) return;
    evenedAt = window.innerWidth;
    paragraphs.forEach(evenOut);
  }
  evenAll();
  window.addEventListener("resize", evenAll);
})();

// Recent experience. Hovering, focusing or tapping a logo shows what I did
// for that team in one small label above it. The label is shared, so moving
// across the grid slides it from logo to logo.
(() => {
  const grid = document.querySelector(".cv-clients");
  const tip = document.querySelector(".cv-clients-tip");
  if (!grid || !tip) return;
  const GAP = 8;
  let shown = null;

  // A wrapped label keeps the full width it was allowed, which leaves an
  // empty strip on its right. This trims it to its longest line.
  function fitToWords() {
    tip.style.width = "";
    const words = document.createRange();
    words.selectNodeContents(tip);
    const { paddingLeft, paddingRight } = getComputedStyle(tip);
    const width = words.getBoundingClientRect().width + parseFloat(paddingLeft) + parseFloat(paddingRight);
    tip.style.width = `${Math.ceil(width)}px`;
  }

  function place(button) {
    const area = grid.getBoundingClientRect();
    const mark = button.querySelector(".cv-clients__logo").getBoundingClientRect();
    const middle = mark.left + mark.width / 2 - area.left;
    const x = Math.max(0, Math.min(area.width - tip.offsetWidth, middle - tip.offsetWidth / 2));
    const y = grid.offsetTop + mark.top - area.top - GAP - tip.offsetHeight;
    tip.style.setProperty("--x", `${Math.round(x)}px`);
    tip.style.setProperty("--y", `${Math.round(y)}px`);
  }

  function show(button) {
    if (button === shown) return;
    const travels = !!shown && !!button && !reduced;
    shown?.classList.remove("is-shown");
    shown = button;
    grid.classList.toggle("has-shown", !!shown);
    tip.classList.toggle("is-open", !!shown);
    if (!shown) return;
    shown.classList.add("is-shown");
    tip.textContent = document.getElementById(shown.getAttribute("aria-describedby")).textContent;
    tip.classList.toggle("is-instant", !travels);
    fitToWords();
    place(shown);
  }

  for (const button of grid.querySelectorAll("button")) {
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") show(button);
    });
    button.addEventListener("focus", () => show(button));
    button.addEventListener("click", () => show(button));
  }
  grid.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") show(null);
  });
  grid.addEventListener("focusout", (event) => {
    if (!grid.contains(event.relatedTarget)) show(null);
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" && !grid.contains(event.target)) show(null);
  });
  window.addEventListener("resize", () => show(null));
})();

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
    const iconBox = links[index].querySelector(".social-bar__icon").getBoundingClientRect();
    const barBox = bar.getBoundingClientRect();
    const width = Math.ceil(labels[index].getBoundingClientRect().width);
    let shift = 0;
    for (let j = 0; j < index; j++) shift -= labels[j].offsetWidth;
    const center = iconBox.left + iconBox.width / 2 - barBox.left;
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


/* Updates signup. Posts straight to the capture endpoint instead of going
   through posthog-js, so a blocked analytics script can't swallow the one
   event a reader deliberately sends, and keepalive carries it even if they
   navigate away mid-request. Every project writes these same properties, so
   one list holds the whole audience and came_from splits it by project.

   The key and host mirror the snippet in index.html. That snippet needs
   literals to run before this module, so the pair is written twice; the
   token is a public ingest key that only changes if the project does. */
const LIVE_HOST = "alexyakir.com";
const PRODUCT = "portfolio";

/* Each project links here carrying its own slug. Someone who arrives that way
   was brought by that project, not by this page, so the slug wins. Naming the
   projects here keeps a stray utm_source out of the one label that splits the
   audience; this is the page that has to recognise them, so the list lives here. */
const SENDER_PRODUCTS = new Set(["functional-ui-kit", "shadow-stack", "figma-3d-tilt"]);

function broughtBy() {
  const sender = new URLSearchParams(location.search).get("utm_source");
  return SENDER_PRODUCTS.has(sender) ? sender : PRODUCT;
}

const POSTHOG_KEY = "phc_pctxnkGNCigNzBxMZu2jXbUvFoJ2aw3GMeqxxvysE4vV";
const POSTHOG_HOST = "https://lumen.alexyakir.com";

async function joinNewsletter(email) {
  if (location.hostname !== LIVE_HOST) return;
  const cameFrom = broughtBy();
  const reader = {
    $set: { email, newsletter_subscribed: true },
    $set_once: { came_from: cameFrom, newsletter_joined_at: new Date().toISOString() },
    $anon_distinct_id: window.posthog?.get_distinct_id?.(),
  };
  const batch = [
    { event: "$identify", distinct_id: email, properties: reader },
    {
      event: "reader_joining_the_newsletter:signed_up",
      distinct_id: email,
      properties: { came_from: cameFrom, $current_url: location.href },
    },
  ];
  window.posthog?.identify?.(email);
  const response = await fetch(`${POSTHOG_HOST}/batch/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: POSTHOG_KEY, batch }),
    keepalive: true,
  });
  if (!response.ok) throw new Error(`Newsletter signup failed: ${response.status}`);
}

const signupForm = document.querySelector(".signup");

if (signupForm) {
  const note = signupForm.querySelector(".signup__note");

  /* No novalidate, so the browser blocks an unusable address and says why
     before this listener ever runs. */
  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (signupForm.classList.contains("is-sending")) return;
    signupForm.classList.add("is-sending");
    note.textContent = "";
    try {
      await joinNewsletter(signupForm.elements.email.value.trim().toLowerCase());
      signupForm.classList.replace("is-sending", "is-joined");
      note.textContent = "You're on the list.";
    } catch {
      signupForm.classList.remove("is-sending");
      note.textContent = "That didn't send. Try again?";
    }
  });
}
