# Test plan: The Halden conversation

What was tested, how, and what still needs a person. Run every automated check
with one command:

```bash
npm install
npm i --no-save playwright && npx playwright install chromium   # if Playwright is not installed
npm run check
```

`npm run check` runs the story validator, then the browser checks. Both must
end with "story.json is valid." and "All checks passed." before a change ships.

## 1. Automated: the script (`npm run validate`)

`scripts/validate-story.cjs` reads `story.json` and plays every possible path
(2,181 of them) without a browser.

| Area | What it checks |
|---|---|
| Structure | Every scene, reply, route, and ending exists and is reachable; no dead ends; routes parse; meter changes stay in range. |
| Art | Every expression has its own image file (no duplicates); every stage direction uses words that match the face shown (for example "eyebrows" for surprised, "arms" for defensive); the empty room never gets a direction. |
| Copy rules | Every moment and reaction has a line and a direction; quotes inside lines use single marks; each ending has at least two closing beats. |
| Fair replies | Fails if the clear and caring reply is the longest by a wide margin (over 20% and 4+ words) or is the longest in more than 40% of moments. Prints a word count for every moment. |
| Balance | Prints how many paths reach each ending, how rare the top score is (must be under 5%), where always-vague, always-blunt, and always-clear runs end, and what one mistake on the best path does. Fails if one mistake leaves both final meters unchanged, or if a perfect run hits the 100 ceiling. |

Last run: plan 3.3%, stall 71.3%, breakdown 25.4%; top score 0.1% (2 paths);
always clear ends at trust 85, clarity 95; every single mistake lowers a final
meter, and a blunt close at moment 8 now drops a perfect run to a stall; 35% of
two-mistake runs still reach the plan.

## 2. Automated: the pages (`scripts/check-a11y.cjs`)

Runs in headless Chromium through Playwright, against a local server.

| Area | How |
|---|---|
| Color contrast | Computes the contrast ratio of every approved token pairing (text ≥ 4.5:1, UI parts and chart lines ≥ 3:1). |
| WCAG 2.2 A/AA | axe-core on the intro, first moment, Marcus's reaction, an ending beat, and the debrief (chart table open) at 1280px and 390px; the debrief again at 320px; the facilitator guide at 1280px, 390px, and 320px. |
| No sideways scrolling | Measures page width against the viewport at 390px and 320px. |
| Page metadata | Both pages have the studio footer, `noindex`, and Open Graph tags with an absolute 1200×630 share image. |
| Keyboard only | Plays all three styles to their endings using only Tab and Enter (and 1–3). Checks that focus always lands somewhere useful, every reply gets a Continue, and each ending plays its closing beats. |
| Screen-reader text | Checks the live-region announcements: each moment's line, Marcus's reply, the stage direction first, meter changes in words, and no numbers or change chips during play. Meters expose word bands through `aria-valuetext`. |
| Debrief tools | Replay from here returns to the right moment with earlier choices kept; print shows only the reflection sheet; the sheet fits one Letter page and one A4 page (Chromium PDF); building and printing it makes no network requests. |
| Behavior | Reply order is shuffled; number keys pick replies; reduced motion sets all transitions to 0s; the crossfade fades the new face over an opaque old one; room sound starts off and toggles. |

## 3. By eye (done for this release)

- Screenshots at 1440px and 390px of a moment, a reaction, each closing beat of
  the breakdown ending, the full debrief, the facilitator guide, the share image,
  and the printed reflection sheet (rendered from the PDF). Issues found and fixed:
  an empty divider under narration-only beats, and a squeezed session-plan
  table on phones.
- A fresh-eyes review by a reviewer who had not seen the work: it played all
  three endings, and read the whole script twice, once as an L&D reviewer
  (tone, realism) and once as a new manager about to have this conversation.
  It found timeline slips (a Thursday deck emailed about "yesterday", June
  and July before you were his manager), lines that didn't follow every path
  into them, closing lines that clashed with the ending that followed, a stall
  summary that was false for most stall paths, and a tell: the right reply was
  usually the only one with a question. All of these were fixed; see the
  milestone 3 commit message for the full list and what was left as is.

## 4. Still needs a person

None of these can be done honestly from a headless browser.

### Real screen readers
The live-region text is tested, but not how real screen readers speak it or how
fast. Play one full path with each:

- [ ] VoiceOver with Safari on macOS
- [ ] VoiceOver with Safari on iPhone (swipe navigation, rotor headings)
- [ ] NVDA with Firefox or Chrome on Windows
- [ ] TalkBack with Chrome on Android (optional)

For each, confirm:
- Marcus's line and stage direction are read once each, not twice.
- Meter changes are heard and make sense without seeing the bars.
- Pressing Continue moves to the next moment without rereading the page.
- The debrief chart's Show table button and the Replay from here buttons are
  clear out of context (each is labelled "Replay from here: moment N" plus the moment name).

### Browsers and printing
- [ ] Safari (macOS): print the reflection sheet. It must fit one page on Letter
  and A4, with lines for writing and no app chrome. Safari handles print
  margins and page breaks differently from Chromium, which is all that was tested.
- [ ] Firefox: the same print check, and one full play.
- [ ] Safari on iPhone: play one path; check the stage image height, the Continue
  button above the fold, and that the room sound starts only when turned on.
- [ ] Browser zoom at 200% on desktop: no sideways scrolling, nothing cut off.
- [ ] Windows High Contrast (forced colors): meters, reply buttons, and focus
  rings stay visible.

### The live site
- [ ] https://jettonmeador.github.io/tideline-feedback-sim/ loads the story,
  images, and fonts (no 404s in the browser console).
- [ ] facilitator.html links to and from the app work on the live path.
- [ ] Paste the link into Slack, Teams, or LinkedIn's Post Inspector: the share
  card shows the image, title, and description.
- [ ] View the page source and confirm `<meta name="robots" content="noindex, nofollow">`.
  Note: a `robots.txt` is not used, because GitHub Pages project sites cannot
  serve one at the domain root, and blocking crawlers would also stop them
  seeing `noindex`.

### People
- [ ] One or two real first-time managers play it cold and say where they got
  stuck or felt tricked.
- [ ] A facilitator runs the 60-minute plan once and adjusts the timings.
- [ ] Listen to the room sound on laptop speakers and headphones. It is
  generated in the browser, so judge whether it helps or should be removed.
