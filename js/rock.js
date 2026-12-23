import * as THREE from 'three';

/* The mountains.
   They were ray-traced offline at 4K, once per light, and stored as six greyscale layers in two images. Here each
   layer is multiplied by a live colour, so film-quality stone still answers to the hues, the beams and the scroll.
   The images are projected from the point they were rendered from onto a mesh made from the same render's depth,
   which is what gives the parallax. Layers: a = beam light, rim light, ambient / b = fill light, light from the far end (left, right) */

// one beam pattern for everything: the light in the air and the pools it leaves on the stone always line up
export const BEAM = /* glsl */`uniform vec2 src; uniform float asp, reach;
float bh(float n){ return fract(sin(n)*43758.5453); }
float bn(float x){ float i=floor(x), f=fract(x); f=f*f*f*(f*(f*6.-15.)+10.); return mix(bh(i),bh(i+1.),f); }
float beam(float a, float r, float s){
  float soft = smoothstep(.25, 1.7, r);
  float broad = smoothstep(.27, .86, bn(a*7.5 + uT*.030 + 3. + s)), mid = bn(a*24. - uT*.045 + 9. + s);
  float fine = mix(bn(a*88. + uT*.07 + s), .5, soft*.35), hair = mix(bn(a*270. - uT*.05 + s), .5, soft*.8);
  return broad*(.20 + 1.10*mid*mid)*(.48 + .78*fine)*(.80 + .40*hair) + .11*mid*mid; }`;

