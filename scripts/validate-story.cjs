#!/usr/bin/env node
/*
 * Checks story.json and plays every possible path through it.
 *
 * Structure
 *   - every link points at a real scene; every scene can be reached
 *   - every moment has a line, a stage direction, a prompt, and exactly three
 *     replies: one vague, one blunt, one clear
 *   - every stage direction matches the picture it sits under: it must use one
 *     of that expression's "cues" (thoughtful = "chin", defensive = "arms"...)
 *   - every expression has its own image file (no pasted duplicates)
 *   - every ending has at least two beats
 *
 * Giveaways
 *   - the clear reply may not be the longest by a wide margin in any moment
 *     (more than 20% and 4+ words longer than the next-longest reply)
 *   - across the story, the clear reply may be the longest in at most 40% of
 *     moments (with random lengths it would be about a third)
 *
 * Balance (every path played; replies are independent of shuffling)
 *   - the all-clear path may not hit a meter ceiling, so one mistake shows
 *   - a top score (plan, with Trust and Clarity both 85+) stays rare
 *   - every single-mistake path ends lower than the all-clear path
 *
 * Usage: npm run validate   (add --quiet to skip the tables)   Exit code 1 on any problem.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const E = require("../engine.js");

const ROOT = path.resolve(__dirname, "..");
const QUIET = process.argv.includes("--quiet");
const MAX_MOMENTS = 8;
const STYLES = ["vague", "blunt", "clear"];
const TOP = 85;                 // a "top score": both meters at or above this, with the plan ending
const TOP_SHARE_MAX = 0.05;     // top scores may be at most 5% of all paths
const LONG_RATIO = 1.2, LONG_WORDS = 4, LONG_SHARE_MAX = 0.4;

const errors = [];
const err = (m) => errors.push(m);
const words = (t) => t.trim().split(/\s+/).length;

let story;
try { story = JSON.parse(fs.readFileSync(path.join(ROOT, "story.json"), "utf8")); }
catch (e) { console.error("story.json isn't valid JSON: " + e.message); process.exit(1); }

const scenes = story.scenes || {};
const exprs = (story.character && story.character.expressions) || {};
const meterKeys = Object.keys(story.meters || {});
const moments = Object.entries(scenes).filter(([, s]) => s.type === "moment");

// ---- Structure ----------------------------------------------------------------
if (!scenes[story.start]) err(`start points at "${story.start}", which isn't a scene`);
{
  const seen = {};
  for (const [k, x] of Object.entries(exprs)) {
    const f = path.join(ROOT, x.image);
    if (!fs.existsSync(f)) { err(`expression "${k}": image ${x.image} is missing`); continue; }
    const h = crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex");
    if (seen[h]) err(`expressions "${seen[h]}" and "${k}" use identical images (${x.image}); one of them is probably the wrong file`);
    else seen[h] = k;
    if (k !== "room" && !(x.cues && x.cues.length)) err(`expression "${k}" needs "cues": words a matching stage direction must use`);
  }
}
const linkOk = (from, to) => { if (!scenes[to]) err(`${from} links to "${to}", which isn't a scene`); };

/* A stage direction must describe the picture on screen. */
function directionOk(where, expression, direction, required) {
  if (!expression) return;
  const x = exprs[expression];
  if (!x) return err(`${where} uses expression "${expression}", which isn't in character.expressions`);
  if (expression === "room") {
    if (direction) err(`${where}: Marcus isn't in the room, so there's no stage direction to show`);
    return;
  }
  if (!direction) { if (required) err(`${where}: needs a "direction" that matches the ${expression} picture (${x.pose})`); return; }
  const d = direction.toLowerCase();
  if (!x.cues.some((c) => d.includes(c))) {
    err(`${where}: direction "${direction}" doesn't match the ${expression} picture (${x.pose}). Use one of: ${x.cues.join(", ")}`);
  }
}

