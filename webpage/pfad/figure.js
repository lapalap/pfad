(() => {
  const TAU = 2 * Math.PI;
  const START_ANGLE = Math.PI / 4;
  const ORBIT_START = 7.8;
  const colors = { ink: "#48423d", car: "#b06032", dog: "#397982", guide: "#88817a" };
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const mix = (a, b, t) => a + (b - a) * t;
  function fade(time, start, end) {
    const t = clamp((time - start) / (end - start), 0, 1);
    return t * t * (3 - 2 * t);
  }
  const gaussian = x => Math.exp(-.5 * x * x);

  // The sculpture is the intersection of two extruded side views. Both
  // projections and all six sides of the rotating surface use these masks.
  function makeSculpture() {
    const car = new Path2D("M4 65 Q4 60 11 58 L31 53 L52 32 Q56 28 66 28 L91 28 Q100 28 110 37 L127 50 L149 53 Q156 54 156 61 L156 72 Q156 76 149 76 L139 76 A13 13 0 0 1 113 76 L48 76 A13 13 0 0 1 22 76 L9 76 Q3 76 4 70 Z M42 52 L58 36 Q60 34 66 34 L76 34 L76 51 Z M82 34 L91 34 Q97 34 103 40 L116 50 L82 51 Z");
    const dog = new Path2D("M5 38 Q13 39 22 48 Q34 55 42 51 Q55 46 78 47 L97 47 Q105 44 111 33 L115 27 Q117 19 123 22 L132 24 Q137 24 139 31 L152 35 Q154 39 149 42 L137 45 Q135 53 130 58 L123 64 L119 87 L121 92 L114 92 Q111 91 111 86 L110 71 L105 85 L105 91 L98 91 L98 84 L101 67 Q86 72 69 68 L61 67 Q62 73 55 80 L54 91 L46 91 L46 80 L49 72 L40 77 L35 90 L27 90 L31 77 Q35 71 36 62 Q23 61 14 52 Q7 46 5 38 Z");
    const mask = document.createElement("canvas").getContext("2d");
    const width = 90, height = 50;
    function slice(path, top, bottom) {
      return Array.from({length: height}, (_, h) => Array.from({length: width}, (_, u) =>
        mask.isPointInPath(path, (u + .5) * 160 / width, bottom - (h + .5) * (bottom - top) / height, "evenodd")));
    }
    const carRows = slice(car, 28, 89), dogRows = slice(dog, 21, 92);
    const inside = (x, y, h) => carRows[h]?.[x] && dogRows[h]?.[y];
    let seed = 417;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const points = [];
    for (let h=0; h<height; h++) {
      for (let x=0; x<width; x++) {
        for (let y=0; y<width; y++) {
          if (!inside(x,y,h)) continue;
          const nx = Number(!inside(x+1,y,h)) - Number(!inside(x-1,y,h));
          const ny = Number(!inside(x,y+1,h)) - Number(!inside(x,y-1,h));
          const nz = Number(!inside(x,y,h+1)) - Number(!inside(x,y,h-1));
          if ((!nx && !ny && !nz) || random() > .15) continue;
          const sigma = clamp(Math.sqrt(-2*Math.log(1-random())) * Math.cos(TAU*random()), -3, 3);
          points.push({
            x:(x+random())*160/width - 80, y:(y+random())*160/width - 80,
            z:(h+random())*72/height - 36, nx, ny, nz,
            hx:sigma*57, hy:42-random()*94*gaussian(sigma),
            size:.75+random()*1.25, tone:random()
          });
        }
      }
    }
    // Cache the stippled receiving screens. During rotation the same texture
    // stays attached to its plane, including when that plane turns edge-on.
    function screen(rows, otherRows, color) {
      const texture = document.createElement("canvas");
      texture.width=480; texture.height=216;
      const ink = texture.getContext("2d");
      ink.scale(3,3); ink.fillStyle=color;
      rows.forEach((row,h) => {
        if (!otherRows[h].some(Boolean)) return;
        row.forEach((present,u) => {
          if (!present) return;
          const x=(u+random())*160/width, y=72-(h+random())*72/height;
          ink.globalAlpha=.38+random()*.55;
          ink.beginPath(); ink.arc(x,y,.4+random()*.65,0,TAU); ink.fill();
        });
      });
      return texture;
    }
    return {points, screens:[screen(carRows,dogRows,colors.car),screen(dogRows,carRows,colors.dog)]};
  }

  class Projection extends HTMLElement {
    connectedCallback() {
      if (this.childElementCount) return;
      this.innerHTML = `
        <div class="projection-view">
          <canvas tabindex="0" role="img" aria-label="A bell-shaped distribution unfolds into a sculpture. Two lights project the outlines of a car and a dog. Drag or use the arrow keys to rotate."></canvas>
          <div class="projection-controls">
            <span>Drag to rotate</span>
            <button type="button" class="playback">Pause</button>
            <button type="button" class="replay">Replay</button>
            <button type="button" class="projection-open">Explore figure ↗</button>
          </div>
        </div>
        <dialog class="projection-dialog" aria-label="Explore the shadow sculpture">
          <button type="button" class="projection-close">Close ×</button>
          <h2>One neuron, two projections</h2>
        </dialog>`;
      const view = this.querySelector(".projection-view"), canvas = view.querySelector("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) { view.textContent = "Two lights project one sculpture onto car and dog silhouettes."; return; }
      const {points, screens} = makeSculpture();
      const dialog = this.querySelector("dialog"), expand = view.querySelector(".projection-open");
      const playback = view.querySelector(".playback");
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      let time = reduced.matches ? ORBIT_START : 0, paused = reduced.matches;
      let angle = START_ANGLE, tilt = .36, orbitHold = 0, drag = null;
      let visible = false, frame = 0, last = null, cssWidth = 0;

      function draw() {
        if (!cssWidth) return;
        const morph = fade(time,1.15,4.2);
        // Light reaches the surface first, then travels on to the receiving plane.
        const beams = [fade(time,.9,4.6), fade(time,3.2,6.9)];
        const cosine = Math.cos(angle), sine = Math.sin(angle);
        const frameHeight = 410*tilt + 93;
        const scale = Math.min(canvas.width/505, canvas.height/frameHeight);
        ctx.resetTransform(); ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2-12*scale);
        function project(x,y,z) {
          return [x*cosine-y*sine, tilt*(x*sine+y*cosine)-z];
        }
        function line(path,color,alpha,width=.55) {
          ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
          path.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
          ctx.stroke();
        }
        function dot([x,y],r,color,alpha) {
          ctx.globalAlpha=alpha;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
        }
        function text([x,y],value,color,alpha) {
          ctx.globalAlpha=alpha; ctx.fillStyle=color; ctx.textAlign="center";
          ctx.font=(cssWidth<550 ? 13 : 9)+"px ui-monospace, Menlo, monospace";
          ctx.fillText(value,x,y);
        }
        if (morph < 1) {
          const alpha=1-morph;
          line([[-180,43],[180,43]],colors.guide,alpha);
          const bell=Array.from({length:101},(_,i)=>{
            const sigma=(i-50)*.06;
            return [sigma*57,42-94*gaussian(sigma)];
          });
          line(bell,colors.ink,alpha*.8,.85);
          text([0,62],"Scalar activation →",colors.ink,alpha);
        }
        if (morph > 0) {
          for (const radius of [96,145]) {
            const ring=Array.from({length:81},(_,i)=>project(radius*Math.cos(i*TAU/80),radius*Math.sin(i*TAU/80),-38));
            line(ring,colors.guide,morph*.24);
          }
        }
        function light(axis) {
          const power=beams[axis];
          if (power<=0) return;
          const color=axis ? colors.dog : colors.car;
          const onPlane=(u,depth,z)=>axis ? project(depth,u,z) : project(u,depth,z);
          const source=onPlane(0,-195,8);
          dot(source,4.7,color,power*.22); dot(source,1.7,color,power);
          text([source[0],source[1]-10],axis ? "Light B" : "Light A",color,power);
          for (let i=0;i<8;i++) {
            const p=points[Math.floor(points.length*(i+.5)/8)];
            const center=project(p.x,p.y,p.z), wall=onPlane(axis ? p.y : p.x,208,p.z);
            const reach=Math.min(1,power*2);
            line([source,[mix(source[0],center[0],reach),mix(source[1],center[1],reach)]],color,.24*power);
            if (power>.5) {
              const travel=power*2-1;
              line([center,[mix(center[0],wall[0],travel),mix(center[1],wall[1],travel)]],color,.27*travel);
            }
          }
        }
        function shadow(axis) {
          const amount=fade(beams[axis],.55,1);
          if (!amount) return;
          const onWall=(u,z)=>axis ? project(208,u,z) : project(u,208,z);
          const corner=onWall(-80,36);
          ctx.save();ctx.globalAlpha=amount;
          ctx.transform(axis ? -sine : cosine, tilt*(axis ? cosine : sine),0,1,...corner);
          ctx.drawImage(screens[axis],0,0,160,72);ctx.restore();
          const label=onWall(0,-51);
          text(label,axis ? "Dog" : "Car",axis ? colors.dog : colors.car,amount);
        }
        function sculpture() {
          for (const p of points) {
            const facing=p.nx*sine+p.ny*cosine+p.nz*tilt;
            const weight=mix(1,clamp(.15+facing, .12,1),morph);
            const x=mix(p.hx,p.x*cosine-p.y*sine,morph);
            const y=mix(p.hy,tilt*(p.x*sine+p.y*cosine)-p.z,morph);
            ctx.globalAlpha=(.4+.55*p.tone)*weight;
            ctx.fillStyle=p.tone<beams[0]*.32 ? colors.car : p.tone>1-beams[1]*.32 ? colors.dog : colors.ink;
            ctx.fillRect(x,y,p.size,p.size);
          }
        }
        light(0);light(1);
        // Render the far screens before the sculpture and the near ones after it.
        if (cosine<0) shadow(0);
        if (sine<0) shadow(1);
        sculpture();
        if (cosine>=0) shadow(0);
        if (sine>=0) shadow(1);
        ctx.globalAlpha=1;
      }
      function tick(now) {
        frame=0;
        if (paused || !visible || document.hidden) { last=null; return; }
        if (last===null) last=now;
        if (now-last>=1000/30) {
          const delta=Math.min((now-last)/1000,.15);
          last=now; time+=delta;
          if (time>ORBIT_START && !drag && now>orbitHold) angle+=delta*.16*fade(time,ORBIT_START,ORBIT_START+1.5);
          draw();
        }
        schedule();
      }
      function schedule() {
        if (!frame && visible && !paused && !document.hidden) frame=requestAnimationFrame(tick);
      }
      function setPaused(value) {
        paused=value;last=null;
        playback.textContent=paused ? "Play" : "Pause";
        playback.setAttribute("aria-label",paused ? "Play animation" : "Pause animation");
        schedule();
      }
      function resize() {
        const rect=canvas.getBoundingClientRect();
        cssWidth=rect.width;
        const dpr=Math.min(devicePixelRatio || 1,2);
        canvas.width=Math.round(cssWidth*dpr);canvas.height=Math.round(rect.height*dpr);
        draw();
      }
      function turn(yaw,pitch) {
        angle+=yaw;tilt=clamp(tilt+pitch,.16,.52);orbitHold=performance.now()+1400;
        draw();
      }
      canvas.onpointerdown=event=>{
        if (!event.isPrimary || event.button!==0) return;
        drag={x:event.clientX,y:event.clientY};
        canvas.setPointerCapture(event.pointerId);
      };
      canvas.onpointermove=event=>{
        if (!drag || !event.isPrimary) return;
        turn((event.clientX-drag.x)*TAU/cssWidth,(event.clientY-drag.y)*.002);
        drag={x:event.clientX,y:event.clientY};
      };
      canvas.onlostpointercapture=()=>{drag=null;orbitHold=performance.now()+1400;};
      canvas.onkeydown=event=>{
        const step={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,-.04],ArrowDown:[0,.04]}[event.key];
        if (step) {event.preventDefault();turn(...step);}
      };
      playback.onclick=()=>setPaused(!paused);
      view.querySelector(".replay").onclick=()=>{
        time=0; angle=START_ANGLE; tilt=.36;orbitHold=0;setPaused(false);draw();
      };
      expand.onclick=()=>{
        dialog.showModal();dialog.append(view);dialog.querySelector("button").focus();resize();
      };
      dialog.querySelector(".projection-close").onclick=()=>dialog.close();
      dialog.onclose=()=>{this.prepend(view);resize();expand.focus({preventScroll:true});};
      new ResizeObserver(resize).observe(canvas);
      new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;last=null;schedule();}).observe(canvas);
      document.addEventListener("visibilitychange",()=>{last=null;schedule();});
      reduced.addEventListener("change",()=>{if(reduced.matches){time=ORBIT_START;setPaused(true);draw();}});
      resize();setPaused(paused);
    }
  }
  customElements.define("pfad-projection",Projection);
})();
