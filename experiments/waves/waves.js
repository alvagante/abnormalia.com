(() => {
  const get = id => document.getElementById(id);
  const stage = get('waves');
  const canvas = stage || document.currentScript.previousElementSibling;
  const ctx = canvas.getContext('2d', {alpha: false});
  const main = stage?.closest('main');
  const panel = main?.querySelector('details');
  const options = {automatic: true, swell: 150, curl: 100, foam: 100, foamDuration: 100,
    rippleHeight: 100, rippleDuration: 100, chop: 70, strength: 100, speed: 70};
  const scatter = Float32Array.from({length: 4096}, Math.random);
  const past = [], future = [];
  const tau = 2*Math.PI;
  const clamp = x => Math.max(0, Math.min(1, x));
  let w, h, unit, frame, last, visible = false;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let time = 0, pulses = [], aim = null, held = null;

  // Smaller ripples travel at their own deep-water phase speeds.
  const spectrum = [
    [1.12,.032], [.74,.041], [.51,.021], [.32,.009],
    [.19,.006], [.113,.0036], [.072,.002], [.042,.0014], [.023,.0008]
  ].map(([length, amplitude], i) => {
    const k = tau/length;
    return {k, amplitude, omega: Math.sqrt(.68*k)};
  });

  function smooth(x) {
    x = clamp(x);
    return x*x*(3-2*x);
  }

  // Follow each crest in its own moving frame. The lip can pass ahead of
  // the face, so a single water height per screen column would lose the curl.
  function breakers(level, waves, points, spray, barrels) {
    const spacing = unit*1.25;
    const origin = w*.43 + time*.25*unit;
    const swell = options.swell/100;
    const foamLife = options.foamDuration/100;
    const rippleLife = options.rippleDuration/100;
    const wakeLife = Math.max(1.15,6.6*foamLife,5*rippleLife);
    const wakes = [];
    const first = Math.floor(-origin/spacing)-2;
    const last = Math.ceil((w-origin)/spacing)+1+Math.ceil(wakeLife/3.3);

    // Neighbours share a displaced trough. Indexing the noise by wave keeps
    // the same shape and timing through pause, resize and history playback.
    function trough(n) {
      return origin + spacing*(n-.5+.26*(scatter[n&4095]-.5));
    }
    if (options.automatic) {
      for (let n = first; n <= last; n++) {
        const left = trough(n), right = trough(n+1);
        const centre = (left+right)/2;
        const length = right-left;
        const seed = (n*31)&4095;
        const size = n === 0 ? 1.12 : .52+.92*scatter[seed^231];
        const strength = smooth((Math.sqrt(swell)*size-.39)/.56);
        const delay = n === 0 ? 0 : (scatter[seed^734]-.5)*2.5;
        const duration = .78+.48*scatter[seed^953];
        const age = (time+n*spacing/(.25*unit)-delay)/duration;
        profile(centre,length,age,duration,strength,seed,n,size);
      }
    } else {
      // Manual crests fold this level surface without any incoming swell.
      const step = stage ? 1.5 : 2;
      const margin = Math.ceil(unit*.7/step);
      for (let i = -margin; i <= Math.ceil(w/step)+margin; i++) {
        const x = i*step;
        points.push({x, rest:x, sample:i, y:level, foam:0, wind:0});
      }
    }

    // A held wave starts at the same uncurled phase as an incoming swell.
    // Release advances its own clock, independent of the ambient swell setting.
    function launch(wave,seconds,elapsed) {
      const build = 1-Math.exp(-seconds*1.35);
      const target = Math.max(.11,(level-wave.y*h)/unit);
      const height = (.105+.17*build+target*build*.78)*wave.strength;
      if (!height) return;
      const duration = Math.min(.56+.34*build,.35+.86*(1-wave.x)*w/unit);
      const age = elapsed/duration-1.15;
      const travel = .31*(elapsed-.16*(1-Math.exp(-elapsed/.16)));
      const centre = wave.x*w+travel*unit;
      const length = unit*(.54+.81*build);
      const seed = Math.floor(wave.since)&4095;
      const rise = wave.raised ? 1 : smooth((seconds+elapsed)/.22);
      const lift = height*rise*(1-smooth((age-.5)/1.45));
      profile(centre,length,age,duration,clamp(height/.1),seed,seed,0,lift,clamp(.24+height*1.95));
    }
    for (const pulse of pulses) launch(pulse,pulse.seconds,time-pulse.start);
    if (held) launch(held,(performance.now()-held.since)/1000,0);

    function profile(centre,length,age,duration,strength,seed,n,size,lift,force = 1) {
      const manual = lift !== undefined;
      const visibleWave = centre+length/2 >= -unit*.25 && centre-length/2 <= w+unit*.25;
      if (!visibleWave && age < .55) return;
      const peak = strength*smooth((age+1.15)/1.2)*(1-smooth((age-.51)/.61));
      const overhang = peak*options.curl/100;
      // Extend the lip without folding the inner control points through its roof.
      const curl = clamp(overhang);
      const fall = clamp((age-.05)/.51)**2;
      const collapse = smooth((age-.53)/.58);
      const spent = smooth((age-.48)/.54)*(1-smooth((age-1.1)/1.55));
      const amplitude = manual ? lift*(1+.18*peak)/1.42
        : (.08+.099*peak-.044*spent)*size*(1.55*Math.tanh(swell/1.76))**.81;
      const reach = overhang*(.224+.045*fall+.17*collapse);
      const drop = curl*(.315+.9*fall)+(overhang-curl)*.42*(1-fall)+.8*collapse*curl;
      let sample = n*467;
      let index = manual ? 0 : points.length;
      let x0 = -.5, y0 = -.42, rest = -.5;

      // Sample both kinds of wave in their uncurled coordinates. The
      // resulting surface can fold over without losing the underside.
      function arc(x1,y1,x2,y2,x3,y3,end,count) {
        if (!visibleWave) return;
        const steps = Math.ceil(count*Math.min(2,length/(stage ? 470 : 750)));
        const left = centre+rest*length, right = centre+end*length;
        while (manual && index < points.length && points[index].rest < left) index++;
        for (let j = 1; manual ? index < points.length && points[index].rest <= right : j <= steps; j++) {
          const t = manual ? (points[index].rest-left)/(right-left) : j/steps;
          const s = 1-t;
          const a = s*s*s, b = 3*t*s*s, c = 3*t*t*s, d = t*t*t;
          const u = a*x0+b*x1+c*x2+d*x3;
          const v = a*y0+b*y1+c*y2+d*y3;
          // Advect surface roughness along the folded profile, including
          // the vertical face where changing only the height has little effect.
          const along = rest+t*(end-rest);
          const edge = force*peak*smooth((along+.24)/.24)*(1-smooth((along-.35)/.15));
          const contact = edge*curl*smooth((along-.11)/.11);
          const flow = along*35-age*2.7;
          const fold = noise(flow,seed+age*1.6)-.5;
          const grit = noise(flow*4,seed-age*3)-.5;
          const rough = edge*(.021*fold+.008*grit);
          const dx = rough*unit*smooth((along-.04)/.1);
          const dy = unit*edge*(.016*(noise(flow*1.6,seed+2)-.5)+.007*grit)
            + unit*contact*(.026*fold+.012*grit);
          const fringe = edge*clamp(.24+fold*.89+grit*.44)+contact*.31;
          const foam = Math.max(fringe,force*peak*(.26+.74*fall)*smooth((u+.1)/.21)*smooth((v+.45)/.7));
          const wind = force*peak*smooth((v-.28)/.72)*(.32+.68*noise(u*18+n,time*2));
          if (manual) {
            const p = points[index++];
            const room = Math.max(1,p.y-.065*h);
            // The held peak follows screen space, even over a moving swell.
            // Transfer its height to the folding profile as the lip develops.
            const offset = (p.x-centre)/length;
            const mound = Math.exp(-offset*offset*(offset > 0 ? 39 : 23));
            const rise = (1-peak)*mound*lift+peak*(v+.42)*amplitude;
            p.y -= room*Math.tanh(rise*unit/room);
            // Blend displacements where breakers coincide so the lip cannot
            // fold a second time through an already overturned face.
            const blend = peak*smooth((.5-Math.abs((p.rest-centre)/length))/.19);
            p.x += blend*(centre+u*length-p.x)+dx;
            p.y += dy;
            p.foam = Math.max(p.foam,foam);
            p.wind = Math.max(p.wind,wind);
          } else {
            const x = centre+u*length;
            let height = (v+.42)*amplitude-.032*swell;
            for (const wave of waves) height += wave.a*Math.cos(wave.k*x/unit+wave.phase);
            points.push({x:x+dx,rest:left+t*(right-left),sample:++sample,y:level-height*unit+dy,foam,wind});
            index++;
          }
        }
        x0 = x3;
        y0 = y3;
        rest = end;
      }
      arc(-.29,-.42,-.14+.06*curl,1,.045*curl,1,0,145);
      const top = points[index-1];
      arc(.04+.145*curl,1,.064+reach*.7,.94-.49*drop,.071+reach*.66,.82-drop,.084,48);
      const tip = points[index-1];
      arc(.079+reach*.54,.64-drop,.1-.09*curl,.55+.68*curl-.22*drop,.132-.135*curl,.21,.168,47);
      const face = index;
      arc(.18-.17*curl,-.22,.31-.16*curl,-.42,.5,-.42,.5,119);
      const base = points[index-1];
      if (visibleWave && curl && top && tip && base) {
        barrels.push({x:centre+length*.126,y:level-unit*(amplitude*.49-.032*swell),
          rx:length*.53,ry:unit*amplitude*2.7,curl,spin:age,top,tip,base});
      }
      if (!strength) return;
      if (visibleWave && curl && tip && Math.abs(tip.x-centre) < length*.36 && age < .57) {
        spray.push({x:tip.x, y:tip.y, energy:curl, age, impact:false, seed});
      }
      const elapsed = age-.55;
      if (elapsed <= 0 || elapsed >= wakeLife) return;
      // The foam drifts more slowly than the crest that produced it.
      const drift = (manual ? .275 : .215)*elapsed-.092*(1-Math.exp(-elapsed*2));
      const x = centre+length*(.071+.175*strength*options.curl/100)-unit*drift*duration;
      const energy = force*strength*smooth(elapsed/.1);
      const fade = foamLife ? 1-smooth((elapsed/foamLife-.85)/5.75) : 0;
      wakes.push({x, energy, fade, elapsed, seed, face});
    }
    for (const {x, energy, fade, elapsed, seed, face} of wakes) {
      // Ignore the overhanging lip at impact, then follow the whole surface
      // as the slower wake crosses into the next swell.
      const firstSample = elapsed < 1 ? face : 0;
      let surface = points[firstSample];
      // Stretch the decay envelope without changing ripple speed or spacing.
      const decay = rippleLife ? elapsed/rippleLife : 5;
      const rebound = energy*unit*(options.rippleHeight/100)*Math.exp(-.59*decay)*(1-smooth((decay-3.5)/1.5));
      const spread = .12+.13*elapsed;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const d = (p.x-x)/unit;
        // The plunging lip excavates a trough. Its rebound sends a train
        // of progressively smaller crests downstream, even without foam.
        const offset = (d-.135*elapsed)/spread;
        if (rebound && Math.abs(offset) < 3) {
          const phase = 32*d-7.5*elapsed;
          const chop = noise(d*26+seed,elapsed*3)-.5;
          const crest = -.06*Math.cos(phase)+.022*Math.sin(1.81*phase+.7)+.018*chop;
          const envelope = Math.exp(-offset*offset);
          p.y -= rebound*envelope*crest;
          p.foam = Math.max(p.foam,energy*fade*envelope*clamp(.22+crest*7+chop*.5));
        }
        const distance = d/(.085+.1*elapsed);
        p.foam = Math.max(p.foam,energy*fade*Math.exp(-distance*distance)/(1+elapsed*1.25));
        if (i >= firstSample && Math.abs(p.x-x) < Math.abs(surface.x-x)) surface = p;
      }
      if (!surface || elapsed > 1.15) continue;
      const splash = energy*(1-smooth((elapsed-.19)/.96));
      spray.push({x, y:surface.y, energy:splash, age:elapsed, impact:true, seed});
    }
    return wakes;
  }

  // Periodic value noise keeps the flow continuous as it crosses tile boundaries.
  function noise(x,y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const u = smooth(x-ix), v = smooth(y-iy);
    const a = (iy&63)*64, b = ((iy+1)&63)*64;
    const l = ix&63, r = (ix+1)&63;
    return (scatter[a+l]*(1-u)+scatter[a+r]*u)*(1-v)
      + (scatter[b+l]*(1-u)+scatter[b+r]*u)*v;
  }

  function texture(width,height,paint) {
    const tile = document.createElement('canvas');
    tile.width = width;
    tile.height = height;
    const c = tile.getContext('2d');
    const pixels = c.createImageData(width,height);
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const offset = (j*width+i)*4;
        const x = i/width, y = j/height;
        let f = 0;
        for (let k = 4; k <= 256; k *= 2) {
          f += (noise(x*k,y*k)-.5)*(4/k)**.62;
        }
        pixels.data.set(paint(x,y,f,Math.random()-.5),offset);
      }
    }
    c.putImageData(pixels,0,0);
    return tile;
  }

  const resolution = stage ? 768 : 320;
  const atmosphere = texture(resolution,resolution/2,(x,y,f,grain) => {
    const fog = smooth(.12+y*.85+f*.23+grain*.021);
    return [128+108*fog,181+66*fog,215+37*fog,255];
  });
  const mist = texture(128,128,(x,y,f,grain) => {
    const density = clamp(1-2*Math.hypot(x-.5,y-.5)+f*.48+grain*.24);
    const shade = 214+55*f+grain*43-49*y;
    return [shade+25,shade+45,shade+52,255*density*density];
  });
  // Evaluate wave slopes in two dimensions. Separate the horizontal and
  // depth phases so the inner loop needs no trigonometry per pixel.
  const reflections = document.createElement('canvas');
  const field = reflections.getContext('2d');
  let pixels, slopes, surface, meanSurface;
  const modes = Array.from({length: stage ? 18 : 10}, (_,i) => {
    const k = 17*1.205**i;
    const direction = i%2 ? -1 : 1;
    return {kx:k*(.45+scatter[i]*.55), ky:k*direction*(2+1.6*scatter[i+21]),
      speed:Math.sqrt(k)*.82, weight:.37/(1+i*.047)};
  });

  function resizeField() {
    const width = reflections.width = Math.min(stage ? 960 : 300,w);
    const height = reflections.height = Math.max(2,Math.min(stage ? 390 : 125,Math.ceil(h*.73)));
    pixels = field.createImageData(width,height);
    slopes = new Float32Array(width*height);
    surface = new Float32Array(width);
    meanSurface = new Float32Array(width);
    for (const mode of modes) {
      mode.sin = new Float32Array(width);
      mode.cos = new Float32Array(width);
      for (let i = 0; i < width; i++) {
        const a = mode.kx*i*w/(width*unit);
        mode.sin[i] = mode.weight*Math.sin(a);
        mode.cos[i] = mode.weight*Math.cos(a);
      }
    }
  }

  function movingWater(level,points,wakes) {
    const {width,height} = reflections;
    const top = h*.27;
    const dx = w/(width*unit), dy = (h-top)/(height*unit);
    slopes.fill(0);
    for (const mode of modes) {
      const weight = 1-smooth((Math.abs(mode.ky)*dy-1.6)/1.5);
      if (!weight) continue;
      for (let j = 0; j < height; j++) {
        const depth = (top-level)/unit+j*dy;
        const phase = mode.ky*(depth-.36*depth*depth)-time*mode.speed;
        const a = Math.cos(phase)*weight, b = Math.sin(phase)*weight;
        const row = j*width;
        for (let i = 0; i < width; i++) {
          slopes[row+i] += mode.sin[i]*a+mode.cos[i]*b;
        }
      }
    }

    // Follow the lower branch under the lip. Use the same coordinates
    // for the fragments of each wake and the ripples beneath them.
    surface.fill(-Infinity);
    for (let k = 1; k < points.length; k++) {
      const p = points[k-1], q = points[k];
      const left = p.x*width/w, right = q.x*width/w;
      for (let i = Math.max(0,Math.ceil(left)); i < right && i < width; i++) {
        const y = p.y+(q.y-p.y)*(i-left)/(right-left);
        surface[i] = Math.max(surface[i],y);
      }
    }
    // A folded crest has two possible heights in the same column.
    // Continue the lower face beneath the overhang in both directions
    // so the wake cannot jump from the trough to the top of the lip.
    const maxRise = 1.25*w/width;
    for (let i = 1; i < width; i++) surface[i] = Math.max(surface[i],surface[i-1]-maxRise);
    for (let i = width-2; i >= 0; i--) surface[i] = Math.max(surface[i],surface[i+1]-maxRise);

    // Low-pass the wake coordinates without shifting them sideways.
    const blend = 1-Math.exp(-dx/.045);
    meanSurface[0] = surface[0];
    for (let i = 1; i < width; i++) {
      meanSurface[i] = meanSurface[i-1]+blend*(surface[i]-meanSurface[i-1]);
    }
    for (let i = width-2; i >= 0; i--) {
      meanSurface[i] = meanSurface[i+1]+blend*(meanSurface[i]-meanSurface[i+1]);
    }
    const amount = options.foam/100;
    const data = pixels.data;
    const chop = .58+.006*options.chop;
    for (let j = 0; j < height; j++) {
      const y = top+unit*j*dy;
      const v = (y-level)/unit;
      const contrast = (.15+.43*smooth((v+.23)/.44))*chop;
      for (let i = 0; i < width; i++) {
        const index = j*width+i, offset = index*4;
        const x = i*dx;
        const s = slopes[index];
        const warp = noise(x*6-time*.29,v*16+time*.44);
        const margin = Math.min(j,height-1-j, .026/dy);
        const row = Math.min(height-1.001,j+(warp-.5)*1.6*margin);
        const source = Math.floor(row)*width+i;
        const tilt = (slopes[source]+(slopes[source+width]-slopes[source])*(row%1))*.68+s*.32;
        const grain = scatter[(index*37+(index>>12)*193)&4095]-.5;
        const light = tilt*.43+grain*.36+(warp-.5)*.53;
        data[offset] = light > 0 ? 168 : 0;
        data[offset+1] = light > 0 ? 228 : 14;
        data[offset+2] = light > 0 ? 244 : 29;
        data[offset+3] = 196*contrast*Math.abs(light);
      }
    }

    // A fast leading edge runs ahead of the collapsing lip. The slower
    // return flow stretches the wake into ribbons that thin and separate.
    for (const {x,elapsed,seed,energy,fade} of wakes) {
      if (!amount || !fade) continue;
      const spread = 1-Math.exp(-elapsed*.93);
      const radius = .11+.54*spread+.056*elapsed;
      const reach = .034+.19*spread+.035*elapsed;
      const centre = x/unit+.13*spread;
      const start = Math.max(0,Math.floor((centre-radius)/dx));
      const end = Math.min(width,Math.ceil((centre+radius)/dx));
      for (let i = start; i < end; i++) {
        const u = (i*dx-centre)/radius;
        const baseline = (surface[i]-top)/unit;
        if (!Number.isFinite(baseline)) continue;
        const depth = reach*Math.sqrt(Math.max(0,1-u*u));
        // Farther from the impact, foam floats on the mean surface
        // instead of copying the full height of each short ripple.
        const mean = meanSurface[i];
        const first = Math.max(0,Math.floor(baseline/dy));
        const last = Math.min(height,Math.ceil((baseline+depth)/dy));
        for (let j = first; j < last; j++) {
          const index = j*width+i, offset = index*4;
          const depthRatio = (j*dy-baseline)/reach;
          const v = depthRatio+smooth(depthRatio*2.7)*(surface[i]-mean)*.62/(unit*reach);
          const a = u*5+seed+.16*time, b = v*5-time*.26;
          const swirl = noise(a,b)-.5;
          const strand = noise(2*a+swirl*3,3*b+swirl*5+slopes[index]*.21);
          const distance = Math.sqrt(u*u+depthRatio*depthRatio);
          const edge = distance+swirl*.32;
          const front = Math.max(0,1-Math.abs(edge-.81)*9);
          const lace = 1-Math.abs(strand-.48)*2;
          const fringe = smooth((1-distance)*8)*smooth((1-edge)*5);
          const coverage = fringe*smooth((lace+swirl*.52+front*.44+.48*fade-.68)*1.55);
          const alpha = smooth((j*dy-baseline)/.022)*clamp(coverage*amount*energy*Math.sqrt(fade)*(.95-.32*v));
          if (alpha < .02) continue;
          const white = 173+48*lace+54*swirl+30*slopes[index];
          const under = data[offset+3]/255*(1-alpha);
          const opacity = alpha+under;
          data[offset] = ((white-18)*alpha+data[offset]*under)/opacity;
          data[offset+1] = ((white+9)*alpha+data[offset+1]*under)/opacity;
          data[offset+2] = ((white+17)*alpha+data[offset+2]*under)/opacity;
          data[offset+3] = 255*opacity;
        }
      }
    }
    // Tall swells can rise past the top of the reflection texture.
    for (let j = 0; j*dy < .07 && j < height; j++) {
      const fade = smooth(j*dy/.07);
      for (let i = 0; i < width; i++) data[(j*width+i)*4+3] *= fade;
    }
    field.putImageData(pixels,0,0);
    ctx.globalAlpha = 1;
    ctx.drawImage(reflections,0,top,w,h-top);
  }

  // Polar coordinates bend fine strands of reflected light around the tube.
  const tube = texture(resolution,resolution,(x,y,f,grain) => {
    const dx = x-.5, dy = y-.5;
    const r = Math.hypot(dx,dy);
    // Reflections flatten into the trough as the face turns horizontal.
    const bend = smooth((dy+.08)/.26)*smooth((dx+.27)/.32);
    const d = r+(dy-r)*bend+.019*f+.24*dy*dx;
    const streak = noise(d*960,dx*41+dy*34)*.44+noise(d*254,dy*16)*.32+grain*.37;
    const shine = smooth((streak-.32)*2.1);
    const light = clamp(.3+f*.45+.47*shine-dy*.93+dx*.6);
    const edge = smooth((.5-r)*4.7)*smooth((.23-dy)*6)*(1-.66*bend);
    return [1+light**4*140,25+light*187,48+light*170,255*edge];
  });

  // The far end of the rolling crest breaks first. Its aerated water
  // is shaded at the base, with fine sunlit spray above the lip.
  const froth = texture(192,192,(x,y,f,grain) => {
    const radius = Math.hypot(x-.5,y-.5);
    const density = smooth((.37-radius+f*.17+grain*.06)*7);
    const light = clamp(.98-y*.69+f*.51+grain*.23);
    return [74+189*light,133+131*light,160+109*light,255*density];
  });

  function spindrift(points,spray) {
    const amount = options.foam/100;
    ctx.fillStyle = '#faffff';
    for (const {x,y,sample,foam,wind} of points) {
      const density = Math.max(foam,wind)*amount;
      if (density < .025) continue;
      const seed = sample&4095;
      const phase = (time*.82+scatter[seed])%1;
      const lift = phase*wind*unit;
      const radius = unit*(.009+.029*scatter[seed^73]+.077*phase*wind)*Math.sqrt(density);
      const px = x-lift*.16;
      const py = y-lift*.115+radius*(scatter[seed^419]-.5)*.4;
      if (sample%2 === 0) {
        const size = radius*(1.45-.7*phase);
        ctx.globalAlpha = clamp(density*(1-phase)*1.65);
        ctx.drawImage(froth,x-size,y-size,size*2,size*2);
      }
      ctx.globalAlpha = clamp(density*(1-phase)*(.26+.32*wind));
      ctx.drawImage(mist,px-radius,py-radius,2*radius,2*radius);
      ctx.globalAlpha = clamp(density*(1-phase));
      for (let j = 0; j < 5; j++) {
        const k = (sample*7+j)&4095;
        const size = .4+scatter[k^130]**3*unit*.0028;
        ctx.fillRect(px+(scatter[k]-.5)*radius,py+(scatter[k^320]-.5)*radius,size,size);
      }
    }
    for (const {x,y,energy,age,impact,seed} of spray) {
      const count = stage ? (impact ? 640 : 135) : 90;
      for (let i = 0; i < count; i++) {
        const k = (seed+i)&4095;
        const t = impact ? age-.24*scatter[k] : (age+2+scatter[k])%.46;
        if (t <= 0 || t > 1.1) continue;
        const vx = (scatter[k^158]-.38)*(impact ? .67 : .24);
        const vy = impact ? .19+.52*scatter[k^800] : .18*scatter[k^800];
        const dy = t*(1.02*t-vy);
        if (dy > .06) continue;
        const px = x+unit*(t*vx+.06*(scatter[k^981]-.5));
        const py = y+unit*dy;
        ctx.globalAlpha = clamp(energy*(1-t));
        if (i%6 === 0) {
          const r = unit*(.017+.048*t)*Math.sqrt(amount);
          ctx.drawImage(mist,px-r,py-r,2*r,2*r);
        }
        const size = .45+unit*.003*scatter[k^475]**3;
        ctx.fillRect(px,py,size,size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function sea() {
    const level = h*.54+unit*.155;
    const waves = spectrum.map(({k, amplitude, omega}, i) => ({
      k, a: amplitude*(i < 4 ? options.swell*.32 : options.chop*.55)/100,
      phase: 3.7*i + (i+1)*5.13 - omega*time
    }));
    const points = [], spray = [], barrels = [];
    const wakes = breakers(level,waves,points,spray,barrels);
    // A receding section of the same crest closes the back of the barrel.
    for (const {top,tip,base,rx,ry,curl,spin} of barrels) {
      const roof = Math.max(0,base.y-top.y);
      const end = tip.x+rx*.44;
      const back = ctx.createLinearGradient(tip.x-rx*.48,tip.y,tip.x+rx*.43,tip.y+roof*.35);
      back.addColorStop(0,'#00354a');
      back.addColorStop(.31,'#00677b');
      back.addColorStop(.61,'#47b9ba');
      back.addColorStop(.88,'#b2dfe5');
      back.addColorStop(1,'#e9f8ff');
      ctx.save();
      ctx.globalAlpha = curl;
      ctx.fillStyle = back;
      ctx.beginPath();
      ctx.moveTo(top.x,top.y+roof*.04);
      ctx.bezierCurveTo(tip.x,top.y+roof*.16,tip.x+rx*.04,base.y-roof*.08,end,base.y+roof*.035);
      ctx.lineTo(end,base.y+roof*.3);
      ctx.lineTo(top.x-rx*.32,base.y+roof*.3);
      ctx.lineTo(top.x-rx*.32,top.y+roof*.54);
      ctx.closePath();
      ctx.fill();
      ctx.clip();
      ctx.translate(tip.x+.18*rx,top.y+roof*.65);
      ctx.scale(rx,ry);
      ctx.rotate(spin*.34);
      ctx.globalAlpha = .52*curl;
      ctx.drawImage(tube,-1,-1,2,2);
      ctx.restore();
      const amount = Math.sqrt(options.foam/100);
      if (!amount) continue;
      for (let i = 0; i < (stage ? 155 : 55); i++) {
        const t = (time*.63+scatter[i])%1;
        const u = scatter[i^183];
        const rise = Math.sin(t*Math.PI);
        const px = tip.x+rx*(.47*u+.21*t-.12);
        const py = top.y+roof*(.43+.58*u-.3*rise+.23*scatter[i^771]);
        const r = roof*(.18+.36*scatter[i^371])*amount;
        ctx.globalAlpha = clamp(curl*rise*amount*1.3);
        ctx.drawImage(i%4 ? froth : mist,px-r,py-r,2*r,2*r);
      }
      ctx.globalAlpha = 1;
    }
    const water = new Path2D();
    for (const p of points) water.lineTo(p.x,p.y);
    water.lineTo(w,h);
    water.lineTo(0,h);
    water.closePath();
    const fill = ctx.createLinearGradient(0,level-.39*unit,0,h);
    fill.addColorStop(0,'#83e3dc');
    fill.addColorStop(.24,'#00a4a9');
    fill.addColorStop(.52,'#08657b');
    fill.addColorStop(.72,'#052942');
    fill.addColorStop(1,'#021526');
    ctx.fillStyle = fill;
    ctx.fill(water);
    ctx.save();
    ctx.clip(water);
    for (const {x,y,rx,ry,curl,spin,tip,top} of barrels) {
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(rx,ry);
      ctx.globalAlpha = curl;
      ctx.rotate(.13*Math.sin(spin));
      ctx.drawImage(tube,-1,-1,2,2);
      ctx.globalAlpha = .32*curl;
      ctx.rotate(spin*.36);
      ctx.drawImage(tube,-1,-1,2,2);
      ctx.restore();
      const glow = ctx.createRadialGradient(tip.x,tip.y,0,tip.x,tip.y,rx*.83);
      glow.addColorStop(0,'#94fff4');
      glow.addColorStop(.47,'#10c6b567');
      glow.addColorStop(1,'#08d1b900');
      ctx.globalAlpha = .52*curl;
      ctx.fillStyle = glow;
      ctx.fillRect(tip.x-rx,tip.y-rx,2*rx,2*rx);
    }
    movingWater(level,points,wakes);
    ctx.restore();
    spindrift(points,spray);
  }

  function draw() {
    if (!w || !h) return;
    ctx.drawImage(atmosphere,0,0,w,h);
    sea();
    if (aim !== null) {
      ctx.fillStyle = '#123766';
      ctx.fillText('▼',aim*w-5,h*.4);
    }
  }

  function wake() {
    if (!visible || (paused && !held) || frame != null) return;
    frame = requestAnimationFrame(now => {
      frame = null;
      if (!paused) time += Math.min(.05,(now-last)/1000)*options.speed/100;
      last = now;
      pulses = pulses.filter(p => time-p.start < 14);
      draw();
      wake();
    });
  }

  new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    if (!w || !h) return;
    const pixel = stage ? Math.min(2,devicePixelRatio) : 1;
    canvas.width = Math.round(w*pixel);
    canvas.height = Math.round(h*pixel);
    ctx.scale(pixel,pixel);
    unit = Math.min(h,w*1.15);
    resizeField();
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
    return {pulses: pulses.slice(), time, settings: {...options}};
  }
  function buttons() {
    get('undo').disabled = !past.length;
    get('redo').disabled = !future.length;
  }
  function checkpoint() {
    if (!stage) return;
    past.push(snapshot());
    if (past.length > 16) past.shift();
    future.length = 0;
    document.body.classList.add('playing');
  }
  function restore(from, to) {
    if (held) releaseWave(held.id);
    to.push(snapshot());
    const state = from.pop();
    document.body.classList.add('playing');
    pulses = state.pulses;
    time = state.time;
    automatic.checked = state.settings.automatic;
    for (const slider of sliders) slider.value = state.settings[slider.id];
    buttons();
    applySettings();
  }
  function beginWave(id,x,y) {
    if (held) return;
    checkpoint();
    if (stage) buttons();
    held = {id,x,y,since:performance.now(),strength:options.strength/100};
    wake();
  }
  function releaseWave(id) {
    if (!held || held.id !== id) return;
    const {x,y,strength,since} = held;
    const seconds = (performance.now()-since)/1000;
    held = null;
    pulses.push({x,y,strength,since,seconds,raised:paused,start:time});
    if (pulses.length > 24) pulses.shift();
    draw();
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || !w || held) return;
    if (main?.matches(':fullscreen, .expanded') && e.clientY <= 64) return;
    if (panel?.open) {
      panel.open = false;
      return;
    }
    aim = null;
    canvas.setPointerCapture(e.pointerId);
    beginWave(e.pointerId,clamp(e.offsetX/w),clamp(e.offsetY/h));
  };
  canvas.onpointermove = e => {
    if (held?.id !== e.pointerId) return;
    held.x = clamp(e.offsetX/w);
    held.y = clamp(e.offsetY/h);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture =
    e => releaseWave(e.pointerId);
  window.addEventListener('blur', () => { if (held) releaseWave(held.id); });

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
  get('undo').onclick = () => restore(past, future);
  get('redo').onclick = () => restore(future, past);
  get('reset').onclick = () => {
    if (held) releaseWave(held.id);
    checkpoint();
    aim = null;
    time = 0;
    pulses = [];
    get('defaults').click();
    buttons();
    document.body.classList.remove('playing');
  };
  get('save').onclick = () => {
    const link = document.createElement('a');
    link.download = 'abnormalia-waves.png';
    link.href = canvas.toDataURL();
    link.click();
  };

  const automatic = get('automatic');
  automatic.onchange = () => {
    checkpoint();
    buttons();
    applySettings();
  };
  const sliders = panel.querySelectorAll('input[type=range]');
  function applySettings() {
    options.automatic = automatic.checked;
    get('swell').disabled = !automatic.checked;
    for (const slider of sliders) {
      const value = options[slider.id] = slider.valueAsNumber;
      slider.previousElementSibling.value = value + '%';
    }
    draw();
  }
  for (const slider of sliders) {
    let adjusting = false;
    slider.oninput = () => {
      if (!adjusting) {
        checkpoint();
        buttons();
        adjusting = true;
      }
      applySettings();
    };
    slider.onchange = () => { adjusting = false; };
  }
  applySettings();
  get('defaults').onclick = () => {
    automatic.checked = automatic.defaultChecked;
    for (const slider of sliders) slider.value = slider.defaultValue;
    applySettings();
  };
  panel.ontoggle = () => {
    controls.classList.toggle('tucked', !panel.open && fullscreen.classList.contains('active'));
  };
  const shortcuts = {f: fullscreen, ' ': pause, r: get('reset'), s: get('save')};
  window.addEventListener('keyup', e => {
    if (e.key === 'Enter') releaseWave('keyboard');
  });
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
      if (panel.open) automatic.focus();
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
      if (!['ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      aim ??= .5;
      if (key === 'enter') {
        if (e.repeat) return;
        beginWave('keyboard',aim,.4);
      } else {
        aim = clamp(aim+(key === 'arrowleft' ? -.025 : .025));
        if (held?.id === 'keyboard') held.x = aim;
        draw();
      }
    }
  });
})();
