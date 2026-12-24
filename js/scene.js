import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Score } from './sound.js';
import { Body } from './body.js';
import { Rocks, BEAM } from './rock.js';
import { Steps } from './steps.js';
import { WORLD, Stream } from './hues.js';

/* ------------------------------------------------------------------ tuning */
const LOOK = {
  maxPixelRatio: 2,             // sharpness ceiling on high-density screens
  minPixelRatio: 1,             // on a slow machine the page gives up effects first, and never goes below this
  turn: .36,                    // which way he faces: 0 is straight at the visitor
  parallax: [.55, .28],         // how far the camera drifts with the pointer, in metres
  seconds: 5.6,                 // one scroll plays the whole take, from the opening to the white page, in this long
  ribbons: 42000,               // particles in the seven ribbons of light
  gap: [5, 0],                  // resting height of the rock ceiling and floor: raise the first to open the gap
  rays: 1,                      // strength of the light rays in the opening
  // the brand hues, in order round the wheel (exactly 7). The opening light is made from these
  hues: ['#ff2f55', '#ff7a1f', '#ffc930', '#1fd99a', '#1fa8ff', '#6242ff', '#e03cff'],
  hueStrength: 1,               // 0 = the neutral grey opening, 1 = full colour
  hueDrift: .022,               // how fast the colours travel round the wheel (turns per second)
  huePointer: .16,              // how far the pointer turns the wheel
};
/* The mountains are ray-traced offline in 4K, one image per light, and laid over matching 3D geometry (see rock.js).
   desk = landscape, port = portrait phones. Sizes in bytes drive the progress bar. */
const phone = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const FIGURE = { desk: ['assets/astronaut.glb', 1580744], port: ['assets/mobile/astronaut.glb', 913732] }, GRAIN = ['assets/mobile/detail.webp', 498370];
// the suit: one unique map for the whole garment. normal = folds, seams and stitching; surface = shadow in the folds, roughness, tone
const SUIT = { normal: ['assets/suit/normal-2k.jpg', 1055616], surface: phone ? ['assets/suit/surface-1k.jpg', 273150] : ['assets/suit/surface-2k.jpg', 739149], weave: ['assets/suit/weave.jpg', 290972] }, SUIT4K = { normal: ['assets/suit/normal-4k.jpg', 3198188], surface: ['assets/suit/surface-4k.jpg', 1728812] };

/* ----------------------------------------------------------------- helpers */
const $ = s => document.querySelector(s), root = document.documentElement;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
root.classList.toggle('phone', phone);

/* ---------------------------------------------------------------- renderer */
const canvas = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;           // done in the final pass
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, .05, 140);

