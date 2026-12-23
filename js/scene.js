import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Score } from './sound.js';
import { Body } from './body.js';
import { Rocks, BEAM } from './rock.js';

/* ------------------------------------------------------------------ tuning */
const LOOK = {
  maxPixelRatio: 2,             // sharpness ceiling on high-density screens
  minPixelRatio: 1,             // on a slow machine the page gives up effects first, and never goes below this
  parallax: [.55, .28],         // how far the camera drifts with the pointer, in metres
  maxScrollSpeed: .24,          // progress per second: keeps a hard flick cinematic
  streaks: 230,
  gap: [5, 0],                  // resting height of the rock ceiling and floor: raise the first to open the gap
  rays: 1,                      // strength of the light rays in the opening
  // the brand hues, in order round the wheel (exactly 7). The opening light and the streaks are both made from these
  hues: ['#ff2f55', '#ff7a1f', '#ffc930', '#1fd99a', '#1fa8ff', '#6242ff', '#e03cff'],
  hueStrength: 1,               // 0 = the neutral grey opening, 1 = full colour
  hueDrift: .022,               // how fast the colours travel round the wheel (turns per second)
  huePointer: .16,              // how far the pointer turns the wheel
};
/* The mountains are ray-traced offline in 4K, one image per light, and laid over matching 3D geometry (see rock.js).
   desk = landscape, port = portrait phones. Sizes in bytes drive the progress bar. */
const FIGURE = { desk: ['assets/astronaut.glb', 1.7e6], port: ['assets/mobile/astronaut.glb', 780940] }, GRAIN = ['assets/mobile/detail.webp', 498370];

/* ----------------------------------------------------------------- helpers */
const $ = s => document.querySelector(s), root = document.documentElement;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
root.classList.toggle('phone', phone);

/* ---------------------------------------------------------------- renderer */
const canvas = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;           // done in the final pass
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, .05, 140);
RectAreaLightUniformsLib.init();

// the wheel, evened out so yellow does not shout over blue
const HUES = LOOK.hues.map(h => { const c = new THREE.Color(h), l = c.r * .2126 + c.g * .7152 + c.b * .0722; return c.multiplyScalar(Math.pow(.26 / l, .45)); });
const hueAt = (t, out) => { t = (t - Math.floor(t)) * 7; const i = Math.floor(t) % 7, f = t - Math.floor(t); return out.copy(HUES[i]).lerp(HUES[(i + 1) % 7], f * f * (3 - 2 * f)); };
const HUE = /* glsl */`uniform vec3 uHues[7]; uniform float uHue, uHueK;
vec3 hue(float t){ t = fract(t)*7.; int i = int(t); float f = fract(t); return mix(uHues[i], uHues[(i+1)%7], f*f*(3.-2.*f)); }`;
/* Shared uniforms: one air for the whole world, so every edge melts into the same mist. */
const U = { uT: { value: 0 }, uGlow: { value: 0 }, uFade: { value: 0 }, uRush: { value: 0 }, uSun: { value: new THREE.Vector3(-.3, .2, -1).normalize() }, uDay: { value: 1 }, uHue: { value: 0 }, uHueK: { value: LOOK.hueStrength }, uHues: { value: HUES }, uDetail: { value: null }, uTint: { value: new THREE.Color('#8a45ff') } };
const AIR = /* glsl */`
uniform float uT, uGlow, uFade, uRush, uDay; uniform vec3 uTint, uSun;
${HUE}
vec3 mist(vec3 d){
  float l = smoothstep(.34, -.5, d.x + d.y*.12);
  float band = exp(-pow((d.y - .03)*3.1, 2.));
  vec3 c = mix(vec3(.010,.010,.015), vec3(.175,.187,.215), l*l*(.22 + .78*band));
  c += vec3(.026,.027,.035)*band*(1.-l);
  float sd = max(dot(d, uSun), 0.); vec2 fan = d.xy - uSun.xy; float around = atan(fan.y, fan.x)/6.2831853; vec3 hu = hue(around*2. + uHue);
  c *= mix(vec3(.72), hu*1.7 + .10, .46*uHueK*uDay);
  c += mix(vec3(.86,.89,1.), hu*1.9, .85*uHueK)*uDay*(.030*pow(sd, 5.) + .035*pow(sd, 14.));
  float g = exp(-abs(d.x)*4.2);
  return (c*(1.-uGlow*.55))*(1.-uRush) + uTint*uGlow*(.05*band + .22*g*(.4+.6*band))*(1.-uRush*.9);
}`;

