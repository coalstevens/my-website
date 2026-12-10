const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "../assets/js/page-navigation.js"),
  "utf8",
);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function harness({
  connection,
  online = true,
  idle = true,
  fetch,
  base = "https://site.test/",
  current = base,
} = {}) {
  const events = {};
  const windowEvents = {};
  const scheduled = [];
  const requests = [];
  let bodies = 0;
  const window = {
    fetch(url, options) {
      requests.push({ url, options });
      return fetch
        ? fetch(url)
        : Promise.resolve({
            ok: true,
            arrayBuffer() {
              bodies++;
              return Promise.resolve(new ArrayBuffer(0));
            },
          });
    },
    addEventListener(name, callback) {
      windowEvents[name] = callback;
    },
    setTimeout(callback) {
      scheduled.push(callback);
    },
  };
  if (idle) window.requestIdleCallback = (callback) => scheduled.push(callback);
  vm.runInNewContext(source, {
    window,
    document: {
      currentScript: { src: `${base}assets/js/page-navigation.js?v=3` },
      readyState: "loading",
      querySelector: () => null, // Exercise prefetch independently of animations.
      addEventListener(name, callback) {
        events[name] = callback;
      },
    },
    navigator: { connection, onLine: online },
    location: { href: current },
    URL,
  });
  return {
    requests,
    events,
    get bodies() {
      return bodies;
    },
    load() {
      windowEvents.load();
    },
    idle() {
      scheduled.splice(0).forEach((callback) => callback());
    },
    intent(event, href) {
      events[event]({
        target: { closest: () => ({ href, hasAttribute: () => false }) },
      });
    },
  };
}

test("waits for load and idle, then warms both pages and consumes their resources once", async () => {
  const h = harness();
  assert.equal(h.requests.length, 0);
  h.load();
  assert.equal(h.requests.length, 0);
  h.idle();
  await tick();
  const urls = h.requests.map(({ url }) => url);
  assert.ok(urls.includes("https://site.test/workouts/"));
  assert.ok(urls.includes("https://site.test/workouts/analysis.html"));
  assert.ok(urls.includes("https://site.test/workouts/data/history.json"));
  assert.ok(urls.includes("https://site.test/workouts/js/firebase-client.mjs"));
  assert.ok(
    urls.includes("https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js"),
  );
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(h.bodies, urls.length);
  assert.ok(
    h.requests.every(
      ({ options }) =>
        options.priority === "low" && options.credentials === "same-origin",
    ),
  );
});

test("manifest includes every workout stylesheet, script, and local module dependency", async () => {
  const h = harness();
  h.load();
  h.idle();
  await tick();
  const urls = new Set(h.requests.map(({ url }) => url));
  for (const page of ["index.html", "analysis.html"]) {
    const html = fs.readFileSync(
      path.join(__dirname, "../workouts", page),
      "utf8",
    );
    for (const match of html.matchAll(
      /(?:src="(js\/[^"]+)"|href="(css\/[^"]+)")/g,
    )) {
      assert.ok(
        urls.has(`https://site.test/workouts/${match[1] || match[2]}`),
        match[0],
      );
    }
  }
  for (const file of [
    "firebase-sync.js",
    "firebase-analysis.js",
    "firebase-client.mjs",
  ]) {
    const code = fs.readFileSync(
      path.join(__dirname, "../workouts/js", file),
      "utf8",
    );
    for (const [, dependency] of code.matchAll(/from\s+"([^"]+)"/g)) {
      const url = new URL(dependency, "https://site.test/workouts/js/").href;
      assert.ok(urls.has(url), `${file}: ${dependency}`);
    }
  }
});

test("hover, focus, and touch warm destinations before idle without duplicate downloads", async () => {
  for (const event of ["pointerover", "focusin", "touchstart"]) {
    const h = harness();
    h.intent(event, "https://site.test/workouts/analysis.html#trend");
    await tick();
    assert.equal(h.requests[0].url, "https://site.test/workouts/analysis.html");
    const count = h.requests.length;
    h.intent(event, "https://site.test/workouts/analysis.html");
    await tick();
    assert.equal(h.requests.length, count);
  }
});

test("skips offline, save-data, and slow connections, including link intent", async () => {
  for (const options of [
    { online: false },
    { connection: { saveData: true } },
    ...["slow-2g", "2g", "3g"].map((effectiveType) => ({
      connection: { effectiveType },
    })),
  ]) {
    const h = harness(options);
    h.load();
    h.idle();
    h.intent("focusin", "https://site.test/workouts/");
    await tick();
    assert.equal(h.requests.length, 0);
  }
});

test("limits concurrent downloads and prioritizes the intended destination", async () => {
  const pending = [];
  const h = harness({
    fetch: () => new Promise((resolve) => pending.push(resolve)),
  });
  h.load();
  h.idle();
  await tick();
  assert.equal(h.requests.length, 2);
  h.intent("focusin", "https://site.test/workouts/analysis.html");
  pending.shift()({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
  await tick();
  assert.equal(h.requests.length, 3);
  assert.equal(h.requests[2].url, "https://site.test/workouts/analysis.html");
});

test("failed downloads are harmless and can be retried on intent", async () => {
  const h = harness({ fetch: () => Promise.reject(new Error("offline")) });
  h.intent("pointerover", "https://site.test/workouts/analysis.html");
  await tick();
  const count = h.requests.length;
  h.intent("focusin", "https://site.test/workouts/analysis.html");
  await tick();
  assert.equal(h.requests.length, count * 2);
});

test("supports subpath hosting and browsers without requestIdleCallback", async () => {
  const h = harness({ base: "https://site.test/portfolio/", idle: false });
  h.load();
  h.idle();
  await tick();
  assert.ok(
    h.requests.some(
      ({ url }) => url === "https://site.test/portfolio/workouts/",
    ),
  );
});

test("ignores unknown or external destinations", async () => {
  const h = harness();
  h.intent("pointerover", "https://other.test/workouts/");
  h.intent("focusin", "https://site.test/unrelated/");
  await tick();
  assert.equal(h.requests.length, 0);
});
