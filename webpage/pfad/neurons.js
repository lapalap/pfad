(() => {
  // Interactive figures for the PFAD page. Data files in ./data are exported from the PFAD fits shown on the page.
  //   <pfad-method data-src="./data/synthetic">          how a fit grows experts, on a synthetic neuron
  //   <pfad-plane data-src="./data/inceptionv1_417">     two expert directions of a real neuron, with example images
  //   <pfad-umap3d data-src="./data/inceptionv1_55">     UMAP floor, activation as height, one fit per number of experts
  // Optional: data-names="a;b" (pfad-plane) overrides expert names; data-k (pfad-umap3d) sets the initial number of experts.
  const TAU = 2 * Math.PI;
  const INK = "#49423d", MUTED = "#66615f", LINE = "#d5d0cc", GREY = "#a39b95";
  const COPPER = "#b36332", TEAL = "#357981", GREEN = "#5f7f3a", PLUM = "#7b5a92";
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
  function halo(c, text, x, y, color, weight = "", alpha = 1) {
    const font = c.font;
    if (weight) c.font = `${weight} ${font}`;
    c.globalAlpha = alpha; c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)";
    c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
    c.font = font;
  }
  function arrow(c, x0, y0, x1, y1, color, width = 2.2, alpha = 1) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = 4 + 2.6 * width;
    const bx = x1 - h * Math.cos(a), by = y1 - h * Math.sin(a);
    c.globalAlpha = alpha; c.lineCap = "round";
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
    if (reduced.matches) { step(1, 1); done?.(); return () => {}; }
    let start = null, id = 0;
    const tick = now => {
      if (start === null) start = now;
      const t = clamp((now - start) / duration, 0, 1);
      step(ease(t), t);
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
  // Each image has one measured activation and one estimate per expert.
  // The K-dimensional view uses the estimates themselves as coordinates.
  class Method extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      this.colors = [TEAL, COPPER, PLUM];
      this.names = ["Expert A", "Expert B", "Expert C"];
      this.K = 0;
      this.weights = [1, 0, 0, 0];
      this.hover = -1;
      this.min = Math.floor(Math.min(...D.a));
      this.max = Math.ceil(Math.max(...D.a));
      this.threshold = this.min;
      this.bins = 32;
      // Preserve the names of corresponding regimes across independently fitted models.
      this.slots = D.fits.map(f => f.concept_of.map(name => ({all: 0, car: 0, dog: 1, bridge: 2})[name]));
      this.states = [this.geometry(null), ...D.fits.map(f => this.geometry(f))];
      this.binCounts();

      const bar = el("div", "nf-bar nf-method-bar");
      const steps = el("div", "nf-method-steps");
      this.buttons = ["Observed", "K = 1", "K = 2", "K = 3"].map((label, k) => {
        const button = el("button", "nf-step", label);
        button.type = "button";
        button.onclick = () => { this.stop(); this.select(k); };
        steps.append(button);
        return button;
      });
      this.play = el("button", "nf-plane-playback");
      this.play.type = "button";
      this.play.onclick = () => {
        if (this.auto) this.stop();
        else { if (this.K === 3) this.select(0); this.start(); }
      };
      bar.append(steps, this.play);
      const panes = el("div", "nf-method-panes");
      const left = el("div", "nf-pane nf-stage"), right = el("div", "nf-pane");
      this.spaceTitle = el("div", "nf-side-head");
      left.append(this.spaceTitle);
      const chartTitle = el("div", "nf-side-head");
      chartTitle.append(el("span", "", "Activation distribution"));
      right.append(chartTitle);
      this.space = stage(left, "nf-method-canvas", (c,w,h) => this.drawSpace(c,w,h));
      this.hist = stage(right, "nf-method-canvas", (c,w,h) => this.drawHist(c,w,h));
      for (const plot of [this.space, this.hist]) plot.canvas.setAttribute("role", "img");
      this.legend = el("div", "nf-method-legend");
      right.append(this.legend);
      panes.append(left, right);
      this.tip = el("div", "nf-tip nf-tip-text");
      this.tip.hidden = true;
      left.append(this.tip);
      this.space.canvas.onpointermove = e => {
        const rect = this.space.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        let best = -1, distance = 80;
        this.screen.forEach(([px,py], i) => {
          const d = (x-px)**2 + (y-py)**2;
          if (D.a[i] >= this.threshold && d < distance) { best = i; distance = d; }
        });
        this.hover = best; this.space.draw();
        if (best < 0) { this.tip.hidden = true; return; }
        this.tip.replaceChildren(el("b", "", `Observed ${D.a[best].toFixed(2)}`));
        const f = D.fits[this.K - 1];
        f?.pred[best].forEach((value,k) => {
          this.tip.append(el("span", "", `${this.names[this.slots[this.K-1][k]]}  ${value.toFixed(2)}${k === f.assign[best] ? " · assigned" : ""}`));
        });
        placeTip(this.tip, x, y + this.space.canvas.offsetTop, left.clientWidth, left.clientHeight);
      };
      this.space.canvas.onpointerleave = () => { this.hover = -1; this.tip.hidden = true; this.space.draw(); };

      const footer = el("div", "nf-bar nf-method-footer");
      const filter = el("label", "nf-slider");
      const slider = el("input"), output = el("output", "", "All");
      Object.assign(slider, {type:"range", min:this.min, max:Math.floor(Math.max(...D.a)), step:.25, value:this.min});
      slider.oninput = () => {
        this.threshold = +slider.value; output.textContent = this.threshold === this.min ? "All" : slider.value;
        this.stop(); this.hover = -1; this.tip.hidden = true;
        this.binCounts(); this.draw();
      };
      filter.append("Observed activation ≥ ", slider, output);
      this.fitText = el("span", "nf-r2");
      footer.append(filter, this.fitText);
      this.append(bar, panes, footer);
      this.select(0);
      this.stop();
      const observer = new IntersectionObserver(([e]) => {
        this.visible = e.isIntersecting;
        if (this.visible && !this.seen) { this.seen = true; if (!reduced.matches) this.start(); }
        if (this.auto) this.schedule();
      }, {threshold:.25});
      observer.observe(this);
    }

    geometry(f) {
      const D = this.data, k = f?.K || 0;
      const slots = k ? this.slots[k-1] : [];
      const colors = D.a.map((_, i) => k ? this.colors[slots[f.assign[i]]] : GREY);
      if (k < 2) {
        const values = k ? f.pred.map(row => row[0]) : D.a;
        const stacks = new Map(), nb = 62;
        const points = values.map(v => {
          const bin = Math.floor((v-this.min)/(this.max-this.min)*nb);
          const j = stacks.get(bin) || 0; stacks.set(bin, j+1);
          return [(v-this.min)/(this.max-this.min), (j % 2 ? 1 : -1)*Math.ceil(j/2)];
        });
        const height = Math.max(...stacks.values());
        return {points:points.map(([x,y]) => [.08+.84*x,.51+y*.62/height]), colors,
          axes:[[[.065,.51],[.94,.51],k ? "A" : "y", k ? this.colors[0] : INK]]};
      }
      const basis = k === 2 ? [[1,0],[0,-1]] : [[.90,.32],[-.65,.43],[0,-1]];
      const project = coords => coords.reduce(([x,y],v,j) => [x+v*basis[j][0],y+v*basis[j][1]], [0,0]);
      const scores = f.pred.map(row => {
        const coords = Array(k);
        row.forEach((value, j) => { coords[slots[j]] = value; });
        return coords;
      });
      const cloud = scores.map(project);
      const axes = basis.map(([dx,dy],j) => {
        const max = Math.max(...scores.map(row => row[j]), 1) * 1.08;
        return [[0,0], [max*dx,max*dy], "ABC"[j], this.colors[j]];
      });
      const extent = [[0,0], ...cloud, ...axes.map(axis => axis[1])];
      const xs = extent.map(p=>p[0]), ys = extent.map(p=>p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      const width = Math.max(...xs)-x0, height = Math.max(...ys)-y0;
      const scale = Math.min(.82/width,.82/height);
      const norm = ([x,y]) => [.5+(x-x0-width/2)*scale, .5+(y-y0-height/2)*scale];
      // A section perpendicular to score axis j has a constant expert estimate.
      // Use the same score on each axis so the line in 2D becomes a plane in 3D.
      const slices = basis.map((_,j) => {
        const offsets = k === 2 ? [[0], [1.35]] : [[0,0], [1.35,0], [1.35,1.35], [0,1.35]];
        return offsets.map(values => {
          let next = 0;
          return norm(project(basis.map((_,axis) => axis === j ? 2 : values[next++])));
        });
      });
      return {points:cloud.map(norm), colors, slices,
        axes:axes.map(([o,v,n,col]) => [norm(o),norm(v),n,col])};
    }

    binCounts() {
      const D = this.data;
      const empty = () => Array(this.bins).fill(0);
      const bin = v => clamp(Math.floor((v-this.min)/(this.max-this.min)*this.bins),0,this.bins-1);
      this.observed = empty();
      this.histograms = [[], ...D.fits.map(f => f.g.map(empty))];
      D.a.forEach((v,i) => {
        if (v < this.threshold) return;
        this.observed[bin(v)]++;
        D.fits.forEach((f,j) => {
          const e = f.assign[i], slot = this.slots[j][e];
          this.histograms[j+1][slot][bin(f.pred[i][e])]++;
        });
      });
      const totals = this.histograms.slice(1).flatMap(rows => this.observed.map((_,b) => rows.reduce((a,row) => a+row[b],0)));
      this.histMax = Math.max(1,...this.observed,...totals);
    }
    start() { this.auto = true; this.play.textContent = "Pause"; this.schedule(); }
    stop() {
      this.auto = false; clearTimeout(this.timer);
      this.play.textContent = this.K === 3 ? "Replay" : "Play";
    }
    schedule() {
      clearTimeout(this.timer);
      if (!this.visible) return;
      this.timer = setTimeout(() => {
        this.select(Math.min(3,this.K+1));
        if (this.K === 3) this.stop(); else this.schedule();
      }, 3000);
    }
    select(k) {
      this.cancel?.();
      this.K = k;
      this.hover = -1; this.tip.hidden = true;
      const start = this.weights.slice();
      this.buttons.forEach((button,j) => button.setAttribute("aria-pressed",String(k===j)));
      this.spaceTitle.replaceChildren(el("span", "", k ? "Expert estimates" : "Observed activations"),
        el("small", "", k ? `${k}D reconstruction` : "1D sample"));
      this.space.canvas.setAttribute("aria-label",k ? `Images plotted by their estimates from ${k} experts, colored by assignment.` : "Measured activations along a single axis.");
      this.hist.canvas.setAttribute("aria-label",k ? "Observed activation counts compared with reconstructed counts, stacked by assigned expert." : "Counts of measured activations.");
      this.legend.replaceChildren();
      const key = (name, color) => {
        const span = el("span", "", name);
        const mark = el("i"); if (color) mark.style.background = color;
        span.prepend(mark); this.legend.append(span);
      };
      key("Observed");
      for (let j=0;j<k;j++) key(this.names[j], this.colors[j]);
      const r2 = this.data.fits[k-1]?.val_r2;
      if (k) this.fitText.replaceChildren("Held-out R² ", el("strong","",r2.toFixed(2)), ` / target ${this.data.tau.toFixed(2)}`);
      else this.fitText.textContent = "Before fitting";
      if (!this.auto) this.play.textContent = k === 3 ? "Replay" : "Play";
      if (start[k] === 1) { this.draw(); return; }
      this.cancel = animate(700,t => {
        this.weights = start.map((v,j) => v*(1-t)+(k===j ? t : 0));
        this.draw();
      });
    }
    draw() { this.space.draw(); this.hist.draw(); }

    drawSpace(c,w,h) {
      const active = this.weights.map((weight,j) => ({weight, state:this.states[j]})).filter(s => s.weight>0);
      const px = ([x,y]) => [14+x*(w-28),10+y*(h-26)];
      for (const {weight,state} of active) {
        state.slices?.forEach((section,j) => {
          c.beginPath();
          section.forEach((v,i) => i ? c.lineTo(...px(v)) : c.moveTo(...px(v)));
          if (section.length > 2) {
            c.closePath(); c.fillStyle=this.colors[j]; c.globalAlpha=.07*weight; c.fill();
          }
          c.setLineDash(section.length === 2 ? [3,3] : []);
          c.lineWidth=1; c.strokeStyle=this.colors[j]; c.globalAlpha=.48*weight; c.stroke();
          c.setLineDash([]);
        });
      }
      this.screen = this.data.a.map((v,i) => {
        let x=0, y=0;
        for (const {weight,state} of active) {
          x += state.points[i][0]*weight; y += state.points[i][1]*weight;
        }
        const pos = px([x,y]);
        if (v >= this.threshold) dot(c,...pos,1.9,this.states[this.K].colors[i],.53);
        return pos;
      });
      for (const {weight,state} of active) {
        for (const [o,v,name,col] of state.axes) {
          const [x,y] = px(v);
          arrow(c,...px(o),x,y,col,1.25,weight*.83);
          c.textAlign="center"; c.textBaseline="bottom";
          halo(c,name,x,y-4,col,"600",weight);
        }
      }
      ring(c,this.screen[this.hover]);
    }
    drawHist(c,w,h) {
      const L=29, R=12, T=25, B=h-33, pw=w-L-R;
      const X = i => L+i/this.bins*pw;
      const Y = count => B-(B-T)*count/this.histMax;
      const trace = counts => {
        c.moveTo(L,Y(counts[0]));
        counts.forEach((v,i) => { c.lineTo(X(i),Y(v)); c.lineTo(X(i+1),Y(v)); });
      };
      c.lineWidth=1; c.strokeStyle=LINE; c.globalAlpha=1;
      c.beginPath(); c.moveTo(L,T); c.lineTo(L,B); c.lineTo(w-R,B); c.stroke();
      c.fillStyle=MUTED; c.textAlign="left"; c.textBaseline="bottom"; c.fillText("Images", L, T-4);
      c.textAlign="right"; c.textBaseline="middle";
      for (const n of new Set([0, Math.round(this.histMax/2), this.histMax])) c.fillText(String(n),L-4,Y(n));
      const sums = this.colors.map(() => Array(this.bins).fill(0));
      this.histograms.slice(1).forEach((rows,f) => rows.forEach((bins,k) => bins.forEach((n,b) => {
        sums[k][b] += n*this.weights[f+1];
      })));
      let lower = Array(this.bins).fill(0);
      sums.forEach((row,k) => {
        if (!row.some(n=>n>0)) return;
        const upper = row.map((n,b) => n+lower[b]);
        c.beginPath(); trace(upper);
        for (let b=this.bins-1;b>=0;b--) { c.lineTo(X(b+1),Y(lower[b])); c.lineTo(X(b),Y(lower[b])); }
        c.closePath(); c.fillStyle=this.colors[k]; c.globalAlpha=.68; c.fill();
        lower=upper;
      });
      c.beginPath(); trace(this.observed);
      if (this.weights[0]) {
        c.save(); c.lineTo(X(this.bins),B); c.lineTo(L,B); c.closePath();
        c.fillStyle=GREY; c.globalAlpha=.32*this.weights[0]; c.fill(); c.restore();
        c.beginPath(); trace(this.observed);
      }
      c.globalAlpha=1; c.strokeStyle=INK; c.lineWidth=1.5; c.setLineDash([4,3]); c.stroke(); c.setLineDash([]);
      c.fillStyle=MUTED; c.textAlign="center"; c.textBaseline="top";
      for (let v=this.min;v<=this.max;v+=2) c.fillText(String(v),L+(v-this.min)/(this.max-this.min)*pw,B+3);
      c.fillText("Activation",L+pw/2,h-15);
    }
  }

  // ------------------------------------------------------------------ the plane of two expert directions
  class Plane extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      const names = (this.dataset.names || "").split(";").filter(Boolean);
      D.experts.forEach((e, k) => { e.label = names[k] || e.name; e.color = [TEAL, COPPER][k] || INK; });
      this.sp = sprite(this.dataset.src, D);
      this.spRows = spriteRows(D, [...D.top, ...D.experts.flatMap(e => e.examples), ...(D.anchors || []).flat()].map(t => t.tile));
      const P = D.points;
      this.n = P.a.length;
      this.amax = Math.max(...P.a);
      this.order = Array.from({length: this.n}, (_, i) => i).sort((i, j) => P.c[i] - P.c[j]);
      const [dog, vehicle] = D.experts.map((_, k) => this.order.filter(i => P.e[i] === k));
      this.colorOrder = [...this.order.filter(i => P.e[i] < 0), ...vehicle, ...dog];
      this.box = [quantile(P.x, .001), quantile(P.x, .9995), quantile(P.y, .001), quantile(P.y, .9995)];
      this.threshold = 0;
      this.isolated = -1;
      this.reveal = [0, 0];
      this.histSplit = 0;

      const layout = el("div", "nf-plane-layout");
      const rows = el("div", "nf-plane-rows");
      const stageWrap = el("div", "nf-stage nf-plane-field");
      const playback = this.playback = el("button", "nf-plane-playback", "Show experts");
      playback.type = "button";

      const bar = el("div", "nf-bar");
      const wrap = el("label", "nf-slider nf-kslider");
      const out = el("output", "", "0σ");
      const input = el("input");
      Object.assign(input, {type: "range", min: 0, max: Math.floor(this.amax - 1), step: .5, value: 0});
      input.oninput = () => { this.threshold = +input.value;
        out.textContent = `${input.value}σ`;
        this.redraw();
        this.targetHist?.draw();
        this.expertHists?.forEach(plot => plot.draw()); };
      wrap.append("Activation above ", input, out);
      bar.append(wrap, playback);
      this.expertHeading = el("small", "nf-r2 nf-plane-reveal");
      this.expertHeading.append("held-out R² ", el("strong", "", D.val_r2.toFixed(2)), " · EDR ", el("strong", "", D.edr.toFixed(2)));
      bar.append(this.expertHeading);
      layout.append(rows, stageWrap);
      this.append(bar, layout);

      this.canvasStage = stage(stageWrap, "nf-plane", (c, w, h) => this.render(c, w, h));
      this.canvasStage.canvas.setAttribute("role", "img");
      const [a, b] = D.experts;
      this.planeDescription = `The same images colored by expert. The ${a.label} and ${b.label} directions are about ${Math.round(D.plane.angle)} degrees apart.`;
      await this.sp.ready;
      const target = this.card("Target neuron", "Top 5 activations", null, D.top, null);
      rows.append(target);
      this.targetHist = this.distributionPlot(target, D.top);
      this.expertHists = [];
      this.rows = D.experts.map((e, k) => {
        const row = this.distribution(e.label, e.examples, k);
        row.classList.add("nf-plane-reveal");
        return row;
      });
      rows.append(...this.rows);
      const initial = reduced.matches ? 1 : 0;
      this.setReveal(initial, initial, initial);

      const observer = new IntersectionObserver(([entry]) => {
        if (entry.intersectionRatio < .4) return;
        observer.disconnect();
        this.playExplanation();
      }, {threshold: .4});
      if (!reduced.matches) observer.observe(target);
      playback.onclick = () => {
        observer.disconnect();
        if (this.histSplit === 1) this.playExplanation();
        else {
          this.cancelIntro?.();
          this.setReveal(1, 1, 1);
        }
      };
    }
    card(...args) { return Umap3d.prototype.card.apply(this, args); }
    distribution(title, items, index = -1) {
      const expert = this.data.experts[index];
      const row = this.card(title, expert ? `${Math.round(expert.share * 100)}%` : "",
        expert?.texts.map(t => t[0]), items, expert?.color, expert ? () => this.isolate(index) : null);
      this.expertHists.push(this.distributionPlot(row, items, index));
      return row;
    }
    distributionPlot(parent, items, index = -1) {
      const plot = stage(parent, "nf-hist", (c, w, h) => this.renderHist(c, w, h, items, index));
      plot.canvas.setAttribute("role", "img");
      plot.canvas.setAttribute("aria-label", index >= 0
        ? `Activation distribution for the ${this.data.experts[index].label} expert, compared with the full neuron. Image counts are on a log scale.`
        : "Target neuron's activation distribution on a log scale, with its five highest activating images marked.");
      return plot;
    }
    playExplanation() {
      this.cancelIntro?.();
      this.isolate(-1);
      this.setReveal(0, 0, 0);
      if (reduced.matches) return;
      this.cancelIntro = animate(4700, (_, t) => {
        const seconds = t * 4.7;
        this.setReveal(ease(clamp((seconds - 1.65) / .95, 0, 1)),
          ease(clamp(seconds - 2.85, 0, 1)),
          ease(clamp((seconds - 3.85) / .85, 0, 1)));
      });
    }
    setReveal(dog, vehicle, split) {
      const plot = this.canvasStage.canvas;
      const described = plot.hasAttribute("aria-label");
      if (!described || dog !== this.reveal[0] || vehicle !== this.reveal[1]) {
        const wasComplete = this.reveal[1] === 1;
        this.reveal = [dog, vehicle];
        const [dogRow, vehicleRow] = this.rows;
        for (const [element, progress] of [[this.expertHeading, dog], [dogRow, dog], [vehicleRow, vehicle]]) {
          element.style.setProperty("--reveal", progress);
          element.classList.toggle("nf-revealed", progress > 0);
          element.inert = progress < 1;
        }
        if (!described || wasComplete !== (vehicle === 1)) {
          plot.setAttribute("aria-label", vehicle === 1 ? this.planeDescription :
            "Images shown as gray points in a two-dimensional SigLIP2 projection before the experts are revealed.");
        }
        this.redraw();
      }
      if (split !== this.histSplit) {
        const complete = split === 1;
        if (complete !== (this.histSplit === 1)) {
          this.playback.textContent = complete
            ? (reduced.matches ? "Show target only" : "Replay explanation") : "Show experts";
          const names = this.data.experts.map(expert => expert.label).join(" and ");
          this.targetHist.canvas.setAttribute("aria-label", complete
            ? `Target activation distribution with the top five images marked. Each bin of the total is split by the share assigned to ${names}.`
            : "Target neuron's activation distribution on a log scale, with its five highest activating images marked.");
        }
        this.histSplit = split;
        this.targetHist.draw();
      }
    }
    isolate(k) {
      this.isolated = this.isolated === k ? -1 : k;
      this.rows.forEach((r, j) => {
        r.classList.toggle("nf-dim", this.isolated >= 0 && j !== this.isolated);
        r.querySelector("button")?.setAttribute("aria-pressed", String(j === this.isolated));
      });
      this.redraw();
    }
    redraw() { this.canvasStage.draw(); }
    renderHist(c, w, h, items, index) {
      const {hist, experts} = this.data;
      const total = hist.n, values = index < 0 ? total : hist.experts[index];
      const color = experts[index]?.color || "#746f6b";
      const split = index < 0 ? this.histSplit : 0;
      const L = 35, R = 8, T = 16, B = 20, pw = w - L - R, ph = h - T - B;
      if (pw <= 0 || ph <= 0) return;
      const x0 = hist.lo, x1 = x0 + total.length * hist.w;
      const X = v => L + (v - x0) / (x1 - x0) * pw;
      const top = Math.log10(Math.max(...total) + 1);
      const Y = cnt => T + ph - Math.log10(cnt + 1) / top * ph;
      const trace = counts => {
        c.beginPath();
        c.moveTo(X(x0), Y(counts[0]));
        counts.forEach((v, i) => c.lineTo(X(x0 + (i + .5) * hist.w), Y(v)));
        c.lineTo(X(x1), Y(counts[counts.length - 1]));
      };
      c.lineWidth = 1;
      c.strokeStyle = LINE;
      c.fillStyle = MUTED;
      c.textAlign = "right";
      c.textBaseline = "middle";
      for (const [count, text] of [[1, "1"], [100, "100"], [10000, "10k"]]) {
        const y = Y(count);
        c.beginPath(); c.moveTo(L, y); c.lineTo(w - R, y); c.stroke();
        c.fillText(text, L - 5, y);
      }
      const area = (counts, shade, opacity) => {
        c.globalAlpha = opacity;
        trace(counts);
        c.lineTo(X(x1), T + ph); c.lineTo(X(x0), T + ph); c.closePath();
        c.fillStyle = shade + "20";
        c.fill();
        trace(counts);
        c.strokeStyle = shade; c.lineWidth = 1.6;
        c.stroke();
        c.globalAlpha = 1;
      };
      if (split < 1) area(values, color, 1 - split);
      if (split > 0) {
        const bw = pw / total.length;
        c.globalAlpha = split;
        total.forEach((count, i) => {
          if (!count) return;
          let bottom = T + ph;
          for (const [k, expert] of experts.entries()) {
            const height = (T + ph - Y(count)) * hist.experts[k][i] / count;
            c.fillStyle = expert.color;
            c.fillRect(L + i * bw + .5, bottom - height, Math.max(.5, bw - 1), height);
            bottom -= height;
          }
        });
        c.globalAlpha = 1;
      }
      if (index >= 0 || split > 0) {
        c.globalAlpha = index >= 0 ? 1 : .65 * split;
        c.strokeStyle = index >= 0 ? LINE : color; c.lineWidth = 1;
        c.setLineDash([3, 3]);
        trace(total);
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
      }
      items.forEach((item, i) => {
        const bin = clamp((item.x - x0) / hist.w - .5, 0, total.length - 1);
        const low = Math.floor(bin), part = bin - low;
        const x = X(item.x), y = (1 - part) * Y(values[low]) + part * Y(values[Math.ceil(bin)]);
        c.lineWidth = .75; c.strokeStyle = color + "73";
        c.beginPath(); c.moveTo((i + .5) * w / items.length, 1); c.lineTo(x, y); c.stroke();
        dot(c, x, y, 2.6, color, 1);
      });
      if (this.threshold > x0) {
        const cut = X(this.threshold);
        c.fillStyle = getComputedStyle(this).getPropertyValue("--surface").trim() || "#fff";
        c.globalAlpha = .8; c.fillRect(L,T,cut-L,ph);
        c.globalAlpha = 1; c.lineWidth = 1; c.strokeStyle = MUTED; c.setLineDash([2,3]);
        c.beginPath(); c.moveTo(cut,T); c.lineTo(cut,T+ph); c.stroke(); c.setLineDash([]);
      }
      c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
      for (let v = Math.ceil(x0 / 2) * 2; v <= x1; v += 2) c.fillText(`${v}σ`, X(v), T + ph + 5);
    }
    visible(i) {
      const P = this.data.points;
      return (this.isolated < 0 || P.e[i] === this.isolated) && P.a[i] >= this.threshold;
    }
    render(c, w, h) {
      const D = this.data, P = D.points;
      const m = {l: 26, r: 8, t: 18, b: 26};
      const {P: S, frame} = fitBox([this.box[0] - .04, this.box[1] + .04, this.box[2] - .04, this.box[3] + .04],
        [m.l, m.t, w - m.l - m.r, h - m.t - m.b]);
      const [fx0, fx1, fy0, fy1] = frame;
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "top";
      c.fillText("SigLIP2 projection", fx0, Math.max(0, fy0 - 20));
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.moveTo(fx0, fy0); c.lineTo(fx0, fy1); c.lineTo(fx1, fy1); c.stroke();
      c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
      for (const tick of [-.2, 0, .2, .4, .6]) {
        const [x, y] = S(tick, tick);
        if (x >= fx0 && x <= fx1) c.fillText(String(tick), x, fy1 + 7);
        if (y >= fy0 && y <= fy1) {
          c.save(); c.textAlign = "right"; c.textBaseline = "middle";
          c.fillText(String(tick), fx0 - 4, y); c.restore();
        }
      }

      c.save(); c.beginPath(); c.rect(fx0, fy0, fx1 - fx0, fy1 - fy0); c.clip();
      const palette = D.experts.map((e, k) => mixHex(GREY, e.color, this.reveal[k]));
      const order = this.reveal[0] > 0 ? this.colorOrder : this.order;
      for (const i of order) {
        if (!this.visible(i)) continue;
        const [x, y] = S(P.x[i], P.y[i]);
        dot(c, x, y, (.7 + 2.5 * (P.a[i] / this.amax) ** 1.6), palette[P.e[i]] || GREY, allocAlpha(P.c[i]));
      }
      const span = Math.hypot(fx1 - fx0, fy1 - fy0), labels = [];
      D.plane.experts.forEach((g, k) => {
        const progress = this.reveal[k];
        if (!progress || (this.isolated >= 0 && this.isolated !== k)) return;
        const col = D.experts[k].color, v = g.v, d = [-v[1], -v[0]];
        for (const L of [2, 4, 6]) {
          const s0 = (L - g.base) / g.gain;
          if (s0 > g.ext * 1.05 || s0 < 0) continue;
          const [ax, ay] = S(s0 * v[0], s0 * v[1]);
          c.globalAlpha = .65 * progress; c.strokeStyle = col; c.lineWidth = 1.1; c.setLineDash([5, 4]);
          c.beginPath(); c.moveTo(ax - d[0] * span, ay - d[1] * span); c.lineTo(ax + d[0] * span, ay + d[1] * span); c.stroke();
          c.setLineDash([]);
          const off = k === 0 ? 15 : -15;
          labels.push([`${L}σ`, ax + d[0] * off, ay + d[1] * off, col, "", progress]);
        }
      });
      c.restore();
      const [ox, oy] = S(0, 0);
      D.plane.experts.forEach((g, k) => {
        const progress = this.reveal[k];
        if (progress < .12 || (this.isolated >= 0 && this.isolated !== k)) return;
        const [tx, ty] = S(g.v[0] * g.ext * progress, g.v[1] * g.ext * progress);
        arrow(c, ox, oy, tx, ty, D.experts[k].color, 2.4, progress);
        c.textAlign = k === 0 ? "right" : "left"; c.textBaseline = k === 0 ? "top" : "middle";
        const labelAlpha = clamp((progress - .7) / .3, 0, 1);
        if (!labelAlpha) return;
        const label = D.experts[k].label;
        const x = k === 0 ? Math.max(tx, c.measureText(label).width + 4) : Math.min(tx + 8, w - c.measureText(label).width - 4);
        halo(c, label, x, k === 0 ? ty + 9 : ty, D.experts[k].color, "600", labelAlpha);
      });
      c.textAlign = "center"; c.textBaseline = "middle";
      const font = c.font;
      c.font = font.replace(/[\d.]+px/, v => `${parseFloat(v) - 2}px`);
      labels.forEach(t => halo(c, ...t));
      c.font = font;
      const both = this.isolated < 0 ? this.reveal[1] : 0;
      if (both) {
        const a1 = Math.atan2(D.plane.experts[1].v[1], D.plane.experts[1].v[0]);
        const rad = .2 * (fx1 - fx0);
        c.globalAlpha = both; c.strokeStyle = INK; c.lineWidth = 1.1;
        c.beginPath(); c.arc(ox, oy, rad, -a1, 0); c.stroke();
        c.textAlign = "left";
        halo(c, `${Math.round(a1 * 180 / Math.PI)}°`, ox + rad * 1.08 * Math.cos(-a1 / 2), oy + rad * 1.08 * Math.sin(-a1 / 2), INK, "", both);
      }
      const origin = this.isolated < 0 ? Math.max(...this.reveal) : this.reveal[this.isolated];
      if (origin) dot(c, ox, oy, 3, INK, origin);
    }
  }

  // ------------------------------------------------------------------ UMAP floor, activation as height, 1..K_max experts
  // Expert colours by slot: an expert keeps its slot (and name) as the number of experts grows.
  const PALETTE = [COPPER, TEAL, GREEN, PLUM, "#c0912c", "#46689e", "#a8434f", "#2f8f6f", "#8a6a4a", "#c06b8f",
                   "#6b7f99", "#8f8f2a", "#3e4f7a", "#d08a5c", "#5a9bb0", "#7a3e5c", "#88a35a", "#9b6fb3", "#4a8a8a", "#a0522d"];
  // ------------------------------------------------------------------ effective decomposition rank of two experts
  class EDR extends Figure {
    async build() {
      this.angle = 90; this.share = .5;
      const PRESETS = [
        ["Same direction", 0, .5], ["Orthogonal", 90, .5], ["One rare expert", 90, .06],
        ["Dogs and vehicles", Math.acos(.635) * 180 / Math.PI, .386],
      ];
      const bar = el("div", "nf-bar nf-presets");
      this.presetButtons = PRESETS.map(([name, ang, share]) => {
        const b = el("button", "nf-chip nf-preset", name);
        b.type = "button";
        b.onclick = () => this.set(ang, share);
        return b;
      });
      bar.append(...this.presetButtons);
      const panes = el("div", "nf-edr");
      const geo = el("div", "nf-pane"), mat = el("div", "nf-pane"), spec = el("div", "nf-pane");
      geo.append(el("p", "nf-pane-title", "Representatives"));
      mat.append(el("p", "nf-pane-title", "Weighted similarity S"));
      spec.append(el("p", "nf-pane-title", "Normalized eigenvalues"));
      panes.append(geo, mat, spec);
      this.geo = stage(geo, "nf-square", (c, w, h) => this.drawGeo(c, w, h));
      this.mat = stage(mat, "nf-square", (c, w, h) => this.drawMat(c, w, h));
      this.spec = stage(spec, "nf-square", (c, w, h) => this.drawSpec(c, w, h));
      this.geo.canvas.setAttribute("role", "img");
      this.geo.canvas.setAttribute("aria-label", "Two representative directions; drag the second arrow to change the angle between them.");
      const sliders = el("div", "nf-bar");
      const mk = (label, min, max, step, get, set, show) => {
        const wrap = el("label", "nf-slider");
        const input = el("input"), out = el("output");
        Object.assign(input, {type: "range", min, max, step});
        input.oninput = () => { set(+input.value); this.update(); };
        wrap.append(label, input, out);
        sliders.append(wrap);
        return () => { input.value = get(); out.textContent = show(get()); };
      };
      this.syncs = [
        mk("Angle ", 0, 90, 1, () => this.angle, v => { this.angle = v; }, v => `${Math.round(v)}°`),
        mk("Share of expert 1 ", .02, .98, .01, () => this.share, v => { this.share = v; }, v => `${Math.round(100 * v)}%`),
      ];
      this.result = el("p", "nf-edr-result");
      this.append(bar, panes, sliders, this.result);
      let drag = false;
      const c = this.geo.canvas;
      c.addEventListener("pointerdown", ev => { drag = true; c.setPointerCapture(ev.pointerId); this.dragTo(ev); });
      c.addEventListener("pointermove", ev => { if (drag) this.dragTo(ev); });
      c.addEventListener("lostpointercapture", () => { drag = false; });
      this.update();
    }
    set(angle, share) { this.angle = angle; this.share = share; this.update(); }
    dragTo(ev) {
      const r = this.geo.canvas.getBoundingClientRect(), [ox, oy] = this.origin;
      const a = Math.atan2(-(ev.clientY - r.top - oy), ev.clientX - r.left - ox) * 180 / Math.PI;
      this.angle = clamp(a, 0, 90);
      this.update();
    }
    compute() {
      const p1 = this.share, p2 = 1 - p1, cs = Math.cos(this.angle * Math.PI / 180);
      const off = Math.sqrt(p1 * p2) * cs;
      const disc = Math.sqrt(((p1 - p2) / 2) ** 2 + off ** 2);
      const lam = [.5 + disc, .5 - disc].map(v => Math.max(v, 0));
      const H = -lam.reduce((s, l) => s + (l > 1e-12 ? l * Math.log(l) : 0), 0);
      return {S: [[p1, off], [off, p2]], lam, edr: Math.exp(H), cs};
    }
    update() {
      this.syncs.forEach(f => f());
      this.r = this.compute();
      this.result.replaceChildren("EDR = exp(entropy of p) = ", el("strong", "", this.r.edr.toFixed(2)));
      this.geo.draw(); this.mat.draw(); this.spec.draw();
    }
    drawGeo(c, w, h) {
      const R = Math.min(w, h) * .62, ox = w * .2, oy = h * .8;
      this.origin = [ox, oy];
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.arc(ox, oy, R, -Math.PI / 2, 0); c.stroke();
      const a = this.angle * Math.PI / 180;
      const w1 = 1.2 + 7 * this.share, w2 = 1.2 + 7 * (1 - this.share);
      arrow(c, ox, oy, ox + R, oy, TEAL, w1);
      arrow(c, ox, oy, ox + R * Math.cos(a), oy - R * Math.sin(a), COPPER, w2);
      c.strokeStyle = INK; c.lineWidth = 1;
      c.beginPath(); c.arc(ox, oy, R * .28, -a, 0); c.stroke();
      c.textAlign = "left"; c.textBaseline = "middle";
      halo(c, `${Math.round(this.angle)}°`, ox + R * .32 * Math.cos(a / 2), oy - R * .32 * Math.sin(a / 2), INK);
      halo(c, "e₁", ox + R + 6, oy + 12, TEAL, "bold");
      halo(c, "e₂", ox + (R + 12) * Math.cos(a), oy - (R + 12) * Math.sin(a), COPPER, "bold");
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "bottom";
      c.fillText("thickness: share of images", 4, h - 2);
    }
    drawMat(c, w, h) {
      const S = this.r.S, s = Math.min(w, h) * .34, x0 = (w - 2 * s) / 2, y0 = (h - 2 * s) / 2 - 6;
      const cols = [[TEAL, null], [null, COPPER]];
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const v = S[i][j], x = x0 + j * s, y = y0 + i * s;
        c.globalAlpha = .1 + .85 * clamp(v / .98, 0, 1);
        c.fillStyle = cols[i][j] || INK;
        c.fillRect(x + 2, y + 2, s - 4, s - 4);
        c.globalAlpha = 1;
        c.fillStyle = v > .45 ? "#fff" : INK; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(v.toFixed(2), x + s / 2, y + s / 2);
      }
    }
    drawSpec(c, w, h) {
      const lam = this.r.lam, bw = w * .22, base = h * .8, top = h * .14;
      lam.forEach((l, j) => {
        const x = w * (.3 + .4 * j) - bw / 2, hh = (base - top) * l;
        c.globalAlpha = 1; c.fillStyle = j === 0 ? INK : GREY;
        c.fillRect(x, base - hh, bw, hh);
        c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "bottom";
        c.fillText(l.toFixed(2), x + bw / 2, base - hh - 3);
        c.fillStyle = MUTED; c.textBaseline = "top";
        c.fillText(`p${j ? "₂" : "₁"}`, x + bw / 2, base + 4);
      });
      c.strokeStyle = LINE; c.beginPath(); c.moveTo(w * .08, base); c.lineTo(w * .92, base); c.stroke();
    }
  }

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
      const hwrap = el("div", "nf-stage nf-hist-wrap");
      main.append(bar, wrap, hwrap, this.topBox);
      layout.append(main, side);
      this.append(layout);
      this.view = stage(wrap, "nf-3d", (c, w, h) => this.render(c, w, h));
      this.histView = stage(hwrap, "nf-hist", (c, w, h) => this.renderHist(c, w, h));
      this.histView.canvas.setAttribute("role", "img");
      this.histView.canvas.setAttribute("aria-label", "Histogram of the neuron's activation over all training images on a log scale; each bar is split by the experts its images are assigned to.");
      const cv = this.view.canvas;
      cv.tabIndex = 0;
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", `A rotatable 3-D view: a map of image embeddings on the floor; images with activation above ${D.umap3d.min_sigma} standard deviations rise to their activation, colored by expert. A slider sets the number of experts.`);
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
      // slow turntable while the view is on screen; pointer or keyboard focus on the view pauses it
      this.paused = false;
      new IntersectionObserver(([e]) => { this.onscreen = e.isIntersecting; this.spin(); }, {threshold: .2}).observe(cv);
      const pause = p => { this.paused = p; this.spin(); };
      cv.addEventListener("pointerenter", () => pause(true));
      cv.addEventListener("pointerleave", () => pause(false));
      cv.addEventListener("focus", () => pause(true));
      cv.addEventListener("blur", () => pause(false));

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
      if (f.edr !== undefined) this.r2.append(" · EDR ", el("strong", "", f.edr.toFixed(2)));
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
      this.histView.draw();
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
      this.histView.draw();
    }
    spin() {
      if (this.spinReq || !this.onscreen || this.paused || reduced.matches) return;
      let last = performance.now();
      const tick = now => {
        this.spinReq = 0;
        if (!this.onscreen || this.paused) return;
        this.yaw += Math.min(now - last, 50) * 1.5e-4;      // about 40 s per turn
        last = now;
        if (this.fit) this.view.draw();
        this.spinReq = requestAnimationFrame(tick);
      };
      this.spinReq = requestAnimationFrame(tick);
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
    // Activation distribution of all training images (log count); each bar is split by the experts of its images.
    renderHist(c, w, h) {
      if (!this.fit || !this.data.hist) return;
      const Hd = this.data.hist, n = Hd.n, nb = n.length, f = this.fit;
      const L = 48, R = 8, T = 18, B = 24, pw = w - L - R, ph = h - T - B;
      const x0 = Hd.lo, x1 = Hd.lo + nb * Hd.w;
      const X = v => L + (v - x0) / (x1 - x0) * pw;
      const top = Math.log10(Math.max(...n) + 1);
      const Y = cnt => T + ph - Math.log10(cnt + 1) / top * ph;
      c.lineWidth = 1; c.strokeStyle = LINE; c.fillStyle = MUTED; c.textAlign = "right"; c.textBaseline = "middle";
      const cnt = v => v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v);
      for (let e = 0; 10 ** e <= Math.max(...n); e += 2) {
        const y = Y(10 ** e);
        c.beginPath(); c.moveTo(L, y); c.lineTo(w - R, y); c.stroke();
        c.fillText(cnt(10 ** e), L - 6, y);
      }
      c.textAlign = "right"; c.textBaseline = "alphabetic";
      c.fillText(w < 560 ? "images, log scale" : "images per 0.25σ bin, log scale", w - R, T - 6);
      const order = f.slot.map((s, k) => [s, k]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
      const bw = pw / nb;
      for (let b = 0; b < nb; b++) {
        const tot = n[b];
        if (!tot) continue;
        const colH = T + ph - Y(tot);
        let yb = T + ph;
        for (const k of order) {
          const v = f.hist[k][b];
          if (!v) continue;
          const hh = colH * v / tot;
          c.fillStyle = this.isolated < 0 || this.isolated === k ? PALETTE[f.slot[k] % PALETTE.length] : "#e6e2de";
          c.fillRect(L + b * bw + .5, yb - hh, Math.max(bw - 1, .5), hh);
          yb -= hh;
        }
      }
      // threshold of the raised points in the 3-D view
      const ms = this.data.umap3d.min_sigma, xs = X(ms);
      c.strokeStyle = INK; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(xs, T); c.lineTo(xs, T + ph); c.stroke();
      c.setLineDash([]);
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "alphabetic";
      c.fillText(w < 560 ? `3-D view: above ${ms}σ` : `raised in the 3-D view above ${ms}σ`, xs + 4, T - 6);
      c.textAlign = "center"; c.textBaseline = "top";
      for (let v = Math.ceil(x0 / 2) * 2; v <= x1; v += 2) c.fillText(`${v}σ`, X(v), T + ph + 5);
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
      const line = pts => { c.beginPath(); pts.forEach((q, j) => { const [x, y] = Pj(...q); j ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
      c.lineWidth = 1; c.strokeStyle = LINE; c.globalAlpha = 1;
      line([...corners, corners[0]].map(q => [...q, 0]));
      // Fade a back wall as it turns edge-on. Its opposite then comes into view.
      const facing = [-cy, sy, cy, -sy].map(d => ease(clamp(d / .2, 0, 1)));
      corners.forEach((q, i) => {
        const next = corners[(i + 1) % 4];
        c.globalAlpha = Math.max(facing[i], facing[(i + 3) % 4]);
        line([[...q, 0], [...q, H]]);
        c.globalAlpha = .55 * facing[i];
        for (let v = 2; v <= this.zTop; v += 2) line([[...q, z(v)], [...next, z(v)]]);
      });
      // Follow the left silhouette, sliding along an edge as its two
      // corners exchange order. The anchor stays on the box perimeter.
      const edge = d => 2 * ease(clamp(.5 + d / .52, 0, 1)) - 1;
      const left = [-hx * edge(cy), hy * edge(sy)];
      c.globalAlpha = .75;
      line([[...left, 0], [...left, H]]);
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
  customElements.define("pfad-edr", EDR);
})();
