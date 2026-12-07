(() => {
  // Interactive versions of two real-neuron figures. Data (points, experts, geometry, a thumbnail sprite) is exported
  // from the same PFAD fits as the static figures in the paper.
  //   <pfad-plane data-src="./data/inceptionv1_417">   exact projection onto the plane of two expert directions
  //   <pfad-umap3d data-src="./data/resnet18_203">     UMAP of the embeddings on the floor, activation as height
  // Optional data-names="a;b;…" overrides the expert names.
  const TAU = 2 * Math.PI;
  const INK = "#49423d", MUTED = "#66615f", LINE = "#d5d0cc", GREY = "#9b948f";
  const COLORS = {2: ["#357981", "#b36332"], 4: ["#b36332", "#357981", "#5f7f3a", "#7b5a92"]};
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const rgba = (hex, a) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;
  const fmt = v => `${v.toFixed(1)}σ`;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const allocAlpha = c => .05 + .85 * c ** 3;   // routing confidence (0 = tie, 1 = certain) -> opacity

  async function load(src) {
    const data = await (await fetch(`${src}.json`)).json();
    data.sprite = `${src}.webp`;
    const n = 1 + Math.max(...data.top.map(t => t.tile), ...data.experts.flatMap(e => e.examples.map(t => t.tile)),
      ...data.points.hover.map(h => h[1]));
    data.spriteRows = Math.ceil(n / data.sprite_cols);
    return data;
  }

  function tile(data, index, cls = "nf-tile") {
    const t = el("div", cls);
    const cols = data.sprite_cols, rows = data.spriteRows;
    t.style.backgroundImage = `url(${data.sprite})`;
    t.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
    t.style.backgroundPosition = `${(index % cols) / (cols - 1) * 100}% ${Math.floor(index / cols) / Math.max(rows - 1, 1) * 100}%`;
    return t;
  }

  // Shared frame: canvas, tooltip, expert chips. Subclasses implement layout(), render(), project(i) -> [x, y].
  class NeuronFigure extends HTMLElement {
    async connectedCallback() {
      if (this.started) return;
      this.started = true;
      const data = this.data = await load(this.dataset.src);
      const names = (this.dataset.names || "").split(";").filter(Boolean);
      data.experts.forEach((e, k) => { e.label = names[k] || e.name; e.color = COLORS[data.experts.length]?.[k] || INK; });
      this.isolated = -1;
      this.hover = -1;
      const P = data.points;
      this.n = P.a.length;
      this.amax = Math.max(...P.a);

      this.stage = el("div", "nf-stage");
      this.canvas = el("canvas");
      this.canvas.tabIndex = 0;
      this.canvas.setAttribute("role", "img");
      this.canvas.setAttribute("aria-label", this.description());
      this.tip = el("div", "nf-tip");
      this.tip.hidden = true;
      this.stage.append(this.canvas, this.tip);
      this.bar = el("div", "nf-bar");
      const chips = el("div", "nf-chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", "Show one expert");
      this.chips = data.experts.map((e, k) => {
        const b = el("button", "nf-chip");
        b.type = "button";
        b.style.setProperty("--c", e.color);
        b.setAttribute("aria-pressed", "false");
        b.append(el("i"), el("span", "", e.label), el("small", "", `${Math.round(100 * e.share)}%`));
        b.onclick = () => this.isolate(this.isolated === k ? -1 : k);
        chips.append(b);
        return b;
      });
      this.bar.append(chips);
      this.append(this.stage, this.bar);
      this.ctx = this.canvas.getContext("2d");
      this.setup();

      this.canvas.addEventListener("pointermove", ev => this.pointer(ev));
      this.canvas.addEventListener("pointerdown", ev => this.pointer(ev));
      this.canvas.addEventListener("pointerleave", () => this.setHover(-1));
      new ResizeObserver(() => this.resize()).observe(this.canvas);
      this.resize();
    }
    isolate(k) {
      this.isolated = k;
      this.chips.forEach((b, j) => b.setAttribute("aria-pressed", String(j === k)));
      this.classList.toggle("nf-isolating", k >= 0);
      this.onIsolate?.(k);
      this.setHover(-1);
      this.draw();
    }
    visible(i) {
      const e = this.data.points.e[i];
      return (this.isolated < 0 || e === this.isolated) && this.data.points.a[i] >= (this.threshold || 0);
    }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(r.width * this.dpr);
      this.canvas.height = Math.round(r.height * this.dpr);
      this.w = r.width; this.h = r.height;
      this.draw();
    }
    draw() {
      if (!this.w) return;
      const c = this.ctx;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, this.w, this.h);
      c.font = `${this.w < 480 ? 12 : 14}px Pagella, Palatino, Georgia, serif`;
      this.render(c);
      if (this.hover >= 0) {
        const [x, y] = this.project(this.hover);
        c.globalAlpha = 1;
        c.lineWidth = 1.6;
        c.strokeStyle = INK;
        c.beginPath(); c.arc(x, y, 5.5, 0, TAU); c.stroke();
      }
    }
    pointer(ev) {
      if (this.dragging) return;
      const r = this.canvas.getBoundingClientRect();
      const mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let best = -1, bd = (ev.pointerType === "touch" ? 22 : 13) ** 2;
      for (const [i] of this.data.points.hover) {
        if (!this.visible(i) || !this.inView(i)) continue;
        const [x, y] = this.project(i);
        const d = (x - mx) ** 2 + (y - my) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      this.setHover(best);
    }
    setHover(i) {
      if (i === this.hover) return;
      this.hover = i;
      this.draw();
      if (i < 0) { this.tip.hidden = true; return; }
      const D = this.data, P = D.points, e = D.experts[P.e[i]];
      const t = D.points.hover.find(h => h[0] === i)[1];
      this.tip.replaceChildren(tile(D, t, "nf-tile nf-tip-img"));
      const text = el("div");
      text.append(el("b", "", `activation ${fmt(P.a[i])}`));
      const who = el("span");
      who.append("routed to ", Object.assign(el("em", "", e ? e.label : "no shown expert"), {style: `color:${e?.color}`}));
      text.append(who, el("small", "", P.c[i] > .9 ? "decisively" : P.c[i] > .5 ? "fairly clearly" : "close to a tie"));
      this.tip.append(text);
      this.tip.hidden = false;
      const [x, y] = this.project(i);
      const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
      const left = x + 14 + tw > this.w ? x - 14 - tw : x + 14;
      this.tip.style.left = `${clamp(left, 0, this.w - tw)}px`;
      this.tip.style.top = `${clamp(y - th / 2, 0, this.h - th)}px`;
    }
    inView() { return true; }
    // points in drawing order (low routing confidence first), with radius from activation
    dot(c, x, y, i, scale = 1) {
      const P = this.data.points, e = P.e[i];
      const r = (.7 + 2.6 * (P.a[i] / this.amax) ** 1.6) * scale;
      c.globalAlpha = allocAlpha(P.c[i]);
      c.fillStyle = e >= 0 ? this.data.experts[e].color : GREY;
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
  }

  // ------------------------------------------------------------------ the plane of two expert directions
  class Plane extends NeuronFigure {
    description() {
      const [a, b] = this.data.experts;
      return `Scatter of images with nonzero activation, projected onto the plane of the ${a.label} and ${b.label} expert directions, which are ${Math.round(this.data.plane.angle)} degrees apart. The two colours overlap in the plane.`;
    }
    setup() {
      const P = this.data.points;
      this.order = Array.from({length: this.n}, (_, i) => i).sort((i, j) => P.c[i] - P.c[j]);
      const q = (arr, p) => { const s = Float32Array.from(arr).sort(); return s[Math.floor(p * (s.length - 1))]; };
      this.box = [q(P.x, .001), q(P.x, .9995), q(P.y, .001), q(P.y, .9995)];
      this.threshold = 0;
      const wrap = el("label", "nf-slider");
      const out = el("output", "", "0σ");
      const input = el("input");
      Object.assign(input, {type: "range", min: 0, max: Math.floor(this.amax - 1), step: .5, value: 0});
      input.oninput = () => { this.threshold = +input.value; out.textContent = `${input.value}σ`; this.setHover(-1); this.draw(); };
      wrap.append("Activation above ", input, out);
      this.bar.append(wrap);
    }
    layout() {
      const m = {l: 30, r: 16, t: 14, b: 30};
      const [x0, x1, y0, y1] = this.box, pad = .06;
      const dx = (x1 - x0) * (1 + 2 * pad), dy = (y1 - y0) * (1 + 2 * pad);
      const s = Math.min((this.w - m.l - m.r) / dx, (this.h - m.t - m.b) / dy);
      const cx = m.l + (this.w - m.l - m.r) / 2, cy = m.t + (this.h - m.t - m.b) / 2;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      this.toScreen = (x, y) => [cx + (x - mx) * s, cy - (y - my) * s];
      this.frame = [cx - dx * s / 2, cx + dx * s / 2, cy - dy * s / 2, cy + dy * s / 2];
    }
    project(i) { return this.toScreen(this.data.points.x[i], this.data.points.y[i]); }
    inView(i) {
      const [x, y] = this.project(i), [x0, x1, y0, y1] = this.frame;
      return x >= x0 && x <= x1 && y >= y0 && y <= y1;
    }
    render(c) {
      this.layout();
      const D = this.data, P = D.points, S = this.toScreen, [fx0, fx1, fy0, fy1] = this.frame;
      // frame and axis captions
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.moveTo(fx0, fy0); c.lineTo(fx0, fy1); c.lineTo(fx1, fy1); c.stroke();
      c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
      c.fillText(`along the ${D.experts[0].label} direction →`, (fx0 + fx1) / 2, fy1 + 8);
      c.save(); c.translate(fx0 - 8, (fy0 + fy1) / 2); c.rotate(-Math.PI / 2); c.textBaseline = "bottom";
      c.fillText(`perpendicular, toward ${D.experts[1].label} →`, 0, 0); c.restore();
      c.save(); c.beginPath(); c.rect(fx0, fy0, fx1 - fx0, fy1 - fy0); c.clip();
      for (const i of this.order) {
        if (!this.visible(i)) continue;
        const [x, y] = this.project(i);
        this.dot(c, x, y, i);
      }
      // iso-prediction lines at 2, 4, 6σ and the expert directions
      const span = Math.hypot(fx1 - fx0, fy1 - fy0), labels = [];
      D.plane.experts.forEach((g, k) => {
        if (this.isolated >= 0 && this.isolated !== k) return;
        const col = D.experts[k].color, v = g.v, n = [-v[1], v[0]];
        for (const L of [2, 4, 6]) {
          const s0 = (L - g.base) / g.gain;
          if (s0 > g.ext * 1.05 || s0 < 0) continue;
          const [ax, ay] = S(s0 * v[0], s0 * v[1]);
          const d = [n[0], -n[1]];
          c.globalAlpha = .8; c.strokeStyle = col; c.lineWidth = 1.2; c.setLineDash([5, 4]);
          c.beginPath(); c.moveTo(ax - d[0] * span, ay - d[1] * span); c.lineTo(ax + d[0] * span, ay + d[1] * span); c.stroke();
          c.setLineDash([]);
          const off = k === 0 ? 16 : -16;           // beside the arrow, on opposite sides for the two experts
          labels.push([`${L}σ`, ax + d[0] * off, ay + d[1] * off, col]);
        }
      });
      c.restore();
      const [ox, oy] = S(0, 0);
      D.plane.experts.forEach((g, k) => {
        if (this.isolated >= 0 && this.isolated !== k) return;
        const col = D.experts[k].color, [tx, ty] = S(g.v[0] * g.ext, g.v[1] * g.ext);
        arrow(c, ox, oy, tx, ty, col);
        c.globalAlpha = 1; c.fillStyle = col; c.textBaseline = "middle";
        c.textAlign = k === 0 ? "right" : "left";
        halo(c, D.experts[k].label, k === 0 ? tx : tx + 10, k === 0 ? ty + 18 : ty, col, true);
      });
      labels.forEach(t => label(c, ...t));
      // angle between the directions
      const a0 = Math.atan2(D.plane.experts[0].v[1], D.plane.experts[0].v[0]);
      const a1 = Math.atan2(D.plane.experts[1].v[1], D.plane.experts[1].v[0]);
      const rad = .22 * Math.hypot(...S(D.plane.experts[0].ext, 0).map((v, i) => v - [ox, oy][i]));
      c.globalAlpha = 1; c.strokeStyle = INK; c.lineWidth = 1.2;
      c.beginPath(); c.arc(ox, oy, rad, -a1, -a0); c.stroke();
      const mid = -(a0 + a1) / 2;
      c.textAlign = "left"; c.textBaseline = "middle";
      halo(c, `${Math.round((a1 - a0) * 180 / Math.PI)}°`, ox + rad * 1.12 * Math.cos(mid), oy + rad * 1.12 * Math.sin(mid), INK);
      c.fillStyle = INK; c.beginPath(); c.arc(ox, oy, 3, 0, TAU); c.fill();
    }
  }

  function halo(c, text, x, y, color, bold = false) {
    const font = c.font;
    if (bold) c.font = `bold ${font}`;
    c.globalAlpha = 1; c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.9)";
    c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
    c.font = font;
  }
  function label(c, text, x, y, color) {
    c.textAlign = "center"; c.textBaseline = "middle";
    const font = c.font; c.font = font.replace(/\d+px/, m => `${parseInt(m) - 2}px`);
    halo(c, text, x, y, color);
    c.font = font;
  }
  function arrow(c, x0, y0, x1, y1, color) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = 10;
    c.globalAlpha = 1; c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 5;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - h * Math.cos(a), y1 - h * Math.sin(a)); c.stroke();
    c.strokeStyle = color; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - h * Math.cos(a), y1 - h * Math.sin(a)); c.stroke();
    c.fillStyle = color;
    c.beginPath(); c.moveTo(x1, y1);
    c.lineTo(x1 - h * Math.cos(a - .38), y1 - h * Math.sin(a - .38));
    c.lineTo(x1 - h * Math.cos(a + .38), y1 - h * Math.sin(a + .38)); c.closePath(); c.fill();
  }

  // ------------------------------------------------------------------ UMAP floor, activation as height
  class Umap3d extends NeuronFigure {
    description() {
      return `A rotatable 3-D view. A map of image embeddings lies on the floor; images on which the neuron fires above ${this.data.umap3d.min_sigma} standard deviations rise to their activation, coloured by expert. Below, example images for each expert.`;
    }
    setup() {
      const D = this.data;
      this.yaw = -.42; this.pitch = .5; this.zTop = Math.ceil(this.amax / 2) * 2; this.ZH = .62;
      this.half = [D.umap3d.extent[0] / 2, D.umap3d.extent[1] / 2];
      this.depth = new Float32Array(this.n);
      this.sx = new Float32Array(this.n); this.sy = new Float32Array(this.n);
      // rotation by drag / arrow keys
      let drag = null;
      this.canvas.addEventListener("pointerdown", ev => {
        if (!ev.isPrimary || ev.button !== 0) return;
        drag = {x: ev.clientX, y: ev.clientY, moved: false};
        this.canvas.setPointerCapture(ev.pointerId);
      });
      this.canvas.addEventListener("pointermove", ev => {
        if (!drag) return;
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        drag.moved = true; this.dragging = true; this.setHover(-1);
        this.turn(dx * 3 / this.w, dy * .006);
        drag.x = ev.clientX; drag.y = ev.clientY;
      });
      this.canvas.addEventListener("lostpointercapture", () => { drag = null; this.dragging = false; });
      this.canvas.addEventListener("keydown", ev => {
        const m = {ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.06], ArrowDown: [0, .06]}[ev.key];
        if (m) { ev.preventDefault(); this.turn(...m); }
      });
      // example strips under the view, as in Figure 2
      const strips = el("div", "nf-strips");
      const cols = Math.max(D.top.length, ...D.experts.map(e => e.examples.length));
      const row = (head, sub, items, color) => {
        const r = el("div", "nf-strip");
        const h = el("div", "nf-strip-head");
        const name = el("span", "", head);
        if (color) name.style.color = color;
        h.append(name);
        if (sub) h.append(el("small", "", sub));
        const imgs = el("div", "nf-strip-imgs");
        imgs.style.setProperty("--n", cols);
        for (const t of items) {
          const f = el("figure");
          f.append(tile(D, t.tile), el("figcaption", "", fmt(t.x)));
          imgs.append(f);
        }
        r.append(h, imgs);
        strips.append(r);
        return r;
      };
      row("Highest activations", "", D.top);
      this.rows = D.experts.map(e => row(e.label, `${Math.round(100 * e.share)}% · ${e.texts.map(t => t[0]).join(", ")}`, e.examples, e.color));
      this.onIsolate = k => this.rows.forEach((r, j) => r.classList.toggle("nf-dim", k >= 0 && j !== k));
      this.append(strips);
    }
    turn(dyaw, dpitch) {
      this.yaw += dyaw;
      this.pitch = clamp(this.pitch + dpitch, .12, 1.2);
      if (!this.frameReq) this.frameReq = requestAnimationFrame(() => { this.frameReq = 0; this.draw(); });
    }
    layout() {
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const R = Math.hypot(...this.half), H = this.ZH;
      const s = Math.min((this.w - 90) / (2 * R), (this.h - 40) / (H * cp + 2 * R * sp));
      const ox = this.w / 2 + 20, oy = (this.h - (H * cp + 2 * R * sp) * s) / 2 + H * cp * s + R * sp * s;
      // world (x, y on the floor, z up) -> screen; depth grows away from the viewer
      this.P = (x, y, z) => {
        const xr = x * cy - y * sy, yr = x * sy + y * cy;
        return [ox + xr * s, oy - z * cp * s - yr * sp * s, yr * cp - z * sp];
      };
    }
    project(i) { return [this.sx[i], this.sy[i]]; }
    render(c) {
      this.layout();
      const D = this.data, P = D.points, F = D.floor, Pj = this.P, H = this.ZH, [hx, hy] = this.half;
      const z = a => Math.min(a, this.zTop) / this.zTop * H;
      // back walls: the floor corner farthest from the viewer and its two edges
      const corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
      const far = corners.map(q => Pj(q[0], q[1], 0)[2]);
      const k0 = far.indexOf(Math.max(...far));
      const back = [corners[(k0 + 3) % 4], corners[k0], corners[(k0 + 1) % 4]];
      c.lineWidth = 1; c.strokeStyle = LINE; c.globalAlpha = 1;
      const line = pts => { c.beginPath(); pts.forEach((q, j) => { const [x, y] = Pj(...q); j ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
      line([...corners, corners[0]].map(q => [q[0], q[1], 0]));
      for (const q of back) line([[q[0], q[1], 0], [q[0], q[1], H]]);
      c.globalAlpha = .55;
      for (let v = 2; v <= this.zTop; v += 2) line(back.map(q => [q[0], q[1], z(v)]));
      // vertical scale on the left-most back corner
      const left = back.reduce((a, q) => Pj(q[0], q[1], 0)[0] < Pj(a[0], a[1], 0)[0] ? q : a);
      c.globalAlpha = 1; c.fillStyle = MUTED; c.textAlign = "right"; c.textBaseline = "middle";
      for (let v = 0; v <= this.zTop; v += 2) { const [x, y] = Pj(left[0], left[1], z(v)); c.fillText(`${v}σ`, x - 6, y); }
      const [lx, ly] = Pj(left[0], left[1], H);
      c.textAlign = "right"; c.textBaseline = "bottom"; c.fillText("activation", lx - 6, ly - 12);
      // floor: every sampled image, grey
      c.fillStyle = GREY; c.globalAlpha = .28;
      c.beginPath();
      for (let j = 0; j < F.x.length; j++) { const [x, y] = Pj(F.x[j], F.y[j], 0); c.rect(x - .6, y - .6, 1.2, 1.2); }
      c.fill();
      // raised points, far to near
      for (let i = 0; i < this.n; i++) {
        const [x, y, d] = Pj(P.x[i], P.y[i], z(P.a[i]));
        this.sx[i] = x; this.sy[i] = y; this.depth[i] = d;
      }
      if (!this.idx) this.idx = Uint32Array.from({length: this.n}, (_, i) => i);
      this.idx.sort((i, j) => this.depth[j] - this.depth[i]);
      for (const i of this.idx) if (this.visible(i)) this.dot(c, this.sx[i], this.sy[i], i, .9);
    }
  }

  customElements.define("pfad-plane", Plane);
  customElements.define("pfad-umap3d", Umap3d);
})();
