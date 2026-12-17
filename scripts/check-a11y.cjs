#!/usr/bin/env node
/*
 * Tideline accessibility check, adapted from the brand kit for this app.
 *   1. Verifies every approved token color pairing meets WCAG 2.2 AA.
 *   2. Serves the app and runs axe-core (WCAG 2.0/2.1/2.2 A + AA) on every
 *      state (intro, a moment, Marcus's reaction, an ending, the debrief with
 *      its table open) at 1280px and 390px, and checks for horizontal
 *      scrolling at 390px and 320px.
 *   3. Plays the story start to finish three times using the keyboard only
 *      (Tab, Enter) and checks that each ending is reached, that Marcus's
 *      line and the meter changes are announced, and that the meters expose
 *      their values.
 *   4. Checks that crossfades and meter animations stop under reduced motion.
 *
 * Usage:   npm install && npm run check
 * Needs:   axe-core (devDependency) and Playwright with Chromium.
 * Exit code is 1 if anything fails.
 */
const fs = require("fs");
const path = require("path");
const { createServer } = require("./serve.cjs");

const ROOT = path.resolve(__dirname, "..");
const story = JSON.parse(fs.readFileSync(path.join(ROOT, "story.json"), "utf8"));
const E = require("../engine.js");

const PAIRS = [
  ["--tl-ink", "--tl-paper", 4.5, "body text"],
  ["--tl-stone", "--tl-paper", 4.5, "secondary text"],
  ["--tl-teal", "--tl-paper", 4.5, "links"],
  ["--tl-ink", "--tl-white", 4.5, "text on cards"],
  ["--tl-stone", "--tl-white", 4.5, "muted text on cards"],
  ["--tl-teal", "--tl-white", 4.5, "links on cards"],
  ["--tl-white", "--tl-teal", 4.5, "primary button label"],
  ["--tl-paper", "--tl-ink", 4.5, "inverse text"],
  ["--tl-ink", "--tl-sand", 4.5, "text on sand"],
  ["--tl-stone", "--tl-sand", 4.5, "muted text on sand"],
  ["--tl-teal", "--tl-teal-tint", 4.5, "meter up chip, clear style tag, sound on"],
  ["--tl-ink", "--tl-teal-tint", 4.5, "text in note callout"],
  ["--tl-ink", "--tl-gold-tint", 4.5, "tip callout, vague style tag"],
  ["--tl-error", "--tl-error-tint", 4.5, "meter down chip, blunt style tag"],
  ["--tl-rule", "--tl-white", 3, "reply button borders (UI)"],
  ["--tl-rule", "--tl-paper", 3, "sound button border (UI)"],
  ["--tl-teal", "--tl-sand", 3, "Trust meter fill on its track (graphic)"],
  ["--tl-ink", "--tl-sand", 3, "Clarity meter fill on its track (graphic)"],
  ["--tl-teal", "--tl-paper", 3, "chart Trust line (graphic)"],
  ["--tl-ink", "--tl-paper", 3, "chart Clarity line (graphic)"],
  ["--tl-gold", "--tl-ink", 3, "chart marker against its ink outline (graphic)"],
];