/* ------------------------------------------------- material: mist + detail */
function weather(mat, { rock = 0, rim = 0, glint = 0, scale = 1, unit = 1, air = [6.5, 17] } = {}) {
  mat.fog = false;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vO; varying vec3 vON;`)
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        vec4 wp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp = instanceMatrix*wp;
        #endif
        vW = (modelMatrix*wp).xyz; vO = wp.xyz*${unit.toFixed(5)}; vON = objectNormal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${AIR}\nvarying vec3 vW; varying vec3 vO; varying vec3 vON; uniform sampler2D uDetail; ${rock ? 'uniform mat3 normalMatrix;' : ''} float dCav = .5;`)
      .replace('#include <opaque_fragment>', /* glsl */`
        vec3 vd = normalize(vW - cameraPosition);
        float ndv = saturate(abs(dot(normal, normalize(vViewPosition))));
        ${rim ? `float fr = pow(1.-ndv, 2.6); outgoingLight += fr*${rim.toFixed(2)}*(uTint*uGlow*1.5 + mix(vec3(.20,.22,.26), hue(dot(reflect(vd, inverseTransformDirection(normal, viewMatrix)), vec3(.42,.30,.12)) + uHue + .1)*.95, uHueK*uDay)*(1.-.6*uGlow));` : ''}
        ${glint ? `{ // the streaks slide across metal as he turns
          vec3 rv = reflect(vd, inverseTransformDirection(normal, viewMatrix)); float az = atan(rv.x, -rv.z);
          float w0 = max(dot(rv, normalize(vec3(-.75,.25,.6))), 0.), w1 = max(dot(rv, normalize(vec3(.85,-.1,.5))), 0.), w2 = max(dot(rv, normalize(vec3(.1,.95,.3))), 0.);
          outgoingLight += (hue(uHue + az*.10)*pow(w0, 5.) + hue(uHue + .36 + az*.10)*pow(w1, 6.) + hue(uHue + .68)*pow(w2, 8.))*mix(vec3(.04), diffuseColor.rgb, metalnessFactor)*1.7*uDay*uHueK;
          float k = ${glint.toFixed(1)}; vec3 st = vec3(0.);
          st += vec3(.55,.25,1.)*exp(-pow((az+.55)*k, 2.)) + vec3(1.,.30,.72)*exp(-pow((az-.42)*k, 2.)) + vec3(.92,.88,1.)*exp(-pow((az-.95)*k*1.4, 2.)) + vec3(.25,.42,1.)*exp(-pow((az+1.35)*k, 2.)) + vec3(1.,.42,.30)*exp(-pow((az-1.8)*k*1.2, 2.)) + vec3(.6,.35,1.)*exp(-pow((az+2.3)*k*.8, 2.));
          outgoingLight += st*mix(vec3(.04), diffuseColor.rgb, metalnessFactor)*uGlow*(1.-abs(rv.y)*.75)*${(.62 + glint * .04).toFixed(2)}; }` : ''}
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', /* glsl */`
        float dist = length(vW - cameraPosition);
        float f = 1. - exp(-max(0., dist - 5.5)*.052*(1. + .7*smoothstep(1., -3.5, vW.y)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mist(vd), clamp(f, 0., 1.));
        gl_FragColor.a = 1.;`);
    if (rock) {
      s.fragmentShader = s.fragmentShader
        .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
          vec3 bw = pow(abs(normalize(vON)), vec3(5.)); bw /= bw.x+bw.y+bw.z; vec3 q = vO*${(.46 * scale).toFixed(3)};
          vec3 dx = texture2D(uDetail, q.zy).xyz, dy = texture2D(uDetail, q.xz).xyz, dz = texture2D(uDetail, q.xy).xyz;
          ${phone ? 'vec3 fx = dx, fy = dy, fz = dz, mx = vec3(.5), my = mx, mz = mx;' : `vec3 fx = texture2D(uDetail, q.zy*3.7+.3).xyz, fy = texture2D(uDetail, q.xz*3.7+.3).xyz, fz = texture2D(uDetail, q.xy*3.7+.3).xyz;
          vec3 mx = texture2D(uDetail, q.yz*.31+.7).xyz, my = texture2D(uDetail, q.zx*.31+.7).xyz, mz = texture2D(uDetail, q.yx*.31+.7).xyz;`}
          float nearK = smoothstep(17., 5., length(vW - cameraPosition));
          dCav = dot(bw, vec3(dx.z,dy.z,dz.z))*.6 + dot(bw, vec3(fx.z,fy.z,fz.z))*.4;
          diffuseColor.rgb *= mix(1., pow(clamp(dCav*1.9, .12, 1.9), 1.35), .85*mix(.45, 1., nearK));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (.5-dCav)*.35, .2, 1.);`)
        .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
          vec2 gx = (dx.xy-.5)+(fx.xy-.5)*.7*nearK+(mx.yx-.5)*.7, gy = (dy.xy-.5)+(fy.xy-.5)*.7*nearK+(my.yx-.5)*.7, gz = (dz.xy-.5)+(fz.xy-.5)*.7*nearK+(mz.yx-.5)*.7;
          vec3 go = bw.x*vec3(0.,gx.y,gx.x) + bw.y*vec3(gy.x,0.,gy.y) + bw.z*vec3(gz.x,gz.y,0.);
          normal = normalize(normal - normalMatrix*go*${rock.toFixed(2)}*mix(.5, 1., nearK));`);
    }
  };
  mat.customProgramCacheKey = () => [rock, rim, glint, scale, unit, air].join();
  return mat;
}

/* --------------------------------------------------------------------- sky */
const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: U,
  vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `${AIR} varying vec3 d;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    void main(){ vec3 r = normalize(d); vec2 q = r.xy*vec2(3.2,5.); float c = n(q+vec2(uT*.03,0.))*.5+n(q*2.1-vec2(uT*.05,uT*.01))*.3+n(q*4.3+uT*.04)*.2; gl_FragColor = vec4(mist(r)*(.62+.76*c), 0.); /* alpha stores how much air lies in front of a pixel: 0 = open sky, 1 = right at the lens */ }`
}));
sky.frustumCulled = false; scene.add(sky);

/* ------------------------------------------------------------------ lights */
const key = new THREE.DirectionalLight('#eef1fb', 5.4); key.position.set(-8, 6.5, -4.2);
key.castShadow = true; key.shadow.mapSize.setScalar(phone ? 1024 : 2048); key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 4;
Object.assign(key.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 26 });
const back = new THREE.DirectionalLight('#cfd8f2', 2.4); back.position.set(5, 6, -9);
const under = new THREE.DirectionalLight('#9aa3ba', .42); under.position.set(-7, -2.5, 5);
const shaft = new THREE.SpotLight('#f4f1ff', 150, 14, .30, 1, 1.8); shaft.position.set(-3.6, 6.2, 3.4); shaft.target.position.set(.1, 0, 0);
const sky2 = new THREE.HemisphereLight('#79809a', '#1d1e26', .26);
scene.add(key, key.target, back, under, shaft, shaft.target, sky2);
// tall light panels standing in for the streaks: they leave real vertical reflections on wet rock
const panels = [['#8b3dff', -.9, -3.1, .55], ['#ff56c8', 1.5, -4.4, .4], ['#4b72ff', -2.6, -6, .4]].slice(0, phone ? 1 : 3).map(([c, x, z, w]) => {
  const a = new THREE.RectAreaLight(c, 0, w, 15); a.position.set(x, 0, z); a.lookAt(x, 0, 40); scene.add(a); return a; });
const bounce = new THREE.PointLight('#9a5bff', 0, 26, 1.4); bounce.position.set(0, .2, -2.6); scene.add(bounce);

/* image-based light: a dark room with a cold window on the left */
{ const env = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), box = (c, k, p, s) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); env.add(m); };
  box('#15161c', .5, [0, 0, 0], [40, 40, 40]); box('#dfe6f7', 5, [-14, 4, 2], [.2, 14, 16]); box('#cbd3ea', 3.2, [3, 14, -8], [12, .2, 8]); box('#7a5cc0', .8, [12, -2, -10], [.2, 10, 8]);
  scene.environment = pm.fromScene(env, .03).texture; scene.environmentIntensity = .24; }

/* ----------------------------------------------------- shaft of cleft light */
// additive light that leaves alpha alone, so it never blocks the sun's rays
const GLOW = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
const beam = new THREE.Mesh(new THREE.CylinderGeometry(.35, 2.1, 10, 48, 1, true), new THREE.ShaderMaterial({
  ...GLOW, side: THREE.DoubleSide, uniforms: { ...U, k: { value: 1 } },
  vertexShader: `varying vec3 n, v; varying vec2 u; void main(){ u = uv; vec4 p = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; v = -p.xyz; gl_Position = projectionMatrix*p; }`,
  fragmentShader: `uniform float uT, k; varying vec3 n, v; varying vec2 u; void main(){ float f = pow(abs(dot(normalize(n), normalize(v))), 2.4); float s = .75 + .25*sin(u.x*31.+uT*.21)*sin(u.x*17.-uT*.13); gl_FragColor = vec4(vec3(.74,.77,.9)*f*s*smoothstep(0.,.55,u.y)*smoothstep(1.,.8,u.y)*.05*k, 1.); }`
})); beam.position.set(-.15, 3, -.5); beam.rotation.z = -.07; scene.add(beam);

/* ------------------------------------------------- drifting fog + dust + shards */
const fogs = [[-3.5, -1.9, -2.6, 11, 2.6, .30], [4, -2.2, -5.5, 14, 3.4, .34], [0, -1.6, -10, 24, 5, .42], [-6, 1.8, -7, 15, 4.5, .2], [2.4, -2.35, 2.6, 9, 1.5, .16]].map(([x, y, z, w, h, o], i) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...U, o: { value: o }, k: { value: 1 }, s: { value: i * 7.3 } },
    vertexShader: `varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }`,
    fragmentShader: `${AIR} uniform float o,s,k; varying vec2 u; varying vec3 w; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 q = u*vec2(4.,2.)+s; float t=uT*.06; float a = n(q+t)*.5+n(q*2.2-vec2(t*1.6,t))*.3+n(q*4.6+t*2.)*.2; vec2 e = smoothstep(0.,.35,u)*smoothstep(1.,.65,u); gl_FragColor = vec4(mist(normalize(w-cameraPosition))*1.35, smoothstep(.28,.8,a)*e.x*e.y*o*k); }` }));
  m.position.set(x, y, z); m.userData.y = y; m.renderOrder = 2; scene.add(m); return m; });

const DUST = phone ? 360 : 1100, dg = new THREE.BufferGeometry(), dp = new Float32Array(DUST * 3), ds = new Float32Array(DUST * 2);
for (let i = 0; i < DUST; i++) { dp[i * 3] = (rnd() - .5) * 13; dp[i * 3 + 1] = (rnd() - .5) * 8; dp[i * 3 + 2] = 7.8 - 15 * Math.pow(rnd(), .8); ds[i * 2] = .35 + rnd() * rnd() * 1.5; ds[i * 2 + 1] = rnd() * 100; }
dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('s', new THREE.BufferAttribute(ds, 2));
const dustU = { ...U, px: { value: 1 }, k: { value: 1 } };
const dust = new THREE.Points(dg, new THREE.ShaderMaterial({ ...GLOW, uniforms: dustU,
  vertexShader: `attribute vec2 s; uniform float uT, px, uFade; varying float a, b, hs; void main(){ hs = s.y; vec3 p = position; float t = uT*.12+s.y; p += vec3(sin(t*1.1)*.35, sin(t*.7+1.)*.3 + mod(uT*.05*s.x+s.y,8.)-4., cos(t*.9)*.35); p.y = mod(p.y+4.,8.)-4.; p.y += uFade*(s.x*4.); vec4 m = modelViewMatrix*vec4(p,1.); float d = -m.z; float r = .011*s.x; float coc = abs(d-7.6)/d*.018; b = r/(r+coc); gl_PointSize = min((r+coc)*px/d, 60.); a = (.5+.5*sin(uT*.9+s.y*9.))*smoothstep(.2,1.2,d)*smoothstep(4.2,2.8,abs(p.y)); gl_Position = projectionMatrix*m; }`,
  fragmentShader: `${HUE} uniform float uGlow, k, uDay; uniform vec3 uTint; varying float a, b, hs; void main(){ float r = length(gl_PointCoord-.5)*2.; float c = smoothstep(1., mix(.75,.0,b), r); gl_FragColor = vec4(mix(mix(vec3(.62,.66,.76), hue(hs*.37 + uHue)*1.9, .75*uHueK*uDay), uTint*2.2, uGlow*.8)*c*a*b*b*.75*k, 1.); }` }));
dust.frustumCulled = false; dust.renderOrder = 3; scene.add(dust);

const SH = phone ? 30 : 54, shardG = new THREE.IcosahedronGeometry(1, 3); { const p = shardG.attributes.position, v = new THREE.Vector3(), pl = Array.from({ length: 13 }, () => [new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize(), .55 + rnd() * .35]); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of pl) { const k = v.dot(n); if (k > d) v.addScaledVector(n, d - k); } p.setXYZ(i, v.x, v.y * .72, v.z * .85); } shardG.computeVertexNormals(); }
const shards = new THREE.InstancedMesh(shardG, weather(new THREE.MeshStandardMaterial({ color: '#6d6c72', roughness: .8 }), { rock: 1.6, scale: 2.4 }), SH); shards.castShadow = true; shards.frustumCulled = false; scene.add(shards);
const SD = Array.from({ length: SH }, (_, i) => { let a = rnd() * 6.283; const r = 2.3 + rnd() * 4; if (Math.sin(a) > 0 && Math.abs(Math.cos(a)) < .55) a = -a; const up = rnd() > .45 ? 1 : -1; return { x: Math.cos(a) * r, y: up * (.7 + rnd() * 1.6), z: Math.sin(a) * r * .8 - .8, s: .018 + Math.pow(rnd(), 3.2) * .17, ph: rnd() * 6.3, sp: .15 + rnd() * .3, up, ax: new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize() }; });

/* ---------------------------------------------------------- light streaks */
const N = phone ? 120 : LOOK.streaks, streaks = [];
const first = [[-.62, -2.6, .030], [1.35, -4.2, .020], [.32, -3.3, .012], [-2.1, -5.5, .034], [2.7, -7, .026], [-1.25, -4, .010], [.85, -6, .040]];
for (let i = 0; i < N; i++) {
  const f = first[i], k = i / N, z = f ? f[1] : -4 - 72 * Math.pow(rnd(), .85), a = rnd() < .5 ? -1 : 1;
  const x = f ? f[0] : a * (.35 + Math.pow(rnd(), 1.15) * (2.6 + Math.abs(z) * .34));
  streaks.push({ x, z, w: f ? f[2] : .008 + Math.pow(rnd(), 3.4) * .2, on: .035 + .56 * Math.pow(k, .62), c: rnd() < .1 ? new THREE.Color('#f3efff') : HUES[f ? [0, 4, 6, 5, 2, 1, 3][i] : Math.floor(rnd() * 7)].clone(), s: rnd() * 50 });
}
const sg = new THREE.InstancedBufferGeometry(); sg.index = new THREE.PlaneGeometry(1, 1, 1, 24).index; sg.attributes = { ...new THREE.PlaneGeometry(1, 1, 1, 24).attributes }; sg.instanceCount = N;
const ia = (n, f) => sg.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(streaks.flatMap(f)), n === 'iA' ? 4 : n === 'iC' ? 3 : 1));
ia('iA', s => [s.x, s.z, s.w, s.on]); ia('iC', s => s.c.toArray()); ia('iS', s => [s.s]);
const stripeU = { uT: U.uT, p: { value: 0 }, wide: { value: 1 }, pwr: { value: 1 }, cz: { value: 8 }, px: { value: .001 } };
// alpha is written as 0, which marks the streaks (like the sky) as something that casts rays
const stripes = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor, uniforms: stripeU, side: THREE.DoubleSide,
  vertexShader: /* glsl */`attribute vec4 iA; attribute vec3 iC; attribute float iS; uniform float uT, p, wide, cz, px; varying vec3 c; varying vec2 u; varying float g, sd, e;
    void main(){ g = clamp((p-iA.w)/.05, 0., 1.); float o = 1.-pow(1.-g, 3.); float d = max(cz-iA.y, .01);
      float w = iA.z*(.25+.75*o)*wide; float mn = px*d*1.6; e = min(1., w/mn); w = max(w, mn);
      vec3 q = vec3(iA.x + position.x*w*3.2, position.y*46.*o + sin(iS)*2.*(1.-o), iA.y);
      c = iC; u = vec2(position.x*2., position.y); sd = iS; e *= exp(-d*.034)*smoothstep(.2, 3.2, d);
      gl_Position = projectionMatrix*viewMatrix*vec4(q, 1.); }`,
  fragmentShader: /* glsl */`uniform float uT, pwr; varying vec3 c; varying vec2 u; varying float g, sd, e;
    float h(float n){ return fract(sin(n)*43758.5453); } float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h(i),h(i+1.),f); }
    void main(){ float x = abs(u.x); float core = smoothstep(.36, .24, x), halo = exp(-x*x*7.)*(1.-x);
      float run = n1(u.y*26. + sd - uT*2.6)*.6 + n1(u.y*90. + sd*3. + uT*5.)*.4; float flash = 1. + 5.*exp(-g*7.)*step(.001, g);
      float t = .5 + 1.1*run*run; vec3 sat = max(mix(vec3(dot(c, vec3(.3333))), c, 1.35), 0.); vec3 col = mix(sat, vec3(1.), core*.35*run)*(core*2.6 + halo*.4)*t;
      gl_FragColor = vec4(col*flash*pwr*e*step(.001, g), 1.); }` }));
stripes.frustumCulled = false; stripes.renderOrder = 1; scene.add(stripes);

/* ------------------------------------------------------------------ passes */
const quadV = `varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
// Two kinds of light in the air, both at reduced resolution.
// shafts: the opening. Beams arrive from a source outside the frame, behind the rock, and split into the hues.
//         They only show where there is air for them to cross, and the astronaut throws a shadow through them.
// smear:  the streaks. Bright pixels dragged away from the vanishing point.
class Rays extends Pass {
  constructor() { super(); this.a = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); this.b = this.a.clone(); this.c = new THREE.Vector2(.5, .5); this.u = { day: { value: 0 }, smear: { value: 0 }, src: { value: new THREE.Vector2(.1, 1.4) }, man: { value: new THREE.Vector2(.5, .5) }, asp: { value: 1.7 }, reach: { value: 1 }, nf: { value: new THREE.Vector2(.05, 140) }, eye: { value: new THREE.Vector3() }, tanV: { value: .3 } };
    this.m1 = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, c: { value: this.c } }, vertexShader: quadV, depthTest: false,
      fragmentShader: `uniform sampler2D t; uniform vec2 c; varying vec2 v;
        void main(){ vec3 s = vec3(0.); vec2 dir = (v-c)*.55/20.; float w = 1., W = 0.;
          for(int i=0;i<20;i++){ vec4 q = texture2D(t, v-dir*float(i)); float l = max(q.r,max(q.g,q.b)); s += min(q.rgb*clamp(1.-q.a, 0., 1.)*smoothstep(1.9,3.6,l), vec3(7.))*w; W += w; w *= .955; }
          gl_FragColor = vec4(s/W, 1.); }` });
    this.m2 = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, dep: { value: null }, c: { value: this.c }, ...this.u, uT: U.uT, uHue: U.uHue, uHueK: U.uHueK, uHues: U.uHues }, vertexShader: quadV, depthTest: false,
      fragmentShader: `${HUE} uniform float uT; ${BEAM} uniform sampler2D t; uniform highp sampler2D dep; uniform vec2 c, man, nf; uniform vec3 eye; uniform float day, smear, tanV; varying vec2 v;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        float smoke(vec2 q){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*n2(q); q = mat2(1.6,1.2,-1.2,1.6)*q + uT*.02*float(i+1); a *= .5; } return s; }
        void main(){ vec3 o = vec3(0.);
          if(smear > .001){ vec3 s = vec3(0.); vec2 dir = (v-c)*.06/8.; for(int i=0;i<8;i++) s += texture2D(t, v-dir*float(i)).rgb; o += s*.125*smear; }
          if(day > .001){
            float z = texture2D(dep, v).r*2.-1., dist = 2.*nf.x*nf.y/(nf.y+nf.x - z*(nf.y-nf.x)), high = eye.y + (v.y*2.-1.)*tanV*dist;
            // how much lit air lies in front of this pixel; the ceiling stands in front of the light, so it hides it
            float air = mix(smoothstep(5.5, 16., dist), smoothstep(17., 34., dist), smoothstep(.6, 1.6, high));
            vec2 e = (v-src)*vec2(asp, 1.); float r = length(e), a = atan(e.y, e.x);
            vec2 me = (man-src)*vec2(asp, 1.), dn = normalize(me); float along = dot(e, dn), off = abs(e.x*dn.y - e.y*dn.x), R = length(me);
            float shade = 1. - .66*exp(-pow(off/.05, 2.))*smoothstep(R, R+.10, along)*smoothstep(R+1.2, R+.2, along);
            // three sheets of beams at different depths, sliding past each other, lit through drifting smoke
            vec2 q = vec2(a*7., r*2.6); float s1 = smoke(q*1.3 + vec2(0., -uT*.045)), s2 = smoke(q*2.9 + vec2(uT*.03, -uT*.07) + 7.);
            float b = beam(a, r, 0.)*(.40 + 1.15*s1) + .55*beam(a*1.04 + .02*eye.x, r, 11.)*(.30 + 1.3*s2)*smoothstep(8., 20., dist);
            float dust = .72 + .56*s2; float fall = smoothstep(2.1*reach, .5, r);
            vec3 col = mix(vec3(.86,.89,1.), hue(a*.80 + uHue)*2.35, uHueK*.92);
            float hot = pow(b, 3.); o += (col*b + vec3(.9,.92,1.)*hot*.10)*dust*shade*air*fall*day; }
          o += (h2(gl_FragCoord.xy + fract(uT)*37.) - .5)/255.*2.;
          gl_FragColor = vec4(max(o, 0.), 1.); }` });
    this.m3 = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, r: { value: this.b.texture } }, vertexShader: quadV, depthTest: false, fragmentShader: `uniform sampler2D t, r; varying vec2 v; void main(){ gl_FragColor = texture2D(t,v) + vec4(texture2D(r,v).rgb, 0.); }` });
    this.q = new FullScreenQuad(this.m1); }
  setSize(w, h) { this.a.setSize(w >> 2, h >> 2); { const d = phone ? 2 : 1; this.b.setSize(Math.ceil(w / d), Math.ceil(h / d)); } this.u.asp.value = w / h; }
  pass(r, m, to) { this.q.material = m; r.setRenderTarget(to); this.q.render(r); }
  render(r, w, rd) {
    if (this.u.smear.value > .001) { this.m1.uniforms.t.value = rd.texture; this.pass(r, this.m1, this.a); }
    this.m2.uniforms.t.value = this.a.texture; this.m2.uniforms.dep.value = rd.depthTexture; this.pass(r, this.m2, this.b);
    this.m3.uniforms.t.value = rd.texture; this.pass(r, this.m3, this.renderToScreen ? null : w); } }
