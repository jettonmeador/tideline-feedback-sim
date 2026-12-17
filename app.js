/* ==========================================================================
   The Halden conversation · app
   Reads story.json and runs the conversation. All words come from the story
   file; this script only decides how they're shown.

   Rhythm, the same at every moment:
     Marcus speaks  ->  you pick a reply  ->  Marcus reacts  ->  Continue
   During play the meters move but show no numbers; exact numbers wait for
   the debrief.
   ========================================================================== */
(function () {
  "use strict";

  var E = window.HaldenEngine;
  var $ = function (id) { return document.getElementById(id); };

  var story = null;
  var state = null;
  var MAX_MOMENTS = 8;

  /* ---------- Icons (outline, currentColor) ------------------------------ */
  var ICON = {
    up: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M4 7l4-4 4 4"/></svg>',
    down: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v10M4 9l4 4 4-4"/></svg>',
    same: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 8h10"/></svg>',
    vague: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 6c2-2 4-2 6 0s4 2 6 0M2 11c2-2 4-2 6 0s4 2 6 0"/></svg>',
    blunt: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8h11M9 4l4 4-4 4"/></svg>',
    clear: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M5.5 8.2l1.8 1.8 3.4-3.6"/></svg>',
    note: '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6.2v.1"/></svg>',
    replay: '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v4h4"/><path d="M3.5 7A5 5 0 1 1 4 11"/></svg>'
  };

  /* ---------- Small helpers ---------------------------------------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function meterLabel(k) { return story.meters[k].label; }
  function quote(t) { return "“" + t + "”"; }

  /* Exact numbers, used only in the debrief: "Trust up 5" */
  function deltaWords(k, d) {
    if (d > 0) return meterLabel(k) + " up " + d;
    if (d < 0) return meterLabel(k) + " down " + Math.abs(d);
    return meterLabel(k) + " no change";
  }
  function deltaChips(deltas) {
    return Object.keys(deltas).map(function (k) {
      var d = deltas[k];
      var kind = d > 0 ? "up" : d < 0 ? "down" : "same";
      return '<li class="hc-delta hc-delta--' + kind + '">' + ICON[kind] + "<span>" + esc(deltaWords(k, d)) + "</span></li>";
    }).join("");
  }

  /* Words, no numbers, used during play: "Trust fell a little." */
  function changeWords(k, d) {
    if (d === 0) return meterLabel(k) + " held steady.";
    var size = Math.abs(d) >= 15 ? " sharply" : Math.abs(d) <= 5 ? " a little" : "";
    return meterLabel(k) + (d > 0 ? " rose" : " fell") + size + ".";
  }
  function band(v) {
    if (v < 20) return "very low";
    if (v < 40) return "low";
    if (v < 60) return "fair";
    if (v < 80) return "good";
    return "high";
  }

  /* ---------- Announcements ---------------------------------------------- */
  var announceTimer = null;
  function announce(text) {
    var el = $("announcer");
    clearTimeout(announceTimer);
    el.textContent = "";
    // A short pause after moving focus lets screen readers finish the focus
    // announcement before reading this one.
    announceTimer = setTimeout(function () { el.textContent = text; }, 250);
  }
  /* "He folds his arms. Marcus says: “…”" */
  function spoken(direction, line) {
    var out = [];
    if (direction) out.push(direction);
    if (line) out.push(story.character.name + " says: " + quote(line));
    return out.join(" ");
  }

  /* ---------- Scene (crossfading expressions) ---------------------------- */
  var stage = { current: null, front: null, token: 0 };
  function sceneDuration() {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--duration-scene").trim();
    var ms = parseFloat(v) || 0;
    return /ms$/.test(v) ? ms : ms * 1000;
  }
  function setExpression(key) {
    if (!key || key === stage.current) return;
    stage.current = key;
    var a = $("layer-a"), b = $("layer-b");
    var token = ++stage.token;
    if (key === "room") {
      a.classList.remove("is-active", "is-front"); b.classList.remove("is-active", "is-front");
      stage.front = null;
      return;
    }
    var src = story.character.expressions[key].image;
    var incoming = stage.front === a ? b : a;
    var outgoing = stage.front;
    incoming.src = src;
    var show = function () {
      if (token !== stage.token) return;
      // Fade the new face in on top while the old one stays fully opaque
      // underneath, so the empty room never shows through mid-fade.
      if (outgoing) outgoing.classList.remove("is-front");
      incoming.classList.add("is-front", "is-active");
      stage.front = incoming;
      if (outgoing) {
        setTimeout(function () {
          if (stage.front !== outgoing) outgoing.classList.remove("is-active");
        }, sceneDuration());
      }
    };
    if (incoming.decode) incoming.decode().then(show, show); else show();
  }
  function preloadImages() {
    Object.keys(story.character.expressions).forEach(function (k) {
      var img = new Image();
      img.src = story.character.expressions[k].image;
    });
  }

  /* ---------- Meters (bars and words during play) ------------------------ */
  function buildMeters() {
    $("meters").innerHTML = Object.keys(story.meters).map(function (k) {
      var m = story.meters[k];
      return '<div class="hc-meter hc-meter--' + esc(k) + '">' +
        '<div class="hc-meter__head"><span class="hc-meter__label" id="meter-' + esc(k) + '-label">' + esc(m.label) + "</span>" +
        '<span class="hc-meter__trend" id="meter-' + esc(k) + '-trend" aria-hidden="true"></span></div>' +
        '<div class="hc-meter__track" role="meter" id="meter-' + esc(k) + '" aria-labelledby="meter-' + esc(k) + '-label" ' +
        'aria-valuemin="' + E.METER_MIN + '" aria-valuemax="' + E.METER_MAX + '" aria-describedby="meter-' + esc(k) + '-desc">' +
        '<div class="hc-meter__fill" id="meter-' + esc(k) + '-fill"></div></div>' +
        '<span class="tl-visually-hidden" id="meter-' + esc(k) + '-desc">' + esc(m.description) + "</span>" +
        "</div>";
    }).join("");
  }
  function renderMeters(deltas) {
    Object.keys(state.meters).forEach(function (k) {
      var v = state.meters[k];
      var track = $("meter-" + k);
      track.setAttribute("aria-valuenow", v);
      track.setAttribute("aria-valuetext", band(v));
      $("meter-" + k + "-fill").style.width = v + "%";
      var d = deltas ? deltas[k] : 0;
      var trend = $("meter-" + k + "-trend");
      trend.innerHTML = d > 0 ? ICON.up : d < 0 ? ICON.down : "";
      trend.className = "hc-meter__trend" + (d > 0 ? " is-up" : d < 0 ? " is-down" : "");
    });
  }

  /* ---------- Intro ------------------------------------------------------- */
  function renderIntro() {
    var m = story.meta;
    document.title = m.title + " · Tideline Learning Studio";
    $("intro-overline").textContent = m.overline;
    var t = esc(m.title);
    if (m.titleEmphasis) t = t.replace(esc(m.titleEmphasis), "<em>" + esc(m.titleEmphasis) + "</em>");
    $("intro-title").innerHTML = t;
    $("intro-lede").textContent = m.lede;
    $("brief-title").textContent = m.briefingTitle;
    $("brief-list").innerHTML = m.briefing.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("");
    $("how-title").textContent = m.howTitle;
    $("how-list").innerHTML = m.how.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("");
    $("meter-key").innerHTML = Object.keys(story.meters).map(function (k) {
      return '<dt class="hc-key--' + esc(k) + '">' + esc(story.meters[k].label) + "</dt><dd>" + esc(story.meters[k].description) + "</dd>";
    }).join("");
    $("start").textContent = m.startLabel;
    $("keyboard-hint").textContent = m.keyboardHint;
    $("facilitator-link").textContent = m.facilitatorLink;
    $("speaker-name").textContent = story.character.name;
    $("speaker-role").textContent = story.character.role;
  }

  /* ---------- Conversation ----------------------------------------------- */
  function showPlayView() {
    $("view-intro").hidden = true;
    $("view-debrief").hidden = true;
    $("layout").hidden = false;
    $("view-play").hidden = false;
    $("meters").hidden = false;
    $("restart").hidden = false;
  }

  function startConversation() {
    var start = E.startMeters(story);
    state = {
      meters: start,
      history: [{ label: "Start", meters: clone(start) }],
      log: [],
      moment: 0,
      sceneId: null,
      lastExpression: "neutral",
      phase: "choose"
    };
    showPlayView();
    buildMeters();
    renderMeters();
    window.scrollTo(0, 0);
    enterScene(story.start);
  }

  function setText(id, text) {
    var el = $(id);
    el.textContent = text || "";
    el.hidden = !text;
  }

  function showLine(text) {
    var line = $("line");
    line.hidden = !text;
    if (!text) return;
    line.classList.remove("is-new");
    void line.offsetWidth; // restart the fade
    line.textContent = quote(text);
    line.classList.add("is-new");
  }

  function showSpeaker(direction, line) {
    var present = !!line || !!direction;
    $("speaker-name").parentNode.hidden = !line;
    setText("direction", direction);
    showLine(line);
    $("narration").classList.toggle("hc-narration--alone", !present);
    return present;
  }

  /* Shows a scene (resolving routes first), moves focus, and announces it. */
  function enterScene(id) {
    var sid = E.resolve(story, id, state.meters);
    var scene = story.scenes[sid];
    state.sceneId = sid;
    if (scene.type === "ending") { state.ending = scene; state.beat = 0; return showBeat(); }

    state.moment += 1;
    state.phase = "choose";
    $("moment-label").textContent = "Moment " + state.moment + " of " + MAX_MOMENTS + " · " + scene.beat;
    setExpression(scene.expression);
    state.lastExpression = scene.expression;
    setText("narration", scene.narration);
    $("you-said").hidden = true;
    showSpeaker(scene.direction, scene.line);
    $("prompt").classList.remove("hc-prompt--ending");
    $("prompt").textContent = scene.prompt;
    renderReplies(scene);
    $("continue").hidden = true;
    renderMeters(); // clear the last moment's trend arrows
    $("prompt").focus();
    announce([scene.narration, spoken(scene.direction, scene.line)].filter(Boolean).join(" "));
  }

  function renderReplies(scene) {
    var order = shuffle(scene.choices);
    state.order = order;
    $("replies").innerHTML = order.map(function (c, i) {
      return '<button type="button" class="hc-reply" data-index="' + i + '">' +
        '<span class="hc-reply__key" aria-hidden="true">' + (i + 1) + "</span>" +
        '<span class="hc-reply__text">' + esc(c.text) + "</span></button>";
    }).join("");
  }

  function choose(index) {
    if (state.phase !== "choose") return;
    var scene = story.scenes[state.sceneId];
    var choice = state.order[index];
    if (!choice) return;
    state.phase = "respond";

    // Everything needed to replay this moment later.
    var snapshot = {
      meters: clone(state.meters),
      historyLength: state.history.length,
      moment: state.moment,
      sceneId: state.sceneId
    };
    var res = E.applyEffects(state.meters, choice.effects);
    state.meters = res.meters;
    state.log.push({
      snapshot: snapshot,
      moment: state.moment,
      beat: scene.beat,
      marcusLine: scene.line,
      choice: choice,
      alternative: choice.style === "clear" ? null : scene.choices.find(function (c) { return c.style === "clear"; }),
      deltas: res.deltas,
      meters: clone(res.meters)
    });
    state.history.push({ label: String(state.moment), meters: clone(res.meters) });
    renderMeters(res.deltas);

    // Show the exchange: what you said, then how Marcus reacts.
    var r = choice.reaction;
    var expr = r.expression || state.lastExpression;
    setExpression(expr);
    state.lastExpression = expr;
    $("narration").hidden = true;
    $("you-text").textContent = quote(choice.text);
    $("you-said").hidden = false;
    showSpeaker(r.direction, r.line);
    $("replies").innerHTML = "";
    $("prompt").textContent = "";

    state.pending = E.resolve(story, choice.next, state.meters);
    var btn = $("continue");
    btn.textContent = story.scenes[state.pending].type === "ending" ? "See how it ends" : "Continue";
    btn.hidden = false;
    btn.focus();

    announce(spoken(r.direction, r.line) + " " +
      Object.keys(res.deltas).map(function (k) { return changeWords(k, res.deltas[k]); }).join(" "));
  }

  function continueOn() {
    if (state.phase === "ending") {
      if (state.beat < state.ending.beats.length - 1) { state.beat += 1; return showBeat(); }
      return showDebrief();
    }
    enterScene(state.pending);
  }

  /* Endings play as a short series of beats: what happens now, then later. */
  function showBeat() {
    state.phase = "ending";
    var scene = state.ending;
    var info = story.endings[scene.ending];
    var b = scene.beats[state.beat];
    var last = state.beat === scene.beats.length - 1;
    $("moment-label").textContent = "The ending";
    setExpression(b.expression);
    setText("narration", b.narration);
    $("you-said").hidden = true;
    $("replies").innerHTML = "";
    showSpeaker(b.direction, b.line);
    var prompt = $("prompt");
    if (last) {
      prompt.innerHTML = '<span class="hc-prompt__eyebrow">Ending</span>' + esc(info.title);
      prompt.classList.add("hc-prompt--ending");
    } else {
      prompt.textContent = "";
      prompt.classList.remove("hc-prompt--ending");
    }
    var btn = $("continue");
    btn.textContent = last ? "See your debrief" : "Continue";
    btn.hidden = false;
    btn.focus();
    var words = [b.narration, spoken(b.direction, b.line)];
    if (last) words.push("Ending: " + info.title + ".");
    announce(words.filter(Boolean).join(" "));
  }

  /* Rewinds to just before a past choice and plays on from there. */
  function replayFrom(i) {
    var entry = state.log[i];
    var snap = entry.snapshot;
    state.log = state.log.slice(0, i);
    state.history = state.history.slice(0, snap.historyLength);
    state.meters = clone(snap.meters);
    state.moment = snap.moment - 1;
    state.ending = null;
    showPlayView();
    renderMeters();
    window.scrollTo(0, 0);
    enterScene(snap.sceneId);
  }

  /* ---------- Debrief ----------------------------------------------------- */
  function styleTag(style) {
    return '<span class="hc-style hc-style--' + esc(style) + '">' + ICON[style] + "<span>" + esc(story.styles[style].label) + "</span></span>";
  }
  function styleCounts() {
    var counts = { clear: 0, blunt: 0, vague: 0 };
    state.log.forEach(function (e) { counts[e.choice.style] += 1; });
    return counts;
  }
  function endingStory() {
    return state.ending.beats.map(function (b) {
      return (b.narration ? b.narration + " " : "") + (b.line ? story.character.name + ": " + quote(b.line) : "");
    }).join(" ").trim();
  }

  function showDebrief() {
    var info = story.endings[state.ending.ending];
    $("layout").hidden = true;
    $("meters").hidden = true;
    $("view-debrief").hidden = false;

    $("debrief-title").textContent = info.title;
    $("debrief-summary").textContent = info.summary;

    $("final-meters").innerHTML = Object.keys(state.meters).map(function (k) {
      var v = state.meters[k];
      return '<div class="hc-final__row hc-meter--' + esc(k) + '"><dt>' + esc(meterLabel(k)) +
        " <span>" + v + " out of " + E.METER_MAX + "</span></dt>" +
        '<dd><div class="hc-meter__track" aria-hidden="true"><div class="hc-meter__fill" style="width:' + v + '%"></div></div>' +
        '<span class="tl-small">' + esc(story.meters[k].description) + "</span></dd></div>";
    }).join("");

    var counts = styleCounts();
    $("style-mix").innerHTML = ["clear", "blunt", "vague"].map(function (s) {
      var n = counts[s];
      return "<li>" + styleTag(s) + '<span class="hc-mix__count">' + n + (n === 1 ? " reply" : " replies") + "</span>" +
        '<span class="tl-small">' + esc(story.styles[s].summary) + "</span></li>";
    }).join("");

    renderChart();

    var items = state.log.map(function (e, i) {
      var c = e.choice;
      var isClear = c.style === "clear";
      var html = '<li class="hc-step hc-step--' + esc(c.style) + '">' +
        '<p class="hc-step__meta">Moment ' + e.moment + "</p>" +
        '<h3 class="hc-step__title">' + esc(e.beat) + "</h3>" +
        '<p class="hc-step__marcus"><strong>' + esc(story.character.name) + " said:</strong> " + esc(quote(e.marcusLine)) + "</p>" +
        '<div class="hc-step__you"><p class="hc-step__you-head">You chose ' + styleTag(c.style) + "</p>" +
        '<p class="hc-step__you-text">' + esc(quote(c.text)) + "</p></div>" +
        '<p class="hc-step__reaction">' + esc(story.character.name) + " replied: " + esc(quote(c.reaction.line)) + "</p>" +
        '<ul class="hc-deltas">' + deltaChips(e.deltas) + "</ul>" +
        '<div class="tl-callout ' + (isClear ? "tl-callout--note" : "tl-callout--tip") + '">' + ICON.note +
        '<p class="tl-callout__title">' + (isClear ? "Why it worked" : "Coaching") + "</p>" +
        '<p class="tl-callout__body">' + esc(c.coaching) + "</p></div>";
      if (e.alternative) {
        html += '<p class="hc-step__alt"><strong>A clear and caring reply here:</strong> ' + esc(quote(e.alternative.text)) + "</p>";
      }
      html += '<button type="button" class="tl-btn tl-btn--sm tl-btn--secondary hc-step__replay" data-replay="' + i + '" ' +
        'aria-label="Replay from here: moment ' + e.moment + ", " + esc(e.beat) + '">' + ICON.replay + "Replay from here</button>";
      return html + "</li>";
    });
    items.push('<li class="hc-step hc-step--end"><p class="hc-step__meta">The ending</p>' +
      '<h3 class="hc-step__title">' + esc(info.title) + "</h3>" +
      '<p class="hc-step__marcus">' + esc(endingStory()) + "</p></li>");
    $("timeline").innerHTML = items.join("");

    buildPrintSheet(info, counts);

    window.scrollTo(0, 0);
    var h = $("debrief-title");
    h.setAttribute("tabindex", "-1");
    h.focus();
    announce("Your debrief. " + info.title + ". " + info.summary);
  }

  function renderChart() {
    var keys = Object.keys(story.meters);
    var pts = state.history;
    var W = 640, H = 260, L = 44, R = 92, T = 16, B = 40;
    var n = Math.max(pts.length - 1, 1);
    var x = function (i) { return L + (i / n) * (W - L - R); };
    var y = function (v) { return T + (1 - v / E.METER_MAX) * (H - T - B); };
    var roles = { 0: "primary", 1: "highlight" };

    var grid = [0, 50, 100].map(function (v) {
      return '<line class="' + (v === 0 ? "tl-chart__baseline" : "tl-chart__grid") + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text x="' + (L - 10) + '" y="' + (y(v) + 5) + '" text-anchor="end">' + v + "</text>";
    }).join("");
    var xLabels = pts.map(function (p, i) {
      return '<text x="' + x(i) + '" y="' + (H - 12) + '" text-anchor="middle">' + esc(p.label) + "</text>";
    }).join("");

    // Keep the two end labels from overlapping.
    var ends = keys.map(function (k) { return y(pts[pts.length - 1].meters[k]); });
    if (ends.length === 2 && Math.abs(ends[0] - ends[1]) < 18) {
      var mid = (ends[0] + ends[1]) / 2;
      var up = ends[0] <= ends[1] ? 0 : 1;
      ends[up] = mid - 9; ends[1 - up] = mid + 9;
    }

    var lines = keys.map(function (k, ki) {
      var role = roles[ki] || "other";
      var d = pts.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.meters[k]).toFixed(1); }).join(" ");
      var last = pts.length - 1;
      var dots = role === "primary"
        ? pts.map(function (p, i) { return '<circle class="tl-chart__dot tl-chart__dot--primary" cx="' + x(i) + '" cy="' + y(p.meters[k]) + '" r="3.5"/>'; }).join("")
        : '<circle class="tl-chart__marker" cx="' + x(last) + '" cy="' + y(pts[last].meters[k]) + '" r="6"/>';
      return '<path class="tl-chart__line tl-chart__line--' + role + '" pathLength="1" d="' + d + '"/>' + dots +
        '<text class="tl-chart__label tl-chart__label--' + role + '" x="' + (x(last) + 12) + '" y="' + (ends[ki] + 5) + '">' + esc(meterLabel(k)) + " " + pts[last].meters[k] + "</text>";
    }).join("");

    var first = pts[0].meters, lastM = pts[pts.length - 1].meters;
    var steps = pts.length - 1;
    var summary = keys.map(function (k, i) {
      var name = i === 0 ? meterLabel(k) : meterLabel(k).toLowerCase();
      return name + (i === 0 ? " went" : "") + " from " + first[k] + " to " + lastM[k];
    }).join(" and ") + " across " + steps + (steps === 1 ? " moment." : " moments.");

    var table = '<table class="tl-chart__table" id="chart-table" hidden><caption class="tl-visually-hidden">Meters after each moment</caption><thead><tr><th scope="col">Moment</th>' +
      keys.map(function (k) { return '<th scope="col">' + esc(meterLabel(k)) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      pts.map(function (p) { return '<tr><th scope="row">' + esc(p.label) + "</th>" + keys.map(function (k) { return "<td>" + p.meters[k] + "</td>"; }).join("") + "</tr>"; }).join("") +
      "</tbody></table>";

    $("chart").innerHTML =
      '<div class="tl-chart__head"><figcaption class="tl-chart__title" id="chart-title">How trust and clarity moved</figcaption></div>' +
      '<svg class="tl-chart__svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-labelledby="chart-title chart-summary">' + grid + xLabels + lines + "</svg>" +
      '<p class="tl-chart__summary" id="chart-summary">' + esc(summary) + "</p>" +
      '<button type="button" class="tl-btn tl-btn--sm tl-btn--secondary hc-chart__toggle" id="chart-toggle" aria-expanded="false" aria-controls="chart-table">Show table</button>' +
      table;
    $("chart-toggle").addEventListener("click", function () {
      var t = $("chart-table");
      t.hidden = !t.hidden;
      this.setAttribute("aria-expanded", String(!t.hidden));
      this.textContent = t.hidden ? "Show table" : "Hide table";
    });
  }

  /* ---------- Reflection sheet (print only; nothing saved or sent) ------- */
  function firstSentence(t) {
    var m = String(t).match(/^.*?[.!?](\s|$)/);
    return m ? m[0].trim() : t;
  }
  function buildPrintSheet(info, counts) {
    var date = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    var rows = state.log.map(function (e) {
      return "<tr><td>" + e.moment + "</td><td>" + esc(e.beat) + "</td><td>" + esc(story.styles[e.choice.style].label) + "</td>" +
        "<td>" + esc(firstSentence(e.choice.coaching)) + "</td></tr>";
    }).join("");
    var meters = Object.keys(state.meters).map(function (k) {
      return "<li><strong>" + esc(meterLabel(k)) + ":</strong> " + state.meters[k] + " out of " + E.METER_MAX + "</li>";
    }).join("");
    var mix = ["clear", "blunt", "vague"].map(function (s) {
      return "<li><strong>" + esc(story.styles[s].label) + ":</strong> " + counts[s] + "</li>";
    }).join("");
    var lines = '<span class="hc-print__line"></span><span class="hc-print__line"></span>';
    $("print-sheet").innerHTML =
      '<header class="hc-print__head"><img src="assets/logo/tideline-mark.svg" alt="" width="28" height="28">' +
      "<div><p class=\"hc-print__kicker\">Reflection sheet · " + esc(date) + "</p>" +
      "<h1 class=\"hc-print__title\">" + esc(story.meta.title) + "</h1></div></header>" +
      '<section class="hc-print__result"><div><p class="hc-print__label">How it ended</p><p class="hc-print__ending">' + esc(info.title) + "</p>" +
      "<p>" + esc(info.summary) + "</p></div>" +
      '<div><p class="hc-print__label">Where you ended up</p><ul>' + meters + '</ul><p class="hc-print__label">How you spoke</p><ul>' + mix + "</ul></div></section>" +
      '<table class="hc-print__table"><caption>Your path</caption><thead><tr><th scope="col">#</th><th scope="col">Moment</th><th scope="col">Your reply</th><th scope="col">Takeaway</th></tr></thead>' +
      "<tbody>" + rows + "</tbody></table>" +
      '<section class="hc-print__reflect"><h2>Reflect</h2>' +
      "<p>1. Which moment felt hardest, and what made it hard?</p>" + lines +
      "<p>2. Which reply style do you reach for under pressure? When does it help, and when does it cost you?</p>" + lines +
      "<p>3. Think of a real conversation you need to have. What's your clear and caring first sentence?</p>" + lines +
      "</section>" +
      '<p class="hc-print__foot">Made from your own path in The Halden conversation, Tideline Learning Studio. Nothing was saved or sent.</p>';
  }

  /* ---------- Room sound (generated, off by default) --------------------- */
  var sound = { ctx: null, gain: null, on: false };
  function startSound() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!sound.ctx) {
      var ctx = new AC();
      // Soft brown noise, low-passed: the hum of a quiet office.
      var len = ctx.sampleRate * 4;
      var buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var ch = 0; ch < 2; ch++) {
        var data = buf.getChannelData(ch), last = 0;
        for (var i = 0; i < len; i++) {
          var white = Math.random() * 2 - 1;
          last = (last + 0.02 * white) / 1.02;
          data[i] = last * 3.2;
        }
        // Fade the loop's ends so it repeats without a click.
        var f = Math.floor(ctx.sampleRate * 0.05);
        for (var j = 0; j < f; j++) { data[j] *= j / f; data[len - 1 - j] *= j / f; }
      }
      var src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      var lp = ctx.createBiquadFilter();
      lp.type = "lowpass"; lp.frequency.value = 420;
      var gain = ctx.createGain();
      gain.gain.value = 0;
      // A very slow swell so it feels like air, not static.
      var lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
      lfo.frequency.value = 0.07; lfoGain.gain.value = 0.015;
      lfo.connect(lfoGain).connect(gain.gain);
      src.connect(lp).connect(gain).connect(ctx.destination);
      src.start(); lfo.start();
      sound.ctx = ctx; sound.gain = gain;
    }
    sound.ctx.resume();
    var now = sound.ctx.currentTime;
    sound.gain.gain.cancelScheduledValues(now);
    sound.gain.gain.setValueAtTime(sound.gain.gain.value, now);
    sound.gain.gain.linearRampToValueAtTime(0.09, now + 1.2);
    return true;
  }
  function stopSound() {
    if (!sound.ctx) return;
    var now = sound.ctx.currentTime;
    sound.gain.gain.cancelScheduledValues(now);
    sound.gain.gain.setValueAtTime(sound.gain.gain.value, now);
    sound.gain.gain.linearRampToValueAtTime(0, now + 0.6);
    setTimeout(function () { if (!sound.on) sound.ctx.suspend(); }, 700);
  }
  function toggleSound() {
    var btn = $("sound-toggle");
    sound.on = !sound.on;
    if (sound.on && !startSound()) sound.on = false;
    if (!sound.on) stopSound();
    btn.setAttribute("aria-pressed", String(sound.on));
    $("sound-state").textContent = sound.on ? "on" : "off";
  }

  /* ---------- Wiring ------------------------------------------------------ */
  function wire() {
    $("start").addEventListener("click", startConversation);
    $("restart").addEventListener("click", startConversation);
    $("replay").addEventListener("click", startConversation);
    $("continue").addEventListener("click", continueOn);
    $("sound-toggle").addEventListener("click", toggleSound);
    $("print").addEventListener("click", function () { window.print(); });
    $("replies").addEventListener("click", function (ev) {
      var b = ev.target.closest(".hc-reply");
      if (b) choose(Number(b.getAttribute("data-index")));
    });
    $("timeline").addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-replay]");
      if (b) replayFrom(Number(b.getAttribute("data-replay")));
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.repeat) return;
      if (!state || state.phase !== "choose" || $("view-play").hidden) return;
      var tag = (ev.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      var n = Number(ev.key);
      if (n >= 1 && n <= 3 && state.order && state.order[n - 1]) {
        ev.preventDefault();
        choose(n - 1);
      }
    });
  }

  function fail(msg) {
    var el = $("load-error");
    el.textContent = msg;
    el.hidden = false;
    $("start").disabled = true;
  }

  wire();
  fetch("story.json", { cache: "no-cache" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (data) {
      story = data;
      renderIntro();
      preloadImages();
      if (new URLSearchParams(location.search).has("autostart")) startConversation();
    })
    .catch(function (e) {
      fail(location.protocol === "file:"
        ? "The story couldn't load because this page was opened as a file. Run “npm start” and open the address it shows."
        : "The story couldn't load (" + e.message + "). Check that story.json is next to index.html and is valid JSON.");
    });
})();