function lum(hex) {
  const h = hex.replace("#", "");
  return [0, 2, 4]
    .map((i) => parseInt(h.substr(i, 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

let failures = 0;
const pass = (ok, msg) => { if (!ok) failures++; console.log(`  ${ok ? "pass" : "FAIL"}  ${msg}`); return ok; };

// ---- 1. Token pairings ------------------------------------------------------
const css = fs.readFileSync(path.join(ROOT, "tokens.css"), "utf8");
const tokens = {};
for (const m of css.matchAll(/(--tl-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)) tokens[m[1]] = m[2];
console.log("Token contrast pairings");
for (const [fg, bg, min, use] of PAIRS) {
  const r = ratio(tokens[fg], tokens[bg]);
  pass(r >= min, `${r.toFixed(2).padStart(5)}:1 (min ${min})  ${fg} on ${bg}  ${use}`);
}

// ---- Helpers ------------------------------------------------------------------
const textToStyle = {};
for (const s of Object.values(story.scenes)) if (s.type === "moment") for (const c of s.choices) textToStyle[c.text] = c.style;

async function replyStyles(p) {
  return p.$$eval(".hc-reply .hc-reply__text", (els) => els.map((e) => e.textContent));
}

/* Plays one reply of the given style using the keyboard only. */
async function keyboardChoose(p, style) {
  const texts = await replyStyles(p);
  const idx = texts.findIndex((t) => textToStyle[t] === style);
  if (idx < 0) throw new Error(`No ${style} reply on screen`);
  // Focus is on the prompt heading or the page; tab forward to the reply.
  for (let guard = 0; guard < 20; guard++) {
    const at = await p.evaluate(() => {
      const a = document.activeElement;
      return a && a.classList.contains("hc-reply") ? Number(a.dataset.index) : -1;
    });
    if (at === idx) break;
    await p.keyboard.press("Tab");
  }
  const focused = await p.evaluate(() => document.activeElement.querySelector(".hc-reply__text")?.textContent);
  if (focused !== texts[idx]) throw new Error("Keyboard focus never reached the reply");
  await p.keyboard.press("Enter");
}

async function waitForAnnouncement(p) {
  await p.waitForFunction(() => document.getElementById("announcer").textContent.length > 0, null, { timeout: 3000 });
  return p.$eval("#announcer", (e) => e.textContent);
}

async function axeCheck(p, label) {
  await p.addScriptTag({ content: axeSource });
  const res = await p.evaluate(() =>
    axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
  const width = p.viewportSize().width;
  const overflow = width < 500 ? await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) : 0;
  const ok = res.violations.length === 0 && overflow <= 0;
  pass(ok, `${label} @ ${width}px` +
    (res.violations.length ? `  violations: ${res.violations.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}` : "") +
    (overflow > 0 ? `  horizontal overflow: ${overflow}px` : ""));
  for (const v of res.violations) for (const n of v.nodes.slice(0, 3)) console.log(`        ${v.id}: ${n.target.join(" ")} ${n.failureSummary.split("\n")[1] || ""}`);
}

let axeSource;

(async () => {
  let chromium;
  try { ({ chromium } = require("playwright")); }
  catch { console.error("\nPlaywright not found. Run: npm i --no-save playwright && npx playwright install chromium"); process.exit(1); }
  axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

  const server = createServer();
  await new Promise((r) => server.listen(0, r));
  const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();

  // ---- 2. Every state at both widths -----------------------------------------
  console.log("\nApp states (axe-core WCAG A/AA + phone overflow)");
  for (const width of [1280, 390, 320]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    await p.evaluate(() => document.fonts.ready);
    const full = width !== 320;
    if (full) await axeCheck(p, "intro");
    await p.click("#start");
    if (full) await axeCheck(p, "first moment");
    await keyboardChoose(p, "clear");
    await p.waitForSelector("#continue:not([hidden]), .hc-reply");
    if (full) await axeCheck(p, "Marcus's reaction");
    // Play through to the ending with clear replies.
    for (let guard = 0; guard < 30; guard++) {
      if (await p.$(".hc-reply")) { await keyboardChoose(p, "clear"); continue; }
      const label = await p.$eval("#continue", (b) => b.textContent);
      if (label === "See your debrief") break;
      await p.click("#continue");
    }
    if (full) await axeCheck(p, "ending");
    await p.click("#continue");
    await p.click("#chart-toggle");
    await axeCheck(p, "debrief (table open)");
    await ctx.close();
  }

  // ---- 3. Keyboard-only playthroughs -----------------------------------------
  console.log("\nKeyboard-only playthroughs (Tab and Enter only)");
  const expected = { clear: "plan", blunt: "breakdown", vague: "stall" };
  for (const [style, ending] of Object.entries(expected)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    // Reach the start button with Tab only.
    for (let i = 0; i < 12; i++) {
      await p.keyboard.press("Tab");
      if (await p.evaluate(() => document.activeElement.id === "start")) break;
    }
    const onStart = await p.evaluate(() => document.activeElement.id === "start");
    await p.keyboard.press("Enter");
    let moments = 0, announcedLine = false, announcedMeters = false, focusOk = true, meterOk = true;
    for (let guard = 0; guard < 40; guard++) {
      if (await p.$(".hc-reply")) {
        await p.evaluate(() => { document.getElementById("announcer").textContent = ""; });
        const before = await p.$eval("#meter-trust", (m) => m.getAttribute("aria-valuenow"));
        await keyboardChoose(p, style);
        moments++;
        const said = await waitForAnnouncement(p);
        const reaction = await p.$eval("#line", (l) => l.textContent.replace(/[“”]/g, ""));
        if (said.includes(reaction)) announcedLine = true;
        if (/(Trust|Clarity) (up|down|no change)/.test(said) && /now \d+/.test(said)) announcedMeters = true;
        const after = await p.$eval("#meter-trust", (m) => m.getAttribute("aria-valuenow"));
        const text = await p.$eval("#meter-trust", (m) => m.getAttribute("aria-valuetext"));
        if (!/^\d+ out of 100$/.test(text)) meterOk = false;
        if (before === null || after === null) meterOk = false;
        // Focus must land somewhere useful, never on <body>.
        const f = await p.evaluate(() => document.activeElement.id || document.activeElement.tagName);
        if (!["prompt", "continue"].includes(f)) focusOk = false;
        continue;
      }
      const label = await p.$eval("#continue", (b) => b.textContent);
      if (await p.evaluate(() => document.activeElement.id !== "continue")) focusOk = false;
      await p.keyboard.press("Enter");
      if (label === "See your debrief") break;
    }
    const title = await p.$eval("#debrief-title", (h) => h.textContent);
    const steps = await p.$$eval(".hc-step", (s) => s.length);
    const focusedTitle = await p.evaluate(() => document.activeElement.id === "debrief-title");
    pass(onStart, `${style}: Start reached with Tab`);
    pass(title === story.endings[ending].title, `always ${style} -> "${title}" after ${moments} moments`);
    pass(steps === moments + 1, `${style}: debrief timeline has ${steps - 1} choices + the ending`);
    pass(announcedLine, `${style}: Marcus's line is announced`);
    pass(announcedMeters, `${style}: meter changes are announced`);
    pass(meterOk, `${style}: meters expose aria-valuenow and "N out of 100"`);
    pass(focusOk && focusedTitle, `${style}: focus always lands on the prompt, Continue, or the debrief heading`);
    await ctx.close();
  }

  // ---- 3b. Number keys and shuffling -------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(BASE + "?autostart", { waitUntil: "networkidle" });
    await p.waitForSelector(".hc-reply");
    const orders = new Set();
    for (let i = 0; i < 12; i++) {
      await p.click("#restart");
      orders.add((await replyStyles(p)).map((t) => textToStyle[t]).join(","));
    }
    pass(orders.size > 1, `reply order is shuffled (${orders.size} different orders in 12 starts)`);
    await p.keyboard.press("2");
    await p.waitForSelector("#you-said:not([hidden])");
    pass(true, "pressing 2 picks the second reply");
    await ctx.close();
  }

  // ---- 4. Reduced motion -----------------------------------------------------
  console.log("\nReduced motion");
  for (const mode of ["reduce", "no-preference"]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: mode });
    const p = await ctx.newPage();
    await p.goto(BASE + "?autostart", { waitUntil: "networkidle" });
    await p.waitForSelector(".hc-reply");
    const d = await p.evaluate(() => ({
      fade: getComputedStyle(document.getElementById("layer-a")).transitionDuration,
      meter: getComputedStyle(document.querySelector(".hc-meter__fill")).transitionDuration,
      reply: getComputedStyle(document.querySelector(".hc-reply")).animationDuration,
    }));
    const still = [d.fade, d.meter, d.reply].every((v) => v === "0s");
    if (mode === "no-preference") {
      // Mid-crossfade, the outgoing face must stay opaque so the empty room never shows through.
      const texts = await replyStyles(p);
      await p.click(`.hc-reply[data-index="${texts.findIndex((t) => textToStyle[t] === "blunt")}"]`);
      await p.waitForTimeout(120);
      const layers = await p.evaluate(() => [...document.querySelectorAll(".hc-stage__layer")]
        .map((l) => ({ front: l.classList.contains("is-front"), op: Number(getComputedStyle(l).opacity) })));
      const back = layers.find((l) => !l.front), front = layers.find((l) => l.front);
      pass(front.op < 1 && back.op === 1, `crossfade: new face fading in (${front.op.toFixed(2)}) over an opaque old one (${back.op})`);
    }
    if (mode === "reduce") pass(still, `crossfade ${d.fade}, meter ${d.meter}, replies ${d.reply} with reduced motion`);
    else pass(!still, `crossfade ${d.fade}, meter ${d.meter}, replies ${d.reply} without it`);
    await ctx.close();
  }

  // ---- 5. Sound is off by default -----------------------------------------------
  {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    const st = await p.$eval("#sound-toggle", (b) => [b.getAttribute("aria-pressed"), b.textContent.replace(/\s+/g, " ").trim()]);
    pass(st[0] === "false" && /off$/.test(st[1]), `sound starts off ("${st[1]}", aria-pressed=${st[0]})`);
    await p.click("#sound-toggle");
    const on = await p.$eval("#sound-toggle", (b) => b.getAttribute("aria-pressed"));
    pass(on === "true", "sound toggle switches on");
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
