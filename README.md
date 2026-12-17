# tideline-feedback-sim

**The Halden conversation**: an illustrated branching practice conversation
for first-time team leads (Tideline Learning Studio). You have to tell Marcus,
a proud and stretched senior designer, that his client work is slipping.

- 8 decision moments, 3 replies each (vague, blunt, clear and caring), shuffled
- Trust and Clarity meters that react to every reply (numbers only in the debrief)
- 3 endings, each with a short closing beat: a plan you make together, a polite stall, a breakdown
- A debrief with a meter chart, a coaching note on every choice, and Replay from here
- A printable one-page reflection sheet built from the learner's path (nothing saved or sent)
- A facilitator guide (`facilitator.html`) with a session plan and discussion questions
- Keyboard only, screen-reader announcements, reduced motion, phone layouts
- Optional room sound, off by default

## Run it

```bash
npm start
```

Then open http://localhost:8080. The page loads `story.json`, so it needs a
server (any static host, such as GitHub Pages, works too).

## Edit the script

All dialogue lives in `story.json`. See [docs/story-format.md](docs/story-format.md),
then run `npm run validate`.

## Check it

```bash
npm install
npm run check
```

Validates the story, checks token contrast, runs axe-core on every state at
1280px, 390px and 320px, and plays all three endings with the keyboard only.
Needs Playwright with Chromium.

Brand rules: see `CLAUDE.md` (copied from the Tideline brand kit).
