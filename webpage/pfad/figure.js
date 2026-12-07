/* A point belongs to the sculpture when it belongs to both side-view masks.
   Orthographic projection along either light axis then recovers that outline. */
(() => {
  const theme = document.querySelector("#theme");
  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    theme.textContent = dark ? "Light theme" : "Dark theme";
    document.dispatchEvent(new Event("pfad-theme"));
  }
  let dark = true;
  try { dark = localStorage.getItem("pfad-theme") !== "light"; } catch {}
  setTheme(dark);
  theme.hidden = false;
  theme.onclick = () => {
    const next = document.documentElement.dataset.theme !== "dark";
    setTheme(next);
    try { localStorage.setItem("pfad-theme", next ? "dark" : "light"); } catch {}
  };

  function sampleSculpture() {
    const mask = document.createElement("canvas").getContext("2d");
    const van = new Path2D("M7 67 L8 32 Q8 25 15 24 L96 24 Q104 24 110 30 L128 48 L147 53 Q154 56 154 66 L154 76 L143 78 A14 14 0 0 1 115 78 L53 78 A14 14 0 0 1 25 78 L10 76 Q5 75 7 67 Z M16 31 H70 V46 H16 Z M78 31 H98 Q102 31 106 36 L116 46 H78 Z");
    const dog = new Path2D("M5 38 Q13 39 22 48 Q34 55 42 51 Q55 46 78 47 L97 47 Q105 44 111 33 L115 27 Q117 19 123 22 L132 24 Q137 24 139 31 L152 35 Q154 39 149 42 L137 45 Q135 53 130 58 L123 64 L119 87 L121 92 L114 92 Q111 91 111 86 L110 71 L105 85 L105 91 L98 91 L98 84 L101 67 Q86 72 69 68 L61 67 Q62 73 55 80 L54 91 L46 91 L46 80 L49 72 L40 77 L35 90 L27 90 L31 77 Q35 71 36 62 Q23 61 14 52 Q7 46 5 38 Z");
    const bins = 80, levels = 48;
    function slice(path, top) {
      return Array.from({length: levels}, (_, h) => Array.from({length: bins}, (_, u) =>
        mask.isPointInPath(path, (u + .5) * 160 / bins, 92 - (h + .5) * (92 - top) / levels, "evenodd")));
    }
    const a = slice(van, 24), b = slice(dog, 22);
    const inside = (x,y,h) => a[h]?.[x] && b[h]?.[y];
    let seed = 417;
    function random() {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const points = [];
    for (let h=0; h<levels; h++) {
      for (let x=0; x<bins; x++) {
        for (let y=0; y<bins; y++) {
          if (!inside(x,y,h) || (inside(x+1,y,h) && inside(x,y+1,h) && inside(x,y,h+1))) continue;
          if (random() > .21) continue;
          // A separate schematic 1-D histogram is paired with the surface samples for the morph.
          const normal = Math.sqrt(-2*Math.log(1-random())) * Math.cos(2*Math.PI*random());
          const column = Math.max(-21, Math.min(21, Math.round(normal*7)));
          points.push({
            x:(x+random()-40)*1.95, y:(y+random()-40)*1.7, z:(h+random()-20)*1.42,
            hx:370+column*6.3+(random()-.5)*3.2,
            hy:155-random()*94*Math.exp(-.5*(column/7)**2),
            tone:random(), size:random()
          });
        }
      }
    }
    return points;
  }

  const modes = [
    {name:"Activation", lights:[0,0], text:"Each image gives one number. The distribution shows how often each response occurs."},
    {name:"Vehicle light", lights:[1,0], text:"One projection reveals vehicles, which dominate this neuron’s strongest responses."},
    {name:"Dog light", lights:[0,1], text:"The other projection reveals dogs, which recur at intermediate activations."},
    {name:"Both lights", lights:[1,1], text:"The two shadows come from the same object. Both groups of images activate the same neuron."}
  ];
  const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
  const mix = (x,y,t) => x+(y-x)*t;

  class Projection extends HTMLElement {
    connectedCallback() {
      if (this.childElementCount) return;
      this.innerHTML = `
        <div class="projection-view">
          <canvas tabindex="0" role="img" aria-label="Shadow sculpture. Drag or use the left and right arrow keys to turn the view."></canvas>
          <div class="projection-controls">
            <div class="projection-modes" role="group" aria-label="Projection views"></div>
            <button type="button" class="projection-open">Explore figure ↗</button>
          </div>
          <div class="projection-description" aria-live="polite"></div>
        </div>
        <dialog class="projection-dialog" aria-label="Explore the shadow sculpture">
          <button type="button" class="projection-close">Close ×</button>
          <h2>One neuron, two projections</h2>
          <p>Choose a light, then drag or use the arrow keys to turn the sculpture.</p>
        </dialog>`;
      const view = this.querySelector(".projection-view"), canvas = view.querySelector("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) { view.textContent = "Two lights project one sculpture onto vehicle and dog silhouettes."; return; }
      const buttons = modes.map(({name},i) => {
        const button = document.createElement("button");
        button.type = "button"; button.textContent = name;
        button.onclick = () => choose(i, true);
        view.querySelector(".projection-modes").append(button);
        return button;
      });
      const description = view.querySelector(".projection-description");
      const dialog = this.querySelector("dialog"), open = view.querySelector(".projection-open");
      const points = sampleSculpture();
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      let mode = 0, lights = [0,0], target = [0,0], angle = Math.PI/4;
      let animation = 0, last = 0, elapsed = 0, intro = !reduced.matches, visible = false;
      let cssWidth = 0, cssHeight = 0, colors;
      function palette() {
        const dark = document.documentElement.dataset.theme === "dark";
        colors = dark ? {ink:"#dfd7cd", muted:"#ada4a1", wire:"#a49b92", a:"#efb47e", b:"#9fc2cc"} :
          {ink:"#433d38", muted:"#665e59", wire:"#77716b", a:"#a15424", b:"#437282"};
        draw();
      }
      function choose(index, manual) {
        if (manual) intro = false;
        mode = index; target = modes[index].lights;
        buttons.forEach((button,i) => button.setAttribute("aria-pressed", i === index));
        description.textContent = modes[index].text;
        if (reduced.matches) lights = [...target];
        draw(); schedule();
      }
      function project(x,y,z) {
        return [370 + x*Math.cos(angle) - y*Math.sin(angle), 109 + .29*(x*Math.sin(angle) + y*Math.cos(angle)) - z];
      }
      function draw() {
        if (!colors || !cssWidth) return;
        const frameWidth = cssWidth < 500 ? 520 : 740;
        const scale = canvas.width / frameWidth;
        ctx.setTransform(scale,0,0,scale,(canvas.width-740*scale)/2,(canvas.height-250*scale)/2);
        ctx.clearRect(0,-150,740,550);
        const [a,b] = lights, solid = Math.max(a,b);
        function stroke(points,color,alpha,width=.7) {
          ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
          points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));ctx.stroke();
        }
        function dot(x,y,r,color,alpha) {
          ctx.globalAlpha=alpha;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
        }
        function label(pos,text,color,alpha) {
          ctx.globalAlpha=alpha;ctx.fillStyle=color;ctx.textAlign="center";
          ctx.font=(cssWidth < 500 ? 15 : 12)+"px ui-monospace, Menlo, monospace";ctx.fillText(text,...pos);
        }
        if (solid>.002) {
          // Faint rings keep the common coordinate frame visible as the view turns.
          for (const radius of [68,104,144]) {
            const ring = Array.from({length:73},(_,i) => project(radius*Math.cos(i*Math.PI/36),radius*Math.sin(i*Math.PI/36),-34));
            stroke(ring,colors.wire,.22*solid);
          }
        }
        for (let axis=0; axis<2; axis++) {
          const amount = lights[axis];
          if (amount<.002) continue;
          const color = axis ? colors.b : colors.a;
          const source = axis ? project(-232,0,9) : project(0,-232,9);
          for (let j=0;j<7;j++) {
            const p=points[Math.floor(points.length*(j+.5)/7)];
            const wall=axis ? project(229,p.y,p.z) : project(p.x,229,p.z);
            stroke([source,project(p.x,p.y,p.z),wall],color,amount*.28);
          }
          dot(...source,6.1,color,amount*.23); dot(...source,2.1,color,amount);
          label([source[0],source[1]-12],axis?"Light B":"Light A",color,amount);
          // Project the same sampled surface along each orthogonal light axis.
          for (const p of points) {
            const [x,y]=axis ? project(229,p.y,p.z) : project(p.x,229,p.z);
            dot(x,y,.72+p.size*.74,color,amount*(.31+.46*p.tone));
          }
          const legend=axis ? project(229,0,-60) : project(0,229,-60);
          label(legend,axis?"Dog":"Vehicle",color,amount);
        }
        for (const p of points) {
          const [sx,sy]=project(p.x,p.y,p.z);
          const x=mix(p.hx,sx,solid), y=mix(p.hy,sy,solid);
          const color = p.tone < a*.32 ? colors.a : p.tone > 1-b*.32 ? colors.b : colors.ink;
          dot(x,y,.7+p.size*.62,color,.36+.44*p.tone);
          if(p.size>.986) {
            dot(x,y,3.8,color,.27);
            dot(x,y,1.35,color,.92);
          }
        }
        stroke([[219,161],[521,161]],colors.wire,1-solid);
        label([370,185],"Scalar activation →",colors.muted,1-solid);
        ctx.globalAlpha=1;
      }
      function tick(now) {
        animation=0;
        if (!visible || document.hidden) {last=0;return;}
        const delta=last ? Math.min((now-last)/1000,.08) : 0;
        last=now;elapsed+=delta;
        if (intro && mode===0 && elapsed>2.2) choose(1,false);
        if (intro && elapsed>4.9) {intro=false;choose(3,false);}
        lights=lights.map((value,i)=>{
          const next=mix(value,target[i],1-Math.exp(-delta*5));
          return Math.abs(target[i]-next)<.002 ? target[i] : next;
        });
        draw();
        if (intro || lights.some((x,i)=>x!==target[i])) schedule();
        else last=0;
      }
      function schedule() {
        if (!animation && visible && !document.hidden) animation=requestAnimationFrame(tick);
      }
      function resize() {
        const rect=canvas.getBoundingClientRect();
        cssWidth=rect.width;cssHeight=rect.height;
        const dpr=Math.min(devicePixelRatio || 1,2);
        canvas.width=Math.round(cssWidth*dpr);canvas.height=Math.round(cssHeight*dpr);
        draw();
      }
      function turn(amount) {
        intro=false;
        angle=clamp(angle+amount,.42,1.13);
        draw();
      }
      let dragX=null;
      canvas.onpointerdown = event => {
        if (mode===0) return;
        dragX=event.clientX;canvas.setPointerCapture(event.pointerId);
      };
      canvas.onpointermove = event => {
        if (dragX===null) return;
        turn((event.clientX-dragX)*.004);dragX=event.clientX;
      };
      canvas.onlostpointercapture=()=>{dragX=null;};
      canvas.onkeydown=event=>{
        if (!["ArrowLeft","ArrowRight"].includes(event.key)) return;
        event.preventDefault();turn(event.key==="ArrowLeft" ? -.06 : .06);
      };
      open.onclick=()=>{
        dialog.showModal();dialog.append(view);dialog.querySelector("button").focus();
        resize();
      };
      dialog.querySelector(".projection-close").onclick=()=>dialog.close();
      dialog.onclose=()=>{this.prepend(view);resize();open.focus({preventScroll:true});};
      new ResizeObserver(resize).observe(canvas);
      new IntersectionObserver(([entry])=>{
        visible=entry.isIntersecting;last=0;schedule();
      }).observe(canvas);
      document.addEventListener("visibilitychange",()=>{last=0;schedule();});
      document.addEventListener("pfad-theme",palette);
      reduced.addEventListener("change",()=>{if(reduced.matches) choose(intro ? 3 : mode,true);});
      palette();resize();choose(reduced.matches ? 3 : 0,false);
    }
  }
  customElements.define("pfad-projection",Projection);
})();