// lens: speed blur, colour fringing, filmic curve, grain, and the dissolve to pure white
class Lens extends Pass {
  constructor() { super(); this.u = { t: { value: null }, uT: U.uT, blur: { value: 0 }, ca: { value: .0012 }, white: { value: 0 }, expo: { value: 1.12 }, asp: { value: 1 } };
    this.q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: quadV, depthTest: false, fragmentShader: /* glsl */`uniform sampler2D t; uniform float uT, blur, ca, white, expo, asp; varying vec2 v;
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec3 aces(vec3 x){ x = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x, 0., 1.); }
      void main(){ vec2 d = v-.5; float r2 = dot(d*vec2(asp,1.), d*vec2(asp,1.)); vec3 c = vec3(0.); float j = h(gl_FragCoord.xy+fract(uT)*61.);
        if(blur > .002){ for(int i=0;i<10;i++){ float k = (float(i)+j)/10.*blur; vec2 o = d*k; c += vec3(texture2D(t, v-o*1.06).r, texture2D(t, v-o).g, texture2D(t, v-o*.94).b); } c /= 10.; }
        else { vec2 o = d*r2*ca*12.; o *= .14; c = vec3(texture2D(t, v-o).r, texture2D(t, v).g, texture2D(t, v+o).b); }
        c *= expo*mix(1., .42, smoothstep(.12, .95, r2)*(1.-white)); c = aces(c); c = mix(1.055*pow(max(c,0.), vec3(1./2.4))-.055, c*12.92, step(c, vec3(.0031308)));
        c = mix(c, c*c*(3.-2.*c), .42); c += (h(gl_FragCoord.xy+fract(uT*1.7)*97.)-.5)*.014*(1.-white); float w = clamp(white*(1.9+r2*1.4) - r2*1.4 - .02, 0., 1.); c = mix(c, vec3(1.), w*w*(3.-2.*w)); if(white > .999) c = vec3(1.); gl_FragColor = vec4(c, 1.); }` })); }
  setSize(w, h) { this.u.asp.value = w / h; }
  render(r, w, rd) { this.u.t.value = rd.texture; r.setRenderTarget(this.renderToScreen ? null : w); this.q.render(r); } }

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: phone ? 2 : 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .4, .75, .95), rays = new Rays(), lens = new Lens();
if (phone) { const size = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => size(w >> 1, h >> 1); }
composer.addPass(new RenderPass(scene, camera)); composer.addPass(rays); composer.addPass(bloom); composer.addPass(lens); const smaa = new SMAAPass(); if (!phone) composer.addPass(smaa);

