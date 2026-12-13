(() => {
  const stage = document.getElementById('galaxy');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d');
  const main = stage?.closest('main');
  const get = id => document.getElementById(id);
  const random = Math.random;
  const angle = .23;
  const tau = 2 * Math.PI;
  const noise = () => random() + random() + random() - 1.5;
  const sky = document.createElement('canvas');
  const stars = [];
  const panel = main?.querySelector('details');
  let rotation = 0, speed = .19, gravity = 1;
  const past = [], future = [];
  let wells = [], held, aim;
  let scale, cx, cy, tilt, pixel;
  let visible = false, paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame, lastTime;

  // Pre-render the diffuse light so each star needs only one draw call.
  function glow(rgb, core) {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 64;
    const brush = sprite.getContext('2d');
    const light = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, core ? '#fff' : 'rgba(' + rgb + ',.42)');
    light.addColorStop(.14, 'rgba(' + rgb + ',' + (core ? .95 : .32) + ')');
    light.addColorStop(.38, 'rgba(' + rgb + ',' + (core ? .22 : .16) + ')');
    light.addColorStop(1, 'rgba(' + rgb + ',0)');
    brush.fillStyle = light;
    brush.fillRect(0, 0, 64, 64);
    return sprite;
  }
  const themes = {
    Nebula: 'ffae67 ff7399 9779ff 55b3ff c6f1ff',
    Aurora: 'fff897 8dfbb6 28d1c5 578afa d2fcff',
    Ember: 'fff5c3 ffc04b ff6939 d52a61 ffb190',
    Ice: 'ffffff d0f5ff 75dbff 4574dd eae8ff'
  };
  const sparks = [], clouds = [];
  function tint(i, hex) {
    const rgb = hex.match(/../g).map(pair => parseInt(pair, 16)).join(',');
    sparks[i] = glow(rgb, true);
    clouds[i] = glow(rgb, false);
  }
  themes.Nebula.split(' ').forEach((hex, i) => tint(i, hex));

  let background = {stars: sparks.slice(), haze: clouds[2]};

  function populate() {
    const count = stage ? get('count').valueAsNumber : 5400;
    if (stars.length > count) stars.length = count;
    for (let i = stars.length; i < count; i++) {
      const dust = random() < .12;
      const r = .015 + .98 * random() ** 1.32;
      const arm = i % 4;
      const phase = rotation + arm * tau/4 - 4.6 * Math.log(1 + 3*r) + .13 * Math.sin(22*r + arm)
        + noise() * (random() < .18 ? 3 : .21 + .07/r);
      const x = r * Math.cos(phase) + .033 * noise();
      const y = r * Math.sin(phase) + .033 * noise();
      const tint = Math.min(4, Math.floor(4*r + random() * 1.4));
      stars.push({x, y, vx: -y*speed, vy: x*speed, z: noise() * .047,
        sprite: dust ? clouds[tint] : sparks[random() < .18 ? 4 : tint],
        size: dust ? 32 + random()*68 : 2 + 7 * random()**5, dust});
    }
  }

  function resize() {
    pixel = Math.min(devicePixelRatio, 2);
    sky.width = canvas.width = Math.round(canvas.clientWidth * pixel);
    sky.height = canvas.height = Math.round(canvas.clientHeight * pixel);
    const {width, height} = canvas;
    cx = width * (!stage && width > height*1.6 ? .64 : .5);
    cy = height * (main?.matches(':fullscreen, .expanded') ? .5 : .6);
    scale = Math.min(width*.47, height*.74);
    tilt = Math.min(.83, height*.405/scale);
    paintSky();
    draw();
  }

  function paintSky() {
    const {width, height} = sky;
    const bg = sky.getContext('2d');
    bg.fillStyle = '#050611';
    bg.fillRect(0, 0, width, height);
    for (let i = 0; i < width*height/(560*pixel*pixel); i++) {
      const size = pixel * (random() < .04 ? 9 : 1 + random()*3);
      bg.globalAlpha = .15 + random()*.55;
      bg.drawImage(background.stars[i%5], random()*width, random()*height, size, size);
    }
  }

  function advance(dt) {
    // Integrate the central harmonic orbit exactly to avoid drift when changing speed.
    rotation += speed * dt;
    const c = Math.cos(speed * dt), s = Math.sin(speed * dt);
    const travel = speed ? s / speed : dt;
    for (const star of stars) {
      let ax = 0, ay = 0;
      for (const well of wells) {
        const dx = well.x - star.x, dy = well.y - star.y;
        const d2 = dx*dx + dy*dy + .0016 + well.mass*.03;
        const pull = gravity * well.mass / (d2 * Math.sqrt(d2));
        ax += dx * pull;
        ay += dy * pull;
      }
      star.vx += ax * dt;
      star.vy += ay * dt;
      const {x, y, vx, vy} = star;
      star.x = c*x + travel*vx;
      star.y = c*y + travel*vy;
      star.vx = c*vx - speed*s*x;
      star.vy = c*vy - speed*s*y;
    }
  }

  function draw() {
    if (!scale) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(sky, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-angle);
    ctx.globalAlpha = .48;
    ctx.drawImage(background.haze, -scale, -scale*tilt, 2*scale, 2*scale*tilt);
    const unit = Math.min(pixel, scale/350);
    for (const star of stars) {
      const size = star.size * (star.dust ? scale/500 : unit);
      ctx.globalAlpha = star.dust ? .11 : .84;
      ctx.drawImage(star.sprite, star.x*scale-size/2, (star.y*tilt+star.z)*scale-size/2, size, size);
    }
    ctx.globalAlpha = 1;
    for (const point of wells) {
      const x = point.x*scale, y = point.y*tilt*scale;
      const radius = 4*pixel + Math.sqrt(point.mass)*scale*.32;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(point.sprite, x-3*radius, y-3*radius, 6*radius, 6*radius);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, tau);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#070416';
      ctx.fill();
      ctx.strokeStyle = '#ffbc90';
      ctx.lineWidth = pixel;
      ctx.stroke();
    }
    ctx.restore();
    if (aim) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'white';
      ctx.strokeRect(aim.x-6*pixel, aim.y-6*pixel, 12*pixel, 12*pixel);
      ctx.restore();
    }
  }

  function tick(now) {
    frame = null;
    if (held) held.mass = .002 + .014 * Math.log1p(Math.max(0, now-held.start)/500);
    if (!paused) advance(Math.max(0, Math.min(.04, (now-lastTime)/1000)));
    lastTime = now;
    draw();
    if (!paused || held) frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (!visible || frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function buttons() {
    if (!stage) return;
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
    get('clear').disabled = !wells.length;
  }

  function checkpoint() {
    if (!stage) return;
    past.push(wells);
    if (past.length > 32) past.shift();
    future.length = 0;
  }

  function create(x, y, pointerId) {
    if (held || !scale) return;
    checkpoint();
    const c = Math.cos(angle), s = Math.sin(angle);
    held = {x: (x*c-y*s)/scale, y: (x*s+y*c)/(tilt*scale),
      pointerId, sprite: sparks[1], mass: .002, start: performance.now()};
    // Bound the per-star force calculations on long runs.
    wells = [...wells.slice(-23), held];
    if (stage) document.body.classList.add('playing');
    buttons();
    wake();
  }
  function release() {
    held = null;
  }

  populate();
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
    else {
      release();
      cancelAnimationFrame(frame);
      frame = null;
    }
  }).observe(canvas);

  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || held) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    aim = null;
    canvas.setPointerCapture(e.pointerId);
    create(e.offsetX*pixel-cx, e.offsetY*pixel-cy, e.pointerId);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (held?.pointerId === e.pointerId) release();
  };
  window.addEventListener('blur', release);

  if (!stage) return;
  const fullscreen = get('fullscreen');
  const controls = main.querySelector('nav');
  const updateFullscreen = setupFullscreen(main, controls, fullscreen, panel);
  const theme = get('theme');
  const swatches = themes.Nebula.split(' ').map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Star colour ' + (i+1));
    input.oninput = () => {
      theme.value = 'Custom';
      tint(i, input.value.slice(1));
    };
    get('swatches').append(input);
    return input;
  });
  theme.onchange = () => {
    themes[theme.value].split(' ').forEach((hex, i) => {
      swatches[i].value = '#' + hex;
      tint(i, hex);
    });
  };

  const sliders = panel.querySelectorAll('input[type=range]');
  function applySettings() {
    const next = .19 * get('speed').valueAsNumber;
    if (next !== speed) {
      // Preserve velocities imparted by gravity points.
      for (const star of stars) {
        star.vx -= star.y * (next-speed);
        star.vy += star.x * (next-speed);
      }
      speed = next;
    }
    gravity = get('gravity').valueAsNumber / 100;
    populate();
    for (const slider of sliders) {
      const suffix = {speed: '×', count: '', gravity: '%'}[slider.id];
      slider.previousElementSibling.value = slider.valueAsNumber.toLocaleString('en') + suffix;
    }
    draw();
  }
  for (const slider of sliders) slider.oninput = applySettings;
  applySettings();
  get('defaults').onclick = () => {
    for (const slider of sliders) slider.value = slider.defaultValue;
    theme.value = 'Nebula';
    theme.onchange();
    applySettings();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };

  const pause = get('pause');
  function updatePause() {
    const label = paused ? 'Resume' : 'Pause';
    pause.classList.toggle('paused', paused);
    pause.setAttribute('aria-label', label);
    pause.title = label + ' (Space)';
  }
  pause.onclick = () => {
    paused = !paused;
    updatePause();
    wake();
  };
  updatePause();
  buttons();

  function restore(from, to) {
    release();
    to.push(wells);
    wells = from.pop();
    buttons();
    draw();
  }
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  get('clear').onclick = () => {
    checkpoint();
    release();
    wells = [];
    buttons();
    draw();
  };
  get('reset').onclick = () => {
    release();
    aim = null;
    wells = [];
    past.length = future.length = 0;
    stars.length = rotation = 0;
    background = {stars: sparks.slice(), haze: clouds[2]};
    paintSky();
    populate();
    buttons();
    draw();
  };
  get('save').onclick = () => {
    const link = document.createElement('a');
    link.download = 'abnormalia-galaxy.png';
    link.href = canvas.toDataURL();
    link.click();
  };
  const shortcuts = {f: fullscreen, ' ': pause, c: get('clear'), r: get('reset'), s: get('save')};
  window.addEventListener('keydown', e => {
    if (e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (!e.ctrlKey && !e.metaKey && key === 'p') {
      e.preventDefault();
      if (e.repeat) return;
      panel.open = !panel.open;
      if (panel.open) theme.focus();
      else document.activeElement.blur();
      return;
    }
    if (panel.open && key === 'escape') {
      panel.open = false;
      document.activeElement.blur();
      return;
    }
    if (panel.contains(e.target)) return;
    if (e.ctrlKey || e.metaKey) {
      if (key !== 'z' && !(e.ctrlKey && key === 'y')) return;
      e.preventDefault();
      if (!e.repeat) get(e.shiftKey || key === 'y' ? 'redo' : 'undo').click();
    } else if (Object.hasOwn(shortcuts, key)) {
      e.preventDefault();
      if (!e.repeat) shortcuts[key].click();
    } else if (key === 'escape') {
      main.classList.remove('expanded');
      updateFullscreen();
      aim = null;
      draw();
    } else if (e.target === document.body || e.target === canvas) {
      const step = {ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1], Enter: [0,0]}[e.key];
      if (!step) return;
      e.preventDefault();
      aim ??= {x: 0, y: 0};
      aim.x = Math.max(-cx, Math.min(canvas.width-cx, aim.x+step[0]*12*pixel));
      aim.y = Math.max(-cy, Math.min(canvas.height-cy, aim.y+step[1]*12*pixel));
      if (key === 'enter' && !e.repeat) create(aim.x, aim.y);
      draw();
    }
  });
  window.addEventListener('keyup', e => {
    if (e.key === 'Enter' && held?.pointerId === undefined) release();
  });
})();
