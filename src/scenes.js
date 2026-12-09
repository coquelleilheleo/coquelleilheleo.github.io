/* WebGL scene, loaded after the page.
   Mobility: Western Europe in relief, the two interconnectors and the three
   destinations, lit in turn as the reader scrolls through the cards.
   Built with esbuild into js/scenes.js (see README). */
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Points, PointsMaterial, QuadraticBezierCurve3, RingGeometry, SRGBColorSpace, Scene, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer
} from 'three';
import EU from './europe.json';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const C = {
  bg: 0x0C1116, land: 0x18212B, edge: 0x34414F, blue: 0x3D9BFF, green: 0x35D07F,
  orange: 0xFF8A1F, white: 0xEEF2F6
};

function renderer(canvas, alpha) {
  let r;
  try { r = new WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' }); }
  catch (e) { return null; }
  if (!r.getContext()) return null;
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = ACESFilmicToneMapping;
  return r;
}

/* Each scene renders only while on screen */
function run(host, scene) {
  let on = false, raf = 0, last = performance.now();
  const loop = now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    scene.frame(now / 1000, dt);
    raf = on ? requestAnimationFrame(loop) : 0;
  };
  new IntersectionObserver(es => {
    on = es[0].isIntersecting;
    if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  }, { rootMargin: '80px' }).observe(host);
  new ResizeObserver(() => { scene.resize(); if (!on) scene.frame(performance.now() / 1000, 0); }).observe(host);
}