let ratio = Math.min(devicePixelRatio, phone ? 1.75 : LOOK.maxPixelRatio), W = 0, H = 0, fit = 1;
function resize() {
  W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight; camera.aspect = W / H;
  camera.fov = W < H ? 44 : 34; U.uSun.value.set(W < H ? -.34 : -.52, W < H ? .62 : .56, -1).normalize(); fit = W < H ? 8.6 / 7.3 : 1; camera.updateProjectionMatrix();
  renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); composer.setPixelRatio(ratio); composer.setSize(W, H); rocks.shared.res.value.set(Math.floor(W * ratio), Math.floor(H * ratio)); turn();
  dustU.px.value = H * ratio / (2 * Math.tan(camera.fov * Math.PI / 360)) * 2; stripeU.px.value = 1 / (H * ratio / (2 * Math.tan(camera.fov * Math.PI / 360)));
}

/* ----------------------------------------------------------------- loading */
const got = {}; let total = 1;
function progress() { const k = clamp(Object.values(got).reduce((a, b) => a + b, 0) / total); $('#load i').style.transform = `scaleX(${k})`; $('#load span').textContent = `Loading ${Math.round(k * 100)}%`; }
async function bytes(url, size) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  if (!r.body) { const b = await r.arrayBuffer(); got[url] = size; progress(); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; got[url] = Math.min(size, n); progress(); }
  got[url] = size; progress(); return new Blob(parts).arrayBuffer();
}
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// decode embedded textures through <img>, which also works under strict content security policies
gltf.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'img_textures' }; });
const parse = b => gltf.parseAsync(b, '');
const bitmap = async b => { const t = new THREE.Texture(await createImageBitmap(new Blob([b], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })); t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };

