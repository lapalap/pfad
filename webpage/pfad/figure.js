(() => {
  // A fixed cloud of points that looks unstructured. Two collimated lights sweep in from oblique angles;
  // when a light lines up with the direction one group of points varies least along, that group's shadow
  // snaps into a silhouette on the wall (a vehicle, then a dog). Those points then take the light's colour.
  // An illustration of PFAD: each light stands in for one expert's direction in the embedding space.
  const TAU = 2 * Math.PI;
  const ink = "#49423d", amber = "#b36332", teal = "#357981", line = "#d5d0cc", wash = "#f8f7f5";
  const deepAmber = "#93491f", deepTeal = "#27626a";
  const WALL = 112;          // walls sit at x = WALL (dog) and y = WALL (vehicle)
  const FRONT = -96;         // the floor and walls extend to here
  const HEIGHT = 92;         // wall height
  const SPREAD = 46;         // depth spread of each group along its light
  const START_ANGLE = 0.62;  // lights start this far (radians) from the revealing direction
  const LAMP = 150;          // lamp distance from the centre of the cloud
  const CELL = 2.0;          // shadow raster cell (world units)
  const STEPS = [
    [0, "Each point is an image, placed by its embedding. Together they look like noise."],
    [2.1, "A light from one direction: its shadow is still a blur…"],
    [4.6, "…until the direction lines up, and one group of images casts a vehicle."],
    [7.7, "A second direction reveals another group: dogs."],
    [11.6, "Two directions, two experts. Grey points are left unexplained."],
  ];
  const END = 12.6;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (time, start, end) => {
    const t = clamp((time - start) / (end - start), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const mixColor = (a, b, t) => {
    const p = (c, i) => parseInt(c.slice(i, i + 2), 16);
    return "#" + [1, 3, 5].map(i => Math.round(mix(p(a, i), p(b, i), t)).toString(16).padStart(2, "0")).join("");
  };

  function circle(cx, cy, r) {
    const path = new Path2D();
    path.arc(cx, cy, r, 0, TAU);
    return path;
  }

  function makeCloud() {
    // vehicle: body, cabin with two windows, wheels under arches (tested as a union, so overlaps are safe)
    const car = {
      solid: [new Path2D("M10 58 L150 58 Q158 58 158 66 L158 78 Q158 82 154 82 L6 82 Q2 82 2 77 L2 67 Q2 58 10 58 Z"),
              new Path2D("M34 59 L56 36 Q59 33 65 33 L105 33 Q111 33 115 37 L136 59 Z")],
      holes: [new Path2D("M47 56 L62 40 L82 40 L82 56 Z"), new Path2D("M88 40 L104 40 L121 56 L88 56 Z"),
              circle(38, 82, 15), circle(124, 82, 15)],
      wheels: [circle(38, 84, 11.5), circle(124, 84, 11.5)],
    };
    const dog = new Path2D("M5 38 Q13 39 22 48 Q34 55 42 51 Q55 46 78 47 L97 47 Q105 44 111 33 L115 27 Q117 19 123 22 L132 24 Q137 24 139 31 L152 35 Q154 39 149 42 L137 45 Q135 53 130 58 L123 64 L119 87 L121 92 L114 92 Q111 91 111 86 L110 71 L105 85 L105 91 L98 91 L98 84 L101 67 Q86 72 69 68 L61 67 Q62 73 55 80 L54 91 L46 91 L46 80 L49 72 L40 77 L35 90 L27 90 L31 77 Q35 71 36 62 Q23 61 14 52 Q7 46 5 38 Z");
    const mask = document.createElement("canvas").getContext("2d");
    let seed = 417;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random());
    const depth = () => clamp(normal() * SPREAD, -1.9 * SPREAD, 1.9 * SPREAD);
    const has = (path, x, y) => mask.isPointInPath(path, x, y, "evenodd");
    const inCar = (x, y) => car.wheels.some(w => has(w, x, y)) ||
      (car.solid.some(q => has(q, x, y)) && !car.holes.some(q => has(q, x, y)));
    function inside(test, box, bottom, stretch) {
      for (;;) {
        const px = mix(box[0], box[1], random()), py = mix(box[2], box[3], random());
        if (test(px, py)) return [(px - 80) * stretch, (bottom - py) * 1.12];
      }
    }
    const points = [];
    const add = (x, y, z, group) => points.push({x, y, z, group, size: .5 + random() * .65, band: Math.floor(random() * 4)});
    for (let i = 0; i < 3400; i++) { const [u, z] = inside(inCar, [1, 159, 32, 96], 96, 1.1); add(u, depth(), z, 0); }
    for (let i = 0; i < 3400; i++) { const [u, z] = inside((x, y) => has(dog, x, y), [4, 155, 20, 93], 93, 1); add(depth(), -u, z, 1); }
    for (let i = 0; i < 520; i++) add(normal() * 46, normal() * 46, 6 + random() * 62, 2);
    return points;
  }

  // Shadows are rasterised: count the points falling in each cell of the wall, blur lightly, and map density to
  // opacity with a soft threshold. A misaligned light spreads each group thin (a pale smear); an aligned one
  // stacks it into a solid silhouette.
  function makeShadow(range, color) {
    const cols = Math.ceil((range[1] - range[0]) / CELL), rows = Math.ceil(HEIGHT / CELL);
    const canvas = document.createElement("canvas");
    canvas.width = cols; canvas.height = rows;
    const c = canvas.getContext("2d");
    const image = c.createImageData(cols, rows);
    const count = new Float32Array(cols * rows), tmp = new Float32Array(cols * rows);
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    function accumulate(us, zs) {
      count.fill(0);
      for (let i = 0; i < us.length; i++) {
        const col = Math.floor((us[i] - range[0]) / CELL), row = rows - 1 - Math.floor(zs[i] / CELL);
        if (col >= 0 && col < cols && row >= 0 && row < rows) count[row * cols + col] += 1;
      }
      for (let pass = 0; pass < 3; pass++) {          // separable 3-tap blur, three passes
        for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
          const i = r * cols + q;
          tmp[i] = (count[i] * 2 + (q > 0 ? count[i - 1] : 0) + (q < cols - 1 ? count[i + 1] : 0)) / 4;
        }
        for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
          const i = r * cols + q;
          count[i] = (tmp[i] * 2 + (r > 0 ? tmp[i - cols] : 0) + (r < rows - 1 ? tmp[i + cols] : 0)) / 4;
        }
      }
      return count;
    }
    return {
      cols, rows, canvas, accumulate,
      paint(reference) {
        const d = image.data;
        for (let i = 0; i < count.length; i++) {
          const x = count[i] / reference;
          const solid = clamp((x - .30) / .34, 0, 1);
          const a = .62 * solid * solid * (3 - 2 * solid) + .10 * Math.min(x / .30, 1);
          d[4 * i] = rgb[0]; d[4 * i + 1] = rgb[1]; d[4 * i + 2] = rgb[2]; d[4 * i + 3] = 255 * a;
        }
        c.putImageData(image, 0, 0);
      },
    };
  }

  class Projection extends HTMLElement {
    connectedCallback() {
      if (this.firstElementChild) return;
      const canvas = document.createElement("canvas");
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "A cloud of grey points that looks random sits in the corner of a room. A copper light sweeps toward one wall until the cloud's shadow there becomes a vehicle, and the points that formed it turn copper. A teal light then does the same on the other wall, revealing a dog. Drag or use the arrow keys to turn the scene; Space pauses.");
      const bar = document.createElement("div");
      bar.className = "projection-bar";
      const step = document.createElement("p");
      step.className = "projection-step";
      step.setAttribute("aria-hidden", "true");
      const replay = document.createElement("button");
      replay.type = "button";
      replay.textContent = "Replay";
      bar.append(step, replay);
      this.append(canvas, bar);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const points = makeCloud();
      const groups = [0, 1, 2].map(g => [0, 1, 2, 3].map(b => points.filter(p => p.group === g && p.band === b)));
      const us = new Float32Array(points.length), zs = Float32Array.from(points, p => p.z);
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      let time = reduced.matches ? END : 0, paused = false;
      let yaw = Math.PI / 4, pitch = .3, userYaw = 0, userPitch = 0, targetYaw = 0, targetPitch = 0;
      let drag = null, frame = 0, last = null, visible = false, stepIndex = -1;

      function view() {
        const a = yaw + userYaw + .07 * Math.sin(time * .32), e = clamp(pitch + userPitch, .12, .55);
        const v = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), -Math.sin(e)];
        const n = Math.hypot(v[0], v[1]);
        const r = [v[1] / n, -v[0] / n, 0];
        const u = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
        return (x, y, z) => [x * r[0] + y * r[1] + z * r[2], -(x * u[0] + y * u[1] + z * u[2])];
      }

      // Light k travels along d = (sin φ, cos φ, 0) toward the wall y = WALL (k = 0, vehicle) or, with x and y
      // swapped, toward x = WALL (k = 1, dog). Its shadow coordinate on the wall is across + (WALL - along)·tan φ.
      const lights = [
        {color: amber, deep: deepAmber, on: [1.9, 2.7], sweep: [2.7, 6.0], tint: [5.6, 6.9], label: "vehicle expert"},
        {color: teal, deep: deepTeal, on: [6.8, 7.6], sweep: [7.6, 10.9], tint: [10.5, 11.8], label: "dog expert"},
      ];
      const coords = (k, p) => k === 0 ? [p.x, p.y] : [-p.y, p.x];         // [across, along] for light k
      const toWorld = (k, across, along, z) => k === 0 ? [across, along, z] : [along, -across, z];
      lights.forEach((L, k) => {
        L.range = k === 0 ? [FRONT, WALL] : [-WALL, -FRONT];
        L.raster = makeShadow(L.range, L.deep);
        points.forEach((p, i) => { us[i] = coords(k, p)[0]; });
        const aligned = L.raster.accumulate(us, zs);
        const filled = Array.from(aligned).filter(v => v > 0).sort((a, b) => a - b);
        L.reference = filled[Math.floor(.85 * filled.length)];
      });

      function draw() {
        const w = canvas.width, h = canvas.height;
        if (!w || !h) return;
        const P = view();
        const corners = [[FRONT, WALL, 0], [WALL, WALL, 0], [WALL, FRONT, 0], [FRONT, FRONT, 0],
          [FRONT, WALL, HEIGHT], [WALL, WALL, HEIGHT], [WALL, FRONT, HEIGHT],
          [0, -LAMP, 43], [-LAMP, 0, 43]].map(c => P(...c));
        const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
        const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
        const scale = Math.min(w / (bw * 1.04), h / (bh * 1.08));
        const ox = w / 2 - scale * (Math.max(...xs) + Math.min(...xs)) / 2;
        const oy = h / 2 - scale * (Math.max(...ys) + Math.min(...ys)) / 2;
        ctx.resetTransform();
        ctx.clearRect(0, 0, w, h);
        ctx.setTransform(scale, 0, 0, scale, ox, oy);
        const poly = (pts, fill, stroke) => {
          ctx.beginPath();
          pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
          ctx.closePath();
          if (fill) { ctx.fillStyle = fill; ctx.fill(); }
          if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = .5 / scale * devicePixelRatio; ctx.stroke(); }
        };

        // room: floor and two back walls
        ctx.globalAlpha = 1;
        poly([[FRONT, FRONT, 0], [WALL, FRONT, 0], [WALL, WALL, 0], [FRONT, WALL, 0]].map(c => P(...c)), wash, line);
        const wallFrames = [
          [[FRONT, WALL, 0], [WALL, WALL, 0], [WALL, WALL, HEIGHT], [FRONT, WALL, HEIGHT]],
          [[WALL, WALL, 0], [WALL, FRONT, 0], [WALL, FRONT, HEIGHT], [WALL, WALL, HEIGHT]],
        ];
        wallFrames.forEach(f => poly(f.map(c => P(...c)), "#fbfaf9", line));
        ctx.globalAlpha = .45;
        ctx.strokeStyle = line;
        ctx.lineWidth = .35 / scale * devicePixelRatio;
        ctx.beginPath();
        for (let s = FRONT + 26; s < WALL; s += 26) {
          let a = P(s, FRONT, 0), b = P(s, WALL, 0); ctx.moveTo(...a); ctx.lineTo(...b);
          a = P(FRONT, s, 0); b = P(WALL, s, 0); ctx.moveTo(...a); ctx.lineTo(...b);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;

        // shadows and beams
        lights.forEach((L, k) => {
          const power = ease(time, ...L.on);
          if (!power) return;
          const phi = START_ANGLE * (1 - ease(time, ...L.sweep));
          const tan = Math.tan(phi), dir = [Math.sin(phi), Math.cos(phi)];
          // the wall in its own coordinates: across axis and height
          const O = P(...toWorld(k, 0, WALL, 0)), A = P(...toWorld(k, 1, WALL, 0)), Z = P(...toWorld(k, 0, WALL, 1));
          ctx.save();
          ctx.transform(A[0] - O[0], A[1] - O[1], Z[0] - O[0], Z[1] - O[1], O[0], O[1]);
          ctx.beginPath();
          ctx.rect(k === 0 ? FRONT : -WALL, 0, WALL - FRONT, HEIGHT);
          ctx.clip();
          // lit patch where the beam meets the wall
          const lit = ctx.createRadialGradient(0, 44, 6, 0, 44, 95);
          lit.addColorStop(0, L.color + "24");
          lit.addColorStop(1, L.color + "00");
          ctx.globalAlpha = power;
          ctx.fillStyle = lit;
          ctx.fillRect(L.range[0], 0, L.range[1] - L.range[0], HEIGHT);
          points.forEach((p, i) => { const [across, along] = coords(k, p); us[i] = across + (WALL - along) * tan; });
          L.raster.accumulate(us, zs);
          L.raster.paint(L.reference);
          ctx.save();
          ctx.scale(1, -1);
          ctx.imageSmoothingEnabled = true;
          ctx.globalAlpha = power;
          ctx.drawImage(L.raster.canvas, L.range[0], -HEIGHT, L.raster.cols * CELL, L.raster.rows * CELL);
          ctx.restore();
          const settled = ease(time, L.tint[0], L.tint[1]);
          if (settled) {
            ctx.globalAlpha = settled;
            ctx.transform(1, 0, 0, -1, 0, 0);
            ctx.fillStyle = L.deep;
            ctx.font = "italic 11px Pagella, Palatino, Georgia, serif";
            ctx.textAlign = "center";
            ctx.fillText(L.label, 0, -HEIGHT + 12);
          }
          ctx.restore();

          // the beam: a soft wedge in the horizontal plane through the lamp, widening toward the wall
          const lampAt = (dist, across) => toWorld(k, -dist * dir[0] + across * dir[1], -dist * dir[1] - across * dir[0], 43);
          const lamp = P(...lampAt(LAMP, 0));
          const reach = (WALL + 0) / Math.max(dir[1], .2);       // distance from the cloud centre to the wall
          const wedge = [P(...lampAt(LAMP, -3)), P(...lampAt(LAMP, 3)), P(...lampAt(-reach, 70)), P(...lampAt(-reach, -70))];
          const wallMid = P(...lampAt(-reach, 0));
          const g = ctx.createLinearGradient(lamp[0], lamp[1], wallMid[0], wallMid[1]);
          g.addColorStop(0, L.color + "40");
          g.addColorStop(.55, L.color + "14");
          g.addColorStop(1, L.color + "00");
          ctx.globalAlpha = power;
          poly(wedge, g, null);
          L.lamp = lamp;
          L.power = power;
        });

        // the cloud
        groups.forEach((bands, g) => {
          const L = lights[g];
          const tint = L ? ease(time, ...L.tint) : 0;
          ctx.fillStyle = L ? mixColor(ink, L.color, tint) : ink;
          bands.forEach((group, band) => {
            ctx.beginPath();
            for (const p of group) {
              const [sx, sy] = P(p.x, p.y, p.z);
              ctx.rect(sx - p.size / 2, sy - p.size / 2, p.size, p.size);
            }
            ctx.globalAlpha = (.26 + .13 * band) * (L ? mix(1, 1.35, tint) : mix(1, .75, ease(time, 11, 12.5)));
            ctx.fill();
          });
        });

        // lamps
        lights.forEach(L => {
          if (!L.power) return;
          const [x, y] = L.lamp;
          ctx.globalAlpha = L.power * .16;
          ctx.fillStyle = L.color;
          ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fill();
          ctx.globalAlpha = L.power;
          ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
        });
        ctx.globalAlpha = 1;

        const index = STEPS.reduce((acc, [t], i) => time >= t ? i : acc, 0);
        if (index !== stepIndex) { stepIndex = index; step.textContent = STEPS[index][1]; }
      }

      function convexHull(pts) {
        const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const half = list => {
          const out = [];
          for (const p of list) {
            while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
            out.push(p);
          }
          return out;
        };
        const lower = half(s), upper = half(s.reverse());
        return lower.slice(0, -1).concat(upper.slice(0, -1));
      }

      function schedule() {
        if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
      }
      function tick(now) {
        frame = 0;
        if (!visible || document.hidden) { last = null; return; }
        const dt = last === null ? 0 : Math.min((now - last) / 1000, .1);
        last = now;
        if (!paused && !reduced.matches) time += dt;
        const follow = reduced.matches ? 1 : -Math.expm1(-dt * 14);
        userYaw = mix(userYaw, targetYaw, follow);
        userPitch = mix(userPitch, targetPitch, follow);
        draw();
        const settling = Math.abs(targetYaw - userYaw) + Math.abs(targetPitch - userPitch) > .0005;
        if ((!paused && !reduced.matches) || settling) schedule();
        else last = null;
      }
      function resize() {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(devicePixelRatio || 1, 2);
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        draw();
      }
      function turn(horizontal, vertical) {
        targetYaw = clamp(targetYaw + horizontal, -.55, .55);
        targetPitch = clamp(targetPitch + vertical, -.16, .22);
        schedule();
      }
      replay.onclick = () => { time = 0; paused = false; last = null; schedule(); };
      canvas.onpointerdown = event => {
        if (!event.isPrimary || event.button !== 0) return;
        drag = {x: event.clientX, y: event.clientY};
        canvas.setPointerCapture(event.pointerId);
      };
      canvas.onpointermove = event => {
        if (!drag || !event.isPrimary) return;
        const rect = canvas.getBoundingClientRect();
        turn((event.clientX - drag.x) * 2.2 / rect.width, (event.clientY - drag.y) * .003);
        drag = {x: event.clientX, y: event.clientY};
      };
      canvas.onlostpointercapture = () => { drag = null; };
      canvas.onkeydown = event => {
        const move = {ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, -.04], ArrowDown: [0, .04]}[event.key];
        if (move) { event.preventDefault(); turn(...move); }
        else if (event.code === "Space") {
          event.preventDefault();
          if (!event.repeat) { paused = !paused; last = null; schedule(); }
        }
      };
      new ResizeObserver(resize).observe(canvas);
      new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = null; schedule(); }).observe(canvas);
      document.addEventListener("visibilitychange", () => { last = null; schedule(); });
      reduced.addEventListener("change", () => { if (reduced.matches) { time = END; draw(); } });
      resize();
    }
  }
  customElements.define("pfad-projection", Projection);
})();
