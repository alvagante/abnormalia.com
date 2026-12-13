(() => {
  const stage = document.getElementById('fire');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  const themes = {
    Bonfire: '36091b b31616 ff520a ffb721 fff7bd',
    Plasma: '280c46 6917ca f51fa4 ff7e95 fff1ed',
    Wildfire: '052e38 007069 22da65 b9ff42 ffffc8',
    Frost: '141853 2348cb 008efe 5deaff f4ffff'
  };
  const colours = themes.Bonfire.split(' ');
  let palette, fuelTint, heatTint;
  const options = {wind: 0, intensity: 100, size: 32, sparks: 100};
  const past = [], future = [];
  const random = Math.random;
  const clamp = (x, max) => Math.min(max, Math.max(0, x));
  let w, h, heat, fuel, image, time = 0, embers = [];
  let pointer, aim, drawing = false, erasing = false;
  let visible = false, frame, last;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function tint() {
    palette = new Uint8ClampedArray(256*3);
    const stops = ['08050e', ...colours].map(hex => hex.match(/../g).map(pair => parseInt(pair, 16)));
    for (let i = 0; i < 256; i++) {
      const t = i/51, n = Math.min(4, Math.floor(t));
      for (let c = 0; c < 3; c++) {
        palette[i*3+c] = stops[n][c] + (stops[n+1][c]-stops[n][c])*(t-n);
      }
    }
  }
  tint();

  // Sample a seamless noise tile at two scales for the rolling plumes and fine edges.
  const tile = Float32Array.from({length: 256*256}, () => random()*2-1);
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    const a = (j&255)*256, b = ((j+1)&255)*256;
    const l = i&255, r = (i+1)&255;
    const dx = x-i, dy = y-j;
    return (1-dy)*(tile[a+l]+dx*(tile[a+r]-tile[a+l]))
      + dy*(tile[b+l]+dx*(tile[b+r]-tile[b+l]));
  }

  function sample(x, y, result) {
    if (x < 0 || x >= w-1 || y >= h-1) return 0;
    const a = (y|0)*w+(x|0), b = a+w;
    const fx = x-(x|0), fy = y-(y|0);
    const tl = (1-fy)*(1-fx)*heat[a], tr = (1-fy)*fx*heat[a+1];
    const bl = fy*(1-fx)*heat[b], br = fy*fx*heat[b+1];
    const strongest = Math.max(tl, tr, bl, br);
    result.tint = heatTint[strongest === tl ? a : strongest === tr ? a+1 : strongest === bl ? b : b+1];
    return tl+tr+bl+br;
  }

  function advance() {
    time += 1/30;
    const source = pointer || (drawing && aim);
    if (source && !erasing) stroke(source, source);
    const wind = options.wind/100, intensity = options.intensity/100;
    const rise = h*(.009+.009*intensity);
    const scale = 1/Math.min(h, w);
    const farSource = {}, nearSource = {};
    const cooling = .045/(.4+.6*intensity);
    // Heat travels upwards only, so rows below the current row still hold the previous frame.
    for (let y = 0; y < h; y++) {
      const offset = y*scale;
      for (let x = 0; x < w; x++) {
        const k = y*w+x;
        const roll = noise(x*scale*6 + time*.63, offset*5+time*2.7);
        const flicker = noise(x*scale*21 - time*.8, offset*14+time*6);
        const dx = rise*(wind*1.35 + roll*.72 + flicker*.32);
        const dy = rise*(1 + .68*noise(x*scale*10+6, offset*6+time*3) + .28*flicker);
        // Spread the rising heat along its path so a narrow stroke leaves no gaps.
        const far = sample(x-dx, y+Math.max(1, dy), farSource);
        const near = sample(x-dx*.4, y+Math.max(1, dy*.4), nearSource);
        const value = .6*far + .4*near;
        const sourceHeat = fuel[k]*(.94 + roll*.21 + flicker*.17);
        const rising = value-.76*cooling*(1+.65*flicker);
        heat[k] = Math.max(0, rising, sourceHeat);
        // Carry the gradient of the dominant heat source along the same flow.
        if (heat[k] === 0) heatTint[k] = null;
        else if (sourceHeat >= rising) heatTint[k] = fuelTint[k];
        else heatTint[k] = far*.6 >= near*.4 ? farSource.tint : nearSource.tint;
        // The bottom bed sustains combustion. Airborne strokes burn out as heat rises.
        if (y < h*.92 && fuel[k]) {
          fuel[k] = Math.max(0, fuel[k] - .085*(1+.55*flicker));
        }
        if (fuel[k] && random() < fuel[k]*options.sparks*.19/(w*h)) {
          embers.push({x, y, tint: fuelTint[k], speed: .5+random(), life: .4+random(), phase: random()*6});
        }
      }
    }
    for (const e of embers) {
      e.x += rise*(wind + .35*Math.sin(e.phase+time*5));
      e.y -= rise*e.speed;
      e.life -= 1/30;
    }
    embers = embers.filter(e => e.life > 0 && e.y > 0);
  }

  function draw() {
    const pixels = image.data;
    const gain = 255*Math.min(1.25, Math.sqrt(options.intensity/100));
    for (let i = 0; i < heat.length; i++) {
      const t = Math.min(255, Math.floor(heat[i]*gain))*3;
      const ramp = heatTint[i] || palette;
      pixels[4*i] = ramp[t];
      pixels[4*i+1] = ramp[t+1];
      pixels[4*i+2] = ramp[t+2];
      pixels[4*i+3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .38;
    ctx.filter = 'blur(' + Math.max(3, h*.035) + 'px)';
    ctx.drawImage(canvas, 0, 0);
    ctx.filter = 'none';
    ctx.globalAlpha = .85;
    for (const e of embers) {
      const t = 153*Math.min(5, 1+Math.floor(e.life*4));
      ctx.fillStyle = 'rgb(' + e.tint[t] + ',' + e.tint[t+1] + ',' + e.tint[t+2] + ')';
      ctx.fillRect(e.x, e.y, .8, 1.6*e.speed);
    }
    ctx.restore();
    if (aim) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(aim.x, aim.y, radius(), 0, Math.PI*2);
      ctx.stroke();
    }
  }

  function reset() {
    fuel.fill(0);
    heat.fill(0);
    fuelTint.fill(null);
    heatTint.fill(null);
    embers = [];
    for (let x = 0; x < w; x++) {
      const height = h*(.054 + .014*Math.cos(x*13/w) + .009*noise(x*32/w, 0));
      for (let y = h-1; y > h-height; y--) {
        fuel[y*w+x] = 1;
        fuelTint[y*w+x] = palette;
      }
    }
    for (let i = 0; i < 24; i++) advance();
  }

  function init() {
    const ratio = canvas.clientWidth/canvas.clientHeight;
    const pixels = stage ? 115000 : 30000;
    w = canvas.width = Math.round(Math.sqrt(pixels*ratio));
    h = canvas.height = Math.round(Math.sqrt(pixels/ratio));
    heat = new Float32Array(w*h);
    fuel = new Float32Array(w*h);
    fuelTint = new Array(w*h);
    heatTint = new Array(w*h);
    image = ctx.createImageData(w, h);
    reset();
  }

  function tick(now) {
    frame = null;
    if (now-last >= 1000/30-1) {
      last = now;
      advance();
      draw();
    }
    wake();
  }
  function wake() {
    if (visible && !paused && !frame) frame = requestAnimationFrame(tick);
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      if (!w) init();
      last = performance.now();
      draw();
      wake();
    } else {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }).observe(canvas);

  function snapshot() {
    return {fuel: fuel.slice(), heat: heat.slice(), fuelTint: fuelTint.slice(), heatTint: heatTint.slice(),
      time, embers: embers.map(e => ({...e}))};
  }
  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
  }
  function checkpoint() {
    if (!stage) return;
    past.push(snapshot());
    if (past.length > 12) past.shift();
    future.length = 0;
    document.body.classList.add('playing');
    buttons();
  }
  function restore(from, to) {
    release();
    to.push(snapshot());
    ({fuel, heat, fuelTint, heatTint, time, embers} = from.pop());
    buttons();
    draw();
  }

  function radius() {
    return Math.max(1, options.size*w/(2*canvas.clientWidth))*(erasing ? 1.6 : 1);
  }
  function stroke(from, to) {
    // Smooth coverage across the stroke, including subpixel centres and both end caps.
    const r = Math.max(1.75, radius()*1.45);
    const dx = to.x-from.x, dy = to.y-from.y;
    const length2 = dx*dx + dy*dy;
    const left = Math.max(0, Math.floor(Math.min(from.x, to.x)-r));
    const right = Math.min(w-1, Math.ceil(Math.max(from.x, to.x)+r));
    const top = Math.max(0, Math.floor(Math.min(from.y, to.y)-r));
    const bottom = Math.min(h-1, Math.ceil(Math.max(from.y, to.y)+r));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const t = length2 ? clamp(((x-from.x)*dx+(y-from.y)*dy)/length2, 1) : 0;
        const d = Math.hypot(x-from.x-t*dx, y-from.y-t*dy)/r;
        if (d >= 1) continue;
        const k = y*w+x;
        const weight = 1-d*d*(3-2*d);
        if (erasing) {
          const keep = Math.max(0, 1-3*weight);
          heat[k] *= keep;
          fuel[k] *= keep;
        } else {
          if (weight >= fuel[k]) fuelTint[k] = palette;
          if (weight >= heat[k]) heatTint[k] = palette;
          fuel[k] = Math.max(fuel[k], weight);
          heat[k] = Math.max(heat[k], weight);
        }
      }
    }
  }
  function paint(from, to) {
    stroke(from, to);
    draw();
  }
  function point(e) {
    return {x: clamp(e.offsetX*w/canvas.clientWidth, w-1), y: clamp(e.offsetY*h/canvas.clientHeight, h-1)};
  }
  function release() {
    pointer = null;
    drawing = false;
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || !w) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    checkpoint();
    aim = null;
    pointer = point(e);
    paint(pointer, pointer);
  };
  canvas.onpointermove = e => {
    if (!pointer || !canvas.hasPointerCapture(e.pointerId)) return;
    const p = point(e);
    paint(pointer, p);
    pointer = p;
  };
  canvas.onlostpointercapture = canvas.onpointerup = canvas.onpointercancel = release;
  window.addEventListener('blur', release);

  if (!stage) return;
  init();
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
    release();
    fuel.fill(0);
    heat.fill(0);
    fuelTint.fill(null);
    heatTint.fill(null);
    embers = [];
    draw();
  };
  get('reset').onclick = () => {
    checkpoint();
    release();
    reset();
    draw();
  };
  get('save').onclick = () => {
    const output = document.createElement('canvas');
    output.width = canvas.clientWidth;
    output.height = canvas.clientHeight;
    output.getContext('2d').drawImage(canvas, 0, 0, output.width, output.height);
    const link = document.createElement('a');
    link.download = 'abnormalia-fire.png';
    link.href = output.toDataURL();
    link.click();
  };

  const theme = get('theme');
  const swatches = colours.map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Flame colour ' + (i+1));
    input.oninput = () => {
      theme.value = 'Custom';
      colours[i] = input.value.slice(1);
      tint();
    };
    get('swatches').append(input);
    return input;
  });
  theme.onchange = () => {
    themes[theme.value].split(' ').forEach((hex, i) => {
      swatches[i].value = '#' + hex;
      colours[i] = hex;
    });
    tint();
  };
  const sliders = panel.querySelectorAll('input[type=range]');
  function applySettings() {
    for (const slider of sliders) {
      const value = options[slider.id] = slider.valueAsNumber;
      const wind = value === 0 ? 'Still' : (value < 0 ? '← ' : '→ ') + Math.abs(value);
      slider.previousElementSibling.value = slider.id === 'wind' ? wind : value + (slider.id === 'size' ? ' px' : '%');
    }
    if (!options.sparks) embers = [];
    draw();
  }
  for (const slider of sliders) slider.oninput = applySettings;
  applySettings();
  get('defaults').onclick = () => {
    for (const slider of sliders) slider.value = slider.defaultValue;
    theme.value = 'Bonfire';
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
      const start = aim || {x: w/2, y: h/2};
      aim = {x: clamp(start.x+step[0]*w*.02, w-1), y: clamp(start.y+step[1]*h*.02, h-1)};
      if (key === 'enter' && !drawing) {
        checkpoint();
        drawing = true;
      }
      if (drawing) paint(start, aim);
      else draw();
    }
  });
  window.addEventListener('keyup', e => { if (e.key === 'Enter') drawing = false; });
})();