const world = { floor: new THREE.Group(), ceiling: new THREE.Group(), man: new THREE.Group() };
scene.add(world.floor, world.ceiling, world.man);
const rocks = new Rocks({ floor: world.floor, ceil: world.ceiling, air: AIR, U, rays: rays.u, gap: LOOK.gap, renderer, phone });
let mixer, idle, fall, body;
// photograph the real cave once from where he floats, and use it as the reflection on visor, helmet and suit
function reflections() {
  const rt = new THREE.WebGLCubeRenderTarget(phone ? 256 : 512, { type: THREE.HalfFloatType }), cam = new THREE.CubeCamera(.1, 90, rt), soft = new THREE.Group(), pm = new THREE.PMREMGenerator(renderer);
  const card = (c, k, p, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); soft.add(m); };
  card('#e6ecff', 5.5, [-5, 2.4, 4.4], 1.1, 5); card('#ffffff', 3.2, [1.2, 5.5, 3], 4.5, .7); card('#aeb9dd', 1.7, [5.6, .6, 3], .35, 6); card('#5a5f74', .5, [0, -4, 4], 9, 3);
  const hide = [world.man, dust, shards, stripes, beam, ...fogs], was = hide.map(o => o.visible); hide.forEach(o => o.visible = false); scene.add(soft); cam.update(renderer, scene); scene.remove(soft); hide.forEach((o, i) => o.visible = was[i]);
  const env = pm.fromCubemap(rt.texture).texture; world.man.traverse(o => { if (o.isMesh) { o.material.envMap = env; o.material.envMapIntensity = { Visor: 1.25, Helmet: 1.4, Suit: 1.45, Boots: 1.4, Metal: 1.4 }[o.material.name] ?? .8; } });
}
async function load() {
  await rocks.manifest(); const first = view(); total = rocks.files(first).reduce((a, b) => a + b[1], FIGURE[phone ? 'port' : 'desk'][1] + GRAIN[1]);
  const [m, d] = await Promise.all([bytes(...FIGURE[phone ? 'port' : 'desk']).then(parse), bytes(...GRAIN).then(bitmap), rocks.load(first, bytes, parse)]);
  d.wrapS = d.wrapT = THREE.RepeatWrapping; U.uDetail.value = d;
  m.scene.traverse(o => { if (!o.isMesh) return; const n = o.material.name; o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
    weather(o.material, { rim: { Visor: .12, Helmet: .3, Suit: .34, Boots: .3 }[n] ?? .22, glint: { Visor: 26, Helmet: 9, Suit: 4.5, Boots: 5, Metal: 9 }[n] ?? 0 });
    for (const k of ['normalMap', 'roughnessMap']) if (o.material[k]) o.material[k].anisotropy = 8; if (n === 'Suit') o.material.normalScale.multiplyScalar(.62); });
  world.man.add(m.scene); mixer = new THREE.AnimationMixer(m.scene);
  idle = mixer.clipAction(m.animations.find(a => a.name === 'Idle')); fall = mixer.clipAction(m.animations.find(a => a.name === 'Fall'));
  body = new Body(world.man, m.scene); idle.play(); fall.play(); fall.paused = true; fall.setEffectiveWeight(0);
}
// once the page is live, bring in the full 4K layers
const sharpen = () => phone || navigator.connection?.saveData ? null : rocks.sharpen(rocks.view, bytes).catch(() => { /* the first set stays */ });
// landscape and portrait have their own renders: turning a phone fetches the other one the first time
const view = () => innerWidth < innerHeight ? 'port' : 'desk';
async function turn() { const v = view(); if (rocks.view === v || !rocks.info) return; if (!rocks.show(v)) { try { await rocks.load(v, bytes, parse); } catch (e) { return; } rocks.show(view()) || 0; } if (live) sharpen(); }

