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
  "direction": "He folds his arms.",  // required: describes the picture
  "line": "What Marcus says.",        // required
  "prompt": "The short question above the replies.",
  "choices": [ three replies ]
}
```

Every moment plays the same way: Marcus speaks, the learner picks a reply,
Marcus reacts, and the learner presses Continue.

### Stage directions must match the picture

A direction sits under the image on screen and is read aloud to screen
reader users before Marcus's line. It must describe what the picture shows.
Each expression in `character.expressions` has a `pose` and a list of
`cues`, and every direction for that expression must use one of its cues:

| Expression | The picture | Cue words |
|---|---|---|
| neutral | Hands resting on the table | hands, table, waits, steady |
| surprised | Eyebrows raised, eyes wide | eyebrows, eyes, stares, blinks |
| relieved | A small smile | smile |
| thoughtful | Hand on his chin | chin |
| frustrated | One palm up | palm |
| defensive | Arms crossed, looking away | arms, folds |

So “He sets his coffee down” can't go with the thoughtful picture (his hand
is on his chin), but “He rests his chin on his hand” can.

### Writing replies so the best one isn't obvious

- Keep the three replies about the same length. The validator fails if the
  clear and caring reply is the longest by more than 20% (and 4+ words) in
  any moment, or is the longest in more than 40% of moments. It prints a
  word-count table so you can see where you stand.
- Give vague and blunt replies some warmth or polish too (“I hear you,
  but…”, “I'm on your side, but…”). Real people sound reasonable when
  they get it wrong.
- Quotes inside a line or reply use single marks (‘like this’), because
  the line is shown inside double quotes.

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

An ending plays as two or three short beats, each followed by Continue:
what happens in the room, then a closing beat that shows what happens
later. The last beat reveals the ending's title, then the debrief.

```json
"end-stall": {
  "type": "ending",
  "ending": "stall",                    // plan, stall or breakdown
  "beats": [
    { "expression": "neutral", "narration": "You both agree it was a good chat.",
      "direction": "He sits a moment, hands on the table.", "line": "Thanks. I'll keep an eye on it." },
    { "expression": "room", "narration": "Two weeks later, the next deck goes out a day late." }
  ]
}
```

Use `"room"` once Marcus has left; a beat in the empty room has narration
only.

## Balance

`npm run validate` plays every path and prints:

- how often each ending is reached, and how rare a top score is (the plan,
  with both meters at 85 or more; it must stay under 5% of paths)
- what happens if you always pick one style
- one-mistake runs: all clear and caring except one reply. Every one of
  these must end with a lower meter than the all-clear run, so a single
  mistake always shows in the debrief.
- how many two-mistake runs still reach the plan

It also fails if the all-clear run hits 100 on a meter, because a ceiling
would hide a mistake. Clear and caring replies may cost a little Trust in
the moment (honest news stings); when they do, say so in the coaching note.

## Images

Expression images live in `assets/` (1200×1600 WebP, about 100 KB each).
To replace one, drop a new file in with the same name. Keep the same framing
as the others so the crossfade lines up.
