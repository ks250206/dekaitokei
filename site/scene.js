// ORBIT in three dimensions: machined numerals in front of a ray-traced Earth.
import * as THREE from './vendor/three.min.js';
import {outlines, SLOTS, COLONS} from './glyphs.js';
import {clamp, smooth} from './sky.js';
import {BACKDROP, STUDIO, BRIGHT, DOWN, UP, BLUR, FINISH, QUAD} from './shaders.js';

const EARTH = 6371, ALTITUDE = 900;
const TAN = Math.tan(Math.PI / 8);           // the backdrop's vertical field of view is 45°
const LIMB = Math.asin(EARTH / (EARTH + ALTITUDE));
const DEPTH = 44, BEVEL = 5.5;
const coarse = matchMedia('(pointer: coarse)').matches;

/* ---------- numerals ---------- */
function shapeFrom(d) {
  const contours = [];
  let path, x = 0, y = 0, cx = 0, cy = 0;
  for (const [, op, args] of d.matchAll(/([MLHVQTZ])([^MLHVQTZ]*)/g)) {
    const n = args.trim().split(/[ ,]+/).map(Number);
    if (op === 'M') { contours.push(path = new THREE.Path()); [x, y] = n; path.moveTo(x, -y); }
    else if (op === 'Z') path.closePath();
    else {
      if (op === 'Q') [cx, cy, x, y] = n;
      else if (op === 'T') { cx = 2 * x - cx; cy = 2 * y - cy; [x, y] = n; }
      else if (op === 'L') [x, y] = n;
      else if (op === 'H') [x] = n;
      else [y] = n;
      if (op === 'Q' || op === 'T') path.quadraticCurveTo(cx, -cy, x, -y);
      else path.lineTo(x, -y);
    }
  }
  const shape = new THREE.Shape();
  shape.curves = contours[0].curves;
  shape.holes = contours.slice(1);
  return shape;
}

// Average normals across facets that meet at less than 40°, so curves are smooth and corners stay crisp.
function crease(geometry) {
  const p = geometry.attributes.position.array, count = p.length / 3;
  const facet = new Float32Array(p.length), groups = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    a.fromArray(p, i * 3); b.fromArray(p, i * 3 + 3); c.fromArray(p, i * 3 + 6);
    b.sub(a); c.sub(a); b.cross(c); // area weighted
    for (let j = i; j < i + 3; j++) {
      b.toArray(facet, j * 3);
      const id = [0, 1, 2].map(k => Math.round(p[j * 3 + k] * 200)).join();
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(j);
    }
  }
  const normal = new Float32Array(p.length), LIMIT = Math.cos(40 * Math.PI / 180);
  for (const members of groups.values()) for (const i of members) {
    a.fromArray(facet, i * 3).normalize(); c.set(0, 0, 0);
    for (const j of members) {
      b.fromArray(facet, j * 3);
      if (a.dot(b) >= LIMIT * b.length()) c.add(b);
    }
    c.normalize().toArray(normal, i * 3);
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return geometry;
}
function numeral(d) {
  const g = new THREE.ExtrudeGeometry(shapeFrom(d), {
    depth: DEPTH, curveSegments: 20, bevelSegments: 6, bevelSize: BEVEL, bevelThickness: BEVEL, bevelOffset: 1.5 - BEVEL,
  });
  g.translate(-58, 90, -DEPTH / 2);
  return crease(g);
}

// The face keeps its own luminance whatever it reflects; only highlights are added on top.
function faceMaterial(uniforms, roughness) {
  const m = new THREE.MeshStandardMaterial({color: 0xffffff, roughness, metalness: 0});
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace; uniform vec3 uInk[3]; uniform float uGlint;')
      .replace('#include <opaque_fragment>', `
        float h = clamp(.5 - vFace.y / 180., 0., 1.);
        vec3 ink = mix(uInk[0], uInk[1], smoothstep(.0, .5, h));
        ink = mix(ink, uInk[2], smoothstep(.42, .76, h));
        ink = mix(ink, uInk[0], smoothstep(.80, 1., h) * .85);
        vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
        float sweep = exp(-pow((vFace.x + vFace.y * .45 - uGlint) / 16., 2.));
        outgoingLight = ink * (.93 + .07 * normal.y) + min(shine * 1.5, vec3(.5)) + sweep * vec3(.9);
        #include <opaque_fragment>`);
  };
  return m;
}

