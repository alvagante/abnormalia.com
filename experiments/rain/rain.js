(() => {
  const stage = document.getElementById('rain');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  const options = {intensity: 100, wind: 25, frequency: 100, brightness: 60};
  const clouds = document.createElement('canvas');
  const coast = document.createElement('canvas');
  const past = [], future = [];
  const random = Math.random;
  const clamp = n => Math.max(0, Math.min(1, n));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, pixel, horizon, unit, aim, frame, last, visible = false;
  let paused = reduced, enabled = true, colour = '#a6cfff';
  let storms, flashes, time, drift, countdown;

  const values = Float32Array.from({length: 256*256}, random);
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const a = (iy&255)*256, b = ((iy+1)&255)*256;
    const l = ix&255, r = (ix+1)&255;
    let u = x-ix, v = y-iy;
    u *= u*(3-2*u);
    v *= v*(3-2*v);
    return (1-v)*(values[a+l]+u*(values[a+r]-values[a+l]))
      + v*(values[b+l]+u*(values[b+r]-values[b+l]));
  }

  function makeClouds() {
    const sky = clouds.getContext('2d');
    const width = clouds.width = stage ? 600 : 300;
    const height = clouds.height = Math.round(width*.48);
    const image = sky.createImageData(width, height);
    for (let j = 0; j < height; j++) {
      const y = j/height;
      for (let i = 0; i < width; i++) {
        const x = i/width;
        let density = 0;
        for (let k = 1; k <= 64; k *= 2) {
          // Crossfade the two ends of each octave for a seamless wind-driven loop.
          const left = noise(x*6*k, y*8*k);
          const right = noise((x-1)*6*k, y*8*k);
          density += (left+(right-left)*x*x*(3-2*x)-.5)/k**.72;
        }
        const light = clamp(y*y*.81 + density*(.2+.63*y) + random()*.025);
        const p = (j*width+i)*4;
        image.data[p] = 5+light*94;
        image.data[p+1] = 13+light*135;
        image.data[p+2] = 29+light*149;
        image.data[p+3] = 255;
      }
    }
    sky.putImageData(image, 0, 0);
  }

  function polygon(c, fill, points) {
    c.fillStyle = fill;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i+1]);
    c.closePath();
    c.fill();
  }

  function landscape() {
    coast.width = canvas.width;
    coast.height = canvas.height;
    const c = coast.getContext('2d');
    c.scale(pixel, pixel);
    const sea = c.createLinearGradient(0, horizon, 0, h);
    sea.addColorStop(0, '#21425a');
    sea.addColorStop(.4, '#112c45');
    sea.addColorStop(1, '#040e1d');
    c.fillStyle = sea;
    c.fillRect(0, horizon, w, h-horizon);

    const x = w*.79, y = horizon-unit*.31;
    const beam = c.createLinearGradient(x-unit*.76, 0, x, 0);
    beam.addColorStop(0, '#ffd99b00');
    beam.addColorStop(1, '#ffdc9e77');
    polygon(c, beam, [x, y-2, x-unit*.76, y+unit*.035, x-unit*.76, y+unit*.16, x, y+2]);
    c.save();
    c.translate(x, y);
    c.scale(unit/600, unit/600);
    polygon(c, '#071422', [-13, 16, 13, 16, 23, 163, -23, 163]);
    polygon(c, '#87969b', [-12, 16, -1, 16, -7, 157, -22, 157]);
    polygon(c, '#253546', [-1, 16, 8, 16, 16, 157, -7, 157]);
    for (const row of [44, 99]) {
      polygon(c, '#542c32', [-13-row*.07, row, 13+row*.07, row, 15+row*.07, row+20, -15-row*.07, row+20]);
      c.fillStyle = '#ffcb79';
      c.fillRect(-6, row+31, 4, 8);
    }
    c.fillStyle = '#05121f';
    c.fillRect(-19, 11, 38, 6);
    c.fillRect(-12, -9, 24, 21);
    c.fillRect(-1, -34, 2, 20);
    polygon(c, '#071023', [-17,-9, 0,-24, 17,-9]);
    c.fillStyle = '#fff4bd';
    c.fillRect(-10, -7, 19, 14);
    c.strokeStyle = '#040b17';
    c.lineWidth = 1.4;
    c.strokeRect(-18, 1, 36, 11);
    for (let i = -12; i <= 12; i += 6) c.strokeRect(i, 1, .6, 11);
    const light = c.createRadialGradient(0, 0, 0, 0, 0, 48);
    light.addColorStop(0, '#fff8d4');
    light.addColorStop(.26, '#ffbc6477');
    light.addColorStop(1, '#ffbd6400');
    c.fillStyle = light;
    c.fillRect(-48, -48, 96, 96);
    c.restore();

    for (let layer = 0; layer < 2; layer++) {
      c.beginPath();
      const bottom = horizon+unit*(.018+layer*.025);
      for (let i = 0; i <= w; i++) {
        const d = (i-x)/unit;
        const ridge = Math.max(0, 1-Math.abs(d)*3.2);
        const rock = ridge*(.24+.52*noise(i/36, layer)+.24*noise(i/6, layer));
        c.lineTo(i, bottom-unit*(rock*.18+(Math.abs(d)<.055 ? .034 : 0)));
      }
      c.lineTo(w, bottom);
      c.lineTo(0, bottom);
      c.fillStyle = layer ? '#06101e' : '#102133';
      c.fill();
    }
  }

  function strike(storm) {
    if (!enabled) return;
    const x = storm.x, y = storm.y;
    const trunk = new Path2D(), forks = new Path2D();
    function arc(path, ax, ay, bx, by, depth) {
      if (!depth) {
        path.lineTo(bx, by);
        return;
      }
      const offset = (random()-.5)*.51;
      const mx = (ax+bx)/2+(by-ay)*offset;
      const my = (ay+by)/2-(bx-ax)*offset;
      if (path === trunk && depth >= 3 && random() < .44) {
        forks.moveTo(mx, my);
        arc(forks, mx, my, mx+(random()-.5)*.36, my+.025+random()*.18, 4);
      }
      arc(path, ax, ay, mx, my, depth-1);
      arc(path, mx, my, bx, by, depth-1);
    }
    const start = x+(random()-.5)*.24;
    trunk.moveTo(start, 0);
    arc(trunk, start, 0, x, y, 7);
    flashes = [...flashes.slice(-3), {trunk, forks, x, y, colour, start: time}];
  }

  function reset() {
    time = drift = 0;
    countdown = 1.8;
    storms = [{x: .26, y: .72}, {x: .66, y: .58}];
    flashes = [];
    strike(storms[0]);
  }
  reset();

  function lightning() {
    for (const bolt of flashes) {
      const age = time-bolt.start;
      const strength = (1-age/.85)**2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (options.brightness && !reduced) {
        const x = bolt.x*w, y = bolt.y*h*.42;
        const light = ctx.createRadialGradient(x, y, 0, x, y, unit*.55);
        light.addColorStop(0, bolt.colour);
        light.addColorStop(1, bolt.colour+'00');
        ctx.fillStyle = light;
        ctx.globalAlpha = strength*options.brightness*.007;
        ctx.fillRect(0, 0, w, horizon);
      }
      ctx.scale(w, h);
      ctx.lineJoin = 'round';
      ctx.shadowColor = ctx.strokeStyle = bolt.colour;
      ctx.shadowBlur = 14*pixel;
      ctx.globalAlpha = strength*.72;
      ctx.lineWidth = 3/unit;
      ctx.stroke(bolt.trunk);
      ctx.lineWidth = .65/unit;
      ctx.stroke(bolt.forks);
      ctx.shadowBlur = 3*pixel;
      ctx.globalAlpha = Math.sqrt(strength);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.25/unit;
      ctx.stroke(bolt.trunk);
      ctx.restore();
    }
  }

  const drops = Array.from({length: stage ? 7200 : 2100}, () => ({
    x: random(), phase: random(), speed: .62+random()*.85, depth: random(), spread: random()+random()-1
  }));
  function rain() {
    if (!storms.length || !options.intensity) return;
    const amount = Math.min(drops.length, Math.round((stage ? 1250 : 360)*options.intensity/100*(.65+.19*storms.length)));
    const wind = options.wind*.007;
    const ripple = new Path2D();
    const streaks = [new Path2D(), new Path2D(), new Path2D()];
    for (let i = 0; i < amount; i++) {
      const d = drops[i];
      const storm = storms[i%storms.length];
      const t = (time*d.speed+d.phase)%1;
      const end = horizon+d.depth*(h-horizon);
      const y = end*Math.min(1, t/.86);
      const x0 = i%3 ? storm.x*w + d.spread*unit*.37 : d.x*w;
      const x = ((x0+wind*(y-h*.45))%w+w)%w;
      if (t < .86) {
        const layer = Math.floor(d.depth*3);
        const length = (.011+d.depth*.031)*unit*d.speed;
        streaks[layer].moveTo(x, y);
        streaks[layer].lineTo(x+wind*length, y+length);
      } else {
        const r = (t-.86)*unit*.095*d.depth;
        ripple.moveTo(x+r, end);
        ripple.ellipse(x, end, r, r*.18, 0, 0, Math.PI*2);
      }
    }
    for (let i = 0; i < 3; i++) {
      ctx.lineWidth = .55+i*.32;
      ctx.strokeStyle = 'rgba(190,224,255,' + (.11+i*.09) + ')';
      ctx.stroke(streaks[i]);
    }
    ctx.lineWidth = .75;
    ctx.strokeStyle = '#bfe4ff64';
    ctx.stroke(ripple);
  }

  function draw() {
    if (!w) return;
    const width = w*1.5;
    const offset = Math.round((drift-Math.floor(drift))*width*pixel)/pixel;
    ctx.drawImage(clouds, offset-width, 0, width, horizon);
    ctx.drawImage(clouds, offset, 0, width, horizon);
    lightning();
    ctx.drawImage(coast, 0, 0, w, h);
    for (let i = 0; i < 370; i++) {
      const depth = values[i];
      const x = values[i+400]*w;
      const wave = Math.sin(time*2.7+i);
      ctx.fillStyle = Math.abs(x/w-.79) < .024+depth*.035 ? '#ffca7766' : '#80bbd334';
      ctx.fillRect(x+wave*5, horizon+depth*(h-horizon), (3+wave*2)*depth*4, .45+depth);
    }
    rain();
    if (aim) {
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 1;
      ctx.strokeRect(aim.x*w-6, aim.y*h-6, 12, 12);
    }
  }

  function tick(now) {
    frame = null;
    const dt = Math.max(0, Math.min(.08, (now-last)/1000));
    last = now;
    time += dt;
    drift += dt*options.wind*.00014;
    flashes = flashes.filter(f => time-f.start < .85);
    if (enabled && storms.length && options.frequency) {
      countdown -= dt*options.frequency/100;
      if (countdown <= 0) {
        strike(storms[Math.floor(random()*storms.length)]);
        countdown = 2.4+random()*3;
      }
    }
    draw();
    wake();
  }
  function wake() {
    if (visible && !paused && !frame) frame = requestAnimationFrame(tick);
  }
  function refresh() {
    draw();
    wake();
  }
  makeClouds();
  new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    if (!w || !h) return;
    pixel = stage ? Math.min(2, devicePixelRatio) : 1;
    canvas.width = Math.round(w*pixel);
    canvas.height = Math.round(h*pixel);
    ctx.scale(pixel, pixel);
    unit = Math.min(w, h);
    horizon = Math.round(h*.77);
    landscape();
    draw();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      last = performance.now();
      wake();
    } else {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }).observe(canvas);

  function snapshot() {
    return {storms: storms.slice(), flashes: flashes.slice(), time, drift, countdown, enabled};
  }
  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
    get('bolts').setAttribute('aria-pressed', String(enabled));
  }
  function checkpoint() {
    if (!stage) return;
    past.push(snapshot());
    if (past.length > 16) past.shift();
    future.length = 0;
    document.body.classList.add('playing');
  }
  function restore(from, to) {
    to.push(snapshot());
    ({storms, flashes, time, drift, countdown, enabled} = from.pop());
    buttons();
    refresh();
  }
  function stormAt(p) {
    checkpoint();
    storms = [...storms.slice(-9), p];
    strike(p);
    countdown = 2.4+random()*3;
    if (stage) buttons();
    refresh();
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || !w) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    aim = null;
    stormAt({x: clamp(e.offsetX/w), y: Math.min(.76, clamp(e.offsetY/h))});
  };

  if (!stage) return;
  const controls = main.querySelector('nav');
  const fullscreen = get('fullscreen');
  const updateFullscreen = setupFullscreen(main, controls, fullscreen, panel);
  const pause = get('pause');
  function updatePause() {
    const label = paused ? 'Resume' : 'Pause';
    pause.classList.toggle('paused', paused);
    pause.setAttribute('aria-label', label);
    pause.title = label + ' (Space)';
  }
  pause.onclick = () => {
    paused = !paused;
    cancelAnimationFrame(frame);
    frame = null;
    last = performance.now();
    updatePause();
    wake();
  };
  updatePause();
  const bolts = get('bolts');
  bolts.onclick = () => {
    checkpoint();
    enabled = !enabled;
    if (enabled && storms.length) strike(storms.at(-1));
    else flashes = [];
    countdown = 2.4;
    buttons();
    refresh();
  };
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  get('clear').onclick = () => {
    checkpoint();
    storms = [];
    flashes = [];
    aim = null;
    buttons();
    draw();
  };
  get('reset').onclick = () => {
    checkpoint();
    aim = null;
    reset();
    buttons();
    refresh();
  };
  get('save').onclick = () => {
    const link = document.createElement('a');
    link.download = 'abnormalia-rain.png';
    link.href = canvas.toDataURL();
    link.click();
  };

  const ink = get('ink');
  ink.oninput = () => { colour = ink.value; };
  const sliders = panel.querySelectorAll('input[type=range]');
  function applySettings() {
    for (const slider of sliders) {
      const value = options[slider.id] = slider.valueAsNumber;
      const wind = value === 0 ? 'Still' : (value < 0 ? '← ' : '→ ') + Math.abs(value);
      slider.previousElementSibling.value = slider.id === 'wind' ? wind : value + '%';
    }
    refresh();
  }
  for (const slider of sliders) slider.oninput = applySettings;
  applySettings();
  get('defaults').onclick = () => {
    for (const slider of sliders) slider.value = slider.defaultValue;
    ink.value = colour = ink.defaultValue;
    applySettings();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, ' ': pause, l: bolts, c: get('clear'), r: get('reset'), s: get('save')};
  window.addEventListener('keydown', e => {
    if (e.altKey || e.isComposing || !w) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key !== 'z' && !(e.ctrlKey && key === 'y')) return;
      e.preventDefault();
      if (!e.repeat) get(e.shiftKey || key === 'y' ? 'redo' : 'undo').click();
    } else if (key === 'p') {
      e.preventDefault();
      if (e.repeat) return;
      panel.open = !panel.open;
      if (panel.open) sliders[0].focus();
      else document.activeElement.blur();
    } else if (key === 'escape') {
      panel.open = false;
      main.classList.remove('expanded');
      updateFullscreen();
      aim = null;
      draw();
    } else if (panel.contains(e.target)) return;
    else if (Object.hasOwn(shortcuts, key)) {
      e.preventDefault();
      if (!e.repeat) shortcuts[key].click();
    } else if (e.target === document.body) {
      const step = {ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1], Enter: [0,0]}[e.key];
      if (!step) return;
      e.preventDefault();
      aim ??= {x: .5, y: .5};
      aim = {x: clamp(aim.x+step[0]*.025), y: Math.min(.76, clamp(aim.y+step[1]*.025))};
      if (key === 'enter' && !e.repeat) stormAt(aim);
      else draw();
    }
  });
})();