for (const [id, s] of Object.entries(scenes)) {
  if (s.type === "moment") {
    for (const k of ["beat", "prompt", "line", "expression"]) if (!s[k]) err(`${id}: needs a "${k}"`);
    directionOk(id, s.expression, s.direction, true);
    const cs = s.choices || [];
    if (cs.length !== 3) err(`${id}: has ${cs.length} replies; it needs exactly 3`);
    const styles = cs.map((c) => c.style).sort().join(",");
    if (styles !== [...STYLES].sort().join(",")) err(`${id}: replies must be one each of ${STYLES.join(", ")} (found ${styles})`);
    cs.forEach((c, i) => {
      const w = `${id} reply ${i + 1} (${c.style})`;
      if (!c.text) err(`${w}: missing "text"`);
      if (!c.coaching) err(`${w}: missing "coaching"`);
      if (!c.reaction || !c.reaction.line) err(`${w}: missing "reaction.line"`);
      else directionOk(`${w} reaction`, c.reaction.expression || s.expression, c.reaction.direction, true);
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
    const beats = s.beats || [];
    if (beats.length < 2) err(`${id}: an ending needs at least two beats (what happens now, then a closing beat)`);
    beats.forEach((b, i) => {
      if (!b.narration && !b.line) err(`${id} beat ${i + 1}: needs a "narration" or a "line"`);
      if (b.line && b.expression === "room") err(`${id} beat ${i + 1}: Marcus can't speak in an empty room`);
      directionOk(`${id} beat ${i + 1}`, b.expression, b.direction, !!b.line);
    });
  } else err(`${id}: unknown type "${s.type}"`);
}

// Lines and replies are shown inside quote marks, so quotes inside them must be single.
{
  const check = (where, t) => { if (t && /[“”"]/.test(t)) err(`${where}: use single quotes (‘like this’) inside a line; it's shown inside double quotes`); };
  for (const [id, s] of Object.entries(scenes)) {
    check(id + " line", s.line);
    (s.choices || []).forEach((c, i) => { check(`${id} reply ${i + 1}`, c.text); check(`${id} reply ${i + 1} reaction`, c.reaction && c.reaction.line); });
    (s.beats || []).forEach((b, i) => check(`${id} beat ${i + 1} line`, b.line));
  }
}

// ---- Giveaways: is the clear reply the obvious one? -----------------------------
const lengthRows = [];
let clearLongest = 0;
for (const [id, s] of moments) {
  if (!s.choices || s.choices.length !== 3) continue;
  const w = Object.fromEntries(s.choices.map((c) => [c.style, words(c.text)]));
  const others = Math.max(w.vague, w.blunt);
  const longest = w.clear > others;
  if (longest) clearLongest++;
  if (longest && w.clear > others * LONG_RATIO && w.clear - others >= LONG_WORDS) {
    err(`${id}: the clear reply is the longest by a wide margin (${w.clear} words vs ${others}); trim it or lengthen the others`);
  }
  lengthRows.push([id, w.vague, w.blunt, w.clear, longest ? "clear" : w.vague >= w.blunt ? "vague" : "blunt"]);
}
const clearShare = clearLongest / moments.length;
if (clearShare > LONG_SHARE_MAX) err(`the clear reply is the longest in ${clearLongest} of ${moments.length} moments; keep it to ${Math.floor(LONG_SHARE_MAX * moments.length)} or fewer`);

if (errors.length) report();

// ---- Play every path --------------------------------------------------------------
var endingCount = {};
var paths = 0, longest = 0, tops = 0;
const reached = new Set();
function walk(id, meters, depth, trail) {
  let sid;
  try { sid = E.resolve(story, id, meters); } catch (e) { err(e.message); return; }
  reached.add(sid);
  const s = scenes[sid];
  if (s.type === "ending") {
    paths++; longest = Math.max(longest, depth);
    endingCount[s.ending] = (endingCount[s.ending] || 0) + 1;
    if (s.ending === "plan" && meterKeys.every((k) => meters[k] >= TOP)) tops++;
    return;
  }
  if (depth >= MAX_MOMENTS) { err(`A path reaches more than ${MAX_MOMENTS} moments: ${trail.join(" > ")}`); return; }
  for (const c of s.choices) walk(c.next, E.applyEffects(meters, c.effects).meters, depth + 1, trail.concat(sid + ":" + c.style));
}
walk(story.start, E.startMeters(story), 0, []);
for (const s of Object.values(scenes)) {
  if (s.type === "moment") s.choices.forEach((c) => reached.add(c.next));
  if (s.type === "route") { (s.rules || []).forEach((r) => reached.add(r.next)); reached.add(s.else); }
}
for (const id of Object.keys(scenes)) if (!reached.has(id)) err(`${id} can never be reached`);
for (const k of Object.keys(story.endings || {})) if (!endingCount[k]) err(`ending "${k}" can never be reached`);

/* Plays a path: pick(style list index) decides each reply. */
function play(pick) {
  let id = story.start, m = E.startMeters(story), n = 0, clamped = false;
  const trail = [];
  for (;;) {
    id = E.resolve(story, id, m);
    const s = scenes[id];
    if (s.type === "ending") return { ending: s.ending, scene: id, moments: n, meters: m, clamped, trail };
    const style = pick(n, s);
    const c = s.choices.find((x) => x.style === style);
    const res = E.applyEffects(m, c.effects);
    for (const k of meterKeys) if (res.deltas[k] !== ((c.effects || {})[k] || 0)) clamped = true;
    trail.push(`${s.beat}:${style}`);
    m = res.meters; id = c.next; n++;
  }
}
const fmt = (r) => `${r.ending.padEnd(9)} after ${r.moments} moments  (trust ${String(r.meters.trust).padStart(3)}, clarity ${String(r.meters.clarity).padStart(3)})`;

const best = play(() => "clear");
if (best.ending !== "plan") err(`the all-clear path should end in the plan, but ends in ${best.ending}`);
if (meterKeys.some((k) => best.meters[k] >= E.METER_MAX) || best.clamped) err(`the all-clear path hits a meter ceiling (${JSON.stringify(best.meters)}), so a single mistake can be hidden; lower some effects`);
const topShare = paths ? tops / paths : 0;
if (topShare > TOP_SHARE_MAX) err(`top scores are ${(topShare * 100).toFixed(1)}% of paths; keep them under ${TOP_SHARE_MAX * 100}%`);

const oneMistake = [];
for (let k = 0; k < best.moments; k++) {
  for (const st of ["vague", "blunt"]) {
    const r = play((n) => (n === k ? st : "clear"));
    oneMistake.push({ k, st, r });
    const lower = meterKeys.some((m) => r.meters[m] < best.meters[m]);
    if (!lower) err(`one ${st} reply at moment ${k + 1} doesn't lower the final meters at all`);
  }
}
let twoTotal = 0, twoPlan = 0;
for (let a = 0; a < best.moments; a++) for (let b = a + 1; b < best.moments; b++) for (const sa of ["vague", "blunt"]) for (const sb of ["vague", "blunt"]) {
  const r = play((n) => (n === a ? sa : n === b ? sb : "clear"));
  twoTotal++; if (r.ending === "plan") twoPlan++;
}

report();

function report() {
  const choicesN = moments.length * 3;
  console.log(`Story: ${moments.length} moments, ${choicesN} replies, ${Object.keys(scenes).length} scenes in all`);
  if (!QUIET && lengthRows.length) {
    console.log(`\nReply length in words (the clear reply is longest in ${clearLongest} of ${moments.length} moments; at most ${Math.floor(LONG_SHARE_MAX * moments.length)} allowed)`);
    console.log("  moment            vague  blunt  clear  longest");
    for (const r of lengthRows) console.log(`  ${r[0].padEnd(16)}  ${String(r[1]).padStart(5)}  ${String(r[2]).padStart(5)}  ${String(r[3]).padStart(5)}  ${r[4]}`);
  }
  if (paths) {
    console.log(`\nBalance: ${paths} distinct playthroughs, longest ${longest} moments`);
    for (const k of Object.keys(story.endings)) {
      const v = endingCount[k] || 0;
      console.log(`  ${story.endings[k].title.padEnd(30)} ${String(v).padStart(5)} paths  ${((v / paths) * 100).toFixed(1).padStart(5)}%`);
    }
    console.log(`  Top score (plan, both meters ${TOP}+)  ${String(tops).padStart(5)} paths  ${(topShare * 100).toFixed(1).padStart(5)}%`);
    console.log("");
    for (const st of STYLES) console.log(`  always ${st.padEnd(6)} -> ${fmt(play(() => st))}`);
    if (!QUIET) {
      console.log("\nOne mistake on the all-clear path (everything else clear and caring)");
      for (const { k, st, r } of oneMistake) console.log(`  moment ${k + 1} ${st.padEnd(6)} -> ${fmt(r)}`);
      console.log(`\nTwo mistakes: ${twoPlan} of ${twoTotal} combinations still reach the plan (${((twoPlan / twoTotal) * 100).toFixed(0)}%)`);
    }
  }
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):`);
    errors.forEach((e) => console.log("  - " + e));
    process.exit(1);
  }
  console.log("\nstory.json is valid.");
  process.exit(0);
}