/* ------------------------------------------------------------ choreography */
const TMP = new THREE.Color(), ptr = { x: 0, y: 0, sx: 0, sy: 0 }, look = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
function pose(p, t, dt) {
  U.uT.value = t; stripeU.p.value = calm ? 0 : p;
  const open = step(.03, .50, p), go = clamp((p - .30) / .60), rush = Math.pow(go, 2.3), glow = step(.03, .34, p);
  camera.updateMatrixWorld(); U.uGlow.value = glow; U.uRush.value = step(.34, .60, p); U.uFade.value = step(.12, .5, p);
  // the two masses part
  const away = Math.pow(open, 1.55);
  world.floor.position.set(0, -LOOK.gap[1] - 10 * away, 1.5 * away); world.floor.rotation.x = .10 * away;
  world.ceiling.position.set(0, LOOK.gap[0] + 10 * away, 1.5 * away); world.ceiling.rotation.x = -.10 * away;
  world.floor.visible = world.ceiling.visible = p < .6;
  // he hangs, tips, then drops past the lens
  const f = clamp((p - .10) / .36), drop = Math.pow(f, 2.5), tip = step(0, 1, f), hang = 1 - tip;
  world.man.position.set(lerp(0, .1, drop), -.02 + Math.sin(t * .62) * .055 * hang + .10 * Math.sin(f * Math.PI) - 2.55 * drop, 6.9 * drop);
  world.man.rotation.set(-.10 + ptr.sy * .10 * hang + Math.sin(t * .47) * .045 * hang - .95 * drop - .14 * tip, .40 + Math.sin(t * .31) * .12 * hang + .35 * drop + ptr.sx * .20 * hang, .07 + Math.sin(t * .39 + 1) * .04 * hang + .40 * drop);
  world.man.visible = p < .52;
  if (mixer) { idle.setEffectiveWeight(1 - tip * .85); fall.setEffectiveWeight(tip); fall.time = clamp(f * 1.15) * 2.98; mixer.update(dt); body.step(dt); }
  // camera: breathing drift + pointer parallax, then the rush
  const k = 1 - step(.42, .7, p), zoom = step(0, .32, p);
  const cz = (7.3 - .7 * zoom) * fit - 78 * rush;
  camera.position.set((ptr.sx * LOOK.parallax[0] + Math.sin(t * .23) * .14) * k, (.05 - ptr.sy * LOOK.parallax[1] + Math.sin(t * .31) * .06) * k, cz);
  camera.up.set(Math.sin(t * .17) * .006 * k + Math.sin(go * 3.1) * .10 * go, 1, 0);
  look.set(ptr.sx * .06 * k, .06 * k, cz - 8); camera.lookAt(look.x, look.y, look.z); camera.updateMatrixWorld();
  stripeU.cz.value = cz;
  // streaks swell from hairlines into walls of light
  stripeU.wide.value = 1 + .2 * step(.34, .62, p) + 12 * Math.pow(step(.76, .96, p), 2.4); stripeU.pwr.value = 1.2 - .4 * step(.2, .42, p) + .12 * step(.46, .64, p) + 1.7 * step(.76, .95, p);
  panels.forEach((a, i) => a.intensity = 34 * step(.035 + i * .035, .16 + i * .05, p) * (1 - step(.5, .6, p)));
  bounce.intensity = 26 * glow * (1 - step(.5, .6, p));
  U.uDay.value = 1 - step(.03, .2, p); key.intensity = 5.4 * (1 - .8 * glow); back.intensity = 2.4 * (1 - .5 * glow); under.intensity = .42 * (1 - .5 * glow); shaft.intensity = 62 * (1 - .8 * glow); sky2.intensity = .26 * (1 - .4 * glow); beam.material.uniforms.k.value = 1 - glow;
  const day = U.uDay.value * LOOK.hueStrength, w = U.uHue.value = t * LOOK.hueDrift + ptr.sx * LOOK.huePointer;
  key.color.set('#eef1fb').lerp(hueAt(w + .52, TMP).multiplyScalar(2.1), .60 * day); back.color.set('#cfd8f2').lerp(hueAt(w + .98, TMP).multiplyScalar(2.3), .85 * day);
  under.color.set('#9aa3ba').lerp(hueAt(w + .30, TMP).multiplyScalar(2.6), .85 * day); shaft.color.set('#f4f1ff').lerp(hueAt(w + .62, TMP).multiplyScalar(1.6), .35 * day);
  fogs.forEach((m, i) => { m.material.uniforms.k.value = 1 - step(.18, .48, p); m.position.y = m.userData.y - 3 * away * Math.sign(-m.userData.y + .01); m.position.x += 0; m.visible = p < .5; });
  dustU.k.value = 1 - step(.45, .62, p); sky.position.copy(camera.position);
  for (let i = 0; i < SH; i++) { const s = SD[i], e = away * 7; P3.set(s.x * (1 + away * .5) + Math.sin(t * s.sp + s.ph) * .10, s.y + Math.sin(t * s.sp * 1.3 + s.ph * 2) * .11 + s.up * e, s.z + e * .3); Q.setFromAxisAngle(s.ax, s.ph + t * s.sp * .5 + away * 3); shards.setMatrixAt(i, M.compose(P3, Q, S3.setScalar(s.s))); }
  shards.instanceMatrix.needsUpdate = true; shards.visible = p < .6;
  bloom.strength = .30 + .18 * glow + .5 * step(.66, .92, p);
  // opening: beams from a source above and outside the frame. Streaks: rays from the vanishing point
  const drift = camera.position.x * .05; rays.u.day.value = (W < H ? .38 : .44) * LOOK.rays * U.uDay.value; rays.u.src.value.set((W < H ? -.05 : .10) - drift, (W < H ? 1.22 : 1.38) - camera.position.y * .06); rays.u.reach.value = W < H ? .95 : 1;
  P3.copy(world.man.position).project(camera); rays.u.man.value.set(P3.x * .5 + .5, P3.y * .5 + .5); rays.u.eye.value.copy(camera.position); rays.u.tanV.value = Math.tan(camera.fov * Math.PI / 360); rays.u.smear.value = .5 * glow * (1 - .6 * step(.18, .40, p));
  lens.u.blur.value = calm ? 0 : .34 * step(.40, .74, p) * (1 - step(.9, 1, p)) + .05 * step(.2, .4, p); lens.u.ca.value = .0016 + .006 * step(.3, .7, p);
  lens.u.white.value = calm ? step(.2, .9, p) : Math.pow(step(.66, .975, p), 1.7); lens.u.expo.value = 1.15 - .2 * step(.2, .4, p) + 1.2 * step(.76, .96, p);
}

