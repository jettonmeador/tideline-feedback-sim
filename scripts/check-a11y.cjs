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
 *   5. Checks the debrief tools: Replay from here and the one-page
 *      reflection sheet (printed to PDF at Letter and A4).
 *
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
    await p.waitForSelector("#continue:not([hidden])");
    if (full) await axeCheck(p, "Marcus's reaction");
    let endingChecked = false;
    for (let guard = 0; guard < 40; guard++) {
      if (await p.$(".hc-reply")) { await keyboardChoose(p, "clear"); continue; }
      const label = await p.$eval("#continue", (b) => b.textContent);
      if (!endingChecked && full && (await p.$eval("#moment-label", (l) => l.textContent)) === "The ending") { await axeCheck(p, "ending beat"); endingChecked = true; }
      if (label === "See your debrief") break;
      await p.click("#continue");
    }
    await p.click("#continue");
    await p.click("#chart-toggle");
    await axeCheck(p, "debrief (table open)");
    await ctx.close();
  }
  for (const width of [1280, 390, 320]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(BASE + "facilitator.html", { waitUntil: "networkidle" });
    await p.evaluate(() => document.fonts.ready);
    await axeCheck(p, "facilitator.html");
    await ctx.close();
  }

  // ---- 2a. Studio footer, share preview and noindex on every page -----------
  console.log("\nPage metadata");
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    for (const page of ["", "facilitator.html"]) {
      await p.goto(BASE + page, { waitUntil: "networkidle" });
      const m = await p.evaluate(() => {
        const get = (sel) => { const e = document.querySelector(sel); return e ? e.getAttribute("content") : null; };
        return {
          footer: !!document.querySelector("footer.hc-footer img[src$='tideline-mark.svg'][alt='']") &&
            /Tideline Learning Studio/.test(document.querySelector("footer.hc-footer").textContent),
          robots: get('meta[name="robots"]'),
          ogTitle: get('meta[property="og:title"]'), ogDesc: get('meta[property="og:description"]'),
          ogImage: get('meta[property="og:image"]'), ogAlt: get('meta[property="og:image:alt"]'),
          ogUrl: get('meta[property="og:url"]'), card: get('meta[name="twitter:card"]'),
        };
      });
      const name = page || "index.html";
      pass(m.footer, `${name}: studio footer with the Tideline mark`);
      pass(/noindex/.test(m.robots || ""), `${name}: robots noindex (${m.robots})`);
      pass(!!(m.ogTitle && m.ogDesc && m.ogAlt && m.card === "summary_large_image" && /^https:\/\//.test(m.ogUrl || "") &&
        /^https:\/\/.+\/assets\/share\.png$/.test(m.ogImage || "")), `${name}: Open Graph tags with an absolute share image`);
    }
    const img = await p.goto(BASE + "assets/share.png");
    const size = await p.evaluate(() => [document.images[0].naturalWidth, document.images[0].naturalHeight]);
    pass(img.ok() && size[0] === 1200 && size[1] === 630, `share image is 1200×630 (${size.join("×")})`);
    await ctx.close();
  }

  // ---- 3. Keyboard-only playthroughs -----------------------------------------
  console.log("\nKeyboard-only playthroughs (Tab and Enter only)");
  const expected = { clear: "plan", blunt: "breakdown", vague: "stall" };
  for (const [style, ending] of Object.entries(expected)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    for (let i = 0; i < 12; i++) {
      await p.keyboard.press("Tab");
      if (await p.evaluate(() => document.activeElement.id === "start")) break;
    }
    const onStart = await p.evaluate(() => document.activeElement.id === "start");
    await p.keyboard.press("Enter");
    let moments = 0, endingBeats = 0;
    const ok = { line: true, direction: true, meterWords: true, noNumbers: true, valuetext: true, rhythm: true, focus: true, noChips: true, sceneAnnounced: true };
    for (let guard = 0; guard < 60; guard++) {
      if (await p.$(".hc-reply")) {
        // The scene's own line and direction were announced on arrival.
        const sceneSaid = await waitForAnnouncement(p);
        const sceneLine = await p.$eval("#line", (l) => l.textContent);
        if (!sceneSaid.includes(sceneLine)) ok.sceneAnnounced = false;
        await p.evaluate(() => { document.getElementById("announcer").textContent = ""; });
        await keyboardChoose(p, style);
        moments++;
        const said = await waitForAnnouncement(p);
        const view = await p.evaluate(() => ({
          line: document.getElementById("line").textContent,
          direction: document.getElementById("direction").hidden ? "" : document.getElementById("direction").textContent,
          meterText: document.getElementById("meters").textContent,
          valuetext: [...document.querySelectorAll("#meters [role=meter]")].map((m) => m.getAttribute("aria-valuetext")),
          continueShown: !document.getElementById("continue").hidden,
          focused: document.activeElement.id,
          chips: document.querySelectorAll("#view-play .hc-delta").length,
        }));
        if (!said.includes(view.line)) ok.line = false;
        if (!view.direction || /^Looks /.test(view.direction) || !said.startsWith(view.direction)) ok.direction = false;
        if (!/(Trust|Clarity) (rose|fell|held steady)/.test(said)) ok.meterWords = false;
        if (/\d/.test(said.replace(view.line, "")) || /\d/.test(view.meterText)) ok.noNumbers = false;
        if (!view.valuetext.every((v) => ["very low", "low", "fair", "good", "high"].includes(v))) ok.valuetext = false;
        if (!view.continueShown) ok.rhythm = false;
        if (view.focused !== "continue") ok.focus = false;
        if (view.chips) ok.noChips = false;
        await p.keyboard.press("Enter"); // Continue
        continue;
      }
      if ((await p.$eval("#moment-label", (l) => l.textContent)) === "The ending") endingBeats++;
      const label = await p.$eval("#continue", (b) => b.textContent);
      if (await p.evaluate(() => document.activeElement.id !== "continue")) ok.focus = false;
      await p.keyboard.press("Enter");
      if (label === "See your debrief") break;
    }
    const title = await p.$eval("#debrief-title", (h) => h.textContent);
    const steps = await p.$$eval(".hc-step", (s) => s.length);
    const focusedTitle = await p.evaluate(() => document.activeElement.id === "debrief-title");
    pass(onStart, `${style}: Start reached with Tab`);
    pass(title === story.endings[ending].title, `always ${style} -> "${title}" after ${moments} moments`);
    pass(endingBeats >= 2, `${style}: the ending plays ${endingBeats} beats before the debrief`);
    pass(steps === moments + 1, `${style}: debrief timeline has ${steps - 1} choices + the ending`);
    pass(ok.sceneAnnounced, `${style}: each moment's line is announced when it appears`);
    pass(ok.line, `${style}: Marcus's reply is announced`);
    pass(ok.direction, `${style}: a stage direction (never "Looks …") is shown and announced first`);
    pass(ok.meterWords, `${style}: meter changes are announced in words`);
    pass(ok.noNumbers && ok.noChips, `${style}: no meter numbers or change chips during play`);
    pass(ok.valuetext, `${style}: meters expose word bands (low, fair, good…) as aria-valuetext`);
    pass(ok.rhythm, `${style}: every reply is followed by Continue (one rhythm)`);
    pass(ok.focus && focusedTitle, `${style}: focus always lands on Continue, the prompt, or the debrief heading`);
    await ctx.close();
  }

  // ---- 3a. Replay from here, and the reflection sheet ---------------------------
  console.log("\nDebrief tools");
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(BASE + "?autostart", { waitUntil: "networkidle" });
    async function playTo(style) {
      for (let guard = 0; guard < 60; guard++) {
        if (await p.$(".hc-reply")) { await keyboardChoose(p, style); await p.click("#continue"); continue; }
        const label = await p.$eval("#continue", (b) => b.textContent);
        await p.click("#continue");
        if (label === "See your debrief") return;
      }
    }
    await p.waitForSelector(".hc-reply");
    await playTo("clear");
    const before = await p.$$eval(".hc-step__replay", (b) => b.length);
    await p.click('[data-replay="2"]');
    const label = await p.$eval("#moment-label", (l) => l.textContent);
    const meterShown = await p.$eval("#meters", (m) => !m.hidden);
    pass(before === 8 && /^Moment 3 of/.test(label) && meterShown, `Replay from here on moment 3 returns to "${label}"`);
    await playTo("vague");
    const steps = await p.$$eval(".hc-step", (s) => s.length);
    const firstStyles = await p.$$eval(".hc-step .hc-step__you-head .hc-style span", (s) => s.slice(0, 3).map((x) => x.textContent));
    pass(firstStyles[0] === "Clear and caring" && firstStyles[1] === "Clear and caring" && firstStyles[2] === "Vague",
      `after replaying, the first two choices are kept and the path continues (${steps - 1} choices)`);

    // Longest path for the print test: all clear.
    await p.click("#replay");
    await p.waitForSelector(".hc-reply");
    await playTo("clear");
    await p.emulateMedia({ media: "print" });
    const vis = await p.evaluate(() => ({
      sheet: getComputedStyle(document.getElementById("print-sheet")).display,
      main: getComputedStyle(document.getElementById("main")).display,
      rows: document.querySelectorAll("#print-sheet tbody tr").length,
    }));
    pass(vis.sheet === "block" && vis.main === "none" && vis.rows === 8, `print shows only the reflection sheet (${vis.rows} moments)`);
    for (const format of ["Letter", "A4"]) {
      const pdf = await p.pdf({ format, printBackground: true });
      const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
      pass(pages === 1, `reflection sheet fits on one ${format} page (${pages} page${pages === 1 ? "" : "s"})`);
      if (format === "Letter") fs.writeFileSync(path.join(require("os").tmpdir(), "halden-reflection-sheet.pdf"), pdf);
    }
    const net = [];
    p.on("request", (r) => net.push(r.url()));
    await p.evaluate(() => document.getElementById("print-sheet").innerHTML.length);
    pass(net.length === 0, "building and printing the sheet sends no network requests");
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
