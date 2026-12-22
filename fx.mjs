import * as THREE from './vendor/three.module.min.js';

// Pooled visual effects: particles, weapon bolts and ground decals. Nothing here affects the simulation.
const PARTICLES = 2600;
const BOLTS = 160;
const DECALS = 90;
const SCORCH_SECONDS = 75;
const UP = new THREE.Vector3(0, 1, 0);

const particleVertex = `
  attribute vec4 tint;
  attribute vec2 shape; // world-space size, additive amount
  uniform float pixelsPerUnit;
  varying vec4 vTint;
  varying float vGlow;
  void main() {
    vTint = tint;
    vGlow = shape.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = tint.a > 0.0 ? max(1.0, shape.x * pixelsPerUnit) : 0.0;
  }`;
const particleFragment = `
  varying vec4 vTint;
  varying float vGlow;
  void main() {
    float reach = length(gl_PointCoord - 0.5) * 2.0;
    // Smoke is a full, soft-edged puff; fire and sparks fall off sharply around a hot core.
    float soft = mix(1.0 - smoothstep(0.30, 1.0, reach), pow(max(0.0, 1.0 - reach), 1.4), vGlow);
    float alpha = vTint.a * soft;
    if (alpha < 0.004) discard;
    // Premultiplied output lets smoke cover and fire add within a single draw call.
    gl_FragColor = vec4(vTint.rgb * alpha, alpha * (1.0 - vGlow));
  }`;
const premultiplied = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};