// Chrome that falls into shade toward the back, so the walls never compete with the face.
function metalMaterial() {
  const m = new THREE.MeshStandardMaterial({color: 0xffffff, metalness: 1, roughness: 0.17});
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDepth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = position.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDepth;')
      .replace('#include <opaque_fragment>', `
        float wall = smoothstep(${(DEPTH / 2 + 1).toFixed(1)}, ${(DEPTH / 2 - 5).toFixed(1)}, vDepth);
        outgoingLight *= mix(1., .20 + .32 * smoothstep(-24., 20., vDepth), wall);
        #include <opaque_fragment>`);
  };
  return m;
}

export async function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: false, powerPreference: 'high-performance'});
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is required');
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the finishing shader encodes sRGB itself
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  const maxTexture = renderer.capabilities.maxTextureSize;
  if (maxTexture < 5120) throw new Error('Textures too large for this device');

  const loader = new THREE.TextureLoader();
  const load = async (file, colour) => {
    const t = await loader.loadAsync(new URL('earth/' + file, import.meta.url).href);
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (!colour) t.format = THREE.RedFormat;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    return t;
  };
  const [day, night, relief, clouds, moon, nebula] = await Promise.all([
    load('day.webp', true), load('night.webp'), load('relief.webp'), load('clouds.webp'), load('moon.webp'),
    load('../nebula.webp', true),
  ]);

  const V = () => new THREE.Vector3();
  const quadScene = new THREE.Scene(), quadCamera = new THREE.Camera();
  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(triangle);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
    vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, {value}])),
  });
  function draw(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCamera);
  }

  const horizonY = Math.tan(0.2041);
  const backdrop = pass(BACKDROP, {
    tDay: day, tNight: night, tRelief: relief, tClouds: clouds, tMoon: moon, tNebula: nebula,
    uTan: new THREE.Vector2(), uPitch: Math.acos(EARTH / (EARTH + ALTITUDE)) - Math.atan(horizonY), uLimb: LIMB,
    uPixel: 0.001, uDrift: new THREE.Vector3(), uTime: 0, uCloudTime: 0,
    uTop: V(), uMid: V(), uLow: V(), uEdge: V(), uGlow: V(), uSunColour: V(),
    uGlowing: 0, uLit: 0, uStars: 0, uSun: new THREE.Vector3(), uLight: V(), uMoon: V(), uMoonAt: new THREE.Vector2(), uMoonLight: V(),
  });
  const studio = pass(STUDIO, {uTop: V(), uMid: V(), uLow: V(), uEdge: V(), uGlow: V(), uSunColour: V(), uGlowing: 0, uSide: 1, uDay: 0});
  const bright = pass(BRIGHT, {tBack: null, tFront: null, uTexel: new THREE.Vector2()});
  const down = pass(DOWN, {tMap: null, uTexel: new THREE.Vector2()});
  const up = pass(UP, {tMap: null, uTexel: new THREE.Vector2(), uGain: 1});
  up.blending = THREE.AdditiveBlending; up.transparent = true;
  const blur = pass(BLUR, {tMap: null, uStep: new THREE.Vector2()});
  const finish = pass(FINISH, {
    tBack: null, tFront: null, tBloom: null, tShade: null, uTan: backdrop.uniforms.uTan.value,
    uResolution: new THREE.Vector2(), uTime: 0, uScrim: 0, uShadeOffset: new THREE.Vector2(),
    uText: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()], uShadow: V(),
    uFlare: new THREE.Vector4(), uPool: new THREE.Vector3(0.3, 0.85, 1), uSunColour: V(), uGrain: 1,
  });

  /* The numerals are lit by a small virtual studio whose softboxes take the colour of the sky. */
  const envScene = new THREE.Scene();
  studio.side = THREE.BackSide;
  studio.vertexShader = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), studio));
  let pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget;

  const front = new THREE.Scene();
  const lens = new THREE.PerspectiveCamera(26, 1, 10, 10000);
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  front.add(key, key.target);
  const rig = new THREE.Group();
  front.add(rig);
  const metal = metalMaterial();
  const glint = {value: -9999};
  const ink = [V(), V(), V()];
  const materials = [faceMaterial({uInk: {value: ink}, uGlint: glint}, 0.3), metal];
  const shapes = outlines.map(numeral);
  const digits = SLOTS.map(x => {
    const mesh = new THREE.Mesh(shapes[8], materials);
    mesh.userData = {x: x + 58, value: null, next: null, start: 0};
    rig.add(mesh);
    return mesh;
  });
  const disc = new THREE.Shape();
  disc.absarc(0, 0, 14.5, 0, Math.PI * 2);
  const bead = crease(new THREE.ExtrudeGeometry(disc, {depth: 14, curveSegments: 40, bevelSegments: 10, bevelSize: 6, bevelThickness: 6, bevelOffset: -6}));
  bead.translate(0, 0, 8);
  const colons = COLONS.map(x => {
    const pair = new THREE.Group();
    for (const y of [38, -32]) {
      const m = new THREE.Mesh(bead, materials);
      m.position.y = y;
      pair.add(m);
    }
    pair.userData.x = x;
    rig.add(pair);
    return pair;
  });

  /* ---------- state ---------- */
  let width = 1, height = 1, ratio = 1, quality = 1;
  let targets, chain = [], shade = [];
  let sky, envKey = '', moving = true, dirty = true, backDirty = true, running = false, lost = false;
  let rect = {x: 0, y: 0, width: 1, height: 1}, box = 896;
  let lean = {x: 0, y: 0}, aim = {x: 0, y: 0};
  let clock = 0, last = 0, lastBack = -1e9, glintStart = -1e9, slow = 0, frames = 0;

  const target = (w, h, options) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, ...options,
  });
  function allocate() {
    for (const t of [targets?.back, targets?.front, ...chain, ...shade]) t?.dispose();
    const w = width * ratio, h = height * ratio;
    // The numerals always get every device pixel. The backdrop is soft by nature and may be scaled.
    const budget = (coarse ? 2.6e6 : 3.7e6) * quality;
    const s = Math.min(1, Math.sqrt(budget / (w * h)));
    const fine = ratio < 1.5 && w * h < 4e6 ? 2 : 1; // supersample edges on low-density displays
    targets = {back: target(w * s, h * s), front: target(w * fine, h * fine, {samples: 4, depthBuffer: true})};
    chain = [];
    for (let i = 0, k = 4; i < 5; i++, k *= 2) chain.push(target(w / k, h / k));
    const sh = Math.min(200, h / 4);
    shade = [target(sh * w / h, sh), target(sh * w / h, sh)];
    backdrop.uniforms.uTan.value.set(TAN * width / height, TAN);
    backdrop.uniforms.uPixel.value = 2 * TAN / (h * s);
    finish.uniforms.uResolution.value.set(w, h);
    placeSun();
    dirty = backDirty = true;
  }
  function resize(layout) {
    const w = innerWidth, h = canvas.clientHeight || innerHeight, r = Math.min(devicePixelRatio || 1, 2);
    rect = layout.digits; box = layout.box;
    const changed = w !== width || h !== height || r !== ratio;
    if (changed) {
      width = w; height = h; ratio = r;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      lens.aspect = width / height;
      lens.position.z = height / 2 / Math.tan(lens.fov * Math.PI / 360);
      lens.far = lens.position.z * 2;
      lens.updateProjectionMatrix();
    }
    const unit = rect.width / box;
    rig.scale.setScalar(unit);
    rig.position.set(rect.x + rect.width / 2 - width / 2, height / 2 - (rect.y + unit * 98), 0);
    for (const o of [...digits, ...colons]) o.position.x = o.userData.x - box / 2;
    const show = box > 600;
    digits[4].visible = digits[5].visible = colons[1].visible = show;
    layout.text.forEach((t, i) => finish.uniforms.uText.value[i].set(
      (t.x + t.width / 2) / width, 1 - (t.y + t.height / 2) / height, t.width / 2 / height, t.height / 2 / height));
    if (changed || !targets) allocate();
    dirty = true;
  }

  // Screen position of a direction given by azimuth and height above the limb, both in radians.
  function project(azimuth, height) {
    const p = backdrop.uniforms.uPitch.value, a = height + LIMB - Math.PI / 2;
    const forward = Math.cos(a) * Math.cos(azimuth), z = forward * Math.cos(p) - Math.sin(a) * Math.sin(p);
    return [Math.cos(a) * Math.sin(azimuth) / z, (Math.sin(a) * Math.cos(p) + forward * Math.sin(p)) / z];
  }
  // The sun's hour is real; where it crosses the frame is directed so it never sits behind the numerals.
  function placeSun() {
    if (!sky) return;
    const half = Math.atan(TAN * width / height);
    const e = sky.elevation;
    const azimuth = sky.side * half * (0.52 + 0.062 * Math.max(0, e));
    const altitude = e * 0.55 * Math.PI / 180;
    const u = backdrop.uniforms;
    u.uSun.value.set(azimuth, altitude, 1 - smooth(11, 17, e));
    const at = project(azimuth, altitude);
    const vis = smooth(-0.5, 0.9, e) * (1 - smooth(9, 15, e));
    finish.uniforms.uFlare.value.set(...at, vis, sky.side);
    // The moon keeps its true course: up over the eastern (right) limb, highest due south, down in the west.
    // The whole sky is compressed into the frame, so 90° of altitude spans the height above the limb.
    u.uMoonAt.value.set(...project(half * sky.moon.azimuth / 105, sky.moon.altitude * 0.0066));
  }
  function setSky(next) {
    sky = next;
    for (const m of [backdrop, studio]) {
      const u = m.uniforms;
      u.uTop.value.fromArray(sky.top); u.uMid.value.fromArray(sky.mid); u.uLow.value.fromArray(sky.low);
      u.uEdge.value.fromArray(sky.limb); u.uGlow.value.fromArray(sky.glow); u.uSunColour.value.fromArray(sky.sun);
      u.uGlowing.value = sky.glowing;
    }
    const u = backdrop.uniforms, el = sky.elevation * Math.PI / 180;
    u.uLit.value = sky.lit; u.uStars.value = sky.stars;
    u.uLight.value.set(-Math.sin(sky.hour) * Math.cos(el), Math.max(0.05, Math.sin(el)), sky.elevation < 14 ? 0.6 : -0.2);
    u.uMoonLight.value.fromArray(sky.moon.light);
    u.uMoon.value.set(0.5 + 0.5 * sky.moon.light[2], 0.35 + 0.65 * sky.stars, 0.028);
    studio.uniforms.uSide.value = -Math.sin(sky.hour);
    studio.uniforms.uDay.value = smooth(-8, 10, sky.elevation);
    finish.uniforms.uSunColour.value.fromArray(sky.sun);
    finish.uniforms.uScrim.value = sky.scrim;
    finish.uniforms.uShadow.value.fromArray(sky.top).multiplyScalar(0.3);
    ['ink0', 'ink1', 'ink2'].forEach((k, i) => ink[i].fromArray(sky[k]));
    metal.color.fromArray(sky.ink2).lerp(new THREE.Color(1, 1, 1), 0.12);
    key.color.fromArray(sky.sun);
    key.position.set(-Math.sin(sky.hour) * 500 || 1, 420, 700);
    placeSun();
    const next2 = [...sky.top, ...sky.mid, ...sky.low, ...sky.limb, sky.glowing, sky.hour / 6].map(v => v.toFixed(2)).join();
    if (next2 !== envKey) { envKey = next2; relight(); }
    dirty = backDirty = true;
  }
  function relight() {
    const old = envTarget;
    envTarget = pmrem.fromScene(envScene, 0.012, 0.1, 100, {size: 256});
    front.environment = envTarget.texture;
    old?.dispose();
  }

  function setDigits(text, now) {
    let changed = 0;
    for (let i = digits.length - 1; i >= 0; i--) {
      const mesh = digits[i], state = mesh.userData, value = text[i];
      if (value === undefined || state.next === value) continue;
      const first = state.next === null;
      state.next = value;
      if (moving && !first) { state.start = now + changed++ * 45; state.length = i > 3 ? 300 : 620; }
      else show(mesh);
      if (i === 3 && moving && !first) glintStart = now + 500;
      dirty = true;
    }
  }
  function show(mesh) {
    const s = mesh.userData;
    mesh.geometry = shapes[s.value = s.next];
    mesh.rotation.x = 0; mesh.position.z = 0; s.start = 0;
  }
  // Each numeral tumbles once about its own axis and swaps while edge-on.
  function flip(now) {
    let active = false;
    for (const mesh of digits) {
      const s = mesh.userData;
      if (!s.start) continue;
      active = true;
      const t = (now - s.start) / s.length;
      if (t < 0) continue;
      if (t >= 1) { show(mesh); continue; }
      const e = t < 0.36 ? (t / 0.36) ** 2 / 2 : 1 - (1 - (t - 0.36) / 0.64) ** 3 / 2;
      if (e >= 0.5 && s.value !== s.next) mesh.geometry = shapes[s.value = s.next];
      mesh.rotation.x = Math.PI * (e < 0.5 ? e : e - 1);
      mesh.position.z = -34 * Math.sin(Math.PI * e);
    }
    return active;
  }

  function drawBack() {
    const u = backdrop.uniforms;
    u.uTime.value = clock;
    u.uCloudTime.value = clock;
    u.uDrift.value.set(0.0035 * Math.sin(clock * 0.07) + lean.x * 0.004, 0.0015 * Math.sin(clock * 0.053), 0.0025 * Math.sin(clock * 0.041));
    draw(backdrop, targets.back);
    backDirty = false;
  }
  function drawFrame(now) {
    const sway = moving ? 1 : 0;
    rig.rotation.x = -0.185 + sway * 0.012 * Math.sin(clock * 0.31) + lean.y * 0.05;
    rig.rotation.y = -0.085 + sway * 0.022 * Math.sin(clock * 0.23) + lean.x * 0.09;
    glint.value = moving ? -330 + (now - glintStart) * 0.45 : -9999;
    renderer.setRenderTarget(targets.front);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(front, lens);

    // soft shadow of the numerals, used to hold contrast against any sky
    down.uniforms.tMap.value = targets.front.texture;
    down.uniforms.uTexel.value.set(0.5 / shade[0].width, 0.5 / shade[0].height);
    draw(down, shade[0]);
    for (const r of [1, 2.2]) {
      blur.uniforms.tMap.value = shade[0].texture; blur.uniforms.uStep.value.set(r / shade[0].width, 0); draw(blur, shade[1]);
      blur.uniforms.tMap.value = shade[1].texture; blur.uniforms.uStep.value.set(0, r / shade[0].height); draw(blur, shade[0]);
    }
    // bloom
    bright.uniforms.tBack.value = targets.back.texture;
    bright.uniforms.tFront.value = targets.front.texture;
    bright.uniforms.uTexel.value.set(1 / chain[0].width, 1 / chain[0].height);
    draw(bright, chain[0]);
    for (let i = 1; i < chain.length; i++) {
      down.uniforms.tMap.value = chain[i - 1].texture;
      down.uniforms.uTexel.value.set(0.5 / chain[i].width, 0.5 / chain[i].height);
      draw(down, chain[i]);
    }
    for (let i = chain.length - 1; i > 0; i--) {
      up.uniforms.tMap.value = chain[i].texture;
      up.uniforms.uTexel.value.set(1 / chain[i].width, 1 / chain[i].height);
      draw(up, chain[i - 1]);
    }
    const u = finish.uniforms;
    u.tBack.value = targets.back.texture; u.tFront.value = targets.front.texture;
    u.tBloom.value = chain[0].texture; u.tShade.value = shade[0].texture;
    u.uShadeOffset.value.set(-0.004 * height / width, 0.012);
    u.uTime.value = moving ? clock % 61 : 0;
    draw(finish, null);
    dirty = false;
  }
  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    if (lost || !sky || !targets) return;
    const dt = Math.min(100, now - last);
    if (!moving && !dirty && !digits.some(d => d.userData.start)) { last = now; return; }
    const active = flip(now) || now - glintStart < 1900;
    // A calm scene needs 30 frames a second; a turning numeral gets everything the display offers.
    if (!active && !dirty && now - last < 30) return;
    last = now;
    if (moving) {
      clock += dt / 1000;
      lean.x += (aim.x - lean.x) * 0.06; lean.y += (aim.y - lean.y) * 0.06;
      measure(dt);
    }
    if (backDirty || (moving && now - lastBack >= 30)) { lastBack = now; drawBack(); }
    drawFrame(now);
  }
  // If the device cannot keep up, give up backdrop resolution first.
  function measure(dt) {
    if (++frames < 90) return;
    slow = dt > 46 ? slow + 1 : Math.max(0, slow - 0.25);
    if (slow > 40 && quality > 0.3) { quality *= 0.62; slow = 0; frames = 0; allocate(); }
  }

  canvas.addEventListener('webglcontextlost', () => { lost = true; document.body.classList.remove('gl'); });
  canvas.addEventListener('webglcontextrestored', () => {
    // Everything made on the old context is already gone; drop it instead of disposing it.
    lost = false; envTarget = targets = undefined; chain = []; shade = [];
    pmrem = new THREE.PMREMGenerator(renderer);
    relight(); allocate();
    document.body.classList.add('gl');
  });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') aim = {x: e.clientX / innerWidth * 2 - 1, y: e.clientY / innerHeight * 2 - 1};
  }, {passive: true});

  return {
    resize, setSky, setDigits,
    setMotion(on) {
      moving = on; dirty = backDirty = true;
      if (!on) for (const mesh of digits) if (mesh.userData.start) show(mesh);
    },
    start() { if (!running) { running = true; last = performance.now(); frames = 0; requestAnimationFrame(tick); } },
    stop() { running = false; },
    // Render one deterministic frame, for stills and tests.
    still(seconds = 0) { clock = seconds; for (const m of digits) if (m.userData.next !== null) show(m); glintStart = -1e9; drawBack(); drawFrame(performance.now()); },
  };
}