// the wheel, evened out so yellow does not shout over blue
const HUES = LOOK.hues.map(h => { const c = new THREE.Color(h), l = c.r * .2126 + c.g * .7152 + c.b * .0722; return c.multiplyScalar(Math.pow(.26 / l, .45)); });
const hueAt = (t, out) => { t = (t - Math.floor(t)) * 7; const i = Math.floor(t) % 7, f = t - Math.floor(t); return out.copy(HUES[i]).lerp(HUES[(i + 1) % 7], f * f * (3 - 2 * f)); };
const HUE = /* glsl */`uniform vec3 uHues[7]; uniform float uHue, uHueK;
vec3 hue(float t){ t = fract(t)*7.; int i = int(t); float f = fract(t); return mix(uHues[i], uHues[(i+1)%7], f*f*(3.-2.*f)); }`;
/* Shared uniforms: one air for the whole world, so every edge melts into the same mist. */
const U = { uT: { value: 0 }, uGlow: { value: 0 }, uFade: { value: 0 }, uSun: { value: new THREE.Vector3(-.3, .2, -1).normalize() }, uDay: { value: 1 }, uHue: { value: 0 }, uHueK: { value: LOOK.hueStrength }, uHues: { value: HUES }, uPort: { value: new THREE.Vector4(0, 0, 1, 900) }, uFlow: { value: 0 }, uMerge: { value: 0 }, uEnter: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDetail: { value: null }, uTint: { value: new THREE.Color('#eef0ff') } };
const AIR = /* glsl */`
uniform float uT, uGlow, uFade, uDay; uniform vec3 uTint, uSun;
${HUE}
vec3 mist(vec3 d){
  float l = smoothstep(.34, -.5, d.x + d.y*.12);
  float band = exp(-pow((d.y - .03)*3.1, 2.));
  vec3 c = mix(vec3(.010,.010,.015), vec3(.175,.187,.215), l*l*(.22 + .78*band));
  c += vec3(.026,.027,.035)*band*(1.-l);
  float sd = max(dot(d, uSun), 0.); vec2 fan = d.xy - uSun.xy; float around = atan(fan.y, fan.x)/6.2831853; vec3 hu = hue(around*2. + uHue);
  c *= mix(vec3(.72), hu*1.7 + .10, .46*uHueK*uDay);
  c += mix(vec3(.86,.89,1.), hu*1.9, .85*uHueK)*uDay*(.030*pow(sd, 5.) + .035*pow(sd, 14.));
  float g = exp(-length(d.xy*vec2(.62,1.) - vec2(0., .02))*5.);          // the white that is waiting at the end
  return c + uTint*uGlow*(.02*band + .26*g + 3.2*g*g*g);
}`;

