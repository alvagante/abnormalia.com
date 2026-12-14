(() => {
  const stage = document.getElementById('kaleidoscope');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  const themes = {
    Acid: '3512be 00eaff bfff21 ff7034 ff138b',
    Infrared: '6217ca ef1255 ff6b23 fff68e fc42c6',
    Lagoon: '1426b9 00aaff 29ffac edffbc 36e7ff',
    Ultraviolet: '3810bf 9b1dff ff30e1 ffd1fa 6c84ff'
  };
  const colours = themes.Acid.split(' ');
  const opening = {fractal: 'Mandelbrot', mirrors: 'Mandala', segments: 12, zoom: 100,
    phase: .4, seed: .62, palette: colours.slice()};
  let state = {...opening};
  const past = [], future = [];
  const tau = Math.PI*2;
  let frame, last, held, visible = false, speed = 1, image;
  const ramp = new Float32Array(1024*3);

  function tint() {
    const stops = state.palette.map(hex => hex.match(/../g).map(pair => parseInt(pair, 16)));
    for (let i = 0; i < 1024; i++) {
      const t = i*stops.length/1024, n = Math.floor(t);
      const a = stops[n], b = stops[(n+1)%stops.length];
      for (let c = 0; c < 3; c++) ramp[3*i+c] = a[c]+(b[c]-a[c])*(t-n);
    }
  }
  tint();

  function render(moving = false) {
    if (!visible || !canvas.clientWidth || !canvas.clientHeight) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const budget = moving ? (stage ? 128000 : 60000) : (stage ? 2600000 : 290000);
    const scale = Math.min(devicePixelRatio, Math.sqrt(budget/(width*height)));
    const w = Math.max(2, Math.round(width*scale/2)*2);
    const h = Math.max(2, Math.round(height*scale/2)*2);
    if (!image || canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      image = ctx.createImageData(w, h);
    }
    const {fractal, mirrors, segments, phase, seed, zoom} = state;
    const step = tau/segments;
    const angle = seed*.81 + phase*.22;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const cx = -.73+.14*Math.sin(seed+phase*.47);
    const cy = .19+.22*Math.cos(seed*1.6+phase*.35);
    const spin = phase*.08+seed*.12;
    const unit = 200/(Math.min(w,h)*zoom);
    const julia = fractal === 'Julia', ship = fractal === 'Burning Ship';
    const inversion = fractal === 'Inversion';
    const mosaic = segments >= 3 && mirrors === 'Mosaic', spiral = mirrors === 'Spiral', pinwheel = mirrors === 'Pinwheel';
    const data = image.data;
    const hue = 1024*(seed*.26+phase*.055);
    // Odd counts lack half-turn symmetry. Two segments reflect across the vertical axis.
    const mirror = segments === 2;
    const halfTurn = segments > 2 && segments % 2 === 0;
    const rows = halfTurn ? h/2 : h;
    const columns = mirror ? w/2 : w;
    const pixels = new Uint32Array(data.buffer);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        let x = (i+.5-w/2)*unit, y = (j+.5-h/2)*unit;
        if (mosaic) {
          x = x*2.35;
          y = y*2.35;
          x = (x-2*Math.floor((x+1)/2));
          y = (y-2*Math.floor((y+1)/2));
        }
        const radius = Math.sqrt(x*x+y*y);
        let u = x, v = y;
        if (segments >= 3) {
          let a = Math.atan2(y,x)+spin;
          if (spiral) a += 1.32*Math.log(1+radius*2);
          a -= step*Math.floor(a/step);
          a = pinwheel ? a-step/2 : Math.abs(a-step/2);
          // Repeat the radial domain smoothly so wide screens retain detail at the edges.
          u = Math.sin(radius*2.55-1.42+.24*Math.cos(phase*.4+seed))*1.12;
          v = radius*Math.sin(a)*Math.sqrt(segments)*1.12;
        }
        const rx = u*cos-v*sin, ry = u*sin+v*cos;
        let zx = julia ? rx : 0, zy = julia ? ry : 0;
        const real = julia ? cx : rx-(ship ? .72 : .5);
        const imag = julia ? cy : ry-(ship ? .28 : 0);
        let trap = 10, orbit = 0, n = 0;
        if (inversion) {
          zx = rx;
          zy = ry;
          for (; n < 6; n++) {
            zx = Math.abs(zx%2);
            zy = Math.abs(zy%2);
            if (zx > 1) zx = 2-zx;
            if (zy > 1) zy = 2-zy;
            const r2 = zx*zx+zy*zy;
            const gain = 1.12/Math.max(.36, r2);
            zx = zx*gain+cx;
            zy = zy*gain-cy-.45;
            trap = Math.min(trap, Math.abs(r2-.69)+n*.012);
            orbit += r2/(1+n);
          }
        } else {
          for (; n < 27; n++) {
            const xx = zx*zx, yy = zy*zy;
            if (xx+yy > 16) break;
            const product = 2*zx*zy;
            zy = (ship ? Math.abs(product) : product)+imag;
            zx = xx-yy+real;
            const r2 = zx*zx+zy*zy;
            trap = Math.min(trap, Math.abs(r2-.63)+n*.002, Math.abs(zx*zy)*1.8+.015+n*.003);
            orbit += 1/(.4+r2);
          }
        }
        const edge = 1/(1+trap*(inversion ? 11 : 18));
        const smooth = !inversion && n < 27 ? n-Math.log2(Math.log(zx*zx+zy*zy)) : orbit*.3;
        const index = ((hue+smooth*71+edge*410+radius*115+orbit*11)&1023)*3;
        const shine = edge**7*145;
        const light = .028 + edge*edge*1.85 + .15*(1+Math.sin(orbit*2.4+radius*12))*edge;
        const k = j*w+i, p = k*4;
        data[p] = 4+ramp[index]*light+shine;
        data[p+1] = 2+ramp[index+1]*light+shine;
        data[p+2] = 14+ramp[index+2]*light+shine;
        data[p+3] = 255;
        if (halfTurn) pixels[pixels.length-1-k] = pixels[k];
        else if (mirror) pixels[j*w+w-1-i] = pixels[k];
      }
    }
    ctx.putImageData(image, 0, 0);
    if (!stage) {
      const shade = ctx.createLinearGradient(0, 0, w*.35, h*.52);
      shade.addColorStop(0, '#050317f5');
      shade.addColorStop(.58, '#050317a8');
      shade.addColorStop(1, '#05031700');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function tick(now) {
    state.phase += Math.min(.09, Math.max(0, (now-last)/1000))*speed;
    last = now;
    render(true);
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    if (held == null) return;
    held = null;
    cancelAnimationFrame(frame);
    render();
  }
  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
  }
  function checkpoint() {
    past.push({...state});
    if (past.length > 40) past.shift();
    future.length = 0;
    buttons();
  }
  function begin(id) {
    if (held != null) return;
    if (stage) {
      checkpoint();
      document.body.classList.add('playing');
    }
    held = id;
    state = {...state, phase: 0, seed: Math.random()*tau, palette: colours.slice()};
    tint();
    last = performance.now();
    render(true);
    frame = requestAnimationFrame(tick);
  }
  new ResizeObserver(() => render(held != null)).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) render();
    else stop();
  }).observe(canvas);

  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || held != null) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    begin(e.pointerId);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (held === e.pointerId) stop();
  };
  window.addEventListener('blur', stop);

  if (!stage) return;
  const controls = main.querySelector('nav');
  const fullscreen = get('fullscreen');
  const updateFullscreen = setupFullscreen(main, controls, fullscreen, panel);
  const theme = get('theme');
  const swatches = colours.map((hex, i) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#' + hex;
    input.setAttribute('aria-label', 'Next palette colour ' + (i+1));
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

  function updateControls() {
    for (const id of ['fractal', 'mirrors', 'segments', 'zoom']) get(id).value = state[id];
    get('mirrors').disabled = state.segments < 3;
    for (const slider of panel.querySelectorAll('input[type=range]')) {
      slider.previousElementSibling.value = slider.id === 'segments'
        ? ({1: '1 · Original', 2: '2 · Mirror'}[state.segments] || slider.value)
        : slider.value + '%';
    }
  }
  updateControls();
  function restore(from, to) {
    stop();
    to.push(state);
    state = from.pop();
    tint();
    updateControls();
    buttons();
    render();
  }
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  get('reset').onclick = () => {
    stop();
    checkpoint();
    state = {...opening};
    tint();
    updateControls();
    render();
  };
  get('save').onclick = () => {
    stop();
    const link = document.createElement('a');
    link.download = 'abnormalia-kaleidoscope.png';
    link.href = canvas.toDataURL();
    link.click();
  };
  for (const id of ['fractal', 'mirrors', 'segments', 'zoom']) {
    const field = get(id);
    let editing = false;
    field.oninput = () => {
      if (!editing) checkpoint();
      editing = true;
      state[id] = field.type === 'range' ? field.valueAsNumber : field.value;
      updateControls();
      render(field.type === 'range');
    };
    field.onchange = () => {
      editing = false;
      if (field.type === 'range') render();
    };
  }
  get('speed').oninput = () => {
    speed = get('speed').valueAsNumber/100;
    updateControls();
  };
  get('defaults').onclick = () => {
    checkpoint();
    state = {...state, fractal: opening.fractal, mirrors: opening.mirrors, segments: opening.segments, zoom: opening.zoom};
    get('speed').value = 100;
    speed = 1;
    theme.value = 'Acid';
    theme.onchange();
    updateControls();
    render();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, r: get('reset'), s: get('save')};
  window.addEventListener('keydown', e => {
    if (e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key !== 'z' && !(e.ctrlKey && key === 'y')) return;
      e.preventDefault();
      if (!e.repeat) get(e.shiftKey || key === 'y' ? 'redo' : 'undo').click();
    } else if (key === 'p') {
      e.preventDefault();
      if (e.repeat) return;
      panel.open = !panel.open;
      if (panel.open) get('fractal').focus();
      else document.activeElement.blur();
    } else if (key === 'escape') {
      panel.open = false;
      main.classList.remove('expanded');
      updateFullscreen();
    } else if (panel.contains(e.target)) return;
    else if (key === ' ' && e.target === document.body) {
      e.preventDefault();
      if (!e.repeat) begin('keyboard');
    } else if (Object.hasOwn(shortcuts, key)) {
      e.preventDefault();
      if (!e.repeat) shortcuts[key].click();
    }
  });
  window.addEventListener('keyup', e => {
    if (e.key === ' ' && held === 'keyboard') stop();
  });
})();
