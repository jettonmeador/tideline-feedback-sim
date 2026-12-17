/* ==========================================================================
   The Halden conversation · story engine
   Pure logic, no DOM. Used by app.js in the browser and by
   scripts/validate-story.cjs in Node, so both follow exactly the same rules.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HaldenEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var METER_MIN = 0;
  var METER_MAX = 100;
  var OPS = {
    "<": function (a, b) { return a < b; },
    "<=": function (a, b) { return a <= b; },
    ">": function (a, b) { return a > b; },
    ">=": function (a, b) { return a >= b; },
    "==": function (a, b) { return a === b; },
    "!=": function (a, b) { return a !== b; }
  };

  /* A condition reads like "trust < 25" or "clarity >= 60 and trust >= 55". */
  function parseCondition(text) {
    return String(text).split(/\s+and\s+/i).map(function (part) {
      var m = part.trim().match(/^([a-z][\w-]*)\s*(<=|>=|==|!=|<|>)\s*(-?\d+(?:\.\d+)?)$/i);
      if (!m) throw new Error("Can't read the condition \"" + part.trim() + "\". Write it like: trust < 25");
      return { meter: m[1], op: m[2], value: Number(m[3]) };
    });
  }

  function test(condition, meters) {
    return parseCondition(condition).every(function (c) {
      if (!(c.meter in meters)) throw new Error("Unknown meter \"" + c.meter + "\" in condition \"" + condition + "\"");
      return OPS[c.op](meters[c.meter], c.value);
    });
  }

  function clamp(n) { return Math.max(METER_MIN, Math.min(METER_MAX, n)); }

  function startMeters(story) {
    var m = {};
    Object.keys(story.meters).forEach(function (k) { m[k] = clamp(story.meters[k].start); });
    return m;
  }

  /* Returns { meters, deltas } where deltas are the changes actually applied after clamping. */
  function applyEffects(meters, effects) {
    var next = Object.assign({}, meters);
    var deltas = {};
    Object.keys(meters).forEach(function (k) {
      var want = (effects && effects[k]) || 0;
      next[k] = clamp(meters[k] + want);
      deltas[k] = next[k] - meters[k];
    });
    return { meters: next, deltas: deltas };
  }

  /* Follows route scenes until it reaches a moment or an ending. */
  function resolve(story, sceneId, meters) {
    var seen = 0;
    var id = sceneId;
    while (story.scenes[id] && story.scenes[id].type === "route") {
      var route = story.scenes[id];
      var hit = (route.rules || []).find(function (r) { return test(r["if"], meters); });
      id = hit ? hit.next : route["else"];
      if (++seen > 50) throw new Error("Routes loop forever starting at " + sceneId);
    }
    if (!story.scenes[id]) throw new Error("Scene \"" + id + "\" doesn't exist");
    return id;
  }

  return {
    METER_MIN: METER_MIN,
    METER_MAX: METER_MAX,
    parseCondition: parseCondition,
    test: test,
    startMeters: startMeters,
    applyEffects: applyEffects,
    resolve: resolve
  };
});
