#!/usr/bin/env node
/*
 * Renders assets/share.png, the 1200×630 Open Graph preview image.
 * Built from tokens.css so it stays on brand: stone background, hairline
 * frame, gold rule, Fraunces heading with one italic word, Marcus's neutral
 * portrait, and the Tideline mark. Run: node scripts/make-share-image.cjs
 */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const out = path.join(root, "assets", "share.png");

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="components.css">
<style>
  /* The canvas is a fixed 1200×630 image, so the root size is scaled up once
     (1rem = 20px) and every value below is a brand token at that scale. */
  html { font-size: 125%; }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { background: var(--color-bg); color: var(--color-text); font-family: var(--font-body); }
  .frame { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr 35%; }
  .copy { padding: var(--space-16) var(--space-12) var(--space-12) var(--space-16); display: flex; flex-direction: column; }
  .eyebrow { display: flex; align-items: center; gap: var(--space-4); font: var(--weight-semibold) var(--text-sm)/1 var(--font-body);
             letter-spacing: var(--tracking-caps); text-transform: uppercase; color: var(--color-action); }
  .eyebrow::before { content: ""; width: var(--space-10); height: var(--rule-accent-height); background: var(--color-accent-rule); }
  h1 { font: var(--weight-medium) var(--text-5xl)/var(--leading-tight) var(--font-heading); letter-spacing: var(--tracking-tight); color: var(--color-heading); margin: var(--space-6) 0; }
  h1 em { font-style: italic; }
  p { font-size: var(--text-xl); line-height: var(--leading-snug); color: var(--color-text-muted); margin: 0; text-wrap: balance; }
  .brand { margin-top: auto; display: flex; align-items: center; gap: var(--space-3); font: var(--weight-medium) var(--text-lg)/1 var(--font-body); color: var(--color-text); }
  .brand img { width: var(--space-8); height: var(--space-8); }
  .portrait { border-left: var(--border-hairline); background: url(assets/marcus-neutral.webp) center 22% / cover no-repeat; }
</style></head><body>
<div class="frame">
  <div class="copy">
    <div class="eyebrow">A practice conversation</div>
    <h1>The Halden <em>conversation</em></h1>
    <p>Practice telling a proud senior designer that his client work is slipping.</p>
    <div class="brand"><img src="assets/logo/tideline-mark.svg" alt="">Tideline Learning Studio</div>
  </div>
  <div class="portrait"></div>
</div></body></html>`;

(async () => {
  const tmp = path.join(root, ".share-tmp.html");
  fs.writeFileSync(tmp, html);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await page.goto("file://" + tmp, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: out });
    console.log("Wrote " + path.relative(root, out));
  } finally {
    await browser.close();
    fs.unlinkSync(tmp);
  }
})().catch((e) => { console.error(e); process.exit(1); });
