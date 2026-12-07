(() => {
  const TAU = 2 * Math.PI;
  const startAngle = Math.PI / 4;
  const orbitStart = 10.8;
  const wall = 212;
  const ink = "#49423d", amber = "#b36332", teal = "#357981";
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const mix = (a, b, t) => a + (b - a) * t;
  function ease(time, start, end) {
    const t = clamp((time - start) / (end - start), 0, 1);
    return t*t*t*(t*(t*6 - 15) + 10);
  }

  // At each fixed height, record the horizontal coordinates inside each silhouette.
  function makeCloud() {
    const car = new Path2D("M4 65 Q4 60 11 58 L31 53 L52 32 Q56 28 66 28 L91 28 Q100 28 110 37 L127 50 L149 53 Q156 54 156 61 L156 72 Q156 76 149 76 L139 76 A13 13 0 0 1 113 76 L48 76 A13 13 0 0 1 22 76 L9 76 Q3 76 4 70 Z M42 52 L58 36 Q60 34 66 34 L76 34 L76 51 Z M82 34 L91 34 Q97 34 103 40 L116 50 L82 51 Z");
    const dog = new Path2D("M5 38 Q13 39 22 48 Q34 55 42 51 Q55 46 78 47 L97 47 Q105 44 111 33 L115 27 Q117 19 123 22 L132 24 Q137 24 139 31 L152 35 Q154 39 149 42 L137 45 Q135 53 130 58 L123 64 L119 87 L121 92 L114 92 Q111 91 111 86 L110 71 L105 85 L105 91 L98 91 L98 84 L101 67 Q86 72 69 68 L61 67 Q62 73 55 80 L54 91 L46 91 L46 80 L49 72 L40 77 L35 90 L27 90 L31 77 Q35 71 36 62 Q23 61 14 52 Q7 46 5 38 Z");
    const mask = document.createElement("canvas").getContext("2d");
    let seed = 417;
    function random() {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function row(path, y) {
      const result = [];
      for (let x=0; x<160; x+=.5) {
        if (mask.isPointInPath(path, x+.25, y, "evenodd")) result.push(x-80);
      }
      return result;
    }
    const points = [];
    const levels = 76;
    for (let h=0; h<levels; h++) {
      const height=(h+.5)/levels;
      const carRow=row(car, mix(89,28,height));
      const dogRow=row(dog, mix(92,21,height));
      if (!carRow.length || !dogRow.length) continue;
      // The inverse of a Gaussian gives the width of the starting sheet at this height.
      const halfWidth=54*Math.sqrt(-2*Math.log(height));
      const count=Math.ceil(halfWidth*.50);
      for (let i=0; i<count; i++) {
        const rank=(i+random())/count;
        const across=(2*rank-1)*halfWidth;
        points.push({
          x0:across*Math.cos(startAngle), y0:-across*Math.sin(startAngle),
          x1:carRow[Math.floor(rank*carRow.length)]+random()*.5,
          y1:dogRow[Math.floor(random()*dogRow.length)]+random()*.5,
          z:((h+random())/levels-.5)*79,
          size:.62+random()*.88, band:Math.floor(random()*4)
        });
      }
    }
    return points;
  }

  class Projection extends HTMLElement {
    connectedCallback() {
      if (this.firstElementChild) return;
      const canvas=document.createElement("canvas");
      canvas.tabIndex=0;
      canvas.setAttribute("role","img");
      canvas.setAttribute("aria-label","A bell-shaped sheet of points shifts along one axis to cast a car shadow, then along a second axis to cast a dog shadow. The sculpture rotates. Drag or use arrow keys to turn it. Space pauses or resumes.");
      this.append(canvas);
      const ctx=canvas.getContext("2d");
      if (!ctx) return;

      const points=makeCloud();
      const bands=Array.from({length:4},(_,band)=>points.filter(p=>p.band===band));
      const rays=Array.from({length:9},(_,i)=>points[Math.floor((i+.5)*points.length/9)]);
      // Each receiving plane is an orthographic projection of these very points.
      // Reuse its paths once that axis stops moving; the other axis cannot change them.
      function shadowPaths(axis, progress) {
        return bands.map(group=>{
          const path=new Path2D();
          for (const p of group) {
            const u=axis===0 ? mix(p.x0,p.x1,progress) : mix(p.y0,p.y1,progress);
            path.rect(u-p.size/2,-p.z-p.size/2,p.size,p.size);
          }
          return path;
        });
      }
      const finalShadows=[shadowPaths(0,1),shadowPaths(1,1)];
      const reduced=matchMedia("(prefers-reduced-motion: reduce)");
      let time=reduced.matches ? orbitStart : 0, paused=reduced.matches;
      let yaw=startAngle, pitch=.33, targetYaw=yaw, targetPitch=pitch;
      let drag=null, resumeOrbitAt=0, frame=0, last=null, visible=false;
      let width=0, height=0;

      function draw() {
        if (!width || !height) return;
        const moveX=ease(time,1.8,5.45), moveY=ease(time,6.65,10.25);
        const carLight=ease(time,.65,2.1), dogLight=ease(time,5.65,7.05);
        const cos=Math.cos(yaw), sin=Math.sin(yaw);
        const xDepth=pitch*sin, yDepth=pitch*cos;
        const scale=Math.min(canvas.width/512,canvas.height/(412*pitch+99));
        ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.setTransform(scale,0,0,scale,canvas.width/2,canvas.height*.49);

        function light(axis, power) {
          if (!power) return;
          const color=axis===0 ? amber : teal;
          ctx.save();
          // Coordinates are (across, depth, height); light rays run along depth.
          const acrossX=axis===0 ? cos : -sin, acrossY=axis===0 ? xDepth : yDepth;
          const depthX=axis===0 ? -sin : cos, depthY=axis===0 ? yDepth : xDepth;
          const sourceX=-208*depthX, sourceY=-208*depthY;
          ctx.fillStyle=color;
          ctx.globalAlpha=power*.18;ctx.beginPath();ctx.arc(sourceX,sourceY,5,0,TAU);ctx.fill();
          ctx.globalAlpha=power;ctx.beginPath();ctx.arc(sourceX,sourceY,1.8,0,TAU);ctx.fill();
          const illumination=mix(-178,wall,power);
          ctx.beginPath();
          for (const p of rays) {
            const u=axis===0 ? mix(p.x0,p.x1,moveX) : mix(p.y0,p.y1,moveY);
            const sx=u*acrossX, sy=u*acrossY-p.z;
            // Collimated rays pass through their current particle all the way to its shadow.
            ctx.moveTo(sourceX,sourceY);
            ctx.lineTo(sx-178*depthX,sy-178*depthY);
            ctx.lineTo(sx+illumination*depthX,sy+illumination*depthY);
          }
          ctx.strokeStyle=color;ctx.lineWidth=.55;ctx.globalAlpha=power*.30;ctx.stroke();
          ctx.restore();
        }
        function shadow(axis, power, progress) {
          const strength=ease(power,.62,1);
          if (!strength) return;
          const paths=progress===1 ? finalShadows[axis] : shadowPaths(axis,progress);
          ctx.save();
          if (axis===0) ctx.transform(cos,xDepth,0,1,-wall*sin,wall*yDepth);
          else ctx.transform(-sin,yDepth,0,1,wall*cos,wall*xDepth);
          ctx.fillStyle=axis===0 ? amber : teal;
          paths.forEach((path,band)=>{
            ctx.globalAlpha=strength*(.42+.14*band);ctx.fill(path);
          });
          ctx.restore();
        }
        light(0,carLight);light(1,dogLight);
        if (cos<0) shadow(0,carLight,moveX);
        if (sin<0) shadow(1,dogLight,moveY);
        ctx.fillStyle=ink;
        bands.forEach((group,band)=>{
          ctx.beginPath();
          for (const p of group) {
            const x=mix(p.x0,p.x1,moveX), y=mix(p.y0,p.y1,moveY);
            ctx.rect(x*cos-y*sin-p.size/2,x*xDepth+y*yDepth-p.z-p.size/2,p.size,p.size);
          }
          ctx.globalAlpha=.30+.18*band;ctx.fill();
        });
        if (cos>=0) shadow(0,carLight,moveX);
        if (sin>=0) shadow(1,dogLight,moveY);
        ctx.globalAlpha=1;
      }

      function schedule() {
        if (!frame && visible && !document.hidden) frame=requestAnimationFrame(tick);
      }
      function tick(now) {
        frame=0;
        if (!visible || document.hidden) {last=null;return;}
        const dt=last===null ? 0 : (now-last)/1000;
        last=now;
        if (!paused) {
          time+=dt;
          if (!drag && now>=resumeOrbitAt) {
            targetYaw+=dt*.15*ease(time,orbitStart,orbitStart+2)*ease(now,resumeOrbitAt,resumeOrbitAt+800);
          }
        }
        const follow=reduced.matches ? 1 : -Math.expm1(-dt*22);
        yaw=mix(yaw,targetYaw,follow);
        pitch=mix(pitch,targetPitch,follow);
        draw();
        if (!paused || Math.abs(targetYaw-yaw)+Math.abs(targetPitch-pitch)>.0001) schedule();
        else last=null;
      }
      function resize() {
        const rect=canvas.getBoundingClientRect();
        width=rect.width;height=rect.height;
        const dpr=Math.min(devicePixelRatio || 1,2);
        canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
        draw();
      }
      function turn(horizontal,vertical) {
        targetYaw+=horizontal;
        targetPitch=clamp(targetPitch+vertical,.15,.52);
        resumeOrbitAt=performance.now()+900;
        schedule();
      }
      canvas.onpointerdown=event=>{
        if (!event.isPrimary || event.button!==0) return;
        drag={x:event.clientX,y:event.clientY};
        canvas.setPointerCapture(event.pointerId);
      };
      canvas.onpointermove=event=>{
        if (!drag || !event.isPrimary) return;
        turn((event.clientX-drag.x)*TAU/width,(event.clientY-drag.y)*.002);
        drag={x:event.clientX,y:event.clientY};
      };
      canvas.onlostpointercapture=()=>{drag=null;resumeOrbitAt=performance.now()+900;};
      canvas.onkeydown=event=>{
        const step={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,-.04],ArrowDown:[0,.04]}[event.key];
        if (step) {event.preventDefault();turn(...step);}
        else if (event.code==="Space") {
          event.preventDefault();
          if (!event.repeat) {paused=!paused;last=null;schedule();}
        }
      };
      new ResizeObserver(resize).observe(canvas);
      new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;last=null;schedule();}).observe(canvas);
      document.addEventListener("visibilitychange",()=>{last=null;schedule();});
      reduced.addEventListener("change",()=>{
        if (reduced.matches) {time=orbitStart;paused=true;last=null;draw();}
      });
      resize();
    }
  }
  customElements.define("pfad-projection",Projection);
})();
