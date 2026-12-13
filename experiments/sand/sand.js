(() => {
  const stage = document.getElementById('sand');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d');
  const themes = {
    Prism: 'ffd587 ff9646 f85145 e2316c 812879 ff88ab a467f1 4b3bb8 231d64 42d4dd 1186a8 163d77 20184c 773eb1 f8547d ffa954',
    Lagoon: 'f9f0c4 9ceccc 45d8ba 178fa0 10627e 093752 061e37 197487 60c6c7 bcffff 36c8ee 1b81d8 193c94 131849 6759bb bda7eb',
    Desert: 'fff2c4 edc28f c78a5c 9c502b 512e2b b77545 e8a66d ffdb98 f1b05c d16535 a9432d 622b2b 321e2d 765047 ab826b eac6a0',
    Ember: 'fff4bd ffc052 ff831a f54715 c62722 751326 380d1e 160f1d 582338 a91a42 f74043 ff8055 ffcc77 f45816 802126 301629'
  };
  const get = id => document.getElementById(id);
  const random = Math.random;
  const clamp = (x, max) => Math.max(0, Math.min(x, max));
  const options = {size: 1.25, brush: 44, flow: 12, gravity: 100, friction: 55};
  let width, height, scale, frame, bed, top, pixels, previous, held, keyPoint;
  let flight = [];
  let animationId, paused = false, running = false, lastTime, elapsed, colour = 0, fixed = false;
  const shades = new Uint32Array(17 * 256);

  // Store pigment and brightness separately so edits recolour even moving grains.
  function tint(index, hex) {
    const rgb = parseInt(hex, 16);
    for (let i = 1; i < 256; i++) {
      const k = i / 160;
      const r = Math.min(255, (rgb >> 16)*k);
      const g = Math.min(255, ((rgb >> 8) & 255)*k);
      const b = Math.min(255, (rgb & 255)*k);
      shades[index*256+i] = 0xff000000 | b << 16 | g << 8 | r;
    }
  }
  themes.Prism.split(' ').forEach((hex, i) => tint(i, hex));

  function grain(layer, light = 1) {
    return layer*256 + Math.floor(light * (115 + random()*83));
  }

  function resize(keep, old = {width, height, bed, top}) {
    scale = Math.min(1, Math.sqrt(1200000/(canvas.clientWidth*canvas.clientHeight))) / options.size;
    width = canvas.width = Math.max(1, Math.round(canvas.clientWidth*scale));
    height = canvas.height = Math.max(1, Math.round(canvas.clientHeight*scale));
    frame = ctx.createImageData(width, height);
    pixels = new Uint32Array(frame.data.buffer);
    top = new Int32Array(width);
    bed = new Uint16Array(pixels.length);
    previous = held = keyPoint = null;
    if (keep && old.bed) {
      for (let x = 0; x < width; x++) {
        const col = Math.floor(x*old.width/width);
        top[x] = Math.round(old.top[col]*height/old.height);
        for (let y = top[x]; y < height; y++) {
          const row = Math.max(old.top[col], Math.floor(y*old.height/height));
          bed[y*width+x] = old.bed[row*old.width+col];
        }
      }
      for (const p of flight) {
        p.x *= width/old.width;
        p.y *= height/old.height;
        p.vx *= width/old.width;
        p.vy *= height/old.height;
      }
    } else {
      flight = [];
      colour = 0;
      if (stage) document.body.classList.remove('playing');
      for (let x = 0; x < width; x++) {
        const t = x / width;
        let y = Math.floor(height * (.48 + .065 * Math.sin(8*t - 2) + .022 * Math.sin(16*t + .4)));
        top[x] = y;
        for (let layer = 0; y < height; layer++) {
          const thick = height * (.042 + .024 * Math.sin(10*t + layer*1.14) +
            .012 * Math.cos(19*t - layer*.8)) * (layer % 5 === 0 ? .42 : 1);
          for (let j = 0; j < thick && y < height; j++, y++) {
            bed[y*width+x] = grain(layer % 16, 1.12 - .36*j/thick);
          }
        }
      }
    }
    draw();
  }

  function draw() {
    for (let i = 0; i < bed.length; i++) pixels[i] = shades[bed[i]];
    for (const p of flight) pixels[Math.floor(p.y)*width + Math.floor(p.x)] = shades[p.c];
    ctx.putImageData(frame, 0, 0);
  }

  function pour(x, y, amount) {
    if (y >= top[Math.floor(x)]-1) return;
    const spread = options.brush*scale*.14;
    const count = Math.floor(amount*options.flow*scale + random());
    for (let i = 0; i < count; i++) {
      const col = clamp(x + (random()-random())*spread, width-1);
      if (y >= top[Math.floor(col)]-1) continue;
      flight.push({x: col, y, c: grain(fixed ? 16 : Math.floor(colour)),
        vx: (random()-random())*scale*.7, vy: random()*scale});
    }
    colour = (colour + amount/48) % 16;
  }

  let erasing = false;
  const ring = get('brush-ring');

  function erase(x, y, radius) {
    flight = flight.filter(p => (p.x-x)**2 + (p.y-y)**2 > radius**2);
    for (let col = Math.max(0, Math.ceil(x-radius)); col <= Math.min(width-1, x+radius); col++) {
      const half = Math.sqrt(Math.max(0, radius**2 - (col-x)**2));
      const start = Math.max(top[col], Math.ceil(y-half));
      const end = Math.min(height, Math.floor(y+half)+1);
      const removed = end-start;
      if (removed <= 0) continue;
      // Columns are packed from the bottom. Drop the layers above the cut.
      for (let row = start-1; row >= top[col]; row--) {
        bed[(row+removed)*width+col] = bed[row*width+col];
      }
      for (let row = top[col]; row < top[col]+removed; row++) bed[row*width+col] = 0;
      top[col] += removed;
    }
  }

  function sweep(x, y, dx, dy, radius, speed, strength) {
    const force = (1.3 + speed*7)*scale;
    for (let col = Math.max(0, Math.ceil(x-radius)); col <= Math.min(width-1, x+radius); col++) {
      const offset = (col-x)/radius;
      const half = radius*Math.sqrt(Math.max(0, 1-offset*offset));
      const surface = top[col];
      if (y+half < surface) continue;
      // Only exposed grains can leave the bed. The buried brush shears nearby layers.
      if (y-half <= surface) {
        const depth = Math.min(height-surface, Math.floor((half-Math.abs(y-surface))*.32*strength + random()));
        for (let i = 0; i < depth; i++) {
          const src = top[col]++ * width + col;
          flight.push({x: col, y: surface, c: bed[src],
            vx: force*(dx*.85 + offset*.42 + (random()-.5)*.8),
            vy: -force*(.25 + random()*.7 - dy*.25)});
          bed[src] = 0;
        }
      }
      const end = Math.min(height-1, Math.floor(y+half));
      for (let row = Math.max(top[col], Math.ceil(y-half)); row <= end; row++) {
        const d = 1-offset*offset-((row-y)/radius)**2;
        if (random() > d*.48*strength) continue;
        const reach = radius*d*(.1+random()*.23);
        const tx = clamp(Math.round(col + dx*reach + random()-.5), width-1);
        const ty = Math.round(row + dy*reach + (random()-.5)*reach);
        if (ty < top[tx] || ty >= height) continue;
        const a = row*width+col, b = ty*width+tx;
        const c = bed[a];
        bed[a] = bed[b];
        bed[b] = c;
      }
    }
  }

  function advance() {
    let live = 0;
    const friction = options.friction/100;
    for (const p of flight) {
      p.vy += .46*scale*options.gravity/100;
      p.vx *= .994;
      const steps = Math.max(1, Math.ceil(Math.abs(p.vx)));
      let landed = false;
      for (let i = 0; i < steps; i++) {
        p.x += p.vx/steps;
        if (p.x < 0 || p.x >= width) {
          p.vx *= -.25;
          p.x = clamp(p.x, width-1);
        }
        p.y += p.vy/steps;
        if (p.y < 0) { p.y = 0; p.vy *= -.2; }
        const col = Math.floor(p.x);
        if (p.y < top[col]-1) continue;
        p.y = Math.max(0, top[col]-1);
        if (p.vy < 0) continue;
        if (p.vy > 2*scale && random() < .65-friction*.42) {
          p.vx = p.vx*.48 + (random()-.5)*p.vy*.45;
          p.vy *= -(.08 + random()*.2);
        } else {
          if (top[col]) bed[--top[col]*width+col] = p.c;
          landed = true;
        }
        break;
      }
      if (!landed) flight[live++] = p;
    }
    flight.length = live;
  }

  function settle() {
    // Check several neighbours so a one-cell staircase can still slide.
    const slope = .28 + options.friction*.0072;
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      const reverse = random() < .5;
      for (let i = 0; i < width; i++) {
        const x = reverse ? width-1-i : i;
        let to = x, excess = 0;
        for (let d = 1; d <= 3; d++) {
          const limit = Math.max(1, Math.round(d*slope));
          for (let j = x-d; j <= x+d; j += 2*d) {
            if (j < 0 || j >= width) continue;
            const drop = top[j]-top[x]-limit;
            if (drop > excess || (drop > 0 && drop === excess && random() < .5)) {
              to = j;
              excess = drop;
            }
          }
        }
        if (!excess) continue;
        const count = Math.ceil(excess/3);
        for (let n = 0; n < count; n++) {
          const src = top[x]++ * width + x;
          bed[--top[to] * width + to] = bed[src];
          bed[src] = 0;
        }
        moved = true;
      }
    }
    return moved;
  }

  function tick(now) {
    elapsed += Math.min(67, now-lastTime);
    lastTime = now;
    while (elapsed >= 1000/60) {
      elapsed -= 1000/60;
      if (held) pour(held.x, held.y, 1);
      advance();
      const moving = settle();
      running = !!(held || moving || flight.length);
      if (!running) break;
    }
    draw();
    if (running) animationId = requestAnimationFrame(tick);
  }

  function wake() {
    if (running || paused) return;
    running = true;
    elapsed = 0;
    lastTime = performance.now();
    animationId = requestAnimationFrame(tick);
  }

  function move(point, pressed) {
    if (paused) return;
    if (erasing) {
      ring.hidden = false;
      ring.style.width = ring.style.height = options.brush*2 + 'px';
      ring.style.left = point.x*canvas.clientWidth/width + 'px';
      ring.style.top = point.y*canvas.clientHeight/height + 'px';
      if (!pressed) {
        previous = null;
        return;
      }
    }
    if (stage) {
      // Group continuous hover movement and the approach to a drag.
      if (!dragging && (point.time - lastStroke > 450 || (pressed && !previous))) checkpoint();
      dragging = pressed;
      lastStroke = point.time;
      document.body.classList.add('playing');
    }
    const dx = point.x - (previous?.x ?? point.x);
    const dy = point.y - (previous?.y ?? point.y);
    const distance = Math.hypot(dx, dy);
    const radius = Math.max(3, options.brush*scale*(pressed ? 1 : .68));
    // Avoid repeatedly cutting the same column on high-frequency pointer events.
    if (erasing && previous && distance < radius*.35) return;
    const duration = previous ? Math.max(1, point.time-previous.time) : 16;
    const speed = Math.min(1, distance / (scale*duration*1.5));
    const steps = Math.max(1, Math.ceil(distance/(radius*.45)));
    // Scale displacement by path length, independent of pointer event frequency.
    const strength = distance ? Math.min(1, distance/(steps*radius*.28)) : 1;
    for (let i = steps-1; i >= 0; i--) {
      const x = point.x-dx*i/steps, y = point.y-dy*i/steps;
      if (erasing) {
        erase(x, y, radius);
        continue;
      }
      if (distance || pressed) sweep(x, y, dx/(distance || 1), dy/(distance || 1), radius, speed, strength);
      if (!pressed || !held) pour(x, y, distance ? Math.min(1, distance/(steps*9*scale)) : 1);
    }
    previous = point;
    held = pressed && !erasing ? point : null;
    wake();
  }

  const interactive = stage || canvas.hasAttribute('data-interactive');
  new ResizeObserver(() => resize(!!interactive)).observe(canvas);
  if (!interactive) return;

  const panel = stage && document.querySelector('details');
  function pointer(e) {
    if (!bed || !e.isPrimary) return;
    if (stage && fullscreen.classList.contains('active') && e.clientY <= 64 && !canvas.hasPointerCapture(e.pointerId)) {
      release();
      return;
    }
    if (e.type === 'pointerdown') {
      canvas.setPointerCapture(e.pointerId);
      if (panel) panel.open = false;
    }
    if (panel?.open) return;
    const rect = canvas.getBoundingClientRect();
    move({x: clamp((e.clientX-rect.left)*width/rect.width, width-1),
          y: clamp((e.clientY-rect.top)*height/rect.height, height-1), time: e.timeStamp}, !!e.buttons);
  }
  function release() {
    if (stage) dragging = false;
    previous = held = null;
    if (ring) ring.hidden = true;
  }
  canvas.onpointermove = canvas.onpointerdown = pointer;
  canvas.onpointerup = canvas.onpointercancel = canvas.onpointerleave = release;
  window.addEventListener('blur', release);

  if (!stage) return;
  const main = stage.closest('main');
  const fullscreen = get('fullscreen');
  const controls = main.querySelector('nav');
  const pause = get('pause');
  pause.onclick = () => {
    paused = !paused;
    release();
    lastStroke = -Infinity;
    if (paused) {
      cancelAnimationFrame(animationId);
      running = false;
    } else {
      wake();
    }
    const label = paused ? 'Resume' : 'Pause';
    pause.classList.toggle('paused', paused);
    pause.setAttribute('aria-label', label);
    pause.title = label + ' (Space)';
    pause.blur();
  };
  const undo = get('undo');
  const redo = get('redo');
  const past = [], future = [];
  let lastStroke = -Infinity, dragging = false;

  function snapshot() {
    return {
      width, height, bed: bed.slice(), top: top.slice(), flight: flight.map(p => ({...p})),
      colour, settings, playing: document.body.classList.contains('playing'), running
    };
  }

  function checkpoint() {
    lastStroke = -Infinity;
    past.push(snapshot());
    if (past.length > 12) past.shift();
    future.length = 0;
    redo.disabled = true;
    undo.disabled = false;
  }

  function restore(from, to) {
    const state = from.pop();
    if (!state) return;
    to.push(snapshot());
    release();
    lastStroke = -Infinity;
    cancelAnimationFrame(animationId);
    running = false;
    editing = null;
    settings = state.settings;
    fields.forEach((field, i) => { field.value = settings[i]; });
    for (const name of Object.keys(options)) options[name] = get(name).valueAsNumber;
    swatches.forEach((input, i) => tint(i, input.value.slice(1)));
    tint(16, get('ink').value.slice(1));
    fixed = get('pour').value === 'fixed';
    colour = state.colour;
    flight = state.flight;
    document.body.classList.toggle('playing', state.playing);
    resize(true, state);
    if (state.running || flight.length) wake();
    undo.disabled = !past.length;
    redo.disabled = !future.length;
    undo.blur();
    redo.blur();
  }
  undo.onclick = () => restore(past, future);
  redo.onclick = () => restore(future, past);

  function revealControls(e) {
    if (!fullscreen.classList.contains('active') || !e.isPrimary) return;
    controls.classList.toggle('tucked', e.clientY > 64 && !panel.open);
  }
  main.addEventListener('pointermove', revealControls);
  main.addEventListener('pointerdown', revealControls);
  function updateFullscreen() {
    const active = document.fullscreenElement === main || main.classList.contains('expanded');
    if (active === fullscreen.classList.contains('active')) return;
    panel.open = false;
    if (active) fullscreen.blur();
    controls.classList.toggle('tucked', active);
    fullscreen.classList.toggle('active', active);
    const label = active ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.title = label + ' (F)';
    fullscreen.setAttribute('aria-label', label);
  }
  document.addEventListener('fullscreenchange', updateFullscreen);
  fullscreen.onclick = async () => {
    if (document.fullscreenElement === main) {
      await document.exitFullscreen();
    } else if (document.fullscreenEnabled && !main.classList.contains('expanded')) {
      // Fill the viewport if the browser declines native fullscreen.
      await main.requestFullscreen().catch(() => main.classList.add('expanded'));
    } else {
      main.classList.toggle('expanded');
    }
    updateFullscreen();
  };

  const eraser = get('eraser');
  eraser.onclick = () => {
    release();
    erasing = !erasing;
    eraser.setAttribute('aria-pressed', String(erasing));
    eraser.blur();
  };

  const theme = get('theme');
  const swatches = themes.Prism.split(' ').map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Layer ' + (i+1));
    input.oninput = () => {
      theme.value = 'Custom';
      tint(i, input.value.slice(1));
      draw();
    };
    get('swatches').append(input);
    return input;
  });
  theme.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    checkpoint();
    const presets = Object.keys(themes);
    const step = e.key === 'ArrowUp' ? -1 : 1;
    const index = presets.indexOf(theme.value);
    theme.value = presets[index < 0 ? 0 : (index + step + presets.length) % presets.length];
    theme.onchange();
    settings = readSettings();
  };
  theme.onchange = () => {
    themes[theme.value].split(' ').forEach((hex, i) => {
      swatches[i].value = '#' + hex;
      tint(i, hex);
    });
    draw();
  };
  get('pour').onchange = () => { fixed = get('pour').value === 'fixed'; };
  get('ink').oninput = () => {
    tint(16, get('ink').value.slice(1));
    get('pour').value = 'fixed';
    fixed = true;
    draw();
  };
  tint(16, get('ink').value.slice(1));
  for (const name of Object.keys(options)) {
    const slider = get(name);
    slider.oninput = () => {
      options[name] = slider.valueAsNumber;
      if (name === 'size') resize(true);
      wake();
    };
  }
  const fields = [...panel.querySelectorAll('input, select')];
  const readSettings = () => fields.map(field => field.value);
  let settings = readSettings();
  let editing;
  // A slider drag or colour picker can emit many inputs before one change.
  panel.addEventListener('input', e => {
    if (editing !== e.target) checkpoint();
    editing = e.target;
  }, true);
  panel.addEventListener('change', () => {
    editing = null;
    settings = readSettings();
  });
  get('defaults').onclick = () => {
    checkpoint();
    theme.value = 'Prism';
    theme.onchange();
    get('ink').value = '#ffd587';
    tint(16, 'ffd587');
    get('pour').value = 'cycle';
    fixed = false;
    for (const name of Object.keys(options)) {
      const slider = get(name);
      slider.value = slider.defaultValue;
      options[name] = slider.valueAsNumber;
    }
    settings = readSettings();
    resize(true);
    wake();
  };
  get('save').onclick = () => {
    // The sky is CSS behind transparent grains, so composite it into the export.
    const snapshot = document.createElement('canvas');
    snapshot.width = canvas.clientWidth;
    snapshot.height = canvas.clientHeight;
    const image = snapshot.getContext('2d');
    image.fillStyle = getComputedStyle(main).backgroundColor;
    image.fillRect(0, 0, snapshot.width, snapshot.height);
    image.drawImage(canvas, 0, 0, snapshot.width, snapshot.height);
    snapshot.toBlob(blob => {
      if (!blob) {
        alert('Could not save the image. Try again at a smaller window size.');
        return;
      }
      const link = document.createElement('a');
      link.download = 'abnormalia-sand.png';
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }, 'image/png');
  };
  get('clear').onclick = () => {
    if (!flight.length && top.every(y => y === height)) return;
    checkpoint();
    release();
    keyPoint = null;
    flight.length = 0;
    bed.fill(0);
    top.fill(height);
    document.body.classList.add('playing');
    draw();
  };
  get('reset').onclick = () => {
    checkpoint();
    resize(false);
  };

  const shortcuts = {e: eraser, f: fullscreen, s: get('save'), c: get('clear'), r: get('reset')};
  window.addEventListener('keydown', e => {
    if (e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      const ctrlY = e.ctrlKey && !e.shiftKey && key === 'y';
      if (key !== 'z' && !ctrlY) return;
      e.preventDefault();
      if (!e.repeat) (e.shiftKey || ctrlY ? redo : undo).click();
      return;
    }
    if (key === ' ' && !panel.contains(e.target)) {
      e.preventDefault();
      if (!e.repeat) pause.click();
      return;
    }
    if (key === 'p') {
      e.preventDefault();
      if (e.repeat) return;
      release();
      panel.open = !panel.open;
      if (panel.open) {
        controls.classList.remove('tucked');
        theme.focus();
      } else {
        document.activeElement.blur();
        controls.classList.toggle('tucked', fullscreen.classList.contains('active'));
      }
      return;
    }
    if (!panel.open && Object.hasOwn(shortcuts, key)) {
      e.preventDefault();
      if (!e.repeat) shortcuts[key].click();
      return;
    }
    if (e.key === 'Escape') {
      panel.open = false;
      main.classList.remove('expanded');
      updateFullscreen();
    }
    if (!bed || e.target !== document.body) return;
    const delta = {ArrowLeft: [-12,0], ArrowRight: [12,0], ArrowUp: [0,-12], ArrowDown: [0,12], Enter: [0,0]}[e.key];
    if (!delta) return;
    e.preventDefault();
    keyPoint ??= {x: width/2, y: height/3};
    keyPoint = {x: clamp(keyPoint.x+delta[0], width-1), y: clamp(keyPoint.y+delta[1], height-1), time: e.timeStamp};
    move(keyPoint, e.key === 'Enter');
  });
  window.addEventListener('keyup', e => { if (e.key === 'Enter') release(); });
})();
