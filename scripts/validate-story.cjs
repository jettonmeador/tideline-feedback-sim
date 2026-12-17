#!/usr/bin/env node
/*
 * Checks story.json and plays every possible path through it.
 *   - every scene link points at a real scene; every scene can be reached
 *   - every moment has exactly three replies: one vague, one blunt, one clear
 *   - every expression has an image file; every ending key is described
 *   - every path ends in an ending, within the moment limit
 * Prints how often each ending is reached and what the all-one-style runs do.
 *
 * Usage: npm run validate        Exit code 1 if anything is wrong.
 */
const fs = require("fs");
const path = require("path");
const E = require("../engine.js");

const ROOT = path.resolve(__dirname, "..");
const MAX_MOMENTS = 8;
const STYLES = ["vague", "blunt", "clear"];
const errors = [];
const err = (m) => errors.push(m);

let story;
try { story = JSON.parse(fs.readFileSync(path.join(ROOT, "story.json"), "utf8")); }
catch (e) { console.error("story.json isn't valid JSON: " + e.message); process.exit(1); }

const scenes = story.scenes || {};
const exprs = (story.character && story.character.expressions) || {};
const meterKeys = Object.keys(story.meters || {});

// ---- Structure --------------------------------------------------------------
if (!scenes[story.start]) err(`start points at "${story.start}", which isn't a scene`);
for (const [k, x] of Object.entries(exprs)) {
  if (!fs.existsSync(path.join(ROOT, x.image))) err(`expression "${k}": image ${x.image} is missing`);
}
// Two expressions sharing one picture means a file was pasted twice.
{
  const crypto = require("crypto");
  const seen = {};
  for (const [k, x] of Object.entries(exprs)) {
    const f = path.join(ROOT, x.image);
    if (!fs.existsSync(f)) continue;
    const h = crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex");
    if (seen[h]) err(`expressions "${seen[h]}" and "${k}" use identical images (${x.image}); one of them is probably the wrong file`);
    else seen[h] = k;
  }
}
const linkOk = (from, to) => { if (!scenes[to]) err(`${from} links to "${to}", which isn't a scene`); };
const exprOk = (where, e) => { if (e && !exprs[e]) err(`${where} uses expression "${e}", which isn't in character.expressions`); };

for (const [id, s] of Object.entries(scenes)) {
  if (s.type === "moment") {
    if (!s.beat) err(`${id}: needs a "beat" (its name in the debrief timeline)`);
    if (!s.prompt) err(`${id}: needs a "prompt"`);
    exprOk(id, s.expression);
    const cs = s.choices || [];
    if (cs.length !== 3) err(`${id}: has ${cs.length} replies; it needs exactly 3`);
    const styles = cs.map((c) => c.style).sort().join(",");
    if (styles !== [...STYLES].sort().join(",")) err(`${id}: replies must be one each of ${STYLES.join(", ")} (found ${styles})`);
    cs.forEach((c, i) => {
      const w = `${id} reply ${i + 1} (${c.style})`;
      if (!c.text) err(`${w}: missing "text"`);
      if (!c.coaching) err(`${w}: missing "coaching"`);
      if (!c.reaction || !c.reaction.line) err(`${w}: missing "reaction.line"`);
      exprOk(w, c.reaction && c.reaction.expression);
      for (const k of Object.keys(c.effects || {})) if (!meterKeys.includes(k)) err(`${w}: unknown meter "${k}"`);
      linkOk(w, c.next);
    });
  } else if (s.type === "route") {
    for (const r of s.rules || []) {
      try { E.parseCondition(r.if).forEach((c) => { if (!meterKeys.includes(c.meter)) err(`${id}: unknown meter "${c.meter}"`); }); }
      catch (e) { err(`${id}: ${e.message}`); }
      linkOk(id, r.next);
    }
    if (!s.else) err(`${id}: a route needs an "else" scene`); else linkOk(id, s.else);
  } else if (s.type === "ending") {
    if (!story.endings || !story.endings[s.ending]) err(`${id}: ending "${s.ending}" isn't described in "endings"`);
    exprOk(id, s.expression);
  } else err(`${id}: unknown type "${s.type}"`);
}
for (const [id, s] of Object.entries(scenes)) {
  if (s.type === "moment" && !s.line && !s.expression) {
    // A moment without its own line continues from Marcus's last reaction; fine, but never as the opening scene.
    if (id === story.start) err(`${id}: the opening scene needs a "line"`);
  }
}

if (errors.length) { report(); }

// ---- Play every path --------------------------------------------------------
var endingCount = {};
const reached = new Set();
var paths = 0;
var longest = 0;
function walk(id, meters, depth, trail) {
  let sid;
  try { sid = E.resolve(story, id, meters); } catch (e) { err(e.message); return; }
  reached.add(sid);
  const s = scenes[sid];
  if (s.type === "ending") {
    paths++; longest = Math.max(longest, depth);
    endingCount[s.ending] = (endingCount[s.ending] || 0) + 1;
    return;
  }
  if (depth >= MAX_MOMENTS) { err(`A path reaches more than ${MAX_MOMENTS} moments: ${trail.join(" > ")}`); return; }
  for (const c of s.choices) walk(c.next, E.applyEffects(meters, c.effects).meters, depth + 1, trail.concat(sid + ":" + c.style));
}
// Mark route scenes as reached when anything links to them.
walk(story.start, E.startMeters(story), 0, []);
for (const s of Object.values(scenes)) {
  if (s.type === "moment") s.choices.forEach((c) => reached.add(c.next));
  if (s.type === "route") { (s.rules || []).forEach((r) => reached.add(r.next)); reached.add(s.else); }
}
for (const id of Object.keys(scenes)) if (!reached.has(id)) err(`${id} can never be reached`);
for (const k of Object.keys(story.endings || {})) if (!endingCount[k]) err(`ending "${k}" can never be reached`);

function single(style) {
  let id = story.start, m = E.startMeters(story), n = 0;
  for (;;) {
    id = E.resolve(story, id, m);
    const s = scenes[id];
    if (s.type === "ending") return `${s.ending} after ${n} moments (trust ${m.trust}, clarity ${m.clarity})`;
    const c = s.choices.find((x) => x.style === style);
    m = E.applyEffects(m, c.effects).meters; id = c.next; n++;
  }
}

report();

function report() {
  const momentCount = Object.values(scenes).filter((s) => s.type === "moment").length;
  console.log(`Story: ${momentCount} moments, ${momentCount * 3} replies, ${Object.keys(scenes).length} scenes in all`);
  if (paths) {
    console.log(`Paths: ${paths} distinct playthroughs, longest ${longest} moments`);
    for (const [k, v] of Object.entries(endingCount)) console.log(`  ${k.padEnd(10)} ${v} paths (${((v / paths) * 100).toFixed(0)}%)`);
    for (const st of STYLES) console.log(`  always ${st.padEnd(6)} -> ${single(st)}`);
  }
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):`);
    errors.forEach((e) => console.log("  - " + e));
    process.exit(1);
  }
  console.log("\nstory.json is valid.");
  process.exit(0);
}