/* ------------------------------------------------- material: mist + detail */
const suit = { uSurface: { value: null }, uWeave: { value: null } };
function weather(mat, { rock = 0, rim = 0, glint = 0, port = false, cloth = 0, scale = 1, unit = 1, air = [6.5, 17] } = {}) {
  mat.fog = false;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, cloth ? suit : {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vO; varying vec3 vON;`)
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        vec4 wp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp = instanceMatrix*wp;
        #endif
        vW = (modelMatrix*wp).xyz; vO = wp.xyz*${unit.toFixed(5)}; vON = objectNormal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${AIR}\n${port ? WORLD + 'uniform float uEnter; uniform vec2 uRes;' : ''}\nvarying vec3 vW; varying vec3 vO; varying vec3 vON; uniform sampler2D uDetail; ${rock ? 'uniform mat3 normalMatrix;' : ''} float dCav = .5;`)
      .replace('#include <opaque_fragment>', /* glsl */`
        vec3 vd = normalize(vW - cameraPosition);
        float ndv = saturate(abs(dot(normal, normalize(vViewPosition))));
        ${rim ? `float fr = pow(1.-ndv, 2.6); outgoingLight += fr*${rim.toFixed(2)}*(uTint*uGlow*1.5 + mix(vec3(.20,.22,.26), hue(dot(reflect(vd, inverseTransformDirection(normal, viewMatrix)), vec3(.42,.30,.12)) + uHue + .1)*.95, uHueK*uDay)*(1.-.6*uGlow));` : ''}
        ${glint ? `{ // the hues slide across metal as he turns
          vec3 rv = reflect(vd, inverseTransformDirection(normal, viewMatrix)); float az = atan(rv.x, -rv.z);
          float w0 = max(dot(rv, normalize(vec3(-.75,.25,.6))), 0.), w1 = max(dot(rv, normalize(vec3(.85,-.1,.5))), 0.), w2 = max(dot(rv, normalize(vec3(.1,.95,.3))), 0.);
          outgoingLight += (hue(uHue + az*.10)*pow(w0, 5.) + hue(uHue + .36 + az*.10)*pow(w1, 6.) + hue(uHue + .68)*pow(w2, 8.))*mix(vec3(.04), diffuseColor.rgb, metalnessFactor)*1.7*uDay*uHueK; }` : ''}
        ${port ? `{ vec2 sc = (gl_FragCoord.xy/uRes - .5)*vec2(uRes.x/uRes.y, 1.) - uPort.xy; float edge = smoothstep(.10, .75, ndv);
          outgoingLight = mix(outgoingLight, hueWorld(sc*uPort.z, uT)*1.25 + outgoingLight*.05, uEnter*mix(edge, 1., uEnter)); }` : ''}
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', /* glsl */`
        float dist = length(vW - cameraPosition);
        float f = 1. - exp(-max(0., dist - 5.5)*.052*(1. + .7*smoothstep(1., -3.5, vW.y)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mist(vd), clamp(f, 0., 1.));
        gl_FragColor.a = 1.;`);
    if (cloth) {     // tailored fabric: baked folds and seams, a fine ripstop weave up close, and no sparkle at any distance
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uSurface, uWeave; vec3 sf = vec3(1., .5, 1.);')
        .replace('#include <map_fragment>', `#include <map_fragment>\n${cloth > 1 ? 'sf = texture2D(uSurface, vNormalMapUv).xyz; diffuseColor.rgb *= sf.z*mix(.42, 1., sf.x);' : ''}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor += (sf.y - .5)*.9;`)
        .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
          ${cloth > 1 ? 'vec2 wv = texture2D(uWeave, vNormalMapUv*40.).xy*2. - 1.; normal = normalize(normal + (tbn[0]*wv.x + tbn[1]*wv.y)*.30);' : ''}
          vec3 nx = dFdx(normal), ny = dFdy(normal); roughnessFactor = min(1., sqrt(roughnessFactor*roughnessFactor + min(.22, .55*(dot(nx, nx) + dot(ny, ny)))));`)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= sf.x; reflectedLight.indirectSpecular *= mix(.35, 1., sf.x*sf.x);');
    }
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
  mat.customProgramCacheKey = () => [rock, rim, glint, port, cloth, scale, unit, air].join();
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

const stream = new Stream({ U, HUE, count: phone ? Math.round(LOOK.ribbons * .55) : LOOK.ribbons }); scene.add(stream.points);

/* ------------------------------------------------------------------ passes */
const quadV = `varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
// Beams from a source outside the frame, behind the rock, split into the hues. They only show where there is air for
// them to cross, and the astronaut throws a shadow through them.
class Rays extends Pass {
  constructor() { super(); this.b = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); this.u = { day: { value: 0 }, src: { value: new THREE.Vector2(.1, 1.4) }, man: { value: new THREE.Vector2(.5, .5) }, asp: { value: 1.7 }, reach: { value: 1 }, nf: { value: new THREE.Vector2(.05, 140) }, eye: { value: new THREE.Vector3() }, tanV: { value: .3 } };
    this.m2 = new THREE.ShaderMaterial({ uniforms: { dep: { value: null }, ...this.u, uT: U.uT, uFade: U.uFade, uHue: U.uHue, uHueK: U.uHueK, uHues: U.uHues }, vertexShader: quadV, depthTest: false,
      fragmentShader: `${HUE} uniform float uT; ${BEAM} uniform highp sampler2D dep; uniform vec2 man, nf; uniform vec3 eye; uniform float day, tanV, uFade; varying vec2 v;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        float smoke(vec2 q){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*n2(q); q = mat2(1.6,1.2,-1.2,1.6)*q + uT*.02*float(i+1); a *= .5; } return s; }
        void main(){ vec3 o = vec3(0.);
          if(day > .001){
            float z = texture2D(dep, v).r*2.-1., dist = 2.*nf.x*nf.y/(nf.y+nf.x - z*(nf.y-nf.x)), high = eye.y + (v.y*2.-1.)*tanV*dist;
            // how much lit air lies in front of this pixel; the ceiling stands in front of the light, so it hides it
            float air = mix(smoothstep(5.5, 16., dist), smoothstep(17., 34., dist), smoothstep(.6, 1.6, high)); air = max(air, smoothstep(.45, .95, uFade)*smoothstep(.4, 1.2, high));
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
    this.m3 = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, r: { value: this.b.texture }, dep: this.m2.uniforms.dep, nf: this.u.nf, asp: this.u.asp, dof: { value: new THREE.Vector2(0, 2) } }, vertexShader: quadV, depthTest: false,
      // depth of field: he stays sharp, the mountains behind him fall softly out of focus as the camera comes close
      fragmentShader: `uniform sampler2D t, r; uniform highp sampler2D dep; uniform vec2 nf, dof; uniform float asp; varying vec2 v;
        float coc(vec2 p){ float z = texture2D(dep, p).r*2.-1., d = 2.*nf.x*nf.y/(nf.y+nf.x - z*(nf.y-nf.x)); return dof.x*smoothstep(dof.y + .5, dof.y + 4.5, d)*(1. - clamp(texture2D(t, p).a - 1., 0., 1.)); }
        void main(){ vec3 c = texture2D(t, v).rgb;
          if(dof.x > .0004){ float R = coc(v); if(R > .0004){ float w = 1., g = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))*6.2831853;
            for(int i=1;i<=${phone ? 14 : 26};i++){ float f = float(i), k = sqrt(f/${phone ? '14.' : '26.'})*R; vec2 p = v + vec2(cos(f*2.399963 + g)/asp, sin(f*2.399963 + g))*k; float m = smoothstep(k*.5, k, coc(p) + .0001); c += min(texture2D(t, p).rgb, vec3(6.))*m; w += m; } c /= w; } }
          gl_FragColor = vec4(c + texture2D(r, v).rgb, 1.); }` });
    this.q = new FullScreenQuad(this.m2); }
  setSize(w, h) { { const d = phone ? 2 : 1; this.b.setSize(Math.ceil(w / d), Math.ceil(h / d)); } this.u.asp.value = w / h; }
  pass(r, m, to) { this.q.material = m; r.setRenderTarget(to); this.q.render(r); }
  render(r, w, rd) {
    this.m2.uniforms.dep.value = rd.depthTexture; this.pass(r, this.m2, this.b);
    this.m3.uniforms.t.value = rd.texture; this.pass(r, this.m3, this.renderToScreen ? null : w); } }
// lens: speed blur, colour fringing, filmic curve, grain, and the dissolve to pure white
class Lens extends Pass {
  constructor() { super(); this.u = { t: { value: null }, uT: U.uT, blur: { value: 0 }, ca: { value: .0012 }, white: { value: 0 }, expo: { value: 1.12 }, asp: { value: 1 }, inside: { value: 0 }, uHue: U.uHue, uHueK: U.uHueK, uHues: U.uHues, uPort: U.uPort, uFlow: U.uFlow, uMerge: U.uMerge };
    this.q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: quadV, depthTest: false, fragmentShader: /* glsl */`${HUE} ${WORLD} uniform sampler2D t; uniform float uT, blur, ca, white, expo, asp, inside; varying vec2 v;
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec3 aces(vec3 x){ x = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x, 0., 1.); }
      void main(){ vec2 d = v-.5; float r2 = dot(d*vec2(asp,1.), d*vec2(asp,1.)); vec3 c = vec3(0.); float j = h(gl_FragCoord.xy+fract(uT)*61.);
        if(blur > .002){ for(int i=0;i<10;i++){ float k = (float(i)+j)/10.*blur; vec2 o = d*k; c += vec3(texture2D(t, v-o*1.06).r, texture2D(t, v-o).g, texture2D(t, v-o*.94).b); } c /= 10.; }
        else { vec2 o = d*r2*ca*12.; o *= .14; c = vec3(texture2D(t, v-o).r, texture2D(t, v).g, texture2D(t, v+o).b); }
        if(inside > .001) c = mix(c, hueWorld(d*vec2(asp, 1.) - uPort.xy, uT), inside);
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
  renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); composer.setPixelRatio(ratio); composer.setSize(W, H); U.uRes.value.set(Math.floor(W * ratio), Math.floor(H * ratio)); U.uPort.value.w = H * ratio; rocks.shared.res.value.set(Math.floor(W * ratio), Math.floor(H * ratio)); turn();
  stream.u.px.value = dustU.px.value = H * ratio / (2 * Math.tan(camera.fov * Math.PI / 360)) * 2;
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
let mixer, body, fabric, visor, helmet, glass;
// photograph the real cave once from where he floats, and use it as the reflection on visor, helmet and suit
function reflections() {
  const rt = new THREE.WebGLCubeRenderTarget(phone ? 256 : 512, { type: THREE.HalfFloatType }), cam = new THREE.CubeCamera(.1, 90, rt), soft = new THREE.Group(), pm = new THREE.PMREMGenerator(renderer);
  const card = (c, k, p, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); soft.add(m); };
  card('#e6ecff', 5.5, [-5, 2.4, 4.4], 1.1, 5); card('#ffffff', 3.2, [1.2, 5.5, 3], 4.5, .7); card('#aeb9dd', 1.7, [5.6, .6, 3], .35, 6); card('#5a5f74', .5, [0, -4, 4], 9, 3);
  const hide = [world.man, dust, shards, stream.points, beam, ...fogs], was = hide.map(o => o.visible); hide.forEach(o => o.visible = false); scene.add(soft); cam.update(renderer, scene); scene.remove(soft); hide.forEach((o, i) => o.visible = was[i]);
  const env = pm.fromCubemap(rt.texture).texture; world.man.traverse(o => { if (o.isMesh) { o.material.envMap = env; o.material.envMapIntensity = { Visor: 1.25, Helmet: 1.4, Suit: 1.15, Boots: 1.1, Metal: 1.4 }[o.material.name] ?? .8; } });
}
async function load() {
  await rocks.manifest(); const first = view(); total = rocks.files(first).reduce((a, b) => a + b[1], FIGURE[phone ? 'port' : 'desk'][1] + GRAIN[1] + SUIT.normal[1] + SUIT.surface[1] + SUIT.weave[1]);
  const jpg = async f => { const t = await rocks.image(await bytes(...f), 'image/jpeg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(phone ? 4 : 12, renderer.capabilities.getMaxAnisotropy()); return t; };
  const [m, d, cut, surface, weave] = await Promise.all([bytes(...FIGURE[phone ? 'port' : 'desk']).then(parse), bytes(...GRAIN).then(bitmap), jpg(SUIT.normal), jpg(SUIT.surface), jpg(SUIT.weave), rocks.load(first, bytes, parse)]);
  d.wrapS = d.wrapT = THREE.RepeatWrapping; U.uDetail.value = d; suit.uSurface.value = surface; suit.uWeave.value = weave;
  m.scene.traverse(o => { if (!o.isMesh) return; const n = o.material.name; o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
    weather(o.material, { rim: { Visor: .12, Helmet: .3, Suit: .22, Boots: .25 }[n] ?? .22, glint: { Visor: 26, Helmet: 9, Suit: 3, Boots: 3, Metal: 9 }[n] ?? 0, port: n === 'Visor', cloth: { Suit: 2, Boots: 1, Gloves: 1 }[n] ?? 0 }); if (n === 'Visor') visor = o; if (n === 'Helmet') helmet = o;
    if (n === 'Suit') { o.material.normalMap = cut; o.material.normalScale.set(1, 1); fabric = o.material; }
    if (n === 'Boots' || n === 'Gloves') { const w = weave.clone(); w.repeat.setScalar(n === 'Boots' ? 9 : 34); o.material.normalMap = w; o.material.normalScale.setScalar(.35); } });
  world.man.add(m.scene); mixer = new THREE.AnimationMixer(m.scene);
  mixer.clipAction(m.animations.find(a => a.name === 'Idle')).play(); body = new Body(world.man, m.scene);
  mixer.update(0); m.scene.updateMatrixWorld(true); const mid = o => { const v = new THREE.Vector3(), c = new THREE.Vector3(), n = o.geometry.attributes.position.count, st = Math.ceil(n / 400); let k = 0; for (let i = 0; i < n; i += st, k++) c.add(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld)); return c.divideScalar(k); };
  { const head = m.scene.getObjectByName('head'), g = mid(visor), n = g.clone().sub(mid(helmet)).normalize(); g.addScaledVector(n, .035); glass = { head, at: head.worldToLocal(g.clone()), to: head.worldToLocal(g.clone().add(n)), p: new THREE.Vector3(), n: new THREE.Vector3() }; }
}
// once the page is live, bring in the full 4K layers
const sharpen = () => phone || navigator.connection?.saveData ? null : finer().then(() => rocks.sharpen(rocks.view, bytes)).catch(() => { /* the first set stays */ });
async function finer() {
  if (!SUIT4K.normal || renderer.capabilities.maxTextureSize < 4096) return; const want = { ...SUIT4K }; SUIT4K.normal = null;
  for (const k of ['normal', 'surface']) { const t = await rocks.image(await bytes(...want[k]), 'image/jpeg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy()); renderer.initTexture(t); const old = k === 'normal' ? fabric.normalMap : suit.uSurface.value; if (k === 'normal') fabric.normalMap = t; else suit.uSurface.value = t; old.dispose(); await new Promise(r => setTimeout(r, 120)); }
}
// landscape and portrait have their own renders: turning a phone fetches the other one the first time
const view = () => innerWidth < innerHeight ? 'port' : 'desk';
async function turn() { const v = view(); if (rocks.view === v || !rocks.info) return; if (!rocks.show(v)) { try { await rocks.load(v, bytes, parse); } catch (e) { return; } rocks.show(view()) || 0; } if (live) sharpen(); }

/* ------------------------------------------------------------ choreography */
const TMP = new THREE.Color(), ptr = { x: 0, y: 0, sx: 0, sy: 0 }, look = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
// One continuous take. p: 0 the opening, .36 beside the visor, .8 inside it, 1 white. Nothing here ever holds still.
const eye = new THREE.Vector3(), see = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), SOURCE = new THREE.Vector3(), E0 = new THREE.Vector3(), E1 = new THREE.Vector3();
function pose(p, t, dt) {
  const a = clamp(p / .36), b = clamp((p - .36) / .44), c = clamp((p - .8) / .2), tall = W < H, sa = a * a * (3 - 2 * a), rest = 1 - sa;
  U.uT.value = t; U.uDay.value = 1; U.uFade.value = 0; U.uGlow.value = 0;
  world.floor.position.set(0, -LOOK.gap[1], 0); world.ceiling.position.set(0, LOOK.gap[0], 0);
  // he turns in the current of light, never quite the same way twice
  world.man.position.set((tall ? 0 : .02) + Math.sin(t * .23) * .10 * rest, .02 + Math.sin(t * .62) * .055, Math.sin(t * .17 + 1) * .10 * rest);
  world.man.rotation.set(-.10 * rest + Math.sin(t * .47) * .05 + ptr.sy * .10 * rest, LOOK.turn + (Math.sin(t * .21) * .34 + Math.sin(t * .13 + 2) * .16) * rest + ptr.sx * .20 * rest - .30 * sa, .07 + Math.sin(t * .29 + 1) * .11 * rest);
  if (mixer) { mixer.update(dt); body.step(dt); world.man.updateMatrixWorld(true); glass.p.copy(glass.at); glass.head.localToWorld(glass.p); glass.n.copy(glass.to); glass.head.localToWorld(glass.n).sub(glass.p); glass.n.y *= .22; glass.n.normalize(); }
  // camera: from the wide shot it swings round in an arc, lines up with the glass and goes through
  const G = glass?.p ?? look.set(0, .8, 0), N = glass?.n ?? fwd.set(0, 0, 1), sb = b * b * (3 - 2 * b), dive = clamp(b / .62), sd = dive * dive * (3 - 2 * dive), swing = Math.sin(sa * Math.PI);
  side.set(0, 1, 0).cross(N).normalize(); E0.set(ptr.sx * LOOK.parallax[0] + Math.sin(t * .23) * .14, .05 - ptr.sy * LOOK.parallax[1] + Math.sin(t * .31) * .06, 7.3 * fit);
  E1.copy(G).addScaledVector(N, lerp(tall ? 2.0 : 1.75, .012, sd)).addScaledVector(side, (tall ? .22 : .58) * (1 - sd)); E1.y += (-.16 + Math.sin(t * .4) * .03) * (1 - sd);
  eye.lerpVectors(E0, E1, sa); eye.x -= (tall ? .5 : 1.15) * swing; eye.y -= .30 * swing; camera.position.copy(eye);
  see.set(ptr.sx * .06, .06, eye.z - 8).lerp(fwd.copy(G).addScaledVector(side, (tall ? .02 : .20) * (1 - sd)), sa); if (sd > .5) see.lerp(fwd.copy(eye).addScaledVector(N, -1), (sd - .5) * 2);
  camera.up.set(Math.sin(t * .17) * .006 + .14 * swing + .20 * Math.sin(dive * Math.PI), 1, 0); camera.lookAt(see);
  const fov = (tall ? 44 : 34) + 16 * sd; if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  // the visor opens into the world of hues; both sides of the glass draw the same picture
  const far = eye.distanceTo(G), size = .13 / Math.max(.02, far) / (2 * Math.tan(fov * Math.PI / 360)); P3.copy(G).project(camera); const cen = 1 - step(.5, 1, sd);
  U.uPort.value.set(P3.x * .5 * camera.aspect * cen, P3.y * .5 * cen, lerp(clamp(.62 / size, 1, 3.6), 1, step(.35, .95, sd)), U.uPort.value.w); U.uEnter.value = .86 * step(.45, 1, a) + .14 * step(0, .45, sd); U.uFlow.value = 3.2 * sb + 2.4 * c * c; U.uMerge.value = c;
  lens.u.inside.value = sd < .6 ? 0 : 1 - step(.15, .30, far); const within = lens.u.inside.value > .999; scene.visible = !within;
  // the ribbons run for ever, quicken with the scroll and pour through the glass
  stream.u.man.value.copy(world.man.position); stream.u.vis.value.copy(G); stream.u.nor.value.copy(N); stream.u.span.value = tall ? .60 : 1; stream.u.push.value = .55 * sa + .5 * sb; stream.u.pour.value = step(.12, 1, a); stream.u.k.value = 1 - step(.7, 1, dive);
  const day = LOOK.hueStrength, w = U.uHue.value = t * LOOK.hueDrift + ptr.sx * LOOK.huePointer + .16 * p;
  key.color.set('#eef1fb').lerp(hueAt(w + .52, TMP).multiplyScalar(2.1), .60 * day); back.color.set('#cfd8f2').lerp(hueAt(w + .98, TMP).multiplyScalar(2.3), .85 * day);
  under.color.set('#9aa3ba').lerp(hueAt(w + .30, TMP).multiplyScalar(2.6), .85 * day); shaft.color.set('#f4f1ff').lerp(hueAt(w + .62, TMP).multiplyScalar(1.6), .35 * day);
  dustU.k.value = 1; sky.position.copy(camera.position);
  for (let i = 0; i < SH; i++) { const s = SD[i], o = t * s.sp * .11 + sa * .5, x = s.x * Math.cos(o) - s.z * Math.sin(o), z = s.x * Math.sin(o) + s.z * Math.cos(o); P3.set(x, s.y + Math.sin(t * s.sp * 1.3 + s.ph * 2) * .11, z); Q.setFromAxisAngle(s.ax, s.ph + t * s.sp * .6); shards.setMatrixAt(i, M.compose(P3, Q, S3.setScalar(s.s))); }   // stones ride the same slow orbit
  shards.instanceMatrix.needsUpdate = true; bloom.strength = .34 - .10 * sa - .06 * sb + .4 * c;
  shaft.intensity = 150 * (1 - .74 * sa); key.intensity = 5.4 * (1 - .42 * sa); back.intensity = 2.4 * (1 - .3 * sa); rays.m3.uniforms.dof.value.set(.011 * step(.35, 1, a), far);
  // the beams keep coming from the same hidden place in the world while the camera moves
  SOURCE.set(tall ? -5.6 : -9.27, tall ? 12.2 : 11.4, -14).project(camera); rays.u.src.value.set(SOURCE.x * .5 + .5, SOURCE.y * .5 + .5); rays.u.day.value = (tall ? .38 : .44) * LOOK.rays * (within ? 0 : 1 - .35 * sa); rays.u.reach.value = tall ? .95 : 1;
  P3.copy(world.man.position).project(camera); rays.u.man.value.set(P3.x * .5 + .5, P3.y * .5 + .5); rays.u.eye.value.copy(camera.position); rays.u.tanV.value = Math.tan(camera.fov * Math.PI / 360);
  lens.u.blur.value = calm || within ? 0 : (.05 * swing + .16 * Math.sin(dive * Math.PI)) * clamp((Math.abs(steps.v) - .02) / .16);   // only while it really is moving fast
  lens.u.ca.value = .0016 + .004 * sd * (1 - sb);
  lens.u.white.value = step(.30, 1, c); lens.u.expo.value = 1.15 + .25 * c;
}

/* -------------------------------------------------------------------- loop */
const score = new Score(); let p = 0, last = 0, clock = 0, slow = 0, count = 0, live = false;
const steps = new Steps({ seconds: LOOK.seconds, calm, changed: n => { root.classList.toggle('moving', n > 0); } });
function frame(now) {
  if (!live) return; requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, .05); clock += dt;
  p = steps.update(calm ? raw : dt);
  ptr.sx += (ptr.x - ptr.sx) * (1 - Math.exp(-dt * 2.6)); ptr.sy += (ptr.y - ptr.sy) * (1 - Math.exp(-dt * 2.6));
  const done = p > .999; root.classList.toggle('white', done);
  score.update(p, dt);
  if (done || document.hidden) return;
  renderer.shadowMap.autoUpdate = !phone; if (phone && count % 3 === 0) renderer.shadowMap.needsUpdate = true;
  pose(p, calm ? 0 : clock, calm ? 0 : dt); composer.render(dt);
  // step the resolution down if this machine cannot keep up
  slow += raw > .026 ? 1 : 0; if (++count === 60) {
    const floorR = Math.min(LOOK.minPixelRatio, devicePixelRatio);
    if (slow > 34) { if (ratio > floorR + .02) { ratio = Math.max(floorR, ratio * .85); resize(); } else if (smaa.enabled && !phone) smaa.enabled = false; else bloom.enabled = false; }
    slow = count = 0; }
}
addEventListener('resize', () => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize(); });
$('#cue').addEventListener('click', () => steps.go(1));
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

if (new URLSearchParams(location.search).has('steps')) window.steps = steps;   // ?steps: expose the stepper for tests
const still = new URLSearchParams(location.search).has('still');   // ?still: no loop, frames on request
load().then(async () => {
  rocks.show(view()); resize(); pose(0, 0, 0); reflections(); pose(p, 0, 0);
  if (still) { window.shot = (q, t = 3) => { ptr.sx = ptr.sy = 0; steps.v = q > .34 && q < .42 ? .04 : .3; pose(q, t, 0); mixer.setTime(t); pose(q, t, 0); composer.render(.016); }; window.dbg = { scene, camera, world, U, renderer, pose, body: () => body, rays, rocks, sharpen, composer, steps }; root.classList.add('ready'); return; }
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* compiles on first draw instead */ }
  root.classList.add('ready'); live = true; last = performance.now(); requestAnimationFrame(frame); setTimeout(sharpen, 900);
}).catch(e => { console.error(e); $('#load span').textContent = 'The scene could not load. Reload to try again.'; });
