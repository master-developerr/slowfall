import * as THREE from 'three';

/* The two things made purely of hue.
   WORLD   what lies behind the visor: a tunnel of liquid silk. The visor and the full screen draw the same function in
           the same place, so flying through the glass has no seam.
   Stream  seven ribbons of light, one per brand hue, that circle the astronaut without end and pour into his visor. */
export const WORLD = /* glsl */`uniform vec4 uPort; uniform float uFlow, uMerge;
vec3 hueWorld(vec2 s, float t){                    // s: from the centre, one unit = the height of the screen
  float r = length(s) + 1e-4, a = atan(s.y, s.x), z = -log(r + .018)*1.15 + uFlow + t*.22;      // the same detail at every depth
  float tw = a + .50*sin(z*.7) + t*.045; vec3 p = vec3(cos(tw)*1.75, sin(tw)*1.75, z*1.5);
  for(int i=0;i<6;i++){ float k = float(i); p += .74/(1. + .30*k)*sin(p.yzx*(1.05 + .33*k) + vec3(t*.19, -t*.15, t*.12) + k*1.9); }
  // folded silk: broad swells carrying fine pleats
  float swell = sin(p.x*1.15 + 1.3*sin(p.y*.9 + p.z*.4)) + .75*cos(p.y*1.35 - p.z*.8), pleat = sin(p.x*3.4 + p.z*2.1 + 1.6*sin(p.y*2.2))*.26 + sin(p.y*7.1 - p.x*4.3 + p.z*3.)*.070;
  float h = swell + pleat; vec2 g = vec2(dFdx(h), dFdy(h))*uPort.w*.105*(.35 + 1.3*min(r, .6)); vec3 n = normalize(vec3(-g, 1.));
  float d = max(dot(n, normalize(vec3(-.55,.62,.56))), 0.), sp = pow(max(dot(n, normalize(vec3(-.32,.38,.86))), 0.), 38.), rim = pow(1. - n.z, 1.6);
  float tone = swell*.105 + z*.075 + uHue; vec3 c = hue(tone), c2 = hue(tone + .20), c3 = hue(tone - .16);
  c = c*(.09 + 1.75*d*d) + c2*rim*.75*d + c3*.16*(1. - d); c += (vec3(1.,.97,.94)*.55 + c2)*sp*.62; c *= .22 + .78*smoothstep(-2.1, .9, h);
  float core = exp(-r*r*mix(260., 1.0, uMerge)); c += vec3(1.,.98,.96)*core*mix(.9, 9., uMerge) + hue(uHue + .5)*exp(-r*16.)*.35;   // every hue together is white
  return c; }`;

export class Stream {
  constructor({ U, HUE, count }) {
    const g = new THREE.BufferGeometry(), a = new Float32Array(count * 3), b = new Float32Array(count * 3), n = () => { let u = 0; for (let i = 0; i < 6; i++) u += Math.random(); return (u - 3) / 1.2; };
    for (let i = 0; i < count; i++) { a.set([Math.random(), i % 7, Math.pow(Math.random(), 3)], i * 3); b.set([n(), n(), n()], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(b, 3)); g.setAttribute('s', new THREE.BufferAttribute(a, 3));
    this.u = { ...U, px: { value: 1 }, pour: { value: 0 }, push: { value: 0 }, span: { value: 1 }, k: { value: 1 }, man: { value: new THREE.Vector3() }, vis: { value: new THREE.Vector3() }, nor: { value: new THREE.Vector3(0, 0, 1) } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, uniforms: this.u,
      vertexShader: /* glsl */`${HUE} attribute vec3 s; uniform float uT, px, pour, push, span; uniform vec3 man, vis, nor; varying vec3 c; varying float a;
        void main(){
          float k = s.y/7., u = fract(s.x + uT*(.026 + .004*position.x*.3) + push), w = 1. - u;
          // two and a bit turns around him, wide and slow at first, closer and quicker as it goes
          float ang = -u*6.2831853*2.15 + k*6.2831853*.62 + .45*sin(uT*.19 + k*6.), near = smoothstep(0., .8, u);
          float R = (mix(4.4, 1.05, near) + .30*sin(u*17. + k*5. + uT*.55))*span, y = mix(2.0, -1.45, u) + .42*sin(ang + uT*.27 + k*4.)*(1. - .5*near);
          vec3 P = man + vec3(cos(ang)*R, y, sin(ang)*R*.82);
          // the pour: every ribbon winds down a funnel onto the glass
          vec3 sx = normalize(cross(vec3(0.,1.,0.), nor)), sy = cross(nor, sx); float fa = ang*1.35 + k*6.2831853, fr = .035 + (.10 + 1.55*w*w)*span*w;
          vec3 F = vis + nor*(2.7*w*w - .02) + (sx*cos(fa) + sy*sin(fa))*fr;
          float m = smoothstep(0., 1., clamp(pour*1.8 - .8*w, 0., 1.)); P = mix(P, F, m);
          float thick = mix(.050 + .045*sin(u*23. + k*9. - uT*.8), .012 + .05*w, m)*(.6 + .4*span); P += position*thick;
          vec4 v = viewMatrix*vec4(P, 1.); float d = -v.z, size = (.0046 + .0145*s.z*s.z)*px/max(d, .05);
          gl_PointSize = clamp(size, 1.5, 15.); a = min(1., size/1.5)*smoothstep(0., .07, u)*smoothstep(1., mix(.90, .985, m), u)*smoothstep(.10, .9, d);
          a *= mix(1., smoothstep(.17, .40, length(P - vis - nor*dot(P - vis, nor))), m); a *= (.62 + .38*sin(uT*1.7 + s.x*400.))*(.55 + .45*sin(u*29. - uT*1.1 + k*8.))*mix(1., .95*smoothstep(.02, .60, w) + .08, m); { vec4 h = viewMatrix*vec4(vis, 1.); vec2 q = v.xy/d*-h.z - h.xy; a *= 1. - mix(.6, .93, m)*smoothstep(.46, .24, abs(q.x))*smoothstep(.02, -.14, q.y)*step(h.z - .25, v.z); }   /* never dust over the suit itself */
          c = mix(hue(k + uHue)*1.5, vec3(1.), .05 + .28*s.z*s.z); gl_Position = projectionMatrix*v; }`,
      fragmentShader: `uniform float k; varying vec3 c; varying float a; void main(){ float r = length(gl_PointCoord - .5)*2., g = exp(-r*r*5.) - .007; vec3 o = c*max(g, 0.)*a*1.75*k; gl_FragColor = vec4(o, dot(o, vec3(2.)));   /* alpha marks what has to stay in focus */ }` }));
    this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
}
