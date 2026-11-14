const assert = require("node:assert/strict");
const C = require("../../tools/workouts/archive-cleanup.js");
const source = {
  id: "csv-1",
  rows: [
    ["pullups", "bw 180", "5", "", ""],
    ["good form only baby", "25", "5", "", "existing note"],
    ["Density", "bw", "30", "", ""],
    ["", "5", "28", "", ""],
  ],
};
const cleaned = C.cleanSession(structuredClone(source));
assert.equal(cleaned.rows.length, source.rows.length);
assert.equal(cleaned.rows[0][0], "weighted pullups");
assert.equal(cleaned.rows[1][0], "");
assert.equal(cleaned.rows[1][4], "existing note | good form only baby");
assert.equal(cleaned.rows[2][0], "[unidentified exercise]");
for (let ri = 0; ri < source.rows.length; ri++)
  for (const ci of [1, 2, 3])
    assert.equal(cleaned.rows[ri][ci], source.rows[ri][ci]);
assert.deepEqual(C.cleanSession(structuredClone(cleaned)), cleaned);
for (const [from, to] of Object.entries({
  deadlifts: "deadlift",
  "dumbell pullover": "dumbbell pullover",
  "ring flys": "ring fly",
  "ext rot": "ext rotations",
  "ext rotate": "ext rotations",
  wipers: "windshield wipers",
  "hip rotations, warm up?": "hip rotations",
}))
  assert.equal(C.title(from), to);
assert.equal(C.title("explosive pullups -- ss"), "explosive pullups");
assert.equal(C.title("bat hang - ss"), "bat hang");
assert.equal(C.title("rows - SS A"), "low row");
const data = new Map();
global.localStorage = {
  getItem: (key) => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: (key) => data.delete(key),
};
const stateKey = "training-design-prototype-v1",
  editKey = "training-archive-cell-edits-v1";
const state = {
  exercises: [{ name: "rows - ss" }],
  archivedSessions: [
    { id: "local-1", local: true, rows: [["negatives - ss", "", "4", "", ""]] },
  ],
};
// Previously migrated browsers must receive the new title cleanup too.
data.set("training-archive-cleanup-v1", "done");
const edits = { "csv-1:1:0": "slow, controlled", "csv-1:1:2": "9" };
data.set(stateKey, JSON.stringify(state));
data.set(editKey, JSON.stringify(edits));
assert.equal(C.migrateStorage([cleaned]), true);
const saved = JSON.parse(data.get(stateKey)),
  savedEdits = JSON.parse(data.get(editKey));
assert.equal(saved.exercises[0].name, "low row");
assert.equal(saved.archivedSessions[0].rows[0][0], "one arm negatives");
assert.equal(savedEdits["csv-1:1:0"], "");
assert.equal(savedEdits["csv-1:1:2"], "9");
assert(savedEdits["csv-1:1:4"].includes("slow, controlled"));
assert.equal(
  data.get("training-archive-cleanup-v2-state-backup"),
  JSON.stringify(state),
);
assert.equal(C.migrateStorage([cleaned]), false);
console.log(
  "PASS: source cleanup, confirmed aliases, note preservation, stable result cells, idempotency, and persisted browser migration/backups",
);
