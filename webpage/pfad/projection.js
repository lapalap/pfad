// Orthographic shadow sculpture. A voxel survives only if both silhouettes
// contain its two side views. The projections below use those same voxels.
(() => {
  const canvas = document.querySelector("#projection");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const W = 740, H = 410, N = 86, Z = 50;
  const van = new Path2D("M7 67 L8 32 Q8 25 15 24 L96 24 Q104 24 110 30 L128 48 L147 53 Q154 56 154 66 L154 76 L143 78 A14 14 0 0 1 115 78 L53 78 A14 14 0 0 1 25 78 L10 76 Q5 75 7 67 Z");
  // Cut windows and wheel hubs through the sculpture along the first light axis.
  van.addPath(new Path2D("M16 31 H70 V46 H16 Z M78 31 H98 Q102 31 106 36 L116 46 H78 Z"));
  van.moveTo(44,78); van.arc(39,78,5,0,Math.PI*2);
  van.moveTo(134,78); van.arc(129,78,5,0,Math.PI*2);
  const dog = new Path2D("M5 38 Q13 39 22 48 Q34 55 42 51 Q55 46 78 47 L97 47 Q105 44 111 33 L115 27 Q117 19 123 22 L132 24 Q137 24 139 31 L152 35 Q154 39 149 42 L137 45 Q135 53 130 58 L123 64 L119 87 L121 92 L114 92 Q111 91 111 86 L110 71 L105 85 L105 91 L98 91 L98 84 L101 67 Q86 72 69 68 L61 67 Q62 73 55 80 L54 91 L46 91 L46 80 L49 72 L40 77 L35 90 L27 90 L31 77 Q35 71 36 62 Q23 61 14 52 Q7 46 5 38 Z");
  function silhouette(path, bounds) {
    const sample = document.createElement("canvas").getContext("2d");
    return Array.from({length: Z}, (_, z) => Array.from({length: N}, (_, u) =>
      sample.isPointInPath(path, (u+.5)*160/N, bounds[1]-(z+.5)*(bounds[1]-bounds[0])/Z, "evenodd")));
  }
  const front = silhouette(van,[24,92]), side = silhouette(dog,[22,92]);
  const filled = (x,y,z) => Boolean(front[z]?.[x] && side[z]?.[y]);
  let seed = 417;
  function noise() {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return seed / 4294967296;
  }
  function project(x,y,z) {
    return [370 + .91*x - .91*y, 226 + .32*x + .32*y - z];
  }
  const surface = [], vanDots = [], dogDots = [];
  for (let z=0;z<Z;z++) {
    for (let x=0;x<N;x++) {
      for (let y=0;y<N;y++) {
        if (!filled(x,y,z)) continue;
        const top = !filled(x,y,z+1);
        const right = !filled(x+1,y,z), left = !filled(x,y+1,z);
        if (!top && !right && !left) continue;
        const p = project((x+.5+noise()*.67-N/2)*1.78,(y+.5+noise()*.67-N/2)*1.58,(z+.5+noise()*.6)*1.48-26);
        const grain = .53 + noise()*.47;
        const base = top ? [248,221,167] : left ? [233,157,101] : [104,184,179];
        surface.push({x:p[0],y:p[1],depth:x+y+z*.01,color:base.map(v=>Math.round(v*grain)).join(","),r:noise()*.75+.55});
      }
    }
    for (let u=0;u<N;u++) {
      const height = (z+noise())*1.48-26;
      if (front[z][u]) vanDots.push(project((u+noise()-N/2)*1.78,212,height));
      if (side[z][u]) dogDots.push(project(212,(u+noise()-N/2)*1.58,height));
    }
  }
  surface.sort((a,b)=>a.depth-b.depth);
  const gold = "232,165,112", mint = "121,194,185";
  const clamp = x => Math.max(0, Math.min(1,x));
  const ease = x => { x=clamp(x); return x*x*(3-2*x); };
  function line(a,b,color,width=1,dash=[]) {
    ctx.beginPath(); ctx.strokeStyle=color; ctx.lineWidth=width; ctx.setLineDash(dash);
    ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
  }
  function label(x,y,s,color="#aab1a0",align="left",size=11) {
    ctx.textAlign=align; ctx.font=size+"px ui-monospace, Menlo, monospace"; ctx.fillStyle=color; ctx.fillText(s,x,y);
  }
  function polygon(points,fill) {
    ctx.beginPath(); ctx.moveTo(...points[0]); points.slice(1).forEach(p=>ctx.lineTo(...p)); ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  }
  function backdrop() {
    ctx.fillStyle="#111412";ctx.fillRect(0,0,W,H);
    const wash=ctx.createRadialGradient(370,207,0,370,207,340);
    wash.addColorStop(0,"#20261f");wash.addColorStop(1,"#111412");ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
    ctx.save();
    for(let i=-240;i<=240;i+=24) {
      line(project(i,-220,-44),project(i,220,-44),"#88927e13",.8);
      line(project(-220,i,-44),project(220,i,-44),"#88927e13",.8);
    }
    ctx.restore();
    for(const x of [20,W-20]) for(const y of [26,H-18]) {
      line([x-4,y],[x+4,y],"#727a685c");line([x,y-4],[x,y+4],"#727a685c");
    }
  }
  function lamp(on, first) {
    const c=first?gold:mint;
    const pos=first?project(0,-242,19):project(-242,0,19);
    const [x,y]=pos;
    ctx.save();
    ctx.globalAlpha=.35+on*.65;
    label(x,y-25,first?"LIGHT A":"LIGHT B",first?"#e2ab83":"#85b9b2","center",11);
    ctx.translate(x,y);ctx.rotate(first?-.32:.32);
    ctx.strokeStyle="rgb("+c+")";ctx.lineWidth=1;
    ctx.strokeRect(-6,-4,12,8);ctx.fillStyle="rgb("+c+")";ctx.fillRect(first?-8:5,-5,3,10);ctx.restore();
    if(on<=0) return;
    ctx.save();ctx.globalAlpha=on;
    const end=first?project(0,212,15):project(212,0,15);
    const grad=ctx.createLinearGradient(x,y,...end);
    grad.addColorStop(0,"rgba("+c+",.23)");grad.addColorStop(.52,"rgba("+c+",.10)");grad.addColorStop(1,"rgba("+c+",.035)");
    polygon([[x,y-4],[end[0],end[1]-63],[end[0],end[1]+62],[x,y+4]],grad);
    for(let i=-2;i<=2;i++) line(pos,[end[0],end[1]+i*30],"rgba("+c+",.13)",.7);
    ctx.restore();
  }
  function shadow(dots,on,first) {
    if(on<=0)return;
    const c=first?gold:mint;
    const wall=first?(u,h)=>project(u,212,h):(u,h)=>project(212,u,h);
    ctx.save();ctx.globalAlpha=on;
    polygon([wall(-94,-40),wall(94,-40),wall(94,67),wall(-94,67)],"rgba("+c+",.045)");
    for(const u of [-94,94]) {
      for(const z of [-40,67]) {
        const p=wall(u,z);
        line(p,wall(u-Math.sign(u)*12,z),"rgba("+c+",.65)");
        line(p,wall(u,z-Math.sign(z)*9),"rgba("+c+",.65)");
      }
    }
    ctx.fillStyle="rgba("+c+",.82)";
    for (const [x,y] of dots) ctx.fillRect(x,y,1.35,1.35);
    const lx=first?171:569;
    label(lx,362,first?"A  /  VEHICLE":"B  /  DOG",first?"#eab489":"#98c9bf","center",13);
    ctx.restore();
  }
  function scalar(opacity) {
    if(opacity<=0) return;
    ctx.save();ctx.globalAlpha=opacity;
    const base=231;
    line([268,base],[472,base],"#777e6c");
    for(let i=0;i<76;i++) {
      const h=87*Math.exp(-Math.pow((i-24)/15,2)/2)+17*Math.exp(-Math.pow((i-53)/10,2)/2);
      line([270+i*2.65,base],[270+i*2.65,base-h],"#d4c8ae",1.4);
    }
    label(370,base+25,"ACTIVATION  →","#dbd3bc","center",13);
    label(370,base+47,"Schematic distribution","#a2a796","center");
    ctx.restore();
  }
  // Rasterize the static, depth-sorted surface once at display resolution.
  let sculpture, dpr;
  function rasterize(scale) {
    sculpture=document.createElement("canvas");
    sculpture.width=Math.ceil(280*scale);sculpture.height=Math.ceil(210*scale);
    const ink=sculpture.getContext("2d");ink.scale(scale,scale);ink.translate(-230,-115);
    for(const p of surface) {
      ink.fillStyle="rgb("+p.color+")";ink.fillRect(p.x,p.y,p.r+0.6,p.r+0.6);
    }
  }
  const stops=[0,3.8,7.2], end=7.2;
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  let time=reduce.matches?end:0, playing=!reduce.matches, previous=null, frame=0, visible=true;
  const play=document.querySelector("#play"), stages=[...document.querySelectorAll("[data-stage]")];
  function draw() {
    const a=ease((time-1.05)/2.45), b=ease((time-4.1)/2.5);
    ctx.setTransform(dpr,0,0,dpr,0,0);backdrop();
    lamp(a,true);lamp(b,false);shadow(vanDots,a,true);shadow(dogDots,b,false);
    scalar(1-ease((time-.95)/1.05));
    const solid=ease((time-1.10)/1.45);
    if(solid>0) {
      ctx.globalAlpha=solid;ctx.drawImage(sculpture,230,115,280,210);ctx.globalAlpha=1;
      line([370,135],[370,101],"#c5c6af70",.8,[2,3]);
      label(370,89,"NEURON 417","#c8caba","center",12);
    }
    const active=time<1.6?0:time<4.6?1:2;
    stages.forEach((s,i)=>s.setAttribute("aria-pressed",String(i===active)));
  }
  function resize() {
    const width=canvas.getBoundingClientRect().width;
    dpr=Math.max(1,width/W*(window.devicePixelRatio||1));
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    rasterize(dpr);draw();
  }
  function syncPlay() {
    const name=playing?"Pause animation":time>=end?"Replay animation":"Play animation";
    play.textContent=playing?"Ⅱ":time>=end?"↺":"▶";play.title=name;play.setAttribute("aria-label",name);
  }
  function tick(now) {
    frame=0;
    if(!playing || !visible || document.hidden) {previous=null;return;}
    if(previous!==null) time=Math.min(end,time+(now-previous)/1000);
    previous=now;draw();
    if(time>=end){playing=false;previous=null;syncPlay();return;}
    frame=requestAnimationFrame(tick);
  }
  function schedule() {
    previous=null;
    if(frame) cancelAnimationFrame(frame);
    frame=0;
    if(playing && visible && !document.hidden) frame=requestAnimationFrame(tick);
    syncPlay();
  }
  stages.forEach((button,i)=>button.addEventListener("click",()=>{
    playing=false;time=stops[i];schedule();draw();
  }));
  play.addEventListener("click",()=>{
    if(time>=end) time=0;
    playing=!playing;schedule();draw();
  });
  reduce.addEventListener("change",()=>{if(reduce.matches){time=end;playing=false;schedule();draw();}});
  document.addEventListener("visibilitychange",schedule);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule();}).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  document.querySelector(".transport").hidden=false;
  resize();schedule();
})();