const boltVertex = `
  attribute vec2 corner;
  attribute vec4 tint;
  varying vec2 vCorner;
  varying vec4 vTint;
  void main() {
    vCorner = corner;
    vTint = tint;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const boltFragment = `
  varying vec2 vCorner;
  varying vec4 vTint;
  void main() {
    float across = 1.0 - abs(vCorner.y);
    float along = smoothstep(0.0, 0.7, vCorner.x) * (1.0 - smoothstep(0.93, 1.0, vCorner.x));
    vec3 color = mix(vTint.rgb, vec3(1.0), pow(across, 5.0) * 0.8);
    gl_FragColor = vec4(color * across * across * along * vTint.a, 0.0);
  }`;

const decalFragment = `
  varying vec2 vUv;
  varying vec4 vDecal; // age 0-1, kind, seed, strength
  void main() {
    vec2 at = vUv * 2.0 - 1.0;
    float reach = length(at);
    if (vDecal.y > 0.5) {
      float edge = 0.18 + vDecal.x * 0.75;
      float ring = smoothstep(edge - 0.20, edge, reach) * (1.0 - smoothstep(edge, edge + 0.05, reach));
      float glow = ring * (1.0 - vDecal.x) * vDecal.w;
      gl_FragColor = vec4(vec3(1.0, 0.72, 0.40) * glow, glow * 0.15);
      return;
    }
    float angle = atan(at.y, at.x);
    float ragged = 0.70 + 0.12 * sin(angle * 5.0 + vDecal.z * 9.0) + 0.09 * sin(angle * 11.0 - vDecal.z * 21.0);
    float soot = (1.0 - smoothstep(ragged * 0.25, ragged, reach)) * vDecal.w * (1.0 - smoothstep(0.75, 1.0, vDecal.x));
    float ember = (1.0 - smoothstep(0.0, 0.5, reach)) * max(0.0, 1.0 - vDecal.x * 22.0);
    gl_FragColor = vec4(vec3(0.045, 0.036, 0.032) * soot + vec3(1.0, 0.30, 0.06) * ember * 0.7, soot);
  }`;
const decalVertex = `
  attribute vec4 decal;
  varying vec2 vUv;
  varying vec4 vDecal;
  void main() {
    vUv = uv;
    vDecal = decal;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;

const spread = (amount) => (Math.random() - 0.5) * 2 * amount;
const rgb = (hex) => new THREE.Color(hex).toArray();
const SMOKE = [0.20, 0.19, 0.19];
const FIRE = [1.0, 0.50, 0.14];
const SPARK = [1.0, 0.80, 0.42];
const DUST = [0.60, 0.51, 0.39];

export class BattleEffects {
  constructor(scene, surfaceAt) {
    this.surfaceAt = surfaceAt;
    this.next = 0;
    this.live = 0;
    this.particles = Array.from({ length: PARTICLES }, () => ({ life: 0 }));
    this.position = new Float32Array(PARTICLES * 3);
    this.tint = new Float32Array(PARTICLES * 4);
    this.shape = new Float32Array(PARTICLES * 2);
    const cloud = new THREE.BufferGeometry();
    const dynamic = (geometry, name, array, size) => geometry.setAttribute(name,
      new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
    dynamic(cloud, 'position', this.position, 3);
    dynamic(cloud, 'tint', this.tint, 4);
    dynamic(cloud, 'shape', this.shape, 2);
    this.pixelsPerUnit = { value: 20 };
    this.cloud = new THREE.Points(cloud, new THREE.ShaderMaterial({ ...premultiplied,
      uniforms: { pixelsPerUnit: this.pixelsPerUnit }, vertexShader: particleVertex, fragmentShader: particleFragment }));
    this.cloud.renderOrder = 9;

    this.bolts = [];
    this.boltPosition = new Float32Array(BOLTS * 12);
    this.boltTint = new Float32Array(BOLTS * 16);
    const quads = new THREE.BufferGeometry();
    const corners = new Float32Array(BOLTS * 8);
    const indices = [];
    for (let bolt = 0; bolt < BOLTS; bolt++) {
      corners.set([0, -1, 0, 1, 1, -1, 1, 1], bolt * 8);
      const first = bolt * 4;
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
    dynamic(quads, 'position', this.boltPosition, 3);
    dynamic(quads, 'tint', this.boltTint, 4);
    quads.setAttribute('corner', new THREE.BufferAttribute(corners, 2));
    quads.setIndex(indices);
    this.boltMesh = new THREE.Mesh(quads, new THREE.ShaderMaterial({ ...premultiplied, side: THREE.DoubleSide,
      vertexShader: boltVertex, fragmentShader: boltFragment }));
    this.boltMesh.renderOrder = 10;

    this.decals = Array.from({ length: DECALS }, () => ({ life: 0 }));
    this.nextDecal = 0;
    this.decalData = new Float32Array(DECALS * 4);
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    plane.setAttribute('decal', new THREE.InstancedBufferAttribute(this.decalData, 4).setUsage(THREE.DynamicDrawUsage));
    this.decalMesh = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({ ...premultiplied,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      vertexShader: decalVertex, fragmentShader: decalFragment }), DECALS);
    this.decalMesh.renderOrder = 2;
    for (const mesh of [this.cloud, this.boltMesh, this.decalMesh]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    this.hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    this.matrix = new THREE.Matrix4();
    this.view = new THREE.Vector3();
    this.reset();
  }

  reset() {
    for (const particle of this.particles) particle.life = 0;
    for (const [index, decal] of this.decals.entries()) { decal.life = 0; this.decalMesh.setMatrixAt(index, this.hidden); }
    this.decalMesh.instanceMatrix.needsUpdate = true;
    this.bolts.length = 0;
    this.time = null;
    this.shake = 0;
  }

  emit(x, y, z, options) {
    const particle = this.particles[this.next];
    this.next = (this.next + 1) % PARTICLES;
    Object.assign(particle, { x, y, z, vx: 0, vy: 0, vz: 0, size: 0.5, grow: 0, gravity: 0, drag: 0, glow: 0, alpha: 1, fadeIn: 0, color: SMOKE }, options);
    particle.life = particle.span = options.span ?? 1;
  }

  decal(x, z, size, kind, span, strength = 1) {
    const index = this.nextDecal;
    this.nextDecal = (index + 1) % DECALS;
    Object.assign(this.decals[index], { life: span, span, kind, seed: Math.random(), strength });
    this.matrix.makeScale(size, 1, size).setPosition(x, this.surfaceAt({ x, z }) + 0.07, z);
    this.decalMesh.setMatrixAt(index, this.matrix);
    this.decalMesh.instanceMatrix.needsUpdate = true;
  }

  muzzle(x, y, z, heading, scale = 1) {
    const dx = Math.sin(heading);
    const dz = Math.cos(heading);
    this.emit(x, y, z, { span: 0.09, size: 1.25 * scale, glow: 1, color: SPARK, alpha: 0.95 });
    this.emit(x + dx * 0.18 * scale, y, z + dz * 0.18 * scale, { span: 0.07, size: 0.8 * scale, glow: 1, color: FIRE });
    if (scale < 0.8) return;
    for (let puff = 0; puff < 4; puff++) {
      this.emit(x, y, z, { span: 0.5 + Math.random() * 0.4, size: 0.35 * scale, grow: 0.9 * scale, alpha: 0.34, drag: 3,
        color: [0.62, 0.59, 0.55], vx: dx * (1 + puff * 0.6) + spread(0.3), vy: 0.35, vz: dz * (1 + puff * 0.6) + spread(0.3) });
    }
  }

  bolt(from, to, color, width = 0.08, span = 0.11, glow = 1) {
    if (this.bolts.length >= BOLTS) this.bolts.shift();
    this.bolts.push({ from, to, color: Array.isArray(color) ? color : rgb(color), width, span, life: span, glow });
  }

  impact(x, y, z, scale = 1) {
    this.emit(x, y, z, { span: 0.12, size: 0.75 * scale, glow: 1, color: SPARK });
    for (let spark = 0; spark < 4 * scale; spark++) {
      this.emit(x, y, z, { span: 0.22 + Math.random() * 0.2, size: 0.13, glow: 1, color: SPARK, gravity: 9,
        vx: spread(2.4), vy: 1.4 + Math.random() * 2, vz: spread(2.4) });
    }
  }

  explosion(x, y, z, scale = 1, scorch = true) {
    this.emit(x, y + 0.2 * scale, z, { span: 0.16, size: 4.2 * scale, glow: 1, color: [1, 0.86, 0.62] });
    const count = Math.round(9 + scale * 7);
    for (let index = 0; index < count; index++) {
      this.emit(x + spread(0.35 * scale), y + Math.random() * 0.4 * scale, z + spread(0.35 * scale), {
        span: 0.28 + Math.random() * 0.34, size: (0.75 + Math.random() * 0.8) * scale, grow: 1.3 * scale, glow: 0.88, color: FIRE,
        alpha: 0.85, drag: 3.2, vx: spread(2.1 * scale), vy: 0.7 + Math.random() * 1.9 * scale, vz: spread(2.1 * scale) });
      this.emit(x + spread(0.4 * scale), y + 0.2, z + spread(0.4 * scale), {
        span: 0.9 + Math.random() * 1.3, size: (0.7 + Math.random() * 0.6) * scale, grow: 1.1 * scale, color: SMOKE, alpha: 0.52,
        fadeIn: 0.14, drag: 1.7, vx: spread(1.1 * scale), vy: 0.8 + Math.random() * 1.2 * scale, vz: spread(1.1 * scale) });
    }
    for (let index = 0; index < 8 * scale; index++) {
      const hot = index % 2 === 0;
      this.emit(x, y + 0.2, z, { span: 0.5 + Math.random() * 0.55, size: hot ? 0.16 : 0.22 * Math.sqrt(scale), glow: hot ? 1 : 0,
        color: hot ? SPARK : [0.09, 0.08, 0.08], gravity: 10, vx: spread(3.6 * scale), vy: 2.6 + Math.random() * 3.4, vz: spread(3.6 * scale) });
    }
    if (!scorch) return;
    this.decal(x, z, 1.25 * scale, 0, SCORCH_SECONDS, 0.8);
    this.decal(x, z, 3.2 * scale, 1, 0.45, 0.9);
  }

  // A dirt kick for shells that land on open ground, and a dust skirt for finished structures.
  dirt(x, y, z, scale = 1) {
    for (let index = 0; index < 9 * scale; index++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.6 + Math.random() * 1.3) * scale;
      this.emit(x + Math.cos(angle) * 0.6 * scale, y + 0.12, z + Math.sin(angle) * 0.6 * scale, { span: 0.7 + Math.random() * 0.8,
        size: 0.6 * scale, grow: 0.9, color: DUST, alpha: 0.4, drag: 2.2, vx: Math.cos(angle) * speed, vy: 0.4 + Math.random() * 0.6, vz: Math.sin(angle) * speed });
    }
  }

  smoke(x, y, z, scale, burning) {
    this.emit(x, y, z, { span: 1.7 + Math.random() * 1.1, size: 0.5 * scale, grow: 0.8 * scale, color: burning ? [0.085, 0.08, 0.08] : [0.36, 0.35, 0.34],
      alpha: burning ? 0.62 : 0.42, fadeIn: 0.12, vx: 0.38 + spread(0.14), vy: 1.15 + Math.random() * 0.4, vz: -0.2 + spread(0.14) });
    if (!burning) return;
    this.emit(x + spread(0.16), y - 0.08, z + spread(0.16), { span: 0.5 + Math.random() * 0.25, size: 0.95 * scale, grow: -0.7 * scale,
      glow: 0.95, color: [1, 0.42 + Math.random() * 0.2, 0.10], alpha: 0.8, vy: 1.2 });
  }

  steam(x, y, z, scale = 1) {
    this.emit(x, y, z, { span: 2 + Math.random(), size: 0.26 * scale, grow: 0.42 * scale, color: [0.78, 0.82, 0.83], alpha: 0.24, fadeIn: 0.2,
      vx: 0.26 + spread(0.07), vy: 0.62, vz: -0.13 + spread(0.07) });
  }

  sparkle(x, y, z, color) {
    for (let index = 0; index < 14; index++) {
      const angle = index / 14 * Math.PI * 2;
      this.emit(x + Math.cos(angle) * 0.4, y, z + Math.sin(angle) * 0.4, { span: 0.7 + Math.random() * 0.3, size: 0.2, glow: 1, color,
        vx: Math.cos(angle) * 0.6, vy: 1.5, vz: Math.sin(angle) * 0.6, drag: 1 });
    }
  }

  update(time, camera, clientHeight) {
    const dt = this.time === null ? 0 : Math.max(0, Math.min(0.2, time - this.time));
    this.time = time;
    this.pixelsPerUnit.value = clientHeight * camera.zoom / (camera.top - camera.bottom) * (this.pixelRatio ?? 1);
    let last = -1;
    for (let index = 0; index < PARTICLES; index++) {
      const particle = this.particles[index];
      if (particle.life <= 0) { this.tint[index * 4 + 3] = 0; continue; }
      particle.life -= dt;
      const drag = Math.max(0, 1 - particle.drag * dt);
      particle.vx *= drag;
      particle.vz *= drag;
      particle.vy = particle.vy * drag - particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
      particle.size = Math.max(0.02, particle.size + particle.grow * dt);
      const remaining = Math.max(0, particle.life / particle.span);
      const age = 1 - remaining;
      const ease = particle.fadeIn ? Math.min(1, age / particle.fadeIn) : 1;
      const [r, g, b] = particle.color;
      this.position[index * 3] = particle.x;
      this.position[index * 3 + 1] = particle.y;
      this.position[index * 3 + 2] = particle.z;
      this.tint[index * 4] = r;
      this.tint[index * 4 + 1] = g;
      this.tint[index * 4 + 2] = b;
      this.tint[index * 4 + 3] = particle.alpha * Math.min(1, remaining * 1.6) * ease;
      this.shape[index * 2] = particle.size;
      this.shape[index * 2 + 1] = particle.glow;
      last = index;
    }
    this.cloud.visible = last >= 0;
    if (last >= 0) {
      this.cloud.geometry.setDrawRange(0, last + 1);
      for (const name of ['position', 'tint', 'shape']) this.cloud.geometry.getAttribute(name).needsUpdate = true;
    }
    this.updateBolts(dt, camera);
    let decals = false;
    for (const [index, decal] of this.decals.entries()) {
      if (decal.life <= 0) continue;
      decal.life -= dt;
      decals = true;
      this.decalData.set([1 - Math.max(0, decal.life) / decal.span, decal.kind, decal.seed, decal.strength], index * 4);
      if (decal.life <= 0) {
        this.decalMesh.setMatrixAt(index, this.hidden);
        this.decalMesh.instanceMatrix.needsUpdate = true;
      }
    }
    this.decalMesh.visible = decals;
    if (decals) this.decalMesh.geometry.getAttribute('decal').needsUpdate = true;
  }

  updateBolts(dt, camera) {
    camera.getWorldDirection(this.view);
    const along = new THREE.Vector3();
    const side = new THREE.Vector3();
    this.bolts = this.bolts.filter((bolt) => bolt.life > 0);
    for (const [index, bolt] of this.bolts.entries()) {
      const { from, to, color, width, span, glow } = bolt;
      // The streak races from muzzle to target, then its tail catches up.
      const age = 1 - bolt.life / span;
      const head = Math.min(1, 0.45 + age * 1.1);
      const tail = Math.max(0, age * 1.1 - 0.15);
      along.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      side.crossVectors(along, this.view);
      if (side.lengthSq() < 1e-6) side.copy(UP);
      side.normalize().multiplyScalar(width);
      let offset = index * 12;
      for (const [t, sign] of [[tail, -1], [tail, 1], [head, -1], [head, 1]]) {
        this.boltPosition[offset++] = from[0] + along.x * t + side.x * sign;
        this.boltPosition[offset++] = from[1] + along.y * t + side.y * sign;
        this.boltPosition[offset++] = from[2] + along.z * t + side.z * sign;
      }
      for (let corner = 0; corner < 4; corner++) this.boltTint.set([...color, glow], index * 16 + corner * 4);
      bolt.life -= dt;
    }
    this.boltMesh.visible = this.bolts.length > 0;
    this.boltMesh.geometry.setDrawRange(0, this.bolts.length * 6);
    if (!this.bolts.length) return;
    this.boltMesh.geometry.getAttribute('position').needsUpdate = true;
    this.boltMesh.geometry.getAttribute('tint').needsUpdate = true;
  }
}
