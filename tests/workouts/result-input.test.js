const test = require("node:test");
const assert = require("node:assert/strict");
const { kind, valid } = require("../../workouts/js/result-input.js");

test("reps accept only blank or non-negative whole numbers on either side", () => {
  for (const field of ["Reps", "Left · reps", "Right · reps"]) {
    assert.equal(kind(field), "reps");
    for (const value of ["", "0", "12", "001"]) assert.equal(valid(field, value), true);
    for (const value of ["-1", "+2", "1.5", "1e3", "NaN", "5 reps", "1 2", " 5", "3x10", "12\n"])
      assert.equal(valid(field, value), false, `${field}: ${JSON.stringify(value)}`);
  }
});

test("duration allows decimals but rejects signs, exponents, and mixed text", () => {
  for (const field of ["Duration · seconds", "Left · duration · seconds", "Right · seconds"]) {
    assert.equal(kind(field), "duration");
    for (const value of ["", "0", "30", "0.5", ".5", "12.", "."])
      assert.equal(valid(field, value), true);
    for (const value of ["-1", "+1", "1e2", "30s", "1:30", "1.2.3", " 30", "Infinity", "30\n"])
      assert.equal(valid(field, value), false, `${field}: ${JSON.stringify(value)}`);
  }
});

test("weight and unrelated text fields retain their existing entry behavior", () => {
  for (const field of ["Weight · lb", "Plate setup", "Notes"]) {
    assert.equal(kind(field), null);
    assert.equal(valid(field, "existing text"), true);
  }
});