const VERT = /* glsl */`uniform mat4 uL; uniform vec3 rest; uniform vec4 lens; varying vec3 vH, vW;
void main(){ vec3 p = (uL*vec4(position, 1.)).xyz + rest; vH = vec3(p.x/lens.x, (p.y - lens.z)/lens.y, lens.w - p.z);
  vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;

const frag = (AIR, ceil) => /* glsl */`${AIR} ${BEAM}
uniform sampler2D tA, tB, tM; uniform vec3 kA, kB; uniform vec2 res; uniform float beamK, span; varying vec3 vH, vW;
void main(){
  vec2 q = vH.xy/vH.z, uv = vec2(q.x*.5 + .5, .5 - q.y*.5);
  // where the view has moved far enough to see behind a ridge the image stretches: measure it, and let it fall into shade
  vec2 dx = dFdx(uv), dy = dFdy(uv); float area = abs(dx.x*dy.y - dx.y*dy.x), side = max(dot(dx, dx), dot(dy, dy)); float torn = smoothstep(.55, .16, area/max(side, 1e-12));
  float m = texture2D(tM, uv).${ceil ? 'g' : 'r'}; m = clamp((m - .5)/max(fwidth(m), .02) + .5, 0., 1.); if (m < .02) discard;
  vec3 A = texture2D(tA, uv, -.6).rgb, B = texture2D(tB, uv, -.6).rgb; A *= A*kA; B *= B*kB;
  vec2 e = (gl_FragCoord.xy/res - src)*vec2(asp, 1.); float r = length(e), a = atan(e.y, e.x), b = beam(a, r, 0.);
  vec3 vd = vW - cameraPosition; float dist = length(vd); vd /= dist; 
  vec3 white = vec3(.86,.89,1.), key = mix(white, hue(uHue + ${ceil ? '.62' : '.52'})*1.9, .62*uHueK), pool = mix(white, hue(a*.80 + uHue)*2.3, .94*uHueK);
  vec3 c = A.r*(key*${ceil ? '.50' : '.34'} + pool*b*${ceil ? '.0' : '4.6'}*beamK)*uDay
    + A.g*mix(white, hue(uHue + .98)*2.2, .88*uHueK*uDay)*.80
    + A.b*mix(vec3(.55,.60,.80), hue(uHue + .30)*1.6, .55*uHueK*uDay)*${ceil ? '.27' : '.17'}
    + B.r*mix(white, hue(uHue + .30)*2.2, .85*uHueK*uDay)*.42
    + (B.g + B.b)*vec3(1.,.96,.91)*.85*uGlow;                  // the white growing in the distance reaches the stone too
  c *= 1. - .85*torn;
  float f = 1. - exp(-max(0., dist - 7.)*.040*(1. + .8*smoothstep(1., -4., vW.y)));
  // past the edge of the rendered view there is only mirrored stone: once the camera has moved in, let the mist take it
  vec2 over = max(-uv, uv - 1.); f = max(f, smoothstep(-.10, .05, max(over.x, over.y))*smoothstep(.15, .7, uFade));${ceil ? ' f = max(f, smoothstep(.45, .95, uFade));   /* by the last stop the ceiling has dissolved into light */' : ''}
  gl_FragColor = vec4(mix(c, mist(vd), clamp(f, 0., 1.)), m);
}`;

export class Rocks {
  constructor({ floor, ceil, air, U, rays, gap, renderer, phone }) {
    this.groups = { floor, ceil }; this.renderer = renderer; this.phone = phone; this.U = U; this.sets = {}; this.view = null; this.wait = {};
    this.shared = { ...U, src: rays.src, asp: rays.asp, reach: rays.reach, res: { value: new THREE.Vector2(1, 1) }, beamK: { value: 1 }, span: { value: 1 } }; this.air = air; this.gap = gap;
  }
  async manifest() { this.info = await (await fetch('assets/rock/manifest.json')).json(); }
  files(view, fine) { const v = this.info[view], out = []; for (const k of ['floor', 'ceil']) { if (!fine) out.push(`${view}-${k}.glb`); for (const l of 'ab') out.push(`${view}-${k}-${l}${v.lo && !fine ? '-lo' : ''}.jpg`); } if (!fine) out.push(`${view}-mask.webp`); return out.map(f => [`assets/rock/${f}`, this.info.bytes[f]]); }

  async image(buf, type) {
    const t = new THREE.Texture(await createImageBitmap(new Blob([buf], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    t.flipY = false; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  // get(url, size) -> ArrayBuffer, parse(buffer) -> gltf
  async load(view, get, parse) {
    if (this.sets[view]) return; const v = this.info[view], got = {};
    await Promise.all(this.files(view).map(async ([u, n]) => { const b = await get(u, n); got[u] = u.endsWith('.glb') ? await parse(b) : await this.image(b, u.endsWith('.webp') ? 'image/webp' : 'image/jpeg'); }));
    const set = this.sets[view] = {}, ty = Math.tan(v.fov * Math.PI / 360), P = s => got[`assets/rock/${view}-${s}`], x = v.lo ? '-lo' : '';
    for (const k of ['floor', 'ceil']) {
      const mesh = P(`${k}.glb`).scene.getObjectByProperty('isMesh', true); mesh.updateMatrix();
      mesh.material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag(this.air, k === 'ceil'), side: THREE.DoubleSide, alphaToCoverage: true,
        uniforms: { ...this.shared, uL: { value: mesh.matrix.clone() }, rest: { value: new THREE.Vector3(0, k === 'ceil' ? v.gap : 0, 0) }, lens: { value: new THREE.Vector4(ty * v.aspect, ty, v.y, v.z) },
          tA: { value: P(`${k}-a${x}.jpg`) }, tB: { value: P(`${k}-b${x}.jpg`) }, tM: { value: P('mask.webp') }, kA: { value: new THREE.Vector3(...v[k].a) }, kB: { value: new THREE.Vector3(...v[k].b) } } });
      mesh.frustumCulled = false; mesh.visible = this.view === view; this.groups[k].add(mesh); set[k] = mesh;
    }
  }
  show(view) { if (!this.sets[view]) return false; this.view = view; for (const v in this.sets) for (const k in this.sets[v]) this.sets[v][k].visible = v === view; return true; }
  // the full 4K layers, swapped in one at a time so no frame is held up for long
  async sharpen(view, get) {
    if (!this.info[view].lo || this.renderer.capabilities.maxTextureSize < 3840) return;
    for (const [u, n] of this.files(view, true)) {
      const t = await this.image(await get(u, n), 'image/jpeg'), [, k, l] = u.match(/-(floor|ceil)-([ab])\.jpg$/), un = this.sets[view][k].material.uniforms[l === 'a' ? 'tA' : 'tB'];
      this.renderer.initTexture(t); const old = un.value; un.value = t; old.dispose(); await new Promise(r => setTimeout(r, 120));
    }
  }
}
