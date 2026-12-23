import * as THREE from 'three';

/* Body physics.
   The animation clips give the posture; this adds what mass does to it. Each limb is a damped pendulum driven by
   the acceleration and spin of the torso, so arms and legs lag, swing through and settle.
   ball  = shoulder, hip, neck, wrist, ankle: free inside a cone (limit, in radians)
   hinge = elbow, knee: one axis only, and never straighter than 10 degrees or tighter than 135 */
const JOINTS = [ // bone, next joint, type, stiffness, damping, response, cone limit
  ['spine02', 'neck01', 'ball', 70, 9, .55, .16], ['head', null, 'ball', 46, 7, .5, .24],
  ['upperarm01_L', 'lowerarm01_L', 'ball', 17, 4.2, .62, .60], ['lowerarm01_L', 'wrist_L', 'hinge', 15, 3.6, .8], ['wrist_L', 'finger3-1_L', 'ball', 38, 5, .7, .45],
  ['upperarm01_R', 'lowerarm01_R', 'ball', 17, 4.2, .62, .60], ['lowerarm01_R', 'wrist_R', 'hinge', 15, 3.6, .8], ['wrist_R', 'finger3-1_R', 'ball', 38, 5, .7, .45],
  ['upperleg01_L', 'lowerleg01_L', 'ball', 22, 5.2, .55, .42], ['lowerleg01_L', 'foot_L', 'hinge', 17, 4.2, .75], ['foot_L', null, 'ball', 44, 6, .4, .30],
  ['upperleg01_R', 'lowerleg01_R', 'ball', 22, 5.2, .55, .42], ['lowerleg01_R', 'foot_R', 'hinge', 17, 4.2, .75], ['foot_R', null, 'ball', 44, 6, .4, .30],
];
const STRAIGHTEST = .17, TIGHTEST = 2.35;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();

export class Body {
  constructor(group, model) {
    this.g = group; const bone = n => n && model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
    this.joints = JOINTS.map(([b, n, type, k, c, gain, limit]) => ({ bone: bone(b), next: bone(n), type, k, c, gain, limit, th: V(), w: V(), a: 0, av: 0, flex: 0 }));
    this.pos = V(); this.vel = V(); this.acc = V(); this.rot = Q(); this.spin = V(); this.twist = V(); this.live = false;
  }

  // torso motion since the last frame, smoothed so a jumpy scroll wheel cannot kick the limbs
  sense(dt) {
    const g = this.g, e = 1 - Math.exp(-dt * 14), v = V(), t = V(), d = Q();
    if (!this.live) { this.pos.copy(g.position); this.rot.copy(g.quaternion); this.live = true; }
    v.subVectors(g.position, this.pos).divideScalar(dt); t.subVectors(v, this.vel).divideScalar(dt).clampLength(0, 45);
    this.acc.lerp(t, e); this.vel.copy(v); this.pos.copy(g.position);
    d.copy(g.quaternion).multiply(this.rot.clone().invert()); const s = (d.w < 0 ? -2 : 2) / dt;
    v.set(d.x * s, d.y * s, d.z * s); t.subVectors(v, this.spin).divideScalar(dt).clampLength(0, 30);
    this.twist.lerp(t, e); this.spin.copy(v); this.rot.copy(g.quaternion);
  }

  step(dt) {
    if (dt <= 0) return;
    this.sense(dt); this.g.updateWorldMatrix(true, true);
    const inv = this.g.quaternion.clone().invert(), F = this.acc.clone().applyQuaternion(inv).negate(), T = this.twist.clone().applyQuaternion(inv).negate();
    const n = Math.ceil(dt / .009), h = dt / n, at = V(), seg = V(), up = V(), axis = V(), torque = V(), turn = Q(), world = Q();
    for (const j of this.joints) {
      j.bone.getWorldPosition(at);
      if (j.next) j.next.getWorldPosition(seg).sub(at).normalize().applyQuaternion(inv); else seg.set(0, j.bone.name.startsWith('foot') ? -1 : 1, 0);
      torque.crossVectors(seg, F).addScaledVector(T, .35).multiplyScalar(j.gain);
      let angle;
      if (j.type === 'hinge') {
        j.bone.parent.getWorldPosition(up); up.subVectors(at, up).normalize().applyQuaternion(inv);
        const flex = Math.acos(THREE.MathUtils.clamp(up.dot(seg), -1, 1)), lo = STRAIGHTEST - flex, hi = TIGHTEST - flex, push = torque.dot(axis.crossVectors(up, seg).normalize());
        for (let i = 0; i < n; i++) {
          j.av = (j.av + (push - j.k * j.a) * h) * Math.exp(-j.c * h); j.a += j.av * h;
          if (j.a < lo) { j.a = lo; j.av = Math.max(0, j.av); } else if (j.a > hi) { j.a = hi; j.av = Math.min(0, j.av); }
        }
        angle = j.a; j.flex = flex + j.a;
      } else {
        for (let i = 0; i < n; i++) {
          j.w.addScaledVector(torque, h).addScaledVector(j.th, -j.k * h).multiplyScalar(Math.exp(-j.c * h)); j.th.addScaledVector(j.w, h);
          const l = j.th.length(); if (l > j.limit) { j.th.multiplyScalar(j.limit / l); j.w.multiplyScalar(.6); }
        }
        angle = j.th.length(); if (angle > 1e-5) axis.copy(j.th).divideScalar(angle);
      }
      if (Math.abs(angle) < 1e-5) continue;
      // turn the bone about an axis given in body space
      j.bone.getWorldQuaternion(world).premultiply(inv); turn.setFromAxisAngle(axis, angle);
      j.bone.quaternion.multiply(world.clone().invert().multiply(turn).multiply(world));
    }
  }
}
