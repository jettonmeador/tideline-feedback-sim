# The Halden conversation

An illustrated practice conversation for first-time team leads, from Tideline
Learning Studio. You have to tell Marcus, a proud and stretched senior
designer, that his client work is slipping. Pick a reply at each of eight
moments, watch how he takes it, and see a debrief of every choice at the end.

- **Play it:** https://jettonmeador.github.io/tideline-feedback-sim/
- **Facilitator guide:** https://jettonmeador.github.io/tideline-feedback-sim/facilitator.html

![Marcus reacts to the learner's reply in the Halden conversation](docs/screenshot.png)

About 12 minutes. Three endings, a debrief with Replay from here, and a
printable one-page reflection sheet. Works with a keyboard and screen reader,
and on phones. Nothing is saved or sent. This is a sample, so search engines
are asked not to index it.

## Run it locally

```bash
npm start
```

Then open http://localhost:8080. The page loads `story.json`, so it needs a
server; any static host works.

## Change it

- **Script:** every line, reply, meter change, and ending is in `story.json`.
  Read [docs/story-format.md](docs/story-format.md), then run `npm run validate`.
- **Look:** brand rules are in [CLAUDE.md](CLAUDE.md); design values come only
  from `tokens.css`.
- **Share image:** `node scripts/make-share-image.cjs` redraws `assets/share.png`.

## Check it

```bash
npm install
npm run check
```

What that covers, and what still needs a person: [TEST-PLAN.md](TEST-PLAN.md).
