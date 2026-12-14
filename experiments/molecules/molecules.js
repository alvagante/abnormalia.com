(() => {
  const stage = document.getElementById('molecules');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d');
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const get = id => document.getElementById(id);
  // Effective model parameters in arbitrary units, for qualitative comparisons.
  const elements = {
    H: {name: 'Hydrogen', colour: '#f0efff', electrons: 1, radius: .34, s: -1.2},
    C: {name: 'Carbon', colour: '#b2bdde', electrons: 4, radius: .72, s: -2.4, p: -.8},
    N: {name: 'Nitrogen', colour: '#739fff', electrons: 5, radius: .68, s: -2.8, p: -1},
    O: {name: 'Oxygen', colour: '#ff8069', electrons: 6, radius: .64, s: -3.2, p: -1.3},
    F: {name: 'Fluorine', colour: '#9cf596', electrons: 7, radius: .6, s: -3.6, p: -1.6}
  };
  const presets = {
    Water: [['O',0,-.29], ['H',-.79,.32], ['H',.79,.32]],
    Hydrogen: [['H',-.4,0], ['H',.4,0]],
    'Hydrogen fluoride': [['H',-.46,0], ['F',.46,0]],
    'Carbon dioxide': [['O',-1.18,0], ['C',0,0], ['O',1.18,0]],
    Ethene: [['C',-.67,0], ['C',.67,0], ['H',-1.22,-.92], ['H',-1.22,.92], ['H',1.22,-.92], ['H',1.22,.92]]
  };
  const past = [], future = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let speed = reduced ? 0 : 1, time = 0, last = 0, frame;
  const waves = document.createElement('canvas');
  const waveCtx = waves.getContext('2d');
  let samples, width, rows, dots = [];
  const nuclei = new Map();
  let atoms = [], selected = -1, preset, drag, pending, visible = false;
  let w, h, cx, cy, unit, pixel, solution, previous;
  let view = 'density', height = .35, zoom = 1, contours = true, links = true;
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

  // Jacobi rotations diagonalise the small real symmetric Hamiltonian.
  function diagonalise(matrix) {
    const n = matrix.length;
    const vectors = matrix.map((_, i) => {
      const row = new Float64Array(n);
      row[i] = 1;
      return row;
    });
    for (let sweep = 0; sweep < 24; sweep++) {
      let changed = false;
      for (let i = 0; i < n; i++) {
        for (let j = i+1; j < n; j++) {
          const a = matrix[i], b = matrix[j];
          if (Math.abs(a[j]) < 1e-9) continue;
          changed = true;
          const angle = .5*Math.atan2(2*a[j], b[j]-a[i]);
          const c = Math.cos(angle), s = Math.sin(angle);
          const ii = a[i], jj = b[j], ij = a[j];
          for (let k = 0; k < n; k++) {
            if (k !== i && k !== j) {
              const x = a[k], y = b[k];
              matrix[k][i] = a[k] = c*x-s*y;
              matrix[k][j] = b[k] = s*x+c*y;
            }
            const x = vectors[i][k], y = vectors[j][k];
            vectors[i][k] = c*x-s*y;
            vectors[j][k] = s*x+c*y;
          }
          a[i] = c*c*ii+s*s*jj-2*s*c*ij;
          b[j] = s*s*ii+c*c*jj+2*s*c*ij;
          a[j] = b[i] = 0;
        }
      }
      if (!changed) break;
    }
    return vectors.map((coeff, i) => ({coeff, energy: matrix[i][i]})).sort((a,b) => a.energy-b.energy);
  }

  function solve() {
    let n = 0, electrons = 0;
    for (const atom of atoms) {
      atom.offset = n;
      n += atom.type === 'H' ? 1 : 4;
      electrons += elements[atom.type].electrons;
    }
    const matrix = Array.from({length: n}, () => new Float64Array(n));
    const pairs = [];
    function couple(i, j, value) { matrix[i][j] = matrix[j][i] = value; }
    for (const [index, a] of atoms.entries()) {
      const ea = elements[a.type], i = a.offset;
      matrix[i][i] = ea.s;
      if (ea.p) for (let k = 1; k <= 3; k++) matrix[i+k][i+k] = ea.p;
      for (const b of atoms.slice(index+1)) {
        const eb = elements[b.type], j = b.offset;
        const dx = b.x-a.x, dy = b.y-a.y, d = Math.hypot(dx, dy);
        const ratio = d/(ea.radius+eb.radius);
        if (ratio < 1.32) pairs.push([a,b]);
        const axis = [dx/d, dy/d, 0];
        const overlap = Math.min(1.7, Math.exp(2.8*(1-ratio)));
        couple(i,j,-.8*overlap);
        // Opposite s-p signs account for the direction of the p lobes.
        for (let k = 0; k < 3; k++) {
          if (ea.p) couple(i+1+k,j,.91*axis[k]*overlap);
          if (eb.p) couple(i,j+1+k,-.91*axis[k]*overlap);
          if (ea.p && eb.p) for (let l = 0; l < 3; l++) {
            couple(i+1+k,j+1+l,overlap*(1.55*axis[k]*axis[l]-(k === l ? .36 : 0)));
          }
        }
      }
    }
    const orbitals = diagonalise(matrix);
    for (const [i, mo] of orbitals.entries()) {
      mo.occupancy = clamp(electrons-2*i, 0, 2);
      // Eigenvector signs are arbitrary. Keep colours steady during a drag.
      const old = previous?.[i]?.coeff;
      if (old?.length === n && mo.coeff.reduce((sum,c,k) => sum+c*old[k],0) < 0) {
        for (let k = 0; k < n; k++) mo.coeff[k] *= -1;
      }
    }
    previous = orbitals;
    solution = {orbitals, pairs, electrons};
  }

  function sampleField(fast) {
    const {orbitals, electrons} = solution;
    const density = view === 'density';
    const levels = density ? orbitals.slice(0, Math.ceil(electrons/2)) : [orbitals[Number(view)]];
    // Bound the number of coefficient products per redraw as the basis grows.
    const cost = Math.max(1, orbitals.length*levels.length/125);
    const budget = (fast ? 22000 : stage ? 120000 : 48000)/cost;
    const scale = Math.min(.65, Math.sqrt(budget/(w*h)));
    width = Math.max(2, Math.ceil(w*scale)+1);
    rows = Math.max(2, Math.ceil(h*scale)+1);
    samples = new Float32Array(width*rows);
    const basis = new Float64Array(orbitals.length);
    const coefficients = new Float64Array(levels.length*basis.length);
    levels.forEach((mo,i) => coefficients.set(mo.coeff,i*basis.length));
    // Separate the Gaussian into horizontal and vertical factors, reused across each row.
    const dx = new Float64Array(width*atoms.length);
    const sx = new Float64Array(dx.length);
    const dy = new Float64Array(atoms.length);
    const sy = new Float64Array(atoms.length);
    for (let i = 0, k = 0; i < width; i++) {
      const x = (i*w/(width-1)-cx)/unit;
      for (const atom of atoms) {
        dx[k] = x-atom.x;
        sx[k] = Math.exp(-1.85*dx[k]*dx[k]);
        k++;
      }
    }
    for (let j = 0, p = 0; j < rows; j++) {
      const y = (j*h/(rows-1)-cy)/unit;
      for (let m = 0; m < atoms.length; m++) {
        dy[m] = y-atoms[m].y;
        sy[m] = Math.exp(-1.85*(dy[m]*dy[m]+height*height));
      }
      for (let i = 0, col = 0; i < width; i++, p++) {
        let nearby = false;
        for (let m = 0; m < atoms.length; m++, col++) {
          const k = atoms[m].offset;
          const s = sx[col]*sy[m];
          if (s > .00001) nearby = true;
          basis[k] = s;
          if (atoms[m].type !== 'H') {
            basis[k+1] = 2.72*dx[col]*s;
            basis[k+2] = 2.72*dy[m]*s;
            basis[k+3] = 2.72*height*s;
          }
        }
        if (!nearby) continue;
        let value = 0;
        let offset = 0;
        for (let m = 0; m < levels.length; m++) {
          let psi = 0;
          for (let k = 0; k < basis.length; k++) psi += coefficients[offset++]*basis[k];
          value += density ? levels[m].occupancy*psi*psi : psi;
        }
        samples[p] = density ? Math.sqrt(value)*.56 : value*1.65;
      }
    }
  }

  function sampleAt(u, v) {
    const a = Math.floor(v)*width+Math.floor(u), b = a+width;
    const dx = u-Math.floor(u), dy = v-Math.floor(v);
    return (1-dy)*(samples[a]+dx*(samples[a+1]-samples[a]))
      + dy*(samples[b]+dx*(samples[b+1]-samples[b]));
  }

  // Cache the contour layer between edits. Both layers sample the same orbital slice.
  function drawWaves(fast) {
    const scale = Math.min(1, Math.sqrt((fast ? 58000 : 900000)/(w*h)));
    waves.width = Math.ceil(w*scale);
    waves.height = Math.ceil(h*scale);
    const image = waveCtx.createImageData(waves.width, waves.height);
    const data = image.data;
    const sx = (width-1)/waves.width, sy = (rows-1)/waves.height;
    for (let j = 0, p = 0; j < waves.height; j++) {
      for (let i = 0; i < waves.width; i++, p+=4) {
        const value = sampleAt((i+.5)*sx, (j+.5)*sy);
        const amplitude = Math.abs(value);
        if (amplitude < .003) continue;
        const glow = 1-Math.exp(-amplitude*2.7);
        const band = Math.log1p(12*amplitude)*4.3;
        const line = Math.max(0, 1-Math.abs(band-Math.round(band))*7);
        data[p] = value < 0 ? 255 : 66;
        data[p+1] = value < 0 ? 128 : 216;
        data[p+2] = value < 0 ? 68 : 255;
        data[p+3] = 255*glow*(.28+.58*line);
      }
    }
    waveCtx.putImageData(image, 0, 0);
  }

  // Moving samples reveal the field without representing electron trajectories.
  function seedDots() {
    const count = Math.min(stage ? 105000 : 32000, Math.round(w*h*.09));
    // Share motion offsets to avoid evaluating trigonometry per particle.
    dots = Array.from({length: 64}, () => ({
      angle: Math.random()*2*Math.PI, rate: (.6+Math.random())*(Math.random()<.5 ? 1 : -1),
      radius: 5+Math.random()*14,
      points: Array.from({length: Math.ceil(count/64)}, () => ({
        x: Math.random()*(w+38)-19, y: Math.random()*(h+38)-19,
        threshold: Math.random(), size: .6+Math.random()*1.25
      }))
    }));
  }

  function drawDots() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sx = (width-1)/w, sy = (rows-1)/h;
    const groups = drag?.moved ? 32 : dots.length;
    for (let i = 0; i < groups; i++) {
      const group = dots[i];
      const angle = group.angle+time*group.rate;
      const ox = group.radius*Math.cos(angle), oy = group.radius*Math.sin(angle);
      for (const dot of group.points) {
        const x = dot.x+ox, y = dot.y+oy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const u = x*sx, v = y*sy;
        const value = sampleAt(u, v);
        const amplitude = Math.abs(value);
        if (amplitude < .003) continue;
        const glow = 1-Math.exp(-amplitude*2.7);
        const alpha = clamp((glow-dot.threshold)*6,0,1);
        if (!alpha) continue;
        const r = dot.size*(.42+.32*glow);
        ctx.fillStyle = value < 0 ? '#ff8044' : '#42d8ff';
        ctx.globalAlpha = alpha*(.43+.36*glow);
        if (drag?.moved) ctx.fillRect(x-r,y-r,2*r,2*r);
        else {
          ctx.beginPath();
          ctx.arc(x,y,r,0,2*Math.PI);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function nucleus(type) {
    if (nuclei.has(type)) return nuclei.get(type);
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 128;
    const c = sprite.getContext('2d');
    for (let i = 0; i < 215; i++) {
      const angle = i*2.399963;
      const distance = Math.sqrt((i+.5)/215)*56;
      c.globalAlpha = .4+.55*Math.random();
      c.fillStyle = i%4 ? elements[type].colour : '#ffffff';
      c.beginPath();
      c.arc(64+distance*Math.cos(angle),64+distance*Math.sin(angle),1.25+Math.random()*2,0,2*Math.PI);
      c.fill();
    }
    nuclei.set(type,sprite);
    return sprite;
  }

  function animate(now) {
    frame = null;
    const moving = drag?.dirty;
    if (moving || now-last >= 32) {
      time += Math.min(.08,(now-last)/1000)*speed;
      last = now;
      if (moving) {
        drag.dirty = false;
        solve();
        draw(true);
      } else paint();
    }
    wake();
  }
  function wake() {
    if (visible && (speed || drag?.dirty) && atoms.length && !frame) frame = requestAnimationFrame(animate);
  }

  const xOf = a => cx+a.x*unit;
  const yOf = a => cy+a.y*unit;
  const radius = a => clamp(unit*.18, 14, 28)*(a.type === 'H' ? .8 : 1);
  function draw(fast = false) {
    if (!visible || !w || !h) return;
    if (atoms.length) {
      sampleField(fast);
      if (contours) drawWaves(fast);
    }
    paint();
    wake();
  }
  function paint() {
    ctx.fillStyle = '#070a19';
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#a4cdff29';
    for (let x = cx%24; x < w; x+=24) {
      for (let y = cy%24; y < h; y+=24) ctx.fillRect(x,y,1,1);
    }
    if (atoms.length && contours) ctx.drawImage(waves, 0, 0, w, h);
    if (atoms.length) drawDots();
    if (links) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#faffffac';
      for (const [a,b] of solution.pairs) {
        ctx.beginPath();
        ctx.moveTo(xOf(a),yOf(a));
        ctx.lineTo(xOf(b),yOf(b));
        ctx.stroke();
      }
    }
    for (const [i,a] of atoms.entries()) {
      const x = xOf(a), y = yOf(a), r = radius(a);
      const colour = elements[a.type].colour;
      ctx.beginPath();
      ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle = '#0a1028';
      ctx.fill();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (i === selected) {
        ctx.beginPath();
        ctx.arc(x,y,r+5,0,Math.PI*2);
        ctx.strokeStyle = '#fff';
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(time*.42+i);
      ctx.drawImage(nucleus(a.type),-r,-r,2*r,2*r);
      ctx.restore();
      ctx.fillStyle = colour;
      ctx.font = 'bold ' + Math.round(r*.89) + 'px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#070a19';
      ctx.lineWidth = Math.max(3,r*.2);
      ctx.lineJoin = 'round';
      ctx.strokeText(a.type,x,y);
      ctx.fillText(a.type,x,y);
    }
  }

  function layout() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    pixel = stage ? Math.min(2,devicePixelRatio) : 1;
    canvas.width = Math.round(w*pixel);
    canvas.height = Math.round(h*pixel);
    ctx.scale(pixel,pixel);
    seedDots();
    cx = w*.5;
    cy = h*(stage ? .49 : .6);
    unit = Math.min(w/4.25,h/5.1)*zoom;
    draw();
  }
  function update(fast = false) {
    solve();
    if (stage) {
      const {orbitals, electrons} = solution;
      const select = get('view');
      if (select.options.length !== orbitals.length+1 || select.dataset.electrons !== String(electrons)) {
        select.dataset.electrons = electrons;
        select.replaceChildren(new Option('Electron density','density'));
        orbitals.forEach((mo,i) => {
          const label = i === Math.ceil(electrons/2)-1 ? 'HOMO' : i === Math.ceil(electrons/2) ? 'LUMO' : '';
          select.add(new Option('MO '+(i+1)+' · '+mo.occupancy+' e⁻ '+label, i));
        });
      }
      if (view !== 'density' && !orbitals[Number(view)]) view = 'density';
      select.value = view;
      legend();
      select.disabled = !atoms.length;
      const names = atoms.map(a => a.type);
      const formula = ['C','H','N','O','F'].map(type => {
        const count = names.filter(t => t === type).length;
        return count ? type+(count > 1 ? String(count).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d]) : '') : '';
      }).join('');
      get('formula').textContent = formula ? formula+' · '+electrons+' valence e⁻' : 'Add an atom below';
      get('preset').value = preset;
      get('remove').disabled = selected < 0;
      get('undo').disabled = !past.length;
      get('redo').disabled = !future.length;
      for (const button of get('palette').children) button.disabled = atoms.length >= 10;
    }
    draw(fast);
  }
  function load(name) {
    preset = name;
    atoms = presets[name].map(([type,x,y]) => ({type,x,y}));
    selected = -1;
    previous = null;
    view = 'density';
  }
  load('Water');
  solve();
  new ResizeObserver(layout).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      last = performance.now();
      draw();
    } else {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }).observe(canvas);

  function snapshot() {
    return {atoms: atoms.map(a => ({...a})), selected, preset, view, previous};
  }
  function checkpoint() {
    if (!stage) return;
    past.push(snapshot());
    if (past.length > 36) past.shift();
    future.length = 0;
    document.body.classList.add('playing');
  }
  function restore(from, to) {
    to.push(snapshot());
    ({atoms, selected, preset, view, previous} = from.pop());
    update();
  }
  function point(e) {
    const rect = canvas.getBoundingClientRect();
    return {x: (e.clientX-rect.left-cx)/unit, y: (e.clientY-rect.top-cy)/unit};
  }
  function free(p, skip) {
    return atoms.every((a,i) => i === skip || Math.hypot(a.x-p.x,a.y-p.y) >= .44);
  }
  function move(p, fast) {
    const a = atoms[selected];
    const r = radius(a)+4;
    const dest = {
      x: clamp(p.x,(r-cx)/unit,(w-r-cx)/unit),
      y: clamp(p.y,((stage ? 56 : 0)+r-cy)/unit,(h-r-cy-(stage ? get('dock').offsetHeight+16 : 0))/unit)
    };
    if (!free(dest, selected)) return;
    Object.assign(a, dest);
    preset = 'Custom';
    if (fast) {
      drag.dirty = true;
      wake();
    } else update();
  }
  function add(type, p) {
    if (atoms.length >= 10) return;
    if (!p || !free(p,-1)) {
      // Prefer an open site near the selection, within the visible work area.
      const centre = atoms[selected] || {x:0, y:0};
      p = atoms.length ? null : centre;
      for (let ring = 1; !p && ring <= 6; ring++) {
        for (let i = 0; i < 16; i++) {
          const angle = i*Math.PI/8;
          const candidate = {x: centre.x+ring*.92*Math.cos(angle), y: centre.y+ring*.92*Math.sin(angle)};
          if (xOf(candidate) < 24 || xOf(candidate) > w-24 || yOf(candidate) < 60 || yOf(candidate) > h-120) continue;
          if (free(candidate,-1)) { p = candidate; break; }
        }
      }
      if (!p) return;
    }
    checkpoint();
    selected = atoms.push({type, x:p.x, y:p.y})-1;
    preset = 'Custom';
    previous = null;
    update();
  }

  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || !unit) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    const p = point(e);
    selected = atoms.findIndex(a => Math.hypot(a.x-p.x,a.y-p.y)*unit < radius(a)+10);
    if (selected !== -1) {
      canvas.setPointerCapture(e.pointerId);
      drag = {dx: atoms[selected].x-p.x, dy: atoms[selected].y-p.y, moved:false};
      canvas.style.cursor = 'grabbing';
    }
    if (stage) get('remove').disabled = selected < 0;
    paint();
  };
  canvas.onpointermove = e => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
    if (!drag.moved) checkpoint();
    drag.moved = true;
    const p = point(e);
    move({x:p.x+drag.dx, y:p.y+drag.dy},true);
  };
  canvas.onlostpointercapture = () => {
    const moved = drag?.moved;
    drag = null;
    canvas.style.cursor = '';
    if (moved) update();
  };
  if (!stage) return;

  const controls = main.querySelector('nav');
  const fullscreen = get('fullscreen');
  const updateFullscreen = setupFullscreen(main, controls, fullscreen, panel);
  for (const [type, element] of Object.entries(elements)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Add '+element.name;
    button.setAttribute('aria-label', button.title);
    button.style.setProperty('--atom',element.colour);
    button.textContent = type;
    button.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      button.setPointerCapture(e.pointerId);
      pending = {x:e.clientX, y:e.clientY};
    };
    button.onpointermove = e => {
      if (!pending || !button.hasPointerCapture(e.pointerId)) return;
      button.style.transform = 'translate('+(e.clientX-pending.x)+'px,'+(e.clientY-pending.y)+'px)';
    };
    button.onpointerup = e => {
      if (!pending) return;
      const moved = Math.hypot(e.clientX-pending.x,e.clientY-pending.y)>6;
      const p = point(e);
      button.style.transform = '';
      pending = null;
      if (!moved) add(type);
      else if (xOf(p)>0 && xOf(p)<w && yOf(p)>0 && e.clientY<get('dock').getBoundingClientRect().top) add(type,p);
    };
    button.onpointercancel = () => { pending = null; button.style.transform = ''; };
    button.onclick = e => { if (!e.detail) add(type); };
    get('palette').append(button);
  }

  get('undo').onclick = () => restore(past,future);
  get('redo').onclick = () => restore(future,past);
  get('remove').onclick = () => {
    checkpoint();
    atoms.splice(selected,1);
    selected = -1;
    previous = null;
    preset = 'Custom';
    update();
  };
  get('clear').onclick = () => {
    checkpoint();
    atoms = [];
    selected = -1;
    preset = 'Custom';
    update();
  };
  get('reset').onclick = () => {
    checkpoint();
    load('Water');
    update();
  };
  get('preset').onchange = e => {
    checkpoint();
    load(e.target.value);
    update();
  };
  get('view').onchange = e => {
    document.body.classList.add('playing');
    view = e.target.value;
    legend();
    draw();
  };
  function legend() {
    get('legend').innerHTML = view === 'density' ? 'Valence density' : '+ phase &nbsp; <span>− phase</span>';
  }
  function settings(fast) {
    height = get('height').valueAsNumber/100;
    zoom = get('zoom').valueAsNumber/100;
    contours = get('contours').checked;
    links = get('links').checked;
    get('height-value').value = height.toFixed(2);
    unit = Math.min(w/4.25,h/5.1)*zoom;
    draw(fast);
  }
  const motion = get('motion');
  motion.value = speed*100;
  motion.oninput = () => {
    speed = motion.valueAsNumber/100;
    get('motion-value').value = speed ? motion.value+'%' : 'Still';
    cancelAnimationFrame(frame);
    frame = null;
    last = performance.now();
    wake();
  };
  motion.oninput();
  for (const input of panel.querySelectorAll('input:not(#motion)')) {
    input.oninput = () => settings(input.type === 'range');
    input.onchange = () => settings(false);
  }
  get('defaults').onclick = () => {
    get('height').value = 35;
    get('zoom').value = 100;
    motion.value = reduced ? 0 : 100;
    motion.oninput();
    get('contours').checked = true;
    get('links').checked = true;
    view = get('view').value = 'density';
    legend();
    settings(false);
  };
  get('save').onclick = () => {
    const link = document.createElement('a');
    link.download = 'abnormalia-molecules.png';
    link.href = canvas.toDataURL();
    link.click();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, c: get('clear'), r: get('reset'), s: get('save'), delete: get('remove')};
  window.addEventListener('keydown', e => {
    if (e.altKey || e.isComposing || drag) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key !== 'z' && !(e.ctrlKey && key === 'y')) return;
      e.preventDefault();
      if (!e.repeat) get(e.shiftKey || key === 'y' ? 'redo' : 'undo').click();
    } else if (key === 'p') {
      e.preventDefault();
      if (e.repeat) return;
      panel.open = !panel.open;
      if (panel.open) get('preset').focus();
      else document.activeElement.blur();
    } else if (key === 'escape') {
      panel.open = false;
      main.classList.remove('expanded');
      updateFullscreen();
    } else if (e.target.matches('input, select')) return;
    else if (Object.hasOwn(shortcuts,key)) {
      e.preventDefault();
      if (!e.repeat) shortcuts[key].click();
    } else if (e.target === canvas && key === 'enter' && atoms.length) {
      e.preventDefault();
      selected = (selected+1)%atoms.length;
      get('remove').disabled = false;
      draw();
    } else if (selected >= 0) {
      const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (!delta) return;
      e.preventDefault();
      if (!e.repeat) checkpoint();
      move({x:atoms[selected].x+delta[0]*.08, y:atoms[selected].y+delta[1]*.08},false);
    }
  });
  update();
})();