/* ================= Interconnector map ================= */
function mapScene(host) {
  const canvas = host.querySelector('canvas'), tags = host.querySelector('.mob-tags');
  const R = renderer(canvas, true);
  if (!R) return false;
  const scene = new Scene();
  scene.fog = new Fog(C.bg, 26, 52);
  const cam = new PerspectiveCamera(30, 1, .1, 200);

  const LON0 = -1.6, LAT0 = 47.4, K = Math.cos(47.4 * Math.PI / 180);
  const P = (lon, lat, y = 0) => new Vector3((lon - LON0) * K, y, -(lat - LAT0));

  scene.add(new HemisphereLight(0x9cc4ff, 0x0a0d10, 1.1));
  const sun = new DirectionalLight(0xffffff, 1.6); sun.position.set(-6, 14, 8); scene.add(sun);

  /* sea: a fine dot grid */
  const dots = [];
  for (let x = -16; x <= 16; x += .45) for (let z = -13; z <= 13; z += .45) dots.push(x, 0, z);
  const dg = new BufferGeometry(); dg.setAttribute('position', new Float32BufferAttribute(dots, 3));
  scene.add(new Points(dg, new PointsMaterial({ color: 0x2A3644, size: 2, sizeAttenuation: false })));

  /* land, one mesh and one outline per country */
  const land = {};
  for (const code in EU) {
    const mat = new MeshStandardMaterial({ color: C.land, roughness: .85, metalness: .1, emissive: 0x000000 });
    const lineMat = new LineBasicMaterial({ color: C.edge, transparent: true, opacity: .9 });
    const g = new Group();
    for (const flat of EU[code]) {
      const pts = [];
      for (let i = 0; i < flat.length; i += 2) pts.push(new Vector2((flat[i] - LON0) * K, flat[i + 1] - LAT0));
      const geo = new ExtrudeGeometry(new Shape(pts), { depth: .14, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      g.add(new Mesh(geo, mat));
      const lp = pts.map(p => new Vector3(p.x, .145, -p.y));
      g.add(new LineLoop(new BufferGeometry().setFromPoints(lp), lineMat));
    }
    scene.add(g);
    land[code] = { mat, lineMat, glow: 0 };
  }

  /* glowing tubes that draw themselves */
  const tube = (curve, r, color, segs = 160) => {
    const geo = new TubeGeometry(curve, segs, r, 8, false);
    const core = new Mesh(geo, new MeshBasicMaterial({ color, transparent: true, opacity: 0 }));
    const halo = new Mesh(new TubeGeometry(curve, segs, r * 3.2, 8, false),
      new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
    scene.add(core, halo);
    const n = geo.index.count;
    return {
      curve, core, halo,
      set(reveal, power) {
        const c = Math.floor(n * reveal / 6) * 6;
        core.geometry.setDrawRange(0, c); halo.geometry.setDrawRange(0, c);
        core.material.opacity = .25 + .75 * power; halo.material.opacity = .16 * power;
      }
    };
  };
  const pulses = (curve, color, count) => {
    const m = new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const g = new SphereGeometry(.07, 10, 8);
    const list = [];
    for (let i = 0; i < count; i++) { const s = new Mesh(g, m); scene.add(s); list.push(s); }
    return {
      set(t, reveal, power) {
        list.forEach((s, i) => {
          const u = (t * .16 + i / count) % 1;
          s.visible = power > .02 && u < reveal;
          s.position.copy(curve.getPointAt(u));
        });
        m.opacity = power;
      }
    };
  };
  const path = (ll, lift = .05) => new CatmullRomCurve3(ll.map(([lo, la]) => P(lo, la, lift)), false, 'centripetal');

  /* the two links: Brittany (La Martyre) to Cork (Knockraha), Gironde (Cubnezais) to the Basque coast (Gatika) */
  const celtic = path([[-4.18, 48.45], [-4.9, 48.62], [-6.1, 49.35], [-7.3, 50.6], [-8.05, 51.55], [-8.33, 51.93]]);
  const biscay = path([[-0.41, 45.07], [-0.95, 45.32], [-1.45, 45.05], [-1.95, 44.3], [-2.55, 43.65], [-2.87, 43.37]]);
  const links = [
    { tube: tube(celtic, .04, C.blue), dots: pulses(celtic, 0xBFE0FF, 7), r: 0, p: 0 },
    { tube: tube(biscay, .04, C.blue), dots: pulses(biscay, 0xBFE0FF, 6), r: 0, p: 0 }
  ];

  /* home and destinations */
  const HOME = P(3.22, 43.34);
  const beamGeo = new CylinderGeometry(.03, .03, 1, 8, 1, true); beamGeo.translate(0, .5, 0);
  const pin = (pos, color) => {
    const g = new Group(); g.position.copy(pos); g.position.y = .15;
    const beam = new Mesh(beamGeo, new MeshBasicMaterial({ color, transparent: true, opacity: .9, blending: AdditiveBlending, depthWrite: false }));
    const head = new Mesh(new SphereGeometry(.09, 16, 12), new MeshBasicMaterial({ color }));
    const ring = new Mesh(new RingGeometry(.16, .22, 40), new MeshBasicMaterial({ color, transparent: true, opacity: .8, side: DoubleSide, blending: AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .01;
    g.add(beam, head, ring); scene.add(g);
    return { g, beam, head, ring, h: 0 };
  };
  const home = pin(HOME, C.orange);
  const arc = to => {
    const a = HOME.clone().setY(.16), b = to.clone().setY(.16);
    const mid = a.clone().lerp(b, .5); mid.y = a.distanceTo(b) * .32;
    return new QuadraticBezierCurve3(a, mid, b);
  };
  const DEST = [
    { code: 'IE', at: P(-8.47, 51.9), link: 0, tag: 'Cork' },
    { code: 'ES', at: P(-2.93, 43.26), link: 1, tag: 'Basque Country' },
    { code: 'BE', at: P(5.86, 50.59), link: -1, tag: 'Verviers' }
  ].map(d => Object.assign(d, { pin: pin(d.at, C.green), arc: tube(arc(d.at), .022, C.green, 90), w: 0 }));
  land.FR.home = true;

  /* labels: HTML, placed over the canvas */
  const tag = (text, cls) => { const s = document.createElement('span'); s.className = 'mob-tag ' + (cls || ''); s.textContent = text; tags.appendChild(s); return s; };
  DEST.forEach(d => { d.label = tag(d.tag); });
  home.label = tag('Béziers · RTE', 'home');
  const linkTags = [
    { el: tag('Celtic Interconnector', 'link'), at: P(-6.9, 49.7, .1) },
    { el: tag('Bay of Biscay link', 'link'), at: P(-5.4, 47.1, .1) }
  ];

  /* camera: hovers over France, leans toward the destination being read */
  const look = new Vector3(), want = new Vector3(), mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let dist = 30, wantDist = 30;
  host.addEventListener('pointermove', e => {
    const r = host.getBoundingClientRect();
    mouse.tx = (e.clientX - r.left) / r.width - .5; mouse.ty = (e.clientY - r.top) / r.height - .5;
  });
  host.addEventListener('pointerleave', () => { mouse.tx = mouse.ty = 0; });

  let active = -1;   /* -1: none yet, 0..2: one destination, 3: all of them */
  const api = { set(i) { active = i; } };
  const v = new Vector3();
  let W = 1, H = 1;

  const frame = (t, dt) => {
    const k = reduce ? 1 : 1 - Math.pow(.02, dt);   /* frame-rate independent easing */
    /* where to look */
    if (active >= 0 && active < 3) { want.copy(HOME).lerp(DEST[active].at, .5); wantDist = 27; }
    else { want.set(-.4, 0, .5); wantDist = active === 3 ? 29 : 31; }
    look.lerp(want, k * .6 || 1); dist += (wantDist - dist) * (k * .6 || 1);
    mouse.x += (mouse.tx - mouse.x) * (k || 1); mouse.y += (mouse.ty - mouse.y) * (k || 1);
    const az = -.18 + mouse.x * .22 + (reduce ? 0 : Math.sin(t * .1) * .03), el = .74 - mouse.y * .08;
    cam.position.set(look.x + Math.sin(az) * Math.sin(el) * dist, Math.cos(el) * dist, look.z + Math.cos(az) * Math.sin(el) * dist);
    cam.lookAt(look);

    /* destinations, links, countries */
    DEST.forEach((d, i) => {
      const target = active === 3 || active === i ? 1 : 0;
      d.w += (target - d.w) * (reduce ? 1 : Math.min(1, dt * 3));
      const w = ease(clamp(d.w));
      d.arc.set(w, w);
      d.pin.h = .2 + 1 * w;
      d.pin.beam.scale.y = d.pin.h; d.pin.head.position.y = d.pin.h;
      d.pin.beam.material.opacity = .25 + .7 * w;
      d.pin.ring.scale.setScalar(1 + (reduce ? 0 : ((t * .8 + i * .3) % 1) * 1.6 * w));
      d.pin.ring.material.opacity = .15 + .65 * w * (reduce ? 1 : 1 - ((t * .8 + i * .3) % 1));
      const L = land[d.code];
      L.mat.emissive.setHex(C.green).multiplyScalar(.09 * w);
      L.lineMat.color.setHex(C.edge).lerp(new Color(C.green), w);
      d.label.classList.toggle('on', w > .5);
      if (d.link >= 0) {
        const lk = links[d.link];
        lk.r += ((target ? 1 : lk.r) - lk.r) * (reduce ? 1 : Math.min(1, dt * 1.6));   /* once drawn, a link stays drawn */
        lk.p += (target - lk.p) * (reduce ? 1 : Math.min(1, dt * 3));
        lk.tube.set(ease(clamp(lk.r)), lk.p);
        lk.dots.set(reduce ? .35 : t, lk.r, lk.p);
        linkTags[d.link].el.classList.toggle('on', lk.p > .5);
      }
    });
    land.FR.mat.emissive.setHex(C.blue).multiplyScalar(.035);
    home.beam.scale.y = .9; home.head.position.y = .9;

    R.render(scene, cam);

    /* labels follow their points */
    const place = (el, p, dy) => {
      v.copy(p).project(cam);
      el.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H - dy).toFixed(1)}px) translate(-50%,-100%)`;
    };
    DEST.forEach(d => place(d.label, d.pin.g.position.clone().setY(d.pin.h + .15), 6));
    place(home.label, home.g.position.clone().setY(1.05), 6);
    linkTags.forEach(l => place(l.el, l.at, 10));
  };
  const resize = () => {
    W = host.clientWidth; H = host.clientHeight;
    R.setSize(W, H, false); cam.aspect = W / H;
    cam.fov = W / H < 1.05 ? 38 : 30; cam.updateProjectionMatrix();
  };
  resize(); frame(0, 1);
  run(host, { frame, resize });
  return api;
}

/* ================= wiring ================= */
function start() {
  /* map: the card in the middle of the screen chooses the destination */
  const mob = document.querySelector('.mob');
  if (mob) {
    const host = mob.querySelector('.mob-map');
    mob.classList.add('gl');   /* the map needs its size before the renderer starts */
    const map = mapScene(host);
    if (!map) mob.classList.remove('gl');
    if (map) {
      const cards = Array.prototype.slice.call(mob.querySelectorAll('.mob-list .entry'));
      const note = mob.parentNode.querySelector('.next');
      let hover = -1, cur = -2;
      const pick = () => {
        const vh = innerHeight, mid = vh * (innerWidth < 864 ? .72 : .5);
        let i = -1;
        cards.forEach((c, k) => { if (c.getBoundingClientRect().top < mid) i = k; });
        if (note && note.getBoundingClientRect().top < vh * .55) i = 3;
        if (hover >= 0) i = hover;
        if (i === cur) return;
        cur = i; map.set(i);
        cards.forEach((c, k) => c.classList.toggle('act', k === i || i === 3));
      };
      cards.forEach((c, k) => {
        c.addEventListener('pointerenter', () => { hover = k; pick(); });
        c.addEventListener('pointerleave', () => { hover = -1; pick(); });
      });
      let q = false;
      addEventListener('scroll', () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; pick(); }); } }, { passive: true });
      pick();
    }
  }
}

/* build the scenes only when their sections come near */
const targets = [document.querySelector('.mob')].filter(Boolean);
if (targets.length && 'IntersectionObserver' in window) {
  let done = false;
  const io = new IntersectionObserver(es => {
    if (done || !es.some(e => e.isIntersecting)) return;
    done = true; io.disconnect();
    (window.requestIdleCallback || setTimeout)(start);
  }, { rootMargin: '900px 0px' });
  targets.forEach(t => io.observe(t));
}
