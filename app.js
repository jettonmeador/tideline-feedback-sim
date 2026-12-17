/* ==========================================================================
   The Halden conversation · app
   Reads story.json and runs the conversation. All words come from the story
   file; this script only decides how they're shown.
   ========================================================================== */
(function () {
  "use strict";

  var E = window.HaldenEngine;
  var $ = function (id) { return document.getElementById(id); };
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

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
    note: '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6.2v.1"/></svg>'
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
  function meterLabel(k) { return story.meters[k].label; }
  function exprLabel(key) {
    var x = story.character.expressions[key];
    return x ? x.label : key;
  }

  /* "Trust up 5" / "Clarity down 10" / "Trust no change" */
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

  /* ---------- Scene (crossfading expressions) ---------------------------- */
  var stage = { current: null, front: null, token: 0 };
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
  function sceneDuration() {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--duration-scene").trim();
    var ms = parseFloat(v) || 0;
    return /ms$/.test(v) ? ms : ms * 1000;
  }
  function preloadImages() {
    Object.keys(story.character.expressions).forEach(function (k) {
      var img = new Image();
      img.src = story.character.expressions[k].image;
    });
  }

  /* ---------- Meters ------------------------------------------------------ */
  function buildMeters() {
    var html = Object.keys(story.meters).map(function (k) {
      var m = story.meters[k];
      return '<div class="hc-meter hc-meter--' + esc(k) + '">' +
        '<div class="hc-meter__head"><span class="hc-meter__label" id="meter-' + esc(k) + '-label">' + esc(m.label) + "</span>" +
        '<span class="hc-meter__value" id="meter-' + esc(k) + '-value" aria-hidden="true"></span></div>' +
        '<div class="hc-meter__track" role="meter" id="meter-' + esc(k) + '" aria-labelledby="meter-' + esc(k) + '-label" ' +
        'aria-valuemin="' + E.METER_MIN + '" aria-valuemax="' + E.METER_MAX + '" aria-describedby="meter-' + esc(k) + '-desc">' +
        '<div class="hc-meter__fill" id="meter-' + esc(k) + '-fill"></div></div>' +
        '<span class="tl-visually-hidden" id="meter-' + esc(k) + '-desc">' + esc(m.description) + "</span>" +
        "</div>";
    }).join("");
    $("meters").innerHTML = html;
  }
  function renderMeters() {
    Object.keys(state.meters).forEach(function (k) {
      var v = state.meters[k];
      var track = $("meter-" + k);
      track.setAttribute("aria-valuenow", v);
      track.setAttribute("aria-valuetext", v + " out of " + E.METER_MAX);
      $("meter-" + k + "-fill").style.width = v + "%";
      $("meter-" + k + "-value").textContent = v;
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
    $("speaker-name").textContent = story.character.name;
    $("speaker-role").textContent = story.character.role;
  }

  /* ---------- Conversation ----------------------------------------------- */
  function startConversation() {
    state = {
      meters: E.startMeters(story),
      history: [{ label: "Start", meters: E.startMeters(story) }],
      log: [],
      moment: 0,
      sceneId: null,
      lastLine: "",
      lastExpression: "neutral",
      phase: "choose"
    };
    $("view-intro").hidden = true;
    $("view-debrief").hidden = true;
    $("layout").hidden = false;
    $("view-play").hidden = false;
    $("meters").hidden = false;
    $("restart").hidden = false;
    buildMeters();
    renderMeters();
    window.scrollTo(0, 0);
    showScene(story.start);
  }

  function setText(id, text) {
    var el = $(id);
    el.textContent = text || "";
    el.hidden = !text;
  }

  function showLine(text) {
    var line = $("line");
    line.classList.remove("is-new");
    void line.offsetWidth; // restart the fade
    line.hidden = false;
    line.textContent = "“" + text + "”";
    line.classList.add("is-new");
  }

  function showScene(id) {
    var sid = E.resolve(story, id, state.meters);
    var scene = story.scenes[sid];
    state.sceneId = sid;
    if (scene.type === "ending") return showEnding(scene);

    state.moment += 1;
    state.phase = "choose";
    $("moment-label").textContent = "Moment " + state.moment + " of " + MAX_MOMENTS + " · " + scene.beat;

    var spoken = [];
    if (scene.line) {
      // A fresh line from Marcus: clear the previous exchange.
      var expr = scene.expression || state.lastExpression;
      setExpression(expr);
      state.lastExpression = expr;
      setText("narration", scene.narration);
      $("you-said").hidden = true;
      $("deltas").hidden = true;
      $("speaker-name").parentNode.hidden = false;
      setText("direction", scene.direction || "Looks " + exprLabel(expr) + ".");
      $("direction").hidden = false;
      showLine(scene.line);
      state.lastLine = scene.line;
      if (scene.narration) spoken.push(scene.narration);
      spoken.push(story.character.name + ", " + exprLabel(expr) + ": " + scene.line);
    }
    // A moment without its own line continues straight from Marcus's last reaction.

    $("prompt").classList.remove("hc-prompt--ending");
    $("prompt").textContent = scene.prompt;
    renderReplies(scene);
    $("continue").hidden = true;
    return spoken;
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

    var res = E.applyEffects(state.meters, choice.effects);
    state.meters = res.meters;
    state.log.push({
      sceneId: state.sceneId,
      moment: state.moment,
      beat: scene.beat,
      marcusLine: scene.line || state.lastLine,
      choice: choice,
      alternative: choice.style === "clear" ? null : scene.choices.find(function (c) { return c.style === "clear"; }),
      deltas: res.deltas,
      meters: Object.assign({}, res.meters)
    });
    state.history.push({ label: String(state.moment), meters: Object.assign({}, res.meters) });
    renderMeters();

    // Show the exchange: what you said, then how Marcus reacts.
    var r = choice.reaction;
    var expr = r.expression || state.lastExpression;
    setExpression(expr);
    state.lastExpression = expr;
    $("narration").hidden = true;
    $("you-text").textContent = "“" + choice.text + "”";
    $("you-said").hidden = false;
    $("speaker-name").parentNode.hidden = false;
    setText("direction", r.direction || "Looks " + exprLabel(expr) + ".");
    showLine(r.line);
    state.lastLine = r.line;
    $("deltas").innerHTML = deltaChips(res.deltas);
    $("deltas").hidden = false;
    $("replies").innerHTML = "";

    var spoken = story.character.name + ", " + exprLabel(expr) + ": " + r.line + " " +
      Object.keys(res.deltas).map(function (k) {
        return deltaWords(k, res.deltas[k]) + ", now " + state.meters[k] + ".";
      }).join(" ");

    var nextId = E.resolve(story, choice.next, state.meters);
    var next = story.scenes[nextId];
    if (next.type === "moment" && !next.line) {
      // Marcus's reaction is the setup for the next moment: show its replies now.
      showScene(nextId);
      $("prompt").focus();
    } else {
      state.pending = nextId;
      $("prompt").textContent = "";
      var btn = $("continue");
      btn.textContent = next.type === "ending" ? "See how it ends" : "Continue";
      btn.hidden = false;
      btn.focus();
    }
    announce(spoken);
  }

  function continueOn() {
    if (state.phase === "ending") return showDebrief();
    var spoken = showScene(state.pending);
    if (state.phase === "ending") return; // showEnding handled focus
    $("prompt").focus();
    if (spoken && spoken.length) announce(spoken.join(" "));
  }

  function showEnding(scene) {
    state.phase = "ending";
    state.ending = scene;
    var info = story.endings[scene.ending];
    $("moment-label").textContent = "The ending";
    setExpression(scene.expression);
    setText("narration", scene.narration);
    $("you-said").hidden = true;
    $("deltas").hidden = true;
    $("replies").innerHTML = "";
    var hasLine = !!scene.line;
    $("speaker-name").parentNode.hidden = !hasLine;
    $("direction").hidden = true;
    $("line").hidden = !hasLine;
    if (hasLine) showLine(scene.line);
    $("prompt").innerHTML = '<span class="hc-prompt__eyebrow">Ending</span>' + esc(info.title);
    $("prompt").classList.add("hc-prompt--ending");
    var btn = $("continue");
    btn.textContent = "See your debrief";
    btn.hidden = false;
    btn.focus();
    var spoken = [scene.narration];
    if (hasLine) spoken.push(story.character.name + ": " + scene.line);
    spoken.push("Ending: " + info.title + ".");
    announce(spoken.filter(Boolean).join(" "));
  }

  /* ---------- Debrief ----------------------------------------------------- */
  function styleTag(style) {
    return '<span class="hc-style hc-style--' + esc(style) + '">' + ICON[style] + "<span>" + esc(story.styles[style].label) + "</span></span>";
  }

  function showDebrief() {
    var info = story.endings[state.ending.ending];
    $("layout").hidden = true;
    $("meters").hidden = true;
    $("view-debrief").hidden = false;
    $("line").hidden = false;

    $("debrief-title").textContent = info.title;
    $("debrief-summary").textContent = info.summary;

    // Final meters
    $("final-meters").innerHTML = Object.keys(state.meters).map(function (k) {
      var v = state.meters[k];
      return '<div class="hc-final__row hc-meter--' + esc(k) + '"><dt>' + esc(meterLabel(k)) +
        " <span>" + v + " out of " + E.METER_MAX + "</span></dt>" +
        '<dd><div class="hc-meter__track" aria-hidden="true"><div class="hc-meter__fill" style="width:' + v + '%"></div></div>' +
        '<span class="tl-small">' + esc(story.meters[k].description) + "</span></dd></div>";
    }).join("");

    // Style mix
    var counts = { clear: 0, blunt: 0, vague: 0 };
    state.log.forEach(function (e) { counts[e.choice.style] += 1; });
    $("style-mix").innerHTML = ["clear", "blunt", "vague"].map(function (s) {
      var n = counts[s];
      return "<li>" + styleTag(s) + '<span class="hc-mix__count">' + n + (n === 1 ? " reply" : " replies") + "</span>" +
        '<span class="tl-small">' + esc(story.styles[s].summary) + "</span></li>";
    }).join("");

    renderChart();

    // Timeline
    var items = state.log.map(function (e) {
      var c = e.choice;
      var isClear = c.style === "clear";
      var html = '<li class="hc-step hc-step--' + esc(c.style) + '">' +
        '<p class="hc-step__meta">Moment ' + e.moment + "</p>" +
        '<h3 class="hc-step__title">' + esc(e.beat) + "</h3>" +
        '<p class="hc-step__marcus"><strong>' + esc(story.character.name) + " said:</strong> “" + esc(e.marcusLine) + "”</p>" +
        '<div class="hc-step__you"><p class="hc-step__you-head">You chose ' + styleTag(c.style) + "</p>" +
        '<p class="hc-step__you-text">“' + esc(c.text) + "”</p></div>" +
        '<p class="hc-step__reaction">' + esc(story.character.name) + " replied: “" + esc(c.reaction.line) + "”</p>" +
        '<ul class="hc-deltas">' + deltaChips(e.deltas) + "</ul>" +
        '<div class="tl-callout ' + (isClear ? "tl-callout--note" : "tl-callout--tip") + '">' + ICON.note +
        '<p class="tl-callout__title">' + (isClear ? "Why it worked" : "Coaching") + "</p>" +
        '<p class="tl-callout__body">' + esc(c.coaching) + "</p></div>";
      if (e.alternative) {
        html += '<p class="hc-step__alt"><strong>A clear and caring reply here:</strong> “' + esc(e.alternative.text) + "”</p>";
      }
      return html + "</li>";
    });
    items.push('<li class="hc-step hc-step--end"><p class="hc-step__meta">The ending</p>' +
      '<h3 class="hc-step__title">' + esc(info.title) + "</h3>" +
      '<p class="hc-step__marcus">' + esc(state.ending.narration || "") +
      (state.ending.line ? " <strong>" + esc(story.character.name) + ":</strong> “" + esc(state.ending.line) + "”" : "") + "</p></li>");
    $("timeline").innerHTML = items.join("");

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

    var first = pts[0].meters, last = pts[pts.length - 1].meters;
    var steps = pts.length - 1;
    var summary = keys.map(function (k, i) {
      var name = i === 0 ? meterLabel(k) : meterLabel(k).toLowerCase();
      return name + (i === 0 ? " went" : "") + " from " + first[k] + " to " + last[k];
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
    $("replies").addEventListener("click", function (ev) {
      var b = ev.target.closest(".hc-reply");
      if (b) choose(Number(b.getAttribute("data-index")));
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
