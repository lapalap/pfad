(() => {
  // Interactive figures for the PFAD page. Data files in ./data are exported from the PFAD fits shown on the page.
  //   <pfad-method data-src="./data/synthetic">          how a fit grows experts, on a synthetic neuron
  //   <pfad-plane data-src="./data/inceptionv1_417">     two expert directions of a real neuron, with example images
  //   <pfad-umap3d data-src="./data/inceptionv1_55">     UMAP floor, activation as height, one fit per number of experts
  // Optional: data-names="a;b" (pfad-plane) overrides expert names; data-k (pfad-umap3d) sets the initial number of experts.
  const TAU = 2 * Math.PI;
  const INK = "#49423d", MUTED = "#66615f", LINE = "#d5d0cc", GREY = "#a39b95";
  const COPPER = "#b36332", TEAL = "#357981", GREEN = "#5f7f3a", PLUM = "#7b5a92";
  const CONCEPT_COLOR = {dog: TEAL, car: COPPER, bridge: PLUM, all: "#8c837d"};
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const fmt = v => `${v.toFixed(1)}σ`;
  const ease = t => t * t * (3 - 2 * t);
  const allocAlpha = c => .06 + .84 * c ** 3;     // routing confidence (0 = tie, 1 = certain) -> opacity

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function hexRgb(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
  function mixHex(a, b, t) {
    const p = hexRgb(a), q = hexRgb(b);
    return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(",")})`;
  }
  function quantile(arr, p) {
    const s = Float32Array.from(arr).sort();
    return s[Math.floor(p * (s.length - 1))];
  }

  async function loadJSON(src) {
    const r = await fetch(`${src}.json`);
    if (!r.ok) throw new Error(`could not load ${src}.json`);
    return r.json();
  }
  // Square thumbnails come from one sprite per figure: tile t sits at column t % cols, row floor(t / cols).
  function sprite(src, data) {
    const img = new Image();
    img.src = `${src}.webp`;
    const ready = img.decode ? img.decode().catch(() => {}) : new Promise(r => { img.onload = r; });
    return {img, ready, cols: data.sprite_cols, size: data.tile};
  }
  function tileDiv(sp, t, rows) {
    const d = el("div", "nf-tile");
    d.style.backgroundImage = `url(${sp.img.src})`;
    d.style.backgroundSize = `${sp.cols * 100}% ${rows * 100}%`;
    d.style.backgroundPosition = `${(t % sp.cols) / (sp.cols - 1) * 100}% ${Math.floor(t / sp.cols) / Math.max(rows - 1, 1) * 100}%`;
    return d;
  }
  function drawTile(c, sp, t, x, y, s) {
    const n = sp.size;
    c.drawImage(sp.img, (t % sp.cols) * n, Math.floor(t / sp.cols) * n, n, n, x, y, s, s);
  }
  function spriteRows(data, tiles) { return Math.ceil((1 + Math.max(...tiles)) / data.sprite_cols); }

  // A canvas that tracks its CSS size and device pixel ratio, and redraws through draw(ctx, w, h).
  function stage(parent, cls, draw) {
    const canvas = el("canvas", cls);
    parent.append(canvas);
    const ctx = canvas.getContext("2d");
    const s = {canvas, ctx, w: 0, h: 0, draw: () => {
      if (!s.w) return;
      ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      ctx.clearRect(0, 0, s.w, s.h);
      ctx.font = `${s.w < 420 ? 12 : 13.5}px Pagella, Palatino, Georgia, serif`;
      draw(ctx, s.w, s.h);
    }};
    new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      s.dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(r.width * s.dpr);
      canvas.height = Math.round(r.height * s.dpr);
      s.w = r.width; s.h = r.height;
      s.draw();
    }).observe(canvas);
    return s;
  }
  function chipBar(items, onPick) {
    const bar = el("div", "nf-chips");
    bar.setAttribute("role", "group");
    const chips = items.map((it, k) => {
      const b = el("button", "nf-chip");
      b.type = "button";
      b.style.setProperty("--c", it.color);
      b.setAttribute("aria-pressed", "false");
      b.append(el("i"), el("span", "", it.label));
      if (it.note) b.append(el("small", "", it.note));
      b.onclick = () => onPick(k);
      bar.append(b);
      return b;
    });
    return {bar, set: k => { chips.forEach((b, j) => b.setAttribute("aria-pressed", String(j === k))); bar.classList.toggle("nf-picking", k >= 0); }};
  }
  function halo(c, text, x, y, color, weight = "") {
    const font = c.font;
    if (weight) c.font = `${weight} ${font}`;
    c.globalAlpha = 1; c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)";
    c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
    c.font = font;
  }
  function arrow(c, x0, y0, x1, y1, color, width = 2.2) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = 4 + 2.6 * width;
    const bx = x1 - h * Math.cos(a), by = y1 - h * Math.sin(a);
    c.globalAlpha = 1; c.lineCap = "round";
    c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = width + 3;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(bx, by); c.stroke();
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(bx, by); c.stroke();
    c.fillStyle = color;
    c.beginPath(); c.moveTo(x1, y1);
    c.lineTo(x1 - h * Math.cos(a - .4), y1 - h * Math.sin(a - .4));
    c.lineTo(x1 - h * Math.cos(a + .4), y1 - h * Math.sin(a + .4)); c.closePath(); c.fill();
  }
  function dot(c, x, y, r, color, alpha) {
    c.globalAlpha = alpha; c.fillStyle = color;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  // Fits a data box into a pixel box with equal scale on both axes.
  function fitBox(box, px) {
    const [x0, x1, y0, y1] = box, [l, t, w, h] = px;
    const s = Math.min(w / (x1 - x0), h / (y1 - y0));
    const cx = l + w / 2, cy = t + h / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return {s, P: (x, y) => [cx + (x - mx) * s, cy - (y - my) * s],
            frame: [cx - (x1 - x0) * s / 2, cx + (x1 - x0) * s / 2, cy - (y1 - y0) * s / 2, cy + (y1 - y0) * s / 2]};
  }
  function animate(duration, step, done) {
    if (reduced.matches) { step(1); done?.(); return () => {}; }
    let start = null, id = 0;
    const tick = now => {
      if (start === null) start = now;
      const t = clamp((now - start) / duration, 0, 1);
      step(ease(t));
      if (t < 1) id = requestAnimationFrame(tick); else done?.();
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }

  class Figure extends HTMLElement {
    connectedCallback() {
      if (this.started) return;
      this.started = true;
      this.build().catch(err => { this.textContent = "This figure could not be loaded."; console.error(err); });
    }
  }

  // ------------------------------------------------------------------ how PFAD fits: a synthetic neuron
  class Method extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      this.n = D.a.length;
      this.K = 1;
      this.color = D.fits.map(f => f.concept_of.map(n => CONCEPT_COLOR[n] || INK));
      this.from = this.to = this.state(1);

      const bar = el("div", "nf-bar nf-steps");
      const label = el("span", "nf-label", "Experts");
      this.kButtons = D.fits.map(f => {
        const b = el("button", "nf-step", String(f.K));
        b.type = "button";
        b.setAttribute("aria-pressed", String(f.K === 1));
        b.setAttribute("aria-label", `${f.K} expert${f.K > 1 ? "s" : ""}`);
        b.onclick = () => { this.stopPlay(); this.setK(f.K); };
        return b;
      });
      this.play = el("button", "nf-play", "Fit step by step");
      this.play.type = "button";
      this.play.onclick = () => this.runPlay();
      bar.append(label, ...this.kButtons, this.play);

      const panes = el("div", "nf-panes");
      const left = el("div", "nf-pane"), right = el("div", "nf-pane");
      left.append(el("p", "nf-pane-title", "Embedding space"));
      right.append(el("p", "nf-pane-title", "Measured and reconstructed activation"));
      panes.append(left, right);
      this.space = stage(left, "nf-square", (c, w, h) => this.drawSpace(c, w, h));
      this.recon = stage(right, "nf-square", (c, w, h) => this.drawRecon(c, w, h));
      this.space.canvas.setAttribute("role", "img");
      this.space.canvas.setAttribute("aria-label", "Points of a synthetic neuron in a two-dimensional embedding plane, coloured by the expert each is assigned to, with arrows for the experts' directions.");
      this.recon.canvas.setAttribute("role", "img");
      this.recon.canvas.setAttribute("aria-label", "Each point's measured activation against PFAD's reconstruction; points approach the diagonal as experts are added.");

      this.readout = el("div", "nf-readout");
      this.meter = el("div", "nf-meter");
      this.meterFill = el("i");
      const tauMark = el("b");
      tauMark.style.left = `${100 * D.tau}%`;
      tauMark.title = `τ = ${D.tau}`;
      this.meter.append(this.meterFill, tauMark);
      this.readText = el("span");
      this.readout.append(this.meter, this.readText);

      this.tip = el("div", "nf-tip nf-tip-text");
      this.tip.hidden = true;
      this.append(bar, panes, this.readout);
      panes.append(this.tip);
      for (const s of [this.space, this.recon]) {
        s.canvas.addEventListener("pointermove", ev => this.pointer(ev, s));
        s.canvas.addEventListener("pointerdown", ev => this.pointer(ev, s));
        s.canvas.addEventListener("pointerleave", () => this.setHover(-1));
      }
      const X = D.x, Y = D.y;
      this.box = [quantile(X, .002), quantile(X, .998), quantile(Y, .002), quantile(Y, .998)];
      this.abox = [quantile(D.a, .002), quantile(D.a, .998)];
      this.hover = -1;
      this.updateReadout();
    }
    state(K) {
      const f = this.data.fits[K - 1];
      const col = f.assign.map(k => this.color[K - 1][k]);
      const pred = f.assign.map((k, i) => f.pred[i][k]);
      return {K, col, pred};
    }
    setK(K) {
      if (K === this.K && !this.anim) return;
      this.from = this.mixState();
      this.to = this.state(K);
      this.K = K;
      this.kButtons.forEach((b, j) => b.setAttribute("aria-pressed", String(j + 1 === K)));
      this.cancel?.();
      this.anim = true;
      this.cancel = animate(650, t => { this.t = t; this.redraw(); }, () => { this.anim = false; });
      this.updateReadout();
      if (this.hover >= 0) this.showTip(this.hover);
    }
    mixState() {
      if (!this.anim) return this.to;
      const t = this.t ?? 1, f = this.from, g = this.to;
      return {K: g.K, col: g.col, pred: g.pred.map((p, i) => f.pred[i] + (p - f.pred[i]) * t)};
    }
    runPlay() {
      this.stopPlay();
      let K = 1;
      this.setK(1);
      const next = () => {
        if (K >= this.data.fits.length) { this.playing = null; this.play.textContent = "Fit step by step"; return; }
        K += 1; this.setK(K);
        this.playing = setTimeout(next, 1700);
      };
      this.play.textContent = "Fitting…";
      this.playing = setTimeout(next, 1400);
    }
    stopPlay() {
      if (this.playing) clearTimeout(this.playing);
      this.playing = null;
      this.play.textContent = "Fit step by step";
    }
    updateReadout() {
      const f = this.data.fits[this.K - 1], tau = this.data.tau, last = this.K === this.data.fits.length;
      this.meterFill.style.width = `${100 * clamp(f.val_r2, 0, 1)}%`;
      this.meter.classList.toggle("nf-met", f.val_r2 >= tau);
      this.readText.textContent = f.val_r2 >= tau
        ? `Held-out R² = ${f.val_r2.toFixed(2)} reaches τ = ${tau.toFixed(2)}: the fit stops with ${this.K} experts.`
        : `Held-out R² = ${f.val_r2.toFixed(2)} is below τ = ${tau.toFixed(2)}: ${last ? "" : "add an expert."}`;
    }
    redraw() { this.space.draw(); this.recon.draw(); }
    colorOf(i) {
      if (!this.anim) return this.to.col[i];
      const a = this.from.col[i], b = this.to.col[i];
      return a === b ? b : mixHex(a, b, this.t);
    }
    predOf(i) {
      if (!this.anim) return this.to.pred[i];
      return this.from.pred[i] + (this.to.pred[i] - this.from.pred[i]) * this.t;
    }
    drawSpace(c, w, h) {
      const D = this.data, pad = 14;
      const {P, frame} = fitBox(this.box, [pad, pad, w - 2 * pad, h - 2 * pad - 16]);
      this.spaceP = P;
      for (let i = 0; i < this.n; i++) {
        const [x, y] = P(D.x[i], D.y[i]);
        dot(c, x, y, 1.3 + .55 * clamp(D.a[i], 0, 4), this.colorOf(i), .55);
      }
      // expert directions: arrows from the centre of each expert's points along its weight vector
      const f = D.fits[this.K - 1], gmax = Math.max(...f.g.map(g => Math.hypot(...g)));
      f.g.forEach((g, k) => {
        let sx = 0, sy = 0, m = 0;
        f.assign.forEach((e, i) => { if (e === k) { sx += D.x[i]; sy += D.y[i]; m++; } });
        if (!m) return;
        const len = .32 * (this.box[1] - this.box[0]) * Math.hypot(...g) / gmax, u = Math.hypot(...g);
        const [x0, y0] = P(sx / m, sy / m), [x1, y1] = P(sx / m + g[0] / u * len, sy / m + g[1] / u * len);
        arrow(c, x0, y0, x1, y1, this.color[this.K - 1][k], 2.4);
      });
      if (this.hover >= 0) {
        const [x, y] = P(D.x[this.hover], D.y[this.hover]);
        c.globalAlpha = 1; c.strokeStyle = INK; c.lineWidth = 1.5;
        c.beginPath(); c.arc(x, y, 5.5, 0, TAU); c.stroke();
      }
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "bottom"; c.globalAlpha = 1;
      c.fillText("arrow: direction in which an expert’s estimate grows", frame[0] - 4, h - 2);
    }
    drawRecon(c, w, h) {
      const D = this.data, m = {l: 34, r: 10, t: 10, b: 30};
      const [a0, a1] = this.abox, span = a1 - a0;
      const X = v => m.l + (v - a0) / span * (w - m.l - m.r);
      const Y = v => h - m.b - (v - a0) / span * (h - m.t - m.b);
      this.reconP = (i) => [X(D.a[i]), Y(this.predOf(i))];
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.moveTo(m.l, m.t); c.lineTo(m.l, h - m.b); c.lineTo(w - m.r, h - m.b); c.stroke();
      c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X(a0), Y(a0)); c.lineTo(X(a1), Y(a1)); c.stroke(); c.setLineDash([]);
      c.save(); c.beginPath(); c.rect(m.l, m.t, w - m.l - m.r, h - m.t - m.b); c.clip();
      for (let i = 0; i < this.n; i++) {
        const [x, y] = this.reconP(i);
        dot(c, x, y, 1.7, this.colorOf(i), .5);
      }
      c.restore();
      if (this.hover >= 0) {
        const [x, y] = this.reconP(this.hover);
        c.globalAlpha = 1; c.strokeStyle = INK; c.lineWidth = 1.5;
        c.beginPath(); c.arc(x, y, 5.5, 0, TAU); c.stroke();
      }
      c.fillStyle = MUTED; c.globalAlpha = 1; c.textAlign = "center"; c.textBaseline = "bottom";
      c.fillText("measured activation →", (m.l + w - m.r) / 2, h - 4);
      c.save(); c.translate(12, (m.t + h - m.b) / 2); c.rotate(-Math.PI / 2); c.textBaseline = "middle";
      c.fillText("reconstruction →", 0, 0); c.restore();
    }
    pointer(ev, s) {
      const r = s.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
      const proj = s === this.space ? i => this.spaceP(this.data.x[i], this.data.y[i]) : i => this.reconP(i);
      if (!this.spaceP || !this.reconP) return;
      let best = -1, bd = (ev.pointerType === "touch" ? 20 : 10) ** 2;
      for (let i = 0; i < this.n; i++) {
        const [x, y] = proj(i), d = (x - mx) ** 2 + (y - my) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      this.setHover(best, s, mx, my);
    }
    setHover(i, s, mx, my) {
      if (i === this.hover && i < 0) return;
      this.hover = i;
      this.redraw();
      if (i < 0) { this.tip.hidden = true; return; }
      this.showTip(i, s, mx, my);
    }
    showTip(i, s = this.tipStage, mx = this.tipX, my = this.tipY) {
      this.tipStage = s; this.tipX = mx; this.tipY = my;
      const D = this.data, f = D.fits[this.K - 1], routed = f.assign[i];
      this.tip.replaceChildren();
      this.tip.append(el("b", "", `hidden concept: ${D.concepts[D.concept[i]]} · measured ${D.a[i].toFixed(2)}`));
      const list = el("ul");
      f.pred[i].forEach((p, k) => {
        const li = el("li", k === routed ? "nf-routed" : "");
        const sw = el("i"); sw.style.background = this.color[this.K - 1][k];
        li.append(sw, `expert ${k + 1} estimates ${p.toFixed(2)}`);
        if (k === routed) li.append(el("em", "", " · assigned"));
        list.append(li);
      });
      this.tip.append(list);
      this.tip.hidden = false;
      const pane = s.canvas.parentElement, panes = pane.parentElement;
      const ox = pane.offsetLeft, oy = pane.offsetTop + s.canvas.offsetTop;
      const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
      let left = ox + mx + 14;
      if (left + tw > panes.clientWidth) left = ox + mx - 14 - tw;
      this.tip.style.left = `${clamp(left, 0, panes.clientWidth - tw)}px`;
      this.tip.style.top = `${clamp(oy + my - th / 2, 0, panes.clientHeight - th)}px`;
    }
  }

  // ------------------------------------------------------------------ the plane of two expert directions
  class Plane extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      const names = (this.dataset.names || "").split(";").filter(Boolean);
      D.experts.forEach((e, k) => { e.label = names[k] || e.name; e.color = [TEAL, COPPER][k] || INK; });
      this.sp = sprite(this.dataset.src, D);
      const P = D.points;
      this.n = P.a.length;
      this.amax = Math.max(...P.a);
      this.order = Array.from({length: this.n}, (_, i) => i).sort((i, j) => P.c[i] - P.c[j]);
      this.box = [quantile(P.x, .001), quantile(P.x, .9995), quantile(P.y, .001), quantile(P.y, .9995)];
      this.threshold = 0;
      this.isolated = -1;

      this.canvasStage = stage(this, "nf-plane", (c, w, h) => this.render(c, w, h));
      this.canvasStage.canvas.setAttribute("role", "img");
      const [a, b] = D.experts;
      this.canvasStage.canvas.setAttribute("aria-label", `Images projected onto the plane of the ${a.label} and ${b.label} expert directions, ${Math.round(D.plane.angle)} degrees apart, with example images of each expert connected to their points.`);
      const bar = el("div", "nf-bar");
      const chips = chipBar(D.experts.map(e => ({color: e.color, label: e.label, note: `${Math.round(100 * e.share)}%`})),
        k => { this.isolated = this.isolated === k ? -1 : k; chips.set(this.isolated); this.canvasStage.draw(); });
      const wrap = el("label", "nf-slider");
      const out = el("output", "", "0σ");
      const input = el("input");
      Object.assign(input, {type: "range", min: 0, max: Math.floor(this.amax - 1), step: .5, value: 0});
      input.oninput = () => { this.threshold = +input.value; out.textContent = `${input.value}σ`; this.canvasStage.draw(); };
      wrap.append("Activation above ", input, out);
      bar.append(chips.bar, wrap);
      this.append(bar);
      await this.sp.ready;
      this.canvasStage.draw();
    }
    visible(i) {
      const P = this.data.points;
      return (this.isolated < 0 || P.e[i] === this.isolated) && P.a[i] >= this.threshold;
    }
    render(c, w, h) {
      const D = this.data, P = D.points, small = w < 520;
      const img = small ? 40 : 56, gap = small ? 5 : 8;
      // images of expert 2 (vehicles) along the top, of expert 1 (dogs) down the right side
      const m = {l: 28, r: img + 2 * gap + 8, t: img + 30, b: 28};
      const {P: S, frame} = fitBox([this.box[0] - .04, this.box[1] + .04, this.box[2] - .04, this.box[3] + .04],
        [m.l, m.t, w - m.l - m.r, h - m.t - m.b]);
      const [fx0, fx1, fy0, fy1] = frame;
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.moveTo(fx0, fy0); c.lineTo(fx0, fy1); c.lineTo(fx1, fy1); c.stroke();
      c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
      c.fillText(`along the ${D.experts[0].label} direction →`, (fx0 + fx1) / 2, fy1 + 7);
      c.save(); c.translate(fx0 - 9, (fy0 + fy1) / 2); c.rotate(-Math.PI / 2); c.textBaseline = "bottom";
      c.fillText(`perpendicular, toward ${D.experts[1].label} →`, 0, 0); c.restore();

      c.save(); c.beginPath(); c.rect(fx0, fy0, fx1 - fx0, fy1 - fy0); c.clip();
      for (const i of this.order) {
        if (!this.visible(i)) continue;
        const [x, y] = S(P.x[i], P.y[i]);
        dot(c, x, y, (.7 + 2.5 * (P.a[i] / this.amax) ** 1.6), P.e[i] >= 0 ? D.experts[P.e[i]].color : GREY, allocAlpha(P.c[i]));
      }
      const span = Math.hypot(fx1 - fx0, fy1 - fy0), labels = [];
      D.plane.experts.forEach((g, k) => {
        if (this.isolated >= 0 && this.isolated !== k) return;
        const col = D.experts[k].color, v = g.v, d = [-v[1], -v[0]];
        for (const L of [2, 4, 6]) {
          const s0 = (L - g.base) / g.gain;
          if (s0 > g.ext * 1.05 || s0 < 0) continue;
          const [ax, ay] = S(s0 * v[0], s0 * v[1]);
          c.globalAlpha = .75; c.strokeStyle = col; c.lineWidth = 1.1; c.setLineDash([5, 4]);
          c.beginPath(); c.moveTo(ax - d[0] * span, ay - d[1] * span); c.lineTo(ax + d[0] * span, ay + d[1] * span); c.stroke();
          c.setLineDash([]);
          const off = k === 0 ? 15 : -15;
          labels.push([`${L}σ`, ax + d[0] * off, ay + d[1] * off, col]);
        }
      });
      c.restore();
      const [ox, oy] = S(0, 0);
      D.plane.experts.forEach((g, k) => {
        if (this.isolated >= 0 && this.isolated !== k) return;
        const [tx, ty] = S(g.v[0] * g.ext, g.v[1] * g.ext);
        arrow(c, ox, oy, tx, ty, D.experts[k].color, 2.4);
      });
      c.textAlign = "center"; c.textBaseline = "middle";
      const font = c.font;
      c.font = font.replace(/[\d.]+px/, v => `${parseFloat(v) - 2}px`);
      labels.forEach(t => halo(c, ...t));
      c.font = font;
      const a1 = Math.atan2(D.plane.experts[1].v[1], D.plane.experts[1].v[0]);
      const rad = .2 * (fx1 - fx0);
      c.globalAlpha = 1; c.strokeStyle = INK; c.lineWidth = 1.1;
      c.beginPath(); c.arc(ox, oy, rad, -a1, 0); c.stroke();
      c.textAlign = "left";
      halo(c, `${Math.round(a1 * 180 / Math.PI)}°`, ox + rad * 1.08 * Math.cos(-a1 / 2), oy + rad * 1.08 * Math.sin(-a1 / 2), INK);
      dot(c, ox, oy, 3, INK, 1);

      // example images, each tied to its point
      (D.anchors || []).forEach((row, k) => {
        if (this.isolated >= 0 && this.isolated !== k) return;
        const col = D.experts[k].color;
        const items = row.map(a => ({...a, p: S(P.x[a.point], P.y[a.point])}))
          .filter(a => a.x >= this.threshold);
        if (k === 1) items.sort((u, v) => u.p[0] - v.p[0]); else items.sort((u, v) => u.p[1] - v.p[1]);
        const n = row.length;
        items.forEach((a, order) => {
          let ix, iy;
          if (k === 1) {      // top row, spread over the frame width
            const step = (fx1 - fx0 - img) / Math.max(n - 1, 1);
            ix = fx0 + order * step; iy = 6;
          } else {            // right column
            const step = (fy1 - fy0 - img - 18) / Math.max(n - 1, 1);
            ix = w - img - gap; iy = fy0 + order * step;
          }
          const [px, py] = a.p;
          const ex = k === 1 ? ix + img / 2 : ix, ey = k === 1 ? iy + img + 16 : iy + img / 2;
          c.globalAlpha = .7; c.strokeStyle = col; c.lineWidth = 1;
          c.beginPath(); c.moveTo(px, py); c.lineTo(ex, ey); c.stroke();
          c.globalAlpha = 1; c.lineWidth = 1.6; c.strokeStyle = "#fff";
          c.beginPath(); c.arc(px, py, 4.2, 0, TAU); c.stroke();
          c.strokeStyle = col; c.lineWidth = 1.4;
          c.beginPath(); c.arc(px, py, 4.2, 0, TAU); c.stroke();
          drawTile(c, this.sp, a.tile, ix, iy, img);
          c.strokeStyle = col; c.lineWidth = 1.2; c.strokeRect(ix + .5, iy + .5, img - 1, img - 1);
          c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
          c.fillText(fmt(a.x), ix + img / 2, iy + img + 2);
        });
      });
    }
  }

  // ------------------------------------------------------------------ UMAP floor, activation as height, 1..K_max experts
  // Expert colours by slot: an expert keeps its slot (and name) as the number of experts grows.
  const PALETTE = [COPPER, TEAL, GREEN, PLUM, "#c0912c", "#46689e", "#a8434f", "#2f8f6f", "#8a6a4a", "#c06b8f",
                   "#6b7f99", "#8f8f2a", "#3e4f7a", "#d08a5c", "#5a9bb0", "#7a3e5c", "#88a35a", "#9b6fb3", "#4a8a8a", "#a0522d"];
  class Umap3d extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      this.sp = sprite(this.dataset.src, D);
      const P = D.points;
      this.n = P.a.length;
      this.amax = Math.max(...P.a);
      this.isolated = -1; this.hover = -1;
      this.yaw = -.42; this.pitch = .5; this.zTop = Math.ceil(this.amax / 2) * 2; this.ZH = .62;
      this.half = [D.umap3d.extent[0] / 2, D.umap3d.extent[1] / 2];
      this.sx = new Float32Array(this.n); this.sy = new Float32Array(this.n); this.depth = new Float32Array(this.n);
      this.idx = Uint32Array.from({length: this.n}, (_, i) => i);
      this.hoverTiles = new Map(P.hover);
      // per point: routed expert (one base-36 digit) and routing confidence (one digit, 0-9)
      // one fit list per variant (e.g. usage-balancing strength); a file without variants has a single list
      const decode = f => ({...f, assign: Uint8Array.from(f.assign, ch => parseInt(ch, 36)),
                               conf: Float32Array.from(f.conf, ch => +ch / 9)});
      this.variants = (D.variants || [{value: null, fits: D.fits}]).map(v => ({value: v.value, fits: v.fits.map(decode)}));
      const want = this.dataset.strength !== undefined ? +this.dataset.strength : D.variant_default;
      const vi = Math.max(0, this.variants.findIndex(v => v.value === want));
      this.fits = this.variants[vi].fits;
      const tiles = [...D.top.map(t => t.tile), ...this.variants.flatMap(v => v.fits.flatMap(f => f.examples.flat().map(t => t.tile))),
                     ...P.hover.map(h => h[1])];
      this.spRows = spriteRows(D, tiles);

      const bar = el("div", "nf-bar");
      const wrapK = el("label", "nf-slider nf-kslider");
      const input = el("input");
      const K0 = clamp(+(this.dataset.k || 4), 1, this.fits.length);
      Object.assign(input, {type: "range", min: 1, max: this.fits.length, step: 1, value: K0});
      this.kOut = el("output");
      input.oninput = () => this.setK(+input.value);
      wrapK.append("Experts ", input, this.kOut);
      this.r2 = el("span", "nf-r2");
      bar.append(wrapK);
      if (this.variants.length > 1) {
        const wrapS = el("label", "nf-slider nf-kslider");
        const sIn = el("input");
        Object.assign(sIn, {type: "range", min: 0, max: this.variants.length - 1, step: 1, value: vi});
        const sOut = el("output", "", String(this.variants[vi].value));
        sIn.setAttribute("aria-valuetext", String(this.variants[vi].value));
        sIn.oninput = () => {
          const v = this.variants[+sIn.value];
          sOut.textContent = String(v.value);
          sIn.setAttribute("aria-valuetext", String(v.value));
          this.fits = v.fits;
          this.setK(this.K);
        };
        wrapS.append(D.variant_param || "Variant", " ", sIn, sOut);
        bar.append(wrapS);
      }
      bar.append(this.r2);
      const wrap = el("div", "nf-stage");
      // two columns when the figure is wide: the 3-D view (with the highest activations below it) and the experts
      const layout = el("div", "nf-layout"), main = el("div", "nf-main"), side = el("div", "nf-side");
      this.topBox = el("div", "nf-topbox");
      this.cards = el("div", "nf-cards");
      this.cards.addEventListener("scroll", () => this.fade(), {passive: true});
      new ResizeObserver(() => this.fade()).observe(this.cards);
      const sideHead = el("div", "nf-side-head");
      sideHead.append(el("span", "", "Experts"), el("small", "", "name · share of images · nearest vocabulary terms"));
      const sideIn = el("div", "nf-side-in");
      sideIn.append(sideHead, this.cards);
      side.append(sideIn);
      main.append(bar, wrap, this.topBox);
      layout.append(main, side);
      this.append(layout);
      this.view = stage(wrap, "nf-3d", (c, w, h) => this.render(c, w, h));
      const cv = this.view.canvas;
      cv.tabIndex = 0;
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", `A rotatable 3-D view: a map of image embeddings on the floor; images with activation above ${D.umap3d.min_sigma} standard deviations rise to their activation, coloured by expert. A slider sets the number of experts.`);
      this.tip = el("div", "nf-tip"); this.tip.hidden = true;
      wrap.append(this.tip);

      // drag / keys rotate; hover shows a sampled image
      let drag = null;
      cv.addEventListener("pointerdown", ev => {
        if (!ev.isPrimary || ev.button !== 0) return;
        drag = {x: ev.clientX, y: ev.clientY, moved: false};
        cv.setPointerCapture(ev.pointerId);
        this.pick(ev);
      });
      cv.addEventListener("pointermove", ev => {
        if (drag) {
          const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
          if (!drag.moved && Math.hypot(dx, dy) < 3) return;
          drag.moved = true; this.setHover(-1);
          this.turn(dx * 3 / this.view.w, dy * .006);
          drag.x = ev.clientX; drag.y = ev.clientY;
        } else this.pick(ev);
      });
      cv.addEventListener("lostpointercapture", () => { drag = null; });
      cv.addEventListener("pointerleave", () => { if (!drag) this.setHover(-1); });
      cv.addEventListener("keydown", ev => {
        const m = {ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.06], ArrowDown: [0, .06]}[ev.key];
        if (m) { ev.preventDefault(); this.turn(...m); }
      });

      await this.sp.ready;
      this.topBox.append(this.card("Highest activations", "", null, D.top, null));
      this.setK(K0);
    }
    // One card per expert (and one for the highest activations): colour, name, share, vocabulary terms, images.
    card(name, share, terms, items, color, onPick) {
      const r = el("div", "nf-card");
      if (color) r.style.setProperty("--c", color);
      const hd = el(onPick ? "button" : "div", "nf-card-head");
      hd.append(el("span", "nf-card-name", name));
      if (share) hd.append(el("small", "", share));
      if (onPick) { hd.type = "button"; hd.setAttribute("aria-pressed", "false"); hd.title = "Show this expert alone"; hd.onclick = onPick; }
      r.append(hd);
      if (terms?.length) {
        const v = el("div", "nf-terms");
        v.append(el("span", "nf-terms-label", "vocabulary"), terms.join(" · "));
        r.append(v);
      }
      const imgs = el("div", "nf-card-imgs");
      imgs.style.setProperty("--n", items.length);
      for (const t of items) {
        const f = el("figure");
        f.append(tileDiv(this.sp, t.tile, this.spRows), el("figcaption", "", fmt(t.x)));
        imgs.append(f);
      }
      r.append(imgs);
      return r;
    }
    setK(K) {
      const prev = this.col;
      this.K = K; this.fit = this.fits[K - 1]; this.isolated = -1;
      const f = this.fit;
      this.kOut.textContent = String(K);
      this.r2.replaceChildren("held-out R² ", el("strong", "", f.val_r2.toFixed(2)));
      this.col = Array.from(f.assign, k => PALETTE[f.slot[k] % PALETTE.length]);
      this.alpha = K === 1 ? new Float32Array(this.n).fill(.7) : f.conf.map(allocAlpha);
      // expert rows in slot order; a row's head shows that expert alone
      const order = f.slot.map((s, k) => [s, k]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
      this.rows = new Map();
      const rows = order.map(k => {
        const r = this.card(this.label(k), `${Math.round(100 * f.usage[k])}%`, f.vocab?.[k],
          f.examples[k], PALETTE[f.slot[k] % PALETTE.length], () => this.isolate(k));
        this.rows.set(k, r);
        return r;
      });
      this.cards.replaceChildren(...rows);
      this.cards.scrollTop = 0;
      this.fade();
      if (this.hover >= 0) { const h = this.hover; this.hover = -1; this.setHover(h); }
      if (!prev) { this.view.draw(); return; }
      this.prevCol = prev;
      this.cancel?.();
      this.cancel = animate(450, t => { this.t = t; this.view.draw(); }, () => { this.prevCol = null; });
    }
    label(k) { return this.fit.names?.[k] || `Expert ${this.fit.slot[k] + 1}`; }
    // fade the bottom of the expert list while more cards are hidden below
    fade() {
      const c = this.cards;
      c.classList.toggle("nf-more", c.scrollHeight - c.scrollTop - c.clientHeight > 4);
    }
    isolate(k) {
      this.isolated = this.isolated === k ? -1 : k;
      for (const [j, r] of this.rows) {
        r.classList.toggle("nf-dim", this.isolated >= 0 && j !== this.isolated);
        r.querySelector("button").setAttribute("aria-pressed", String(j === this.isolated));
      }
      this.setHover(-1);
      this.view.draw();
    }
    turn(dyaw, dpitch) {
      this.yaw += dyaw;
      this.pitch = clamp(this.pitch + dpitch, .12, 1.2);
      if (!this.frameReq) this.frameReq = requestAnimationFrame(() => { this.frameReq = 0; this.view.draw(); });
    }
    visible(i) { return this.isolated < 0 || this.fit.assign[i] === this.isolated; }
    pick(ev) {
      if (!this.fit) return;
      const r = this.view.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let best = -1, bd = (ev.pointerType === "touch" ? 22 : 13) ** 2;
      for (const [i] of this.data.points.hover) {
        if (!this.visible(i)) continue;
        const d = (this.sx[i] - mx) ** 2 + (this.sy[i] - my) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      this.setHover(best);
    }
    setHover(i) {
      if (i === this.hover) return;
      this.hover = i;
      this.view.draw();
      if (i < 0) { this.tip.hidden = true; return; }
      const P = this.data.points, k = this.fit.assign[i], s = this.fit.slot[k];
      this.tip.replaceChildren(tileDiv(this.sp, this.hoverTiles.get(i), this.spRows));
      const text = el("div");
      const who = el("span", "", "assigned to ");
      who.append(Object.assign(el("em", "", this.label(k)), {style: `color:${PALETTE[s % PALETTE.length]}`}));
      text.append(el("b", "", `activation ${fmt(P.a[i])}`), who);
      this.tip.append(text);
      placeTip(this.tip, this.sx[i], this.sy[i], this.view.w, this.view.h);
    }
    render(c, w, h) {
      if (!this.fit) return;
      const D = this.data, P = D.points, F = D.floor, H = this.ZH, [hx, hy] = this.half;
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const R = Math.hypot(hx, hy);
      const s = Math.min((w - 90) / (2 * R), (h - 40) / (H * cp + 2 * R * sp));
      const ox = w / 2 + 20, oy = (h - (H * cp + 2 * R * sp) * s) / 2 + H * cp * s + R * sp * s;
      const Pj = (x, y, z) => {
        const xr = x * cy - y * sy, yr = x * sy + y * cy;
        return [ox + xr * s, oy - z * cp * s - yr * sp * s, yr * cp - z * sp];
      };
      const z = a => Math.min(a, this.zTop) / this.zTop * H;
      const corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
      const far = corners.map(q => Pj(q[0], q[1], 0)[2]);
      const k0 = far.indexOf(Math.max(...far));
      const back = [corners[(k0 + 3) % 4], corners[k0], corners[(k0 + 1) % 4]];
      const line = pts => { c.beginPath(); pts.forEach((q, j) => { const [x, y] = Pj(...q); j ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
      c.lineWidth = 1; c.strokeStyle = LINE; c.globalAlpha = 1;
      line([...corners, corners[0]].map(q => [q[0], q[1], 0]));
      for (const q of back) line([[q[0], q[1], 0], [q[0], q[1], H]]);
      c.globalAlpha = .55;
      for (let v = 2; v <= this.zTop; v += 2) line(back.map(q => [q[0], q[1], z(v)]));
      const left = back.reduce((a, q) => Pj(q[0], q[1], 0)[0] < Pj(a[0], a[1], 0)[0] ? q : a);
      c.globalAlpha = 1; c.fillStyle = MUTED; c.textAlign = "right"; c.textBaseline = "middle";
      for (let v = 0; v <= this.zTop; v += 2) { const [x, y] = Pj(left[0], left[1], z(v)); c.fillText(`${v}σ`, x - 6, y); }
      const [lx, ly] = Pj(left[0], left[1], H);
      c.textBaseline = "bottom"; c.fillText("activation", lx - 6, ly - 12);
      c.fillStyle = GREY; c.globalAlpha = .3;
      c.beginPath();
      for (let j = 0; j < F.x.length; j++) { const [x, y] = Pj(F.x[j], F.y[j], 0); c.rect(x - .6, y - .6, 1.2, 1.2); }
      c.fill();
      for (let i = 0; i < this.n; i++) {
        const [x, y, d] = Pj(P.x[i], P.y[i], z(P.a[i]));
        this.sx[i] = x; this.sy[i] = y; this.depth[i] = d;
      }
      this.idx.sort((i, j) => this.depth[j] - this.depth[i]);
      const fading = this.prevCol && this.t < 1;
      for (const i of this.idx) {
        if (!this.visible(i)) continue;
        const col = fading && this.prevCol[i] !== this.col[i] ? mixHex(this.prevCol[i], this.col[i], this.t) : this.col[i];
        dot(c, this.sx[i], this.sy[i], (.7 + 2.6 * (P.a[i] / this.amax) ** 1.6) * .9, col, this.alpha[i]);
      }
      ring(c, this.hover >= 0 ? [this.sx[this.hover], this.sy[this.hover]] : null);
    }
  }

  function ring(c, p) {
    if (!p) return;
    c.globalAlpha = 1; c.lineWidth = 1.6; c.strokeStyle = INK;
    c.beginPath(); c.arc(p[0], p[1], 5.5, 0, TAU); c.stroke();
  }
  function placeTip(tip, x, y, w, h) {
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const left = x + 14 + tw > w ? x - 14 - tw : x + 14;
    tip.style.left = `${clamp(left, 0, w - tw)}px`;
    tip.style.top = `${clamp(y - th / 2, 0, h - th)}px`;
  }

  customElements.define("pfad-method", Method);
  customElements.define("pfad-plane", Plane);
  customElements.define("pfad-umap3d", Umap3d);
})();
