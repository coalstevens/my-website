/* Real links first; zoom transitions and idle cache warming enhance navigation. */
(() => {
  const key = "training-page-zoom";
  const main =
    document.querySelector("[data-page-transition]") ||
    document.querySelector("main");
  if (!main) return;

  const reduced = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let leaving = false,
    exitAnimation = null;

  function arrival() {
    try {
      const pending = JSON.parse(sessionStorage.getItem(key) || "null");
      sessionStorage.removeItem(key);
      if (
        !pending ||
        pending.target !== location.href ||
        Date.now() - pending.time > 15000 ||
        reduced() ||
        !main.animate
      )
        return;
      document.body.classList.add("page-zooming");
      const animation = main.animate(
        [
          {
            transform: `scale(${pending.direction === "out" ? 1.055 : 0.945})`,
            opacity: 0.25,
          },
          { transform: "scale(1)", opacity: 1 },
        ],
        { duration: 320, easing: "cubic-bezier(.22,.8,.25,1)" },
      );
      animation.finished.then(
        () => document.body.classList.remove("page-zooming"),
        () => document.body.classList.remove("page-zooming"),
      );
    } catch {
      /* Navigation still works when storage is unavailable. */
    }
  }

  arrival();
  document.addEventListener(
    "click",
    (event) => {
      const link = event.target.closest?.("a[data-zoom]");
      if (
        !link ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        link.hasAttribute("download") ||
        (link.target && link.target !== "_self")
      )
        return;
      const target = new URL(link.href, location.href);
      if (target.origin !== location.origin || target.href === location.href)
        return;
      if (reduced() || !main.animate) return;
      event.preventDefault();
      if (leaving) return;
      leaving = true;
      const direction = link.dataset.zoom;
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({ direction, target: target.href, time: Date.now() }),
        );
      } catch {}
      document.body.classList.add("page-zooming");
      exitAnimation = main.animate(
        [
          { transform: "scale(1)", opacity: 1 },
          {
            transform: `scale(${direction === "out" ? 0.945 : 1.055})`,
            opacity: 0.15,
          },
        ],
        { duration: 180, easing: "cubic-bezier(.4,0,.8,.4)", fill: "forwards" },
      );
      exitAnimation.finished.then(
        () => location.assign(target.href),
        () => {
          leaving = false;
          document.body.classList.remove("page-zooming");
        },
      );
    },
    { capture: true },
  );
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      exitAnimation?.cancel();
      document.body.classList.remove("page-zooming");
      leaving = false;
      try {
        sessionStorage.removeItem(key);
      } catch {}
    }
  });
})();

/* Download static resources only: never mount hidden pages or execute app modules. */
(() => {
  if (!window.fetch || !document.currentScript?.src) return;
  const root = new URL("../../", document.currentScript.src);
  if (!/^https?:$/.test(root.protocol)) return;

  // Keep these lists in sync with the workout pages and their module imports.
  const shared = [
    "workouts/css/styles.css",
    "workouts/css/theme.css",
    "workouts/js/history-analysis.js",
    "workouts/js/firebase-client.mjs",
    "workouts/js/cloud-model.mjs",
    "workouts/data/history.json",
    ...["app", "auth", "firestore"].map(
      (name) => `https://www.gstatic.com/firebasejs/13.3.0/firebase-${name}.js`,
    ),
  ];
  const pages = new Map([
    [
      new URL("workouts/", root).href,
      [
        "workouts/",
        "workouts/js/plate-planner.js",
        "workouts/js/session-archive.js",
        "workouts/js/exercise-fields.js",
        "workouts/js/result-input.js",
        "workouts/js/archive-motion.js",
        "workouts/js/archive-feedback.js",
        "workouts/js/app.js",
        "workouts/js/firebase-sync.js",
        "workouts/js/workout-csv.mjs",
        ...shared,
      ],
    ],
    [
      new URL("workouts/analysis.html", root).href,
      [
        "workouts/analysis.html",
        "workouts/css/analysis.css",
        "workouts/js/set-trend-chart.js",
        "workouts/js/analysis.js",
        "workouts/js/firebase-analysis.js",
        ...shared,
      ],
    ],
  ]);
  const queue = [];
  const queued = new Set();
  let active = 0;

  function constrained() {
    const connection = navigator.connection;
    return (
      navigator.onLine === false ||
      connection?.saveData ||
      /^(slow-2g|2g|3g)$/.test(connection?.effectiveType || "")
    );
  }

  function drain() {
    if (constrained()) return;
    while (active < 2 && queue.length) {
      const url = queue.shift();
      active++;
      // Consume the body so it is fully cached. Normal HTTP cache rules still
      // apply, and failures must never interfere with real navigation.
      Promise.resolve()
        .then(() =>
          window.fetch(url, { priority: "low", credentials: "same-origin" }),
        )
        .then((response) => {
          if (!response.ok) throw new Error("Prefetch failed");
          return response.arrayBuffer();
        })
        .catch(() => queued.delete(url))
        .finally(() => {
          active--;
          drain();
        });
    }
  }

  function enqueue(resources, urgent = false) {
    const urls = resources.map((resource) => new URL(resource, root).href);
    if (urgent) {
      // Move this destination ahead of background work not yet started.
      for (let i = queue.length - 1; i >= 0; i--) {
        if (urls.includes(queue[i])) {
          queued.delete(queue[i]);
          queue.splice(i, 1);
        }
      }
    }
    const pending = urls.filter((url) => {
      if (queued.has(url)) return false;
      queued.add(url);
      return true;
    });
    if (urgent) queue.unshift(...pending);
    else queue.push(...pending);
    drain();
  }

  function intent(event) {
    if (constrained()) return;
    const link = event.target.closest?.("a[data-zoom]");
    if (
      !link ||
      link.hasAttribute("download") ||
      (link.target && link.target !== "_self")
    )
      return;
    const target = new URL(link.href, location.href);
    target.hash = "";
    const resources = pages.get(target.href);
    if (resources) enqueue(resources, true);
  }
  document.addEventListener("pointerover", intent, { passive: true });
  document.addEventListener("focusin", intent);
  document.addEventListener("touchstart", intent, { passive: true });

  function afterLoad() {
    const warm = () => {
      if (constrained()) return;
      for (const [url, resources] of pages) {
        if (url !== location.href.split("#")[0]) enqueue(resources);
      }
    };
    if (window.requestIdleCallback)
      window.requestIdleCallback(warm, { timeout: 2000 });
    else window.setTimeout(warm, 250);
  }
  if (document.readyState === "complete") afterLoad();
  else window.addEventListener("load", afterLoad, { once: true });
})();
