# Editing the script (`story.json`)

Everything the learner reads lives in `story.json`. You can change any line,
reply, coaching note, meter change, branch or ending without touching code.
After every edit, run:

```bash
npm run validate
```

It checks every link, plays all of the paths through the story (about 4,600
today), and tells you how often each ending is reached. Then `npm start` and
play it.

## The parts of the file

| Key | What it holds |
|---|---|
| `meta` | Intro screen text: title, lede, the briefing, how it works, button label. |
| `meters` | The two meters. `start` is the starting value (0 to 100). |
| `styles` | Names and one-line summaries of the three reply styles, shown in the debrief. |
| `character` | Marcus's name and role, and the image for each expression. `room` is the empty room. |
| `start` | The first scene. |
| `scenes` | Every scene, by id. Three kinds: `moment`, `route`, `ending`. |
| `endings` | Title and debrief summary for `plan`, `stall` and `breakdown`. |

## A moment (one decision)

```json
"s3-defend": {
  "type": "moment",
  "beat": "First pushback",          // its name in the debrief timeline
  "expression": "defensive",          // Marcus's face for this line
  "narration": "Optional scene-setting text.",
  "direction": "Optional stage direction, e.g. He crosses his arms.",
  "line": "What Marcus says.",
  "prompt": "The short question above the replies.",
  "choices": [ three replies ]
}
```

Leave out `line` and the moment continues straight from Marcus's last
reaction: his reaction stays on screen and the replies appear under it.

Each reply:

```json
{
  "style": "clear",                    // vague, blunt or clear: one of each per moment
  "text": "What the learner says.",
  "effects": { "trust": 10, "clarity": 5 },
  "reaction": { "expression": "thoughtful", "direction": "optional", "line": "Marcus's answer." },
  "next": "r3",                        // a scene id: a moment, a route or an ending
  "coaching": "The debrief note for this choice."
}
```

Replies are shuffled on screen, so their order in the file doesn't matter.
Meters stay between 0 and 100.

## A route (a branch decided by the meters)

```json
"r3": {
  "type": "route",
  "rules": [
    { "if": "trust < 25", "next": "end-breakdown-early" },
    { "if": "clarity >= 60 and trust >= 55", "next": "end-plan" }
  ],
  "else": "s4-guarded"
}
```

Rules are checked from the top; the first one that's true wins. Conditions
use a meter name, one of `< <= > >= == !=`, and a number, joined with `and`.

## An ending

```json
"end-stall": {
  "type": "ending",
  "ending": "stall",                    // plan, stall or breakdown
  "expression": "neutral",              // use "room" if Marcus has left
  "narration": "What happens.",
  "line": "Optional last words from Marcus."
}
```

## Images

Expression images live in `assets/` (1200×1600 WebP, about 100 KB each).
To replace one, drop a new file in with the same name. Keep the same framing
as the others so the crossfade lines up.
