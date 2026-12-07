/* ═══════════════════════════════════════════════════════════════════════════
   FIELD — ordered-dither eclipse, drawn one cell at a time
   A low-resolution WebGL canvas scaled up with crisp pixels. Every cell runs
   a Bayer threshold against a five-step color ramp.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var root = document.documentElement;
  var canvas = document.getElementById('field');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var api = {
    ok: false,
    pulse: function () {},
    flare: function () {},
    tint: function () {},
    attach: function () {},
    refresh: function () {}
  };
  window.Field = api;
  if (!canvas) return;

  /* ── Ramps: void, shadow, body, signal, core ── */
  var RAMPS = {
    dark: {
      phosphor:    ['#030504', '#241b63', '#177f78', '#a6ff3d', '#f6ffd9'],
      amber:       ['#050302', '#4a1040', '#c2361f', '#ffb000', '#fff3c4'],
      ultraviolet: ['#040308', '#1d1668', '#6d2fe0', '#c4a1ff', '#f6efff'],
      ice:         ['#020406', '#0c2a66', '#0e7fa8', '#3de8ff', '#ecfdff'],
      rose:        ['#050304', '#3d0d45', '#b3124f', '#ff4d9a', '#ffe8f1']
    },
    light: {
      phosphor:    ['#f2f1ea', '#cde3c6', '#5fb37c', '#0b7a3b', '#08110b'],
      amber:       ['#f2f1ea', '#f0d8a8', '#e08a1e', '#b45309', '#1a0e02'],
      ultraviolet: ['#f2f1ea', '#d9cdf7', '#8b5cf6', '#5b21b6', '#12081f'],
      ice:         ['#f2f1ea', '#c4e6ee', '#22a3c4', '#0e6f8c', '#04141a'],
      rose:        ['#f2f1ea', '#f5c9dc', '#e0457f', '#a80f52', '#1c0410']
    }
  };

  function hexToRgb(h) {
    var n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function rampFor(name) {
    var theme = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    var set = RAMPS[theme];
    var r = set[name] || set.phosphor;
    var out = [];
    for (var i = 0; i < 5; i++) out = out.concat(hexToRgb(r[i]));
    return out;
  }
  function baseSignal() {
    var s = root.getAttribute('data-signal');
    return RAMPS.dark[s] ? s : 'phosphor';
  }

  var gl = null;
  try {
    var opts = { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' };
    gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
  } catch (e) { gl = null; }
  if (!gl) { root.classList.add('no-webgl'); return; }

  var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 u_res;',
    'uniform float u_time;',
    'uniform float u_seed;',
    'uniform vec3 u_mouse;',     // x, y, presence
    'uniform vec4 u_star;',      // x, y, radius, presence
    'uniform vec4 u_quiet;',     // x0, y0, x1, y1
    'uniform float u_quietOn;',
    'uniform float u_dim;',
    'uniform float u_flare;',
    'uniform vec4 u_pulse[4];',  // x, y, radius, amplitude
    'uniform vec3 u_c0;uniform vec3 u_c1;uniform vec3 u_c2;uniform vec3 u_c3;uniform vec3 u_c4;',

    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
    '  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);',
    '  for(int i=0;i<4;i++){v+=a*vnoise(p);p=m*p;a*=.5;}return v;}',
    'float bayer2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}',
    '#define bayer4(a) (bayer2(.5*(a))*.25+bayer2(a))',
    '#define bayer8(a) (bayer4(.5*(a))*.25+bayer2(a))',

    'void main(){',
    '  vec2 fc=gl_FragCoord.xy;',
    '  float S=u_res.y;',
    '  vec2 p=fc/S;',
    '  float t=u_time;',

    // drifting nebula, mostly empty
    '  vec2 np=p*1.5+vec2(t*.0035,-t*.0025)+u_seed;',
    '  vec2 w=vec2(fbm(np+3.1),fbm(np+vec2(7.7,1.3)));',
    '  float neb=fbm(np*1.25+w*1.5);',
    '  float v=smoothstep(.46,.98,neb)*.34;',

    // pointer lamp
    '  float md=length(fc-u_mouse.xy)/S;',
    '  v+=u_mouse.z*.20*exp(-md*md*70.)*(.45+.9*neb);',

    // eclipse
    '  float inside=0.;',
    '  if(u_star.w>.001){',
    '    vec2 q=(fc-u_star.xy)/u_star.z;',
    '    float x=length(q);',
    '    vec2 dir=q/max(x,1e-4);',
    '    vec2 mv=u_mouse.xy-u_star.xy;',
    '    vec2 mdir=mv/max(length(mv),1e-4);',
    '    float n1=fbm(dir*1.55+vec2(t*.009,-t*.006)+u_seed*3.);',
    '    float n2=fbm(dir*4.6-vec2(t*.014,t*.011)+x*.45);',
    '    float stream=n1*.72+n2*.28;',
    '    float fall=mix(.85,6.5,smoothstep(.30,.74,stream));',
    '    fall*=1.-.35*u_flare;',
    '    float xo=max(x-1.,0.);',
    '    float cor=exp(-xo*fall);',
    '    cor*=.50+.62*fbm(q*2.1-dir*(t*.026)+7.);',
    '    float rim=exp(-pow(xo*22.,2.));',
    '    float toward=max(dot(dir,mdir),0.);',
    '    float bead=exp(-pow((x-1.015)*16.,2.))*pow(toward,22.)*u_mouse.z;',
    '    float lean=1.+.10*u_mouse.z*(dot(dir,mdir));',
    '    float e=(cor*.86*lean+rim*.55+bead*1.3)*(1.+.55*u_flare);',
    '    inside=1.-smoothstep(.985,1.,x);',
    '    v+=e*u_star.w*(1.-inside);',
    '  }',

    // shock rings
    '  for(int i=0;i<4;i++){',
    '    vec4 pu=u_pulse[i];',
    '    float pd=length(fc-pu.xy);',
    '    float wdt=5.+pu.z*.045;',
    '    v+=exp(-pow((pd-pu.z)/wdt,2.))*pu.w;',
    '  }',

    // keep the copy readable
    '  if(u_quietOn>.5){',
    '    vec2 dq=max(u_quiet.xy-fc,fc-u_quiet.zw);',
    '    float dist=length(max(dq,0.))+min(max(dq.x,dq.y),0.);',
    '    v*=mix(.10,1.,smoothstep(-6.,34.,dist));',
    '  }',

    '  v*=u_dim;',
    '  v*=1.-inside;',

    // ordered dither across the ramp
    '  float lv=clamp(v,0.,1.)*4.;',
    '  float li=floor(lv);',
    '  float lf=lv-li;',
    '  float th=bayer8(fc);',
    '  float lvl=li+step(th+.012,lf);',

    // pinprick stars
    '  float sh=hash(fc+19.19);',
    '  float tw=.5+.5*sin(t*(.10+sh*.35)+sh*90.);',
    '  float star=step(.9968,sh)*(1.-inside)*step(.25,u_dim);',
    '  lvl=max(lvl,star*(1.+step(.82,tw)));',

    '  vec3 col=u_c0;',
    '  col=mix(col,u_c1,step(.5,lvl));',
    '  col=mix(col,u_c2,step(1.5,lvl));',
    '  col=mix(col,u_c3,step(2.5,lvl));',
    '  col=mix(col,u_c4,step(3.5,lvl));',
    '  gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  var prog = null, U = {};

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      if (window.console) console.warn('field shader:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  function build() {
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['u_res', 'u_time', 'u_seed', 'u_mouse', 'u_star', 'u_quiet', 'u_quietOn', 'u_dim', 'u_flare',
      'u_pulse[0]', 'u_c0', 'u_c1', 'u_c2', 'u_c3', 'u_c4'].forEach(function (n) {
      U[n] = gl.getUniformLocation(prog, n);
    });
    return true;
  }

  if (!build()) { root.classList.add('no-webgl'); canvas.style.display = 'none'; return; }

  /* ── State ── */
  var cell = 3, cols = 0, rows = 0, VW = 0, VH = 0;
  var time = 0, last = 0, raf = 0, dirty = true;
  var seed = Math.random() * 40;
  var mouse = { x: 0, y: 0, tx: 0, ty: 0, on: 0, want: 0 };
  var starEl = null, quietEl = null;
  var star = { on: 0 };
  var flare = 0;
  var pulses = [];
  var pulseBuf = new Float32Array(16);
  var tintName = null;
  var ramp = rampFor(baseSignal());
  var rampTarget = ramp.slice();
  var dimTop = parseFloat(canvas.getAttribute('data-dim-top') || '1');
  var dimRest = parseFloat(canvas.getAttribute('data-dim-rest') || '0.5');

  function resize() {
    VW = window.innerWidth;
    VH = window.innerHeight;
    cell = VW >= 2200 ? 4 : 3;
    cols = Math.ceil(VW / cell);
    rows = Math.ceil(VH / cell);
    if (canvas.width !== cols || canvas.height !== rows) {
      canvas.width = cols;
      canvas.height = rows;
    }
    canvas.style.width = (cols * cell) + 'px';
    canvas.style.height = (rows * cell) + 'px';
    gl.viewport(0, 0, cols, rows);
    invalidate();
  }

  function toCellX(px) { return px / cell; }
  function toCellY(py) { return rows - py / cell; }

  function invalidate() {
    dirty = true;
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function retarget() {
    rampTarget = rampFor(tintName || baseSignal());
    invalidate();
  }

  function frame(now) {
    raf = 0;
    var t = now / 1000;
    var dt = last ? Math.min(0.05, t - last) : 0.016;
    last = t;
    if (!reduce) time += dt;

    var k = 1 - Math.exp(-dt * 2.6);
    mouse.x += (mouse.tx - mouse.x) * k;
    mouse.y += (mouse.ty - mouse.y) * k;
    mouse.on += (mouse.want - mouse.on) * (1 - Math.exp(-dt * 1.6));

    var moving = false;
    var kr = reduce ? 1 : 1 - Math.exp(-dt * 5.5);
    for (var i = 0; i < 15; i++) {
      var d = rampTarget[i] - ramp[i];
      if (Math.abs(d) > 0.002) { ramp[i] += d * kr; moving = true; } else ramp[i] = rampTarget[i];
    }

    flare *= Math.exp(-dt * 1.6);
    if (flare < 0.004) flare = 0;

    for (var j = pulses.length - 1; j >= 0; j--) {
      var pl = pulses[j];
      pl.r += pl.speed * dt;
      pl.amp *= Math.exp(-dt * pl.decay);
      if (pl.amp < 0.012) pulses.splice(j, 1);
    }
    for (var m = 0; m < 4; m++) {
      var q = pulses[m];
      pulseBuf[m * 4] = q ? q.x : 0;
      pulseBuf[m * 4 + 1] = q ? q.y : 0;
      pulseBuf[m * 4 + 2] = q ? q.r : 0;
      pulseBuf[m * 4 + 3] = q ? q.amp : 0;
    }

    var sx = 0, sy = 0, sr = 1, sOn = 0;
    if (starEl) {
      var r = starEl.getBoundingClientRect();
      if (r.width > 0 && r.bottom > -VH * 0.6 && r.top < VH * 1.6) {
        sx = toCellX(r.left + r.width / 2);
        sy = toCellY(r.top + r.height / 2);
        sr = r.width / 2 / cell;
        sOn = 1;
      }
    }
    star.on += (sOn - star.on) * (reduce ? 1 : (1 - Math.exp(-dt * 2.2)));

    var qOn = 0, q0 = 0, q1 = 0, q2 = 0, q3 = 0;
    if (quietEl) {
      var qr = quietEl.getBoundingClientRect();
      if (qr.width > 0 && qr.bottom > 0 && qr.top < VH) {
        q0 = toCellX(qr.left); q2 = toCellX(qr.right);
        q1 = toCellY(qr.bottom); q3 = toCellY(qr.top);
        qOn = 1;
      }
    }

    var sc = Math.min(1, Math.max(0, (window.scrollY || 0) / (VH * 0.85)));
    var dim = dimTop + (dimRest - dimTop) * sc;

    gl.uniform2f(U.u_res, cols, rows);
    gl.uniform1f(U.u_time, time);
    gl.uniform1f(U.u_seed, seed);
    gl.uniform3f(U.u_mouse, mouse.x, mouse.y, mouse.on);
    gl.uniform4f(U.u_star, sx, sy, sr, star.on);
    gl.uniform4f(U.u_quiet, q0, q1, q2, q3);
    gl.uniform1f(U.u_quietOn, qOn);
    gl.uniform1f(U.u_dim, dim);
    gl.uniform1f(U.u_flare, flare);
    gl.uniform4fv(U['u_pulse[0]'], pulseBuf);
    gl.uniform3f(U.u_c0, ramp[0], ramp[1], ramp[2]);
    gl.uniform3f(U.u_c1, ramp[3], ramp[4], ramp[5]);
    gl.uniform3f(U.u_c2, ramp[6], ramp[7], ramp[8]);
    gl.uniform3f(U.u_c3, ramp[9], ramp[10], ramp[11]);
    gl.uniform3f(U.u_c4, ramp[12], ramp[13], ramp[14]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    dirty = false;
    if (document.hidden) return;
    if (!reduce || moving) raf = requestAnimationFrame(frame);
  }

  /* ── Public API ── */
  api.ok = true;

  // Ring from a viewport point. With no point it leaves the eclipse rim.
  api.pulse = function (x, y, strength) {
    if (reduce) return;
    var s = typeof strength === 'number' ? strength : 0.4;
    var p = { amp: s, speed: 26 + s * 18, decay: 0.6, r: 0 };
    if (typeof x === 'number') {
      p.x = toCellX(x);
      p.y = toCellY(y);
    } else if (starEl) {
      var r = starEl.getBoundingClientRect();
      if (r.bottom < 0 || r.top > VH) {
        p.x = toCellX(r.left + r.width / 2);
        p.y = toCellY(r.top + r.height / 2);
        p.r = Math.max(0, Math.abs(r.top + r.height / 2 - VH / 2) / cell - rows / 2);
        p.amp = s * 0.6;
      } else {
        p.x = toCellX(r.left + r.width / 2);
        p.y = toCellY(r.top + r.height / 2);
        p.r = r.width / 2 / cell;
      }
    } else {
      p.x = cols / 2; p.y = rows / 2;
    }
    if (pulses.length >= 4) pulses.shift();
    pulses.push(p);
  };

  api.flare = function (amount) {
    if (reduce) return;
    flare = Math.min(1, flare + (typeof amount === 'number' ? amount : 0.5));
  };

  // Temporary ramp, e.g. while an essay of that topic is under the pointer.
  api.tint = function (name) {
    tintName = name && RAMPS.dark[name] ? name : null;
    retarget();
  };

  api.attach = function (starNode, quietNode) {
    starEl = starNode || null;
    quietEl = quietNode || null;
    invalidate();
  };

  api.refresh = retarget;

  /* ── Events ── */
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', invalidate, { passive: true });
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    mouse.tx = toCellX(e.clientX);
    mouse.ty = toCellY(e.clientY);
    if (!mouse.want) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
    mouse.want = 1;
    if (reduce) invalidate();
  }, { passive: true });
  document.addEventListener('pointerleave', function () { mouse.want = 0; });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { last = 0; invalidate(); }
  });

  if (window.MutationObserver) {
    new MutationObserver(retarget).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-signal'] });
  }

  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  canvas.addEventListener('webglcontextrestored', function () {
    if (build()) { resize(); }
  });

  resize();
  mouse.tx = mouse.x = cols * 0.5;
  mouse.ty = mouse.y = rows * 0.5;
})();
