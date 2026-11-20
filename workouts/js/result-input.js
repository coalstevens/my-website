/* Numeric entry rules for ordinary, unilateral, and repeater results. */
const ResultInput = (() => {
  function kind(field) {
    if (/weight/i.test(field)) return null;
    if (/duration|seconds/i.test(field)) return "duration";
    if (/reps/i.test(field)) return "reps";
    return null;
  }

  function valid(field, value) {
    const type = kind(field);
    if (!type) return true;
    // Permit an unfinished decimal while typing, but never signs or exponents.
    return !/\s/.test(value) &&
      (type === "reps" ? /^\d*$/ : /^(?:\d+(?:\.\d*)?|\.\d*|)$/).test(value);
  }

  return { kind, valid };
})();
if (typeof module !== "undefined") module.exports = ResultInput;