/* -------------------------------------------------------------------- loop */
const score = new Score(); let p = 0, target = 0, last = 0, clock = 0, slow = 0, count = 0, live = false;
const read = () => { target = clamp(scrollY / Math.max(1, $('#runway').offsetHeight - innerHeight * .1)); };
function frame(now) {
  if (!live) return; requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, .05); clock += dt;
  const want = (target - p) * (1 - Math.exp(-dt * 6)), cap = LOOK.maxScrollSpeed * dt; p += clamp(want, -cap * 1.8, cap); if (Math.abs(target - p) < .0002) p = target;
  ptr.sx += (ptr.x - ptr.sx) * (1 - Math.exp(-dt * 2.6)); ptr.sy += (ptr.y - ptr.sy) * (1 - Math.exp(-dt * 2.6));
  root.classList.toggle('moving', p > .012); const done = p > .985; root.classList.toggle('white', done); root.classList.toggle('bright', p > .85);
  score.update(p, dt, streaks);
  if (done || document.hidden) return;
  renderer.shadowMap.autoUpdate = !phone; if (phone && count % 3 === 0) renderer.shadowMap.needsUpdate = true;
  pose(p, calm ? 0 : clock, calm ? 0 : dt); composer.render(dt);
  // step the resolution down if this machine cannot keep up
  slow += raw > .026 ? 1 : 0; if (++count === 60) {
    const floorR = Math.min(LOOK.minPixelRatio, devicePixelRatio);
    if (slow > 34) { if (ratio > floorR + .02) { ratio = Math.max(floorR, ratio * .85); resize(); } else if (smaa.enabled && !phone) smaa.enabled = false; else bloom.enabled = false; }
    slow = count = 0; }
}
addEventListener('scroll', read, { passive: true }); addEventListener('resize', () => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize(); read(); });
addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && !calm) { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = e.clientY / innerHeight * 2 - 1; } }, { passive: true });
if (!calm) {
  addEventListener('touchmove', e => { const f = e.touches[0]; ptr.x = f.clientX / innerWidth * 2 - 1; ptr.y = (f.clientY / innerHeight * 2 - 1) * .5; }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) addEventListener(n, () => { ptr.x = ptr.y = 0; }, { passive: true });
}
// phones drop the graphics context when memory runs short: say so instead of showing a frozen page
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); live = false; root.classList.remove('ready'); $('#load span').textContent = 'The scene was paused by your device. Reload to continue.'; });

