(() => {
  const stage = document.getElementById('fireworks');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  const themes = {
    Festival: 'ff477b ffc452 39eaff b688ff 71ffc0',
    Sakura: 'ff3478 ffa0c3 ff6551 ffd1ae f981ff',
    Gold: 'ff8538 ffd057 ffe291 ffa64b fff2cc',
    Aurora: '15fba0 48dbff 9f70ff 36ffc5 a9ff54'
  };
  const colours = themes.Festival.split(' ');
  const shapes = ['Peony', 'Willow', 'Ring'];
  const options = {intensity: 100, size: 100};
  const past = [], future = [];
  const random = Math.random;
  const clamp = n => Math.max(0, Math.min(1, n));
  const tau = Math.PI*2;
  const sky = document.createElement('canvas');
  const bg = sky.getContext('2d');
  const lake = document.createElement('canvas');
  const reflection = lake.getContext('2d');
  let w, h, unit, horizon, aim, frame, last, visible = false;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shells, clock, next, automatic, colour;

  function landscape() {
    sky.width = canvas.width;
    sky.height = canvas.height;
    bg.scale(canvas.width/w, canvas.height/h);
    const gradient = bg.createLinearGradient(0, 0, 0, horizon);
    gradient.addColorStop(0, '#030416');
    gradient.addColorStop(.63, '#10102c');
    gradient.addColorStop(1, '#412448');
    bg.fillStyle = gradient;
    bg.fillRect(0, 0, w, h);
    for (let i = 0; i < w*h/1100; i++) {
      const size = .35+random()**4*1.25;
      bg.fillStyle = 'rgba(206,225,255,' + (.12+random()*.55) + ')';
      bg.fillRect(random()*w, random()*horizon, size, size);
    }
    for (let layer = 0; layer < 3; layer++) {
      bg.fillStyle = ['#191634','#0e1028','#07091a'][layer];
      bg.beginPath();
      bg.moveTo(0, horizon);
      for (let x = 0; x < w+3; x += 2) {
        const t = x/w;
        const ridge = .5 + .21*Math.sin(t*12+layer*7) + .13*Math.sin(t*29+layer)
          + .06*Math.sin(t*69+layer*4) + random()*.06;
        bg.lineTo(x, horizon-h*(.18-layer*.065)*ridge);
      }
      bg.lineTo(w, horizon);
      bg.fill();
    }
    for (let i = 0; i < w/6; i++) {
      const x = random()*w;
      bg.fillStyle = 'rgba(255,195,121,' + random()*.85 + ')';
      bg.fillRect(x, horizon-2-random()*4, .5+random()*1.7, 1);
    }
    lake.width = Math.ceil(w/2);
    lake.height = Math.ceil(h-horizon);
  }

  function launch(x, y, age = 0, style = stage ? get('shape').value : 'Mixed') {
    const shape = style === 'Mixed' ? shapes[Math.floor(random()*shapes.length)] : style;
    const index = colour++ % colours.length;
    const fixed = stage && get('mode').value === 'fixed' ? get('ink').value : null;
    const primary = fixed || '#' + colours[index];
    const secondary = fixed || '#' + colours[(index+1)%colours.length];
    const particles = [];
    const count = stage ? 290 : 150;
    const rotation = random()*tau;
    for (let i = 0; i < count; i++) {
      const angle = rotation + i*2.399963;
      const z = random()*2-1;
      const speed = shape === 'Ring' ? .98+.04*random() : Math.sqrt(1-z*z)*(.79+.26*random());
      const inner = shape !== 'Ring' && i%5 === 0;
      const radius = inner ? speed*.46 : speed;
      particles.push({
        dx: Math.cos(angle)*radius, dy: Math.sin(angle)*radius,
        tint: inner || (shape === 'Ring' && i%2) ? secondary : primary,
        life: (shape === 'Willow' ? 1.65 : 1.05) + random()*.75,
        phase: random()*tau, weight: .55+random()*.8
      });
    }
    shells.push({x, y, start: clock-age, flight: .35+.56*(.84-y), shape, primary, particles,
      origin: clamp(x*.62+.19+(random()-.5)*.24)});
    if (shells.length > 18) shells.shift();
  }

  function reset() {
    shells = [];
    automatic = true;
    clock = colour = 0;
    launch(.23, .48, 1.12, 'Peony');
    launch(.73, .43, .95, 'Willow');
    launch(.53, .58, .24, 'Ring');
    next = .48;
  }
  reset();

  function glow(x, y, radius, tint, alpha) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, tint);
    light.addColorStop(1, tint+'00');
    ctx.globalAlpha = clamp(alpha);
    ctx.fillStyle = light;
    ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
  }

  function render(shell) {
    const age = clock-shell.start;
    const t = age-shell.flight;
    const x = shell.x*w, y = shell.y*h;
    const power = options.intensity/100;
    if (t < .28) {
      const progress = clamp(age/shell.flight);
      for (let i = 0; i < 32; i++) {
        const f = progress-i*.012;
        if (f < 0) break;
        const px = shell.origin*w + (x-shell.origin*w)*f;
        const py = horizon + (y-horizon)*f*(1.55-.55*f);
        ctx.fillStyle = i < 4 ? '#fff4dc' : shell.primary;
        ctx.globalAlpha = clamp((1-i/32)**2*(1-Math.max(0,t)/.28)*power);
        ctx.fillRect(px+Math.sin(i*12+age*7)*i*.09, py, 1.7, 3);
        if (!i && t < 0) glow(px, py, 10, shell.primary, power*.7);
      }
    }
    if (t < 0) return;
    const willow = shell.shape === 'Willow';
    const radius = unit*.27*options.size/100;
    const fade = Math.exp(-t*3);
    glow(x, y, radius*1.2, shell.primary, .34*fade*power);
    glow(x, y, radius*.19, '#fff0d3', fade*power);
    const count = Math.ceil(shell.particles.length*Math.min(1, .2+.4*power));
    // Evaluate each trail at several ages so its curvature is independent of frame rate.
    const steps = willow ? 14 : 10;
    const distances = [], falls = [];
    for (let j = 0; j < steps; j++) {
      const u = t-j*(willow ? .027 : .023);
      if (u < 0) break;
      distances.push(radius*(1-Math.exp(-u*(willow ? 2 : 2.8))));
      falls.push(unit*(willow ? .105 : .075)*u*u);
    }
    for (let i = 0; i < count; i++) {
      const p = shell.particles[i];
      if (t >= p.life) continue;
      const alpha = clamp((p.life-t)*1.8)*(.8+.2*Math.sin(p.phase+t*19))*Math.sqrt(power);
      const size = p.weight*(stage ? 1.65 : 1.15);
      ctx.fillStyle = ctx.strokeStyle = p.tint;
      ctx.globalAlpha = clamp(alpha*.46);
      ctx.lineWidth = size*.65;
      ctx.beginPath();
      for (let j = 0; j < distances.length; j++) {
        ctx.lineTo(x+p.dx*distances[j], y+p.dy*distances[j]+falls[j]);
      }
      ctx.stroke();
      for (let j = distances.length-1; j >= 0; j--) {
        const shift = j ? .45*Math.sin(p.phase+j*37) : 0;
        const d = j ? distances[j] + shift*(distances[j-1]-distances[j]) : distances[0];
        const px = x+p.dx*d, py = y+p.dy*d+falls[j];
        ctx.globalAlpha = clamp(alpha*(1-j/steps)**2);
        ctx.fillRect(px, py, size, size);
        if (j === 0) {
          ctx.globalAlpha = clamp(alpha*.17);
          ctx.fillRect(px-size, py-size, size*3, size*3);
          ctx.globalAlpha = clamp(alpha*.88);
          ctx.fillStyle = '#fff8ec';
          ctx.fillRect(px, py, size*.67, size*.67);
        }
      }
    }
  }

  function draw() {
    if (!w) return;
    ctx.drawImage(sky, 0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, horizon);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (const shell of shells) render(shell);
    ctx.restore();

    // Compress the sky into the water and offset each reflected scanline.
    reflection.drawImage(canvas, 0, 0, canvas.width, canvas.height*.84, 0, 0, lake.width, lake.height);
    ctx.fillStyle = '#06091a';
    ctx.fillRect(0, horizon, w, h-horizon);
    for (let i = 0; i < lake.height; i++) {
      const wave = Math.sin(i*5.7+clock*2.8)+Math.sin(i*1.3-clock*1.9);
      ctx.globalAlpha = .52-.28*i/lake.height+.12*wave;
      ctx.drawImage(lake, 0, lake.height-1-i, lake.width, 1, wave*(2+i*.055)-15, horizon+i, w+30, 1);
    }
    ctx.globalAlpha = 1;
    if (aim) {
      ctx.strokeStyle = '#fff';
      ctx.strokeRect(aim.x*w-6, aim.y*h-6, 12, 12);
    }
  }

  function tick(now) {
    frame = null;
    clock += Math.max(0, Math.min(.08, (now-last)/1000));
    last = now;
    shells = shells.filter(s => clock-s.start < s.flight+2.4);
    if (automatic && clock >= next) {
      launch(.12+random()*.76, .23+random()*.36);
      next = clock+.57+random()*.64;
    }
    draw();
    wake();
  }
  function wake() {
    if (!visible || paused || frame || !(automatic || shells.length)) return;
    frame = requestAnimationFrame(tick);
  }
  function refresh() {
    draw();
    wake();
  }
  new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    if (!w || !h) return;
    const pixel = stage ? Math.min(2, devicePixelRatio) : 1;
    canvas.width = Math.round(w*pixel);
    canvas.height = Math.round(h*pixel);
    ctx.scale(pixel, pixel);
    unit = Math.min(w,h);
    horizon = Math.round(h*.84);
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
    return {shells: shells.slice(), clock, next, automatic, colour};
  }
  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
    get('auto').setAttribute('aria-pressed', String(automatic));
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
    ({shells, clock, next, automatic, colour} = from.pop());
    buttons();
    refresh();
  }
  function fire(p) {
    checkpoint();
    if (stage) automatic = false;
    launch(p.x, p.y, paused ? 1.12 : 0);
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
    fire({x: clamp(e.offsetX/w), y: Math.min(.8, clamp(e.offsetY/h))});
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
  const auto = get('auto');
  auto.onclick = () => {
    checkpoint();
    automatic = !automatic;
    if (automatic) next = clock;
    buttons();
    refresh();
  };
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  get('clear').onclick = () => {
    checkpoint();
    automatic = false;
    shells = [];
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
    link.download = 'abnormalia-fireworks.png';
    link.href = canvas.toDataURL();
    link.click();
  };

  const theme = get('theme');
  const swatches = colours.map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Firework colour ' + (i+1));
    input.oninput = () => {
      theme.value = 'Custom';
      colours[i] = input.value.slice(1);
      colour = i;
      get('mode').value = 'cycle';
    };
    get('swatches').append(input);
    return input;
  });
  get('ink').oninput = () => { get('mode').value = 'fixed'; };
  theme.onchange = () => {
    get('mode').value = 'cycle';
    colour = 0;
    themes[theme.value].split(' ').forEach((hex, i) => {
      swatches[i].value = '#' + hex;
      colours[i] = hex;
    });
  };
  const sliders = panel.querySelectorAll('input[type=range]');
  function applySettings() {
    for (const slider of sliders) {
      const value = options[slider.id] = slider.valueAsNumber;
      slider.previousElementSibling.value = value + '%';
    }
    refresh();
  }
  for (const slider of sliders) slider.oninput = applySettings;
  applySettings();
  get('defaults').onclick = () => {
    for (const slider of sliders) slider.value = slider.defaultValue;
    get('shape').value = 'Mixed';
    get('ink').value = get('ink').defaultValue;
    theme.value = 'Festival';
    theme.onchange();
    applySettings();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, ' ': pause, a: auto, c: get('clear'), r: get('reset'), s: get('save')};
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
      aim = {x: clamp(aim.x+step[0]*.025), y: Math.min(.8, clamp(aim.y+step[1]*.025))};
      if (key === 'enter' && !e.repeat) fire(aim);
      else draw();
    }
  });
})();
