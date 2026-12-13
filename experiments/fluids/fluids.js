(() => {
  const stage = document.getElementById('fluids');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  const themes = {
    Electric: '19e4ff 2755ff 982aff ff2684 ffab37',
    Reef: 'a0fff2 00e69e 04add9 1473ef 9843ff',
    Sunset: 'ffdb57 ff782b ff3057 d51993 6725ee',
    Glacier: 'f2ffff 70e7ff 0992ff 4863ef b695ff'
  };
  const colours = themes.Electric.split(' ');
  const options = {vividness: 100, size: 6, swirl: 100, strength: 100, ripples: 100};
  const past = [], future = [];
  const random = Math.random;
  const clamp = (x, max) => Math.min(max, Math.max(0, x));
  let w, h, unit, image, ink, next, stream, u, v;
  let eddies = [], rings = [], colour = 0, pointer, aim;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = false, frame, last;

  // Keep the simulation and its history in the same coordinates through fullscreen changes.
  function init() {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const pixels = stage ? 175000 : 44000;
    w = canvas.width = Math.round(Math.sqrt(pixels*aspect));
    h = canvas.height = Math.round(Math.sqrt(pixels/aspect));
    unit = Math.min(w, h);
    image = ctx.createImageData(w, h);
    ink = new Float32Array(w*h*3);
    next = new Float32Array(ink.length);
    stream = new Float32Array(w*h);
    u = new Float32Array(w*h);
    v = new Float32Array(w*h);
    reset();
  }

  function vortex(x, y, radius, spin) {
    eddies.push({x, y, radius, spin});
    if (eddies.length > 36) eddies.shift();
  }

  function ripple(x, y) {
    rings.push({x, y, age: 0});
    if (rings.length > 10) rings.shift();
  }

  function drop(x, y, hex, radius) {
    const rgb = hex.match(/../g).map(pair => parseInt(pair, 16));
    for (let j = Math.max(0, Math.floor(y-radius)); j <= Math.min(h-1, y+radius); j++) {
      for (let i = Math.max(0, Math.floor(x-radius)); i <= Math.min(w-1, x+radius); i++) {
        const d = Math.hypot(i-x, j-y)/radius;
        const alpha = clamp((1-d)*7, 1);
        const k = (j*w+i)*3;
        for (let c = 0; c < 3; c++) {
          ink[k+c] += alpha * (rgb[c]*(1-.38*d*d) - ink[k+c]);
        }
      }
    }
  }

  function pour(x, y) {
    const hex = stage && get('mode').value === 'fixed' ? get('ink').value.slice(1) : colours[colour++ % colours.length];
    const radius = unit*options.size/100;
    drop(x, y, hex, radius);
    ripple(x, y);
    const a = random()*Math.PI*2;
    for (const sign of [-1, 1]) {
      vortex(x+sign*Math.cos(a)*radius, y+sign*Math.sin(a)*radius,
        radius*3, sign*options.swirl*.023);
    }
  }

  function shake(strength) {
    for (let i = 0; i < 14; i++) {
      const x = (i%7 + random())*w/7, y = (Math.floor(i/7) + random())*h/2;
      vortex(x, y, unit*(.24+random()*.22), (i%2 ? 1 : -1)*strength*(1+random()));
      if (i%3 === 0) ripple(x, y);
    }
  }

  function clear() {
    ink.fill(0);
    eddies = [];
    rings = [];
    colour = 0;
  }

  function reset() {
    clear();
    // Warp the initial bands of pigment into a marbled current.
    const palette = colours.map(hex => hex.match(/../g).map(pair => parseInt(pair, 16)));
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        let x = i/w, y = j/h - .69 + .13*Math.sin(6*x-.4);
        const envelope = Math.exp(-14*y*y);
        for (let k = 1; k <= 16; k *= 2) {
          x += .098*Math.sin(8*k*y + k)/k;
          y += .105*Math.sin(9*k*x - k)/k;
        }
        const t = clamp(4*x + y*2, 3.999);
        const n = Math.floor(t);
        const strand = .5 + .5*Math.sin(48*y + 5*Math.sin(13*x));
        const light = envelope*(.22 + .58*strand + .55*strand**12);
        for (let c = 0; c < 3; c++) {
          ink[3*(j*w+i)+c] = light*((1-t+n)*palette[n][c] + (t-n)*palette[n+1][c]);
        }
      }
    }
    shake(.48);
  }

  function advance(dt) {
    // A constant stream function along the walls keeps ink inside the pool.
    stream.fill(0);
    for (const e of eddies) {
      const r = e.radius;
      const spin = e.spin*dt*r*r/12;
      for (let j = Math.max(0, Math.floor(e.y-r)); j <= Math.min(h-1, e.y+r); j++) {
        const dy = j-e.y;
        for (let i = Math.max(0, Math.floor(e.x-r)); i <= Math.min(w-1, e.x+r); i++) {
          const dx = i-e.x;
          const weight = 1 - (dx*dx + dy*dy)/(r*r);
          if (weight <= 0) continue;
          const edge = Math.min(1, Math.min(i, w-1-i, j, h-1-j)/(r*.6));
          stream[j*w+i] += spin*weight*weight*weight*edge*(2-edge);
        }
      }
      e.spin *= Math.exp(-.46*dt);
    }
    eddies = eddies.filter(e => Math.abs(e.spin) > .025);
    for (const ring of rings) ring.age += dt;
    rings = rings.filter(ring => ring.age < 1.6);

    // The rotated gradient is divergence-free, even when currents overlap.
    for (let j = 0, k = 0; j < h; j++) {
      for (let i = 0; i < w; i++, k++) {
        u[k] = (j === h-1 ? 0 : stream[k+w]) - (j === 0 ? 0 : stream[k-w]);
        v[k] = (i === 0 ? 0 : stream[k-1]) - (i === w-1 ? 0 : stream[k+1]);
      }
    }

    // Sample velocity halfway back along the path to limit drift in tight turns.
    for (let j = 0, k = 0; j < h; j++) {
      for (let i = 0; i < w; i++, k++) {
        const mid = Math.round(clamp(j-v[k]*.5, h-1))*w + Math.round(clamp(i-u[k]*.5, w-1));
        const x = clamp(i-u[mid], w-1.001), y = clamp(j-v[mid], h-1.001);
        const dx = x-(x|0), dy = y-(y|0);
        const src = ((y|0)*w+(x|0))*3;
        for (let c = 0; c < 3; c++) {
          const a = src+c, b = a+w*3;
          next[k*3+c] = (1-dy)*(ink[a]+dx*(ink[a+3]-ink[a]))
            + dy*(ink[b]+dx*(ink[b+3]-ink[b]));
        }
      }
    }
    [ink, next] = [next, ink];
  }

  function draw() {
    const data = image.data;
    // Adjust pigment at render time so the original mixture stays recoverable.
    const vividness = options.vividness / 100;
    for (let k = 0; k < w*h; k++) {
      const r = ink[3*k], g = ink[3*k+1], b = ink[3*k+2];
      const neutral = (.2126*r + .7152*g + .0722*b) * (1-vividness);
      data[4*k] = 4 + neutral + r*vividness;
      data[4*k+1] = 13 + neutral + g*vividness;
      data[4*k+2] = 32 + neutral + b*vividness;
      data[4*k+3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    for (const {x, y, age} of rings) {
      for (let i = 0; i < 3; i++) {
        const radius = unit*(.29*age - i*.025);
        if (radius <= 0) continue;
        ctx.strokeStyle = 'rgba(190,245,255,' + (.32*(1-age/1.6)**2*options.ripples/100/(i+1)) + ')';
        ctx.lineWidth = unit*.003;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2*Math.PI);
        ctx.stroke();
      }
    }
    if (aim) {
      ctx.strokeStyle = 'white';
      ctx.strokeRect(aim.x-4, aim.y-4, 8, 8);
    }
  }

  function tick(now) {
    frame = null;
    const dt = Math.max(0, Math.min(.04, (now-last)/1000));
    last = now;
    advance(dt);
    draw();
    if (eddies.length || rings.length) frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (paused || !visible || frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function show() {
    draw();
    wake();
  }

  function snapshot() {
    return {ink: ink.slice(), eddies: eddies.map(e => ({...e})), rings: rings.map(r => ({...r})), colour};
  }

  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
  }

  function checkpoint() {
    if (!stage) return;
    past.push(snapshot());
    if (past.length > 10) past.shift();
    future.length = 0;
    document.body.classList.add('playing');
    buttons();
  }

  function restore(from, to) {
    pointer = aim = null;
    to.push(snapshot());
    ({ink, eddies, rings, colour} = from.pop());
    buttons();
    show();
  }

  function point(e) {
    return {x: clamp(e.offsetX*w/canvas.clientWidth, w-1), y: clamp(e.offsetY*h/canvas.clientHeight, h-1)};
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
    pour(pointer.x, pointer.y);
    show();
  };
  canvas.onpointermove = e => {
    if (!pointer || !canvas.hasPointerCapture(e.pointerId)) return;
    const p = point(e);
    const dx = p.x-pointer.x, dy = p.y-pointer.y;
    const distance = Math.hypot(dx, dy);
    if (distance < unit*.018) return;
    const r = unit*.09;
    for (const sign of [-1, 1]) {
      vortex(p.x-sign*dy*r/distance, p.y+sign*dx*r/distance, r*3,
        sign*Math.min(4, distance/r*6)*options.swirl/100);
    }
    pointer = p;
    wake();
  };
  function release() { pointer = null; }
  canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = release;
  window.addEventListener('blur', release);

  if (stage) init();
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      if (!w) init();
      show();
    } else {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }).observe(canvas);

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
    updatePause();
    wake();
  };
  updatePause();
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  for (const [id, action] of Object.entries({shake: () => shake(options.strength*.022), clear, reset})) {
    get(id).onclick = () => {
      checkpoint();
      pointer = aim = null;
      action();
      show();
    };
  }
  get('save').onclick = () => {
    const link = document.createElement('a');
    link.download = 'abnormalia-fluids.png';
    const output = document.createElement('canvas');
    output.width = canvas.clientWidth;
    output.height = canvas.clientHeight;
    output.getContext('2d').drawImage(canvas, 0, 0, output.width, output.height);
    link.href = output.toDataURL();
    link.click();
  };

  const theme = get('theme');
  const swatches = colours.map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Drop colour ' + (i+1));
    input.oninput = () => {
      theme.value = 'Custom';
      colours[i] = input.value.slice(1);
      get('mode').value = 'cycle';
      colour = i;
    };
    get('swatches').append(input);
    return input;
  });
  theme.onchange = () => {
    themes[theme.value].split(' ').forEach((hex, i) => {
      swatches[i].value = '#' + hex;
      colours[i] = hex;
    });
    colour = 0;
    get('mode').value = 'cycle';
  };
  get('ink').oninput = () => { get('mode').value = 'fixed'; };
  for (const name of Object.keys(options)) {
    const slider = get(name);
    slider.oninput = () => {
      options[name] = slider.valueAsNumber;
      draw();
    };
  }
  get('defaults').onclick = () => {
    theme.value = 'Electric';
    theme.onchange();
    get('ink').value = get('ink').defaultValue;
    for (const name of Object.keys(options)) {
      const slider = get(name);
      slider.value = slider.defaultValue;
      options[name] = slider.valueAsNumber;
    }
    draw();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, ' ': pause, w: get('shake'), c: get('clear'), r: get('reset'), s: get('save')};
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
      aim ??= {x: w/2, y: h/2};
      aim.x = clamp(aim.x+step[0]*unit*.04, w-1);
      aim.y = clamp(aim.y+step[1]*unit*.04, h-1);
      if (key === 'enter' && !e.repeat) {
        checkpoint();
        pour(aim.x, aim.y);
      }
      show();
    }
  });
})();