// sound is off by default and only this button turns it on
const btn = $('#sound');
const sound = async want => { try { await score.toggle(want); } catch (e) { score.on = false; } btn.setAttribute('aria-pressed', score.on); btn.lastElementChild.textContent = score.on ? 'Sound on' : 'Sound off'; };
btn.addEventListener('click', () => sound());
document.addEventListener('visibilitychange', () => { if (score.ctx) document.hidden ? score.ctx.suspend() : score.on && score.ctx.resume(); });

const still = new URLSearchParams(location.search).has('still');   // ?still: no loop, frames on request
load().then(async () => {
  rocks.show(view()); resize(); read(); p = target; pose(0, 0, 0); reflections(); pose(p, 0, 0);
  if (still) { window.shot = (q, t = 3) => { ptr.sx = ptr.sy = 0; pose(q, t, 0); mixer.setTime(t); pose(q, t, 0); composer.render(.016); }; window.dbg = { scene, camera, world, U, renderer, pose, body: () => body, rays, rocks, sharpen, composer }; root.classList.add('ready'); return; }
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* compiles on first draw instead */ }
  root.classList.add('ready'); live = true; last = performance.now(); requestAnimationFrame(frame); setTimeout(sharpen, 900);
}).catch(e => { console.error(e); $('#load span').textContent = 'The scene could not load. Reload to try again.'; });
