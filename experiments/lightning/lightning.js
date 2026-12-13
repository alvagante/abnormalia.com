(() => {
  const stage = document.getElementById('lightning');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const glow = document.createElement('canvas');
  const halo = glow.getContext('2d');
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  const themes = {
    Voltage: '4424d9 5362ff 42bcff a4ecff ffffff',
    Plasma: '6412c5 e72bea ff4681 ffb1e4 fff3ff',
    Solar: 'b31011 ff5512 ffaa29 ffe097 fffff1',
    Aurora: '06697e 00b8ae 42ffb6 c8ff77 f5ffff'
  };
  const colours = themes.Voltage.split(' ');
  const options = {intensity: 100, branching: 100, thickness: 2, speed: 100};
  const past = [], future = [];
  const clamp = n => Math.max(0, Math.min(1, n));
  let w, h, pixel, bolts, aim, erasing = false;
  let frame, last, visible = false, time = 0;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function reset() {
    bolts = [{seed: 371, palette: colours.join(' '), points: [
      [0, .54], [.13, .62], [.21, .56], [.34, .71], [.42, .61],
      [.53, .68], [.65, .49], [.74, .57], [.85, .45], [1, .53]
    ].map(([x, y]) => ({x, y}))}];
  }
  reset();

  // Replay the same random choices for a bolt so its forks sway without flashing.
  function generator(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function trace(path, a, b, random, depth) {
    const dx = b.x-a.x, dy = b.y-a.y;
    if (!depth) {
      path.lineTo(b.x, b.y);
      return;
    }
    const offset = (random()-.5)*.49 + .105*Math.sin(time*(8-depth)+random()*6.28);
    const mid = {x: (a.x+b.x)/2-dy*offset, y: (a.y+b.y)/2+dx*offset};
    trace(path, a, mid, random, depth-1);
    trace(path, mid, b, random, depth-1);
  }

  function geometry(bolt) {
    const paths = [new Path2D(), new Path2D(), new Path2D()];
    const points = bolt.points.map(p => ({x: p.x*w, y: p.y*h}));
    if (points.length === 1) {
      const target = points[0];
      points.unshift({x: target.x, y: target.y < 24 ? h : 0});
    }
    const spacing = Math.max(15, Math.min(w, h)*.055);
    const density = options.branching/100;
    let distance = 0;
    let fork = 0;
    let next = spacing*.45;
    paths[0].moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const a = points[i-1], b = points[i];
      const dx = b.x-a.x, dy = b.y-a.y;
      const length = Math.hypot(dx, dy);
      const random = generator(bolt.seed + i*7919);
      const vertices = [a];
      const depth = Math.max(1, Math.min(8, Math.ceil(Math.log2(length/4))));
      trace({lineTo(x, y) {
        paths[0].lineTo(x, y);
        vertices.push({x, y});
      }}, a, b, random, depth);
      // Attach forks to the displaced centreline rather than the original gesture.
      if (density && length) {
        while (next < distance + length) {
          const rng = generator(bolt.seed + (++fork)*100003);
          const origin = vertices[Math.round((vertices.length-1)*(next-distance)/length)];
          const angle = Math.atan2(dy, dx) + (rng()<.5 ? -1 : 1)*(.38+rng()*1.04)
            + .12*Math.sin(time*1.6+fork);
          const size = spacing*(.8+5*rng()**2);
          const tip = {x: origin.x+Math.cos(angle)*size, y: origin.y+Math.sin(angle)*size};
          const elbow = {x: (origin.x+tip.x)/2, y: (origin.y+tip.y)/2};
          paths[1].moveTo(origin.x, origin.y);
          trace(paths[1], origin, elbow, rng, 5);
          paths[2].moveTo(elbow.x, elbow.y);
          trace(paths[2], elbow, tip, rng, 5);
          if (rng() < .72*density) {
            const side = angle + (rng()<.5 ? -.85 : .85);
            paths[2].moveTo(elbow.x, elbow.y);
            trace(paths[2], elbow, {x: elbow.x+Math.cos(side)*size*.36,
              y: elbow.y+Math.sin(side)*size*.36}, rng, 4);
          }
          next += spacing*(.4+rng()*.92)/density;
        }
      }
      distance += length;
    }
    return paths;
  }

  function draw() {
    if (!w) return;
    ctx.fillStyle = '#040516';
    ctx.fillRect(0, 0, w, h);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    // Batch the glow passes for bolts created with the same colours.
    const groups = new Map();
    for (const bolt of bolts) {
      if (!groups.has(bolt.palette)) groups.set(bolt.palette, [new Path2D(), new Path2D(), new Path2D()]);
      const paths = groups.get(bolt.palette);
      bolt.paths = geometry(bolt);
      bolt.paths.forEach((path, i) => paths[i].addPath(path));
    }
    for (const [palette, paths] of groups) drawGroup(palette.split(' '), paths);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (aim) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.strokeRect(aim.x*w-6, aim.y*h-6, 12, 12);
    }
  }

  function drawGroup(colours, paths) {
    const power = options.intensity/100;
    const width = options.thickness*(stage ? 1 : .68)*Math.sqrt(power);
    // Blur on a smaller surface, retaining the fine discharge at display resolution.
    halo.clearRect(0, 0, w, h);
    halo.lineJoin = halo.lineCap = 'round';
    halo.strokeStyle = '#' + colours[0];
    halo.lineWidth = width*14;
    halo.shadowColor = halo.strokeStyle;
    halo.shadowBlur = 12;
    halo.stroke(paths[0]);
    halo.lineWidth = width*4;
    halo.stroke(paths[1]);
    ctx.globalAlpha = clamp(.52*power);
    ctx.filter = 'blur(' + 22*pixel + 'px)';
    ctx.drawImage(glow, 0, 0, w, h);
    ctx.filter = 'none';
    function line(path, tone, size, alpha) {
      ctx.strokeStyle = '#' + colours[tone];
      ctx.globalAlpha = clamp(alpha*power);
      ctx.lineWidth = size;
      ctx.stroke(path);
    }
    const pulse = .9+.07*Math.sin(time*4)+.03*Math.sin(time*11);
    for (const [i, factor] of [1, .46, .22].entries()) {
      const size = width*factor;
      ctx.shadowColor = '#' + colours[0];
      ctx.shadowBlur = (i ? 10 : 36)*pixel;
      line(paths[i], 0, size*6, .14*pulse);
      ctx.shadowColor = '#' + colours[1];
      ctx.shadowBlur = (i ? 4 : 12)*pixel;
      line(paths[i], 1, size*2.7, .37*pulse);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      line(paths[i], 2, size*1.55, .48*pulse);
      line(paths[i], i ? 3 : 4, size*.78, pulse);
    }
  }

  function tick(now) {
    frame = null;
    if (now-last >= 32) {
      time += Math.min(80, now-last)*options.speed/100000;
      last = now;
      draw();
    }
    wake();
  }
  function wake() {
    if (visible && !paused && !frame && options.speed && bolts.length) frame = requestAnimationFrame(tick);
  }
  function refresh() {
    draw();
    wake();
  }
  new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    pixel = stage ? Math.min(2, devicePixelRatio) : 1;
    canvas.width = Math.round(w*pixel);
    canvas.height = Math.round(h*pixel);
    ctx.scale(pixel, pixel);
    glow.width = Math.ceil(w/5);
    glow.height = Math.ceil(h/5);
    halo.scale(.2, .2);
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

  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
  }
  function checkpoint() {
    if (!stage) return;
    past.push(bolts);
    if (past.length > 24) past.shift();
    future.length = 0;
    document.body.classList.add('playing');
    buttons();
  }
  function restore(from, to) {
    to.push(bolts);
    bolts = from.pop();
    buttons();
    refresh();
  }
  function erase(p) {
    ctx.lineWidth = 28;
    bolts = bolts.filter(b => !b.paths.some(path => ctx.isPointInStroke(path, p.x*w*pixel, p.y*h*pixel)));
    draw();
  }
  function strike(p) {
    checkpoint();
    if (erasing) return erase(p);
    bolts = [...bolts, {seed: Math.floor(Math.random()*1e9), palette: colours.join(' '), points: [p]}];
    refresh();
  }
  const point = e => ({x: clamp(e.offsetX/w), y: clamp(e.offsetY/h)});
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || !w) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    if (erasing) canvas.setPointerCapture(e.pointerId);
    aim = null;
    strike(point(e));
  };
  canvas.onpointermove = e => {
    if (erasing && e.buttons && canvas.hasPointerCapture(e.pointerId)) erase(point(e));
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
  const eraser = get('eraser');
  eraser.onclick = () => {
    erasing = !erasing;
    eraser.setAttribute('aria-pressed', String(erasing));
    eraser.blur();
    draw();
  };
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  get('clear').onclick = () => {
    checkpoint();
    bolts = [];
    draw();
  };
  get('reset').onclick = () => {
    checkpoint();
    reset();
    refresh();
  };
  get('save').onclick = () => {
    const link = document.createElement('a');
    link.download = 'abnormalia-lightning.png';
    link.href = canvas.toDataURL();
    link.click();
  };

  const theme = get('theme');
  const swatches = colours.map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Arc colour ' + (i+1));
    input.oninput = () => {
      theme.value = 'Custom';
      colours[i] = input.value.slice(1);
    };
    get('swatches').append(input);
    return input;
  });
  theme.onchange = () => {
    themes[theme.value].split(' ').forEach((hex, i) => {
      swatches[i].value = '#' + hex;
      colours[i] = hex;
    });
  };
  const sliders = panel.querySelectorAll('input[type=range]');
  function applySettings() {
    for (const slider of sliders) {
      const value = options[slider.id] = slider.valueAsNumber;
      slider.previousElementSibling.value = value + (slider.id === 'thickness' ? ' px' : '%');
    }
    refresh();
  }
  for (const slider of sliders) slider.oninput = applySettings;
  applySettings();
  get('defaults').onclick = () => {
    for (const slider of sliders) slider.value = slider.defaultValue;
    theme.value = 'Voltage';
    theme.onchange();
    applySettings();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, ' ': pause, e: eraser, c: get('clear'), r: get('reset'), s: get('save')};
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
      if (panel.open) theme.focus();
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
      aim = {x: clamp(aim.x+step[0]*.025), y: clamp(aim.y+step[1]*.025)};
      if (key === 'enter' && !e.repeat) strike(aim);
      else draw();
    }
  });
})();
