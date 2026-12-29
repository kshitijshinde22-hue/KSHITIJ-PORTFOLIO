import * as THREE from 'three';

/* ═══════════════════════════════════════════════════════════════════
   GLSL — HYBRID PHOTOGRAPHIC + ULTRA-FINE MICRO-HALFTONE PORTRAIT
   (Unified rig movement only — ZERO per-pixel warping of the face!)
   ═══════════════════════════════════════════════════════════════════ */

const PORTRAIT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PORTRAIT_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform float uProgress;
  uniform float uMode;     // 0 = MORPH dissolve, 1 = AUTO scanline, 2 = SCROLL wave
  uniform float uTime;
  uniform float uDotFreq;  // Fine micro-dot density (160–190)

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  float sampleLum(sampler2D tex, vec2 uv) {
    vec3 c = texture2D(tex, clamp(uv, 0.0, 1.0)).rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    // Gentle editorial contrast curve — safe against pow(0, y) NaN on HLSL/ANGLE
    l = clamp((l - 0.025) / 0.975, 0.0, 1.0);
    return l > 0.0001 ? pow(l, 0.86) : 0.0;
  }

  void main() {
    vec2 uv = vUv;
    float p = clamp(uProgress, 0.0, 1.0);

    // Subtle organic transition mask (never distorts face geometry!)
    float n = fbm(uv * 5.2 + vec2(0.0, uTime * 0.08));
    float mixFactor = 0.0;
    float frontier = 0.0;
    float transEnv = sin(p * 3.14159265);

    if (uMode < 0.5) {
      // MODE 0: Clean fBm dissolve + subtle crimson glowing transition edge
      float edge = p * 1.24 - 0.12;
      mixFactor = 1.0 - smoothstep(edge - 0.14, edge + 0.14, n);
      float df = (n - edge) / 0.085;
      frontier = exp(-(df * df)) * transEnv;
    } else if (uMode < 1.5) {
      // MODE 1: Sleek vertical scanline wipe top -> bottom
      float scanY = mix(1.08, -0.08, p);
      mixFactor = smoothstep(scanY - 0.055, scanY + 0.055, uv.y);
      float ds = (uv.y - scanY) / 0.035;
      frontier = exp(-(ds * ds)) * transEnv;
    } else {
      // MODE 2: Smooth scroll-scrubbed wave blend
      float wave = sin(uv.x * 4.0 + uv.y * 2.0) * 0.12 + n * 0.28;
      float edge = p * 1.4 - 0.2;
      float coord = (1.0 - uv.y) * 0.72 + wave;
      mixFactor = 1.0 - smoothstep(edge - 0.12, edge + 0.12, coord);
      float dw = (coord - edge) / 0.08;
      frontier = exp(-(dw * dw)) * transEnv;
    }

    float lumA = sampleLum(uTexA, uv);
    float lumB = sampleLum(uTexB, uv);
    float lum = mix(lumA, lumB, mixFactor);

    // Subtle soft blur around outer edges (mimics Lusion's shallow depth of field!)
    float edgeDist = length((uv - vec2(0.5, 0.56)) * vec2(1.15, 0.95));
    float softOff = smoothstep(0.28, 0.62, edgeDist) * 0.008;
    float softA = (
      sampleLum(uTexA, uv + vec2(softOff, 0.0)) +
      sampleLum(uTexA, uv - vec2(softOff, 0.0)) +
      sampleLum(uTexA, uv + vec2(0.0, softOff)) +
      sampleLum(uTexA, uv - vec2(0.0, softOff))
    ) * 0.25;
    float softB = (
      sampleLum(uTexB, uv + vec2(softOff, 0.0)) +
      sampleLum(uTexB, uv - vec2(softOff, 0.0)) +
      sampleLum(uTexB, uv + vec2(0.0, softOff)) +
      sampleLum(uTexB, uv - vec2(0.0, softOff))
    ) * 0.25;
    float lumSoft = mix(softA, softB, mixFactor);
    lum = mix(lum, lumSoft, smoothstep(0.28, 0.60, edgeDist) * 0.65);

    // Elliptical head & neck spotlight mask — suppresses bright white shirt collar
    // so the FACE stays hero and the lower chest melts smoothly into the mountain ridges!
    float faceMask = 1.0 - smoothstep(0.26, 0.62, length((uv - vec2(0.5, 0.58)) * vec2(1.22, 0.98)));
    float bottomFade = smoothstep(0.08, 0.36, uv.y);
    float shirtTame = mix(0.28, 1.0, smoothstep(0.18, 0.42, uv.y));
    float topFade = 1.0 - smoothstep(0.86, 1.0, uv.y);
    float sideFade = smoothstep(0.0, 0.14, uv.x) * (1.0 - smoothstep(0.86, 1.0, uv.x));
    float mask = bottomFade * topFade * sideFade * mix(0.32, 1.0, faceMask);

    // Tone down overly bright collar fabric below chin
    lum *= mix(0.52, 1.0, shirtTame);

    // Subtle facial rim glow along luminance edges (keeps face sharp)
    float lR = mix(sampleLum(uTexA, uv + vec2(0.0035, 0.0)), sampleLum(uTexB, uv + vec2(0.0035, 0.0)), mixFactor);
    float lU = mix(sampleLum(uTexA, uv + vec2(0.0, 0.0035)), sampleLum(uTexB, uv + vec2(0.0, 0.0035)), mixFactor);
    float grad = clamp(length(vec2(lR - lum, lU - lum)) * 7.5, 0.0, 1.0);

    // ─── ULTRA-FINE 45°-ROTATED MICRO-HALFTONE DOT SCREEN ───
    // High density (165+ dots across portrait) so it looks like a crisp real photo
    // from normal distance, and reveals razor-sharp micro-dots up close!
    vec2 rot = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (uv * uDotFreq);
    vec2 cell = fract(rot) - 0.5;
    float dist = length(cell);

    // Fine dot radius driven by luminance (sharp crisp circles, never big polka dots)
    float dotRadius = sqrt(clamp(lum, 0.0, 1.0)) * 0.44 + 0.04;
    float dotMask = 1.0 - smoothstep(dotRadius - 0.05, dotRadius + 0.06, dist);

    // Apply micro-dots strongest across lit facial planes (cheeks, nose, brow, glasses),
    // gentler on outer shadowed edges — exact Lusion hybrid formula!
    float dotStrength = smoothstep(0.06, 0.42, lum) * mix(0.35, 0.88, faceMask);
    float hybrid = mix(lum * 0.86, lum * (0.58 + 0.62 * dotMask), dotStrength);

    // Color grading: crisp warm-white / silver face + subtle crimson shadow/edge aura
    vec3 shadowTint = vec3(0.42, 0.05, 0.08);
    vec3 midSilver  = vec3(0.84, 0.78, 0.80);
    vec3 keyWhite   = vec3(1.00, 0.97, 0.97);
    vec3 rimRed     = vec3(0.95, 0.19, 0.22);

    vec3 col = mix(shadowTint, midSilver, smoothstep(0.04, 0.45, hybrid));
    col = mix(col, keyWhite, smoothstep(0.45, 0.95, hybrid));
    // Subtle crimson aura along dark outer silhouette & transition frontier
    float edgeAura = clamp(grad * (1.0 - faceMask) * 0.55 + (1.0 - smoothstep(0.08, 0.35, lum)) * 0.18, 0.0, 0.65);
    col = mix(col, rimRed, edgeAura * 0.42);
    col += mix(rimRed, keyWhite, 0.45) * frontier * (0.35 + hybrid * 0.85);

    // Soft faint glow halo right around the neck/jaw junction merging into mountains
    float ngDist = length((uv - vec2(0.5, 0.29)) * vec2(3.2, 7.5));
    float neckGlow = exp(-(ngDist * ngDist)) * lum * 0.28;
    col += vec3(1.0, 0.78, 0.82) * neckGlow;

    float alpha = clamp((hybrid * 1.18 + frontier * 0.45 + neckGlow) * mask, 0.0, 1.0);
    alpha *= smoothstep(0.015, 0.07, alpha);

    gl_FragColor = vec4(col, alpha);
  }
`;

/* ═══════════════════════════════════════════════════════════════════
   GLSL — REAL 3D TOPOGRAPHIC MOUNTAIN ISOLINE TERRAIN (BELOW NECK)
   (True fBm elevation map + fwidth()-crisp contour rings & energy peaks!)
   ═══════════════════════════════════════════════════════════════════ */

const TERRAIN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uBurst;

  out vec2 vUv;
  out float vHeight;
  out float vValleyMask;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.06;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Normalized coords: x in [-1..1], y in [-1..1]
    vec2 p = uv * 2.0 - 1.0;

    // Sculpt two shoulder mountain ridges whose peaks stay cleanly at NECK level
    // and whose middle valley drops cleanly to the START of the white shirt collar!
    float lx = (p.x + 0.50) * 2.15;
    float rx = (p.x - 0.50) * 2.15;
    float sy = (p.y + 0.14) * 2.1;
    float shoulderL = exp(-(lx * lx + sy * sy));
    float shoulderR = exp(-(rx * rx + sy * sy));
    float bx = p.x * 1.35;
    float by = (p.y - 0.42) * 2.8;
    float backRidge = exp(-(bx * bx + by * by)) * 0.14;
    float nx = p.x * 2.6;
    float ny = (p.y - 0.12) * 2.2;
    float neckHollow = exp(-(nx * nx + ny * ny));

    // Slowly breathing / drifting organic mountain elevation
    vec2 flow = vec2(uTime * 0.045, -uTime * 0.025);
    float n1 = fbm(p * vec2(2.8, 2.4) + flow);
    float n2 = fbm(p * vec2(5.4, 4.6) - flow * 0.7);
    float ridged = 1.0 - abs(n1 * 2.0 - 1.0); // Sharp mountain crests!

    float mountain = (shoulderL + shoulderR) * 0.72 + backRidge;
    float h = mountain * (0.44 + 0.72 * ridged + 0.20 * n2);
    h += ridged * 0.16 * (1.0 - neckHollow * 0.85);
    h *= (1.0 - neckHollow * 0.86); // Deep valley right at white shirt collar start

    // Edge tapering so terrain fades seamlessly into pure black
    float edgeX = 1.0 - smoothstep(0.58, 1.0, abs(p.x));
    float edgeY = 1.0 - smoothstep(0.45, 1.0, abs(p.y));
    float env = edgeX * edgeY;

    h *= env * (1.0 + uBurst * 0.20);
    pos.z += h * 0.76;

    vHeight = h;
    vValleyMask = env * (1.0 - neckHollow * 0.42);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const TERRAIN_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uBurst;

  in vec2 vUv;
  in float vHeight;
  in float vValleyMask;

  out vec4 fragColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // ─── RAZOR-SHARP TOPOGRAPHIC CONTOUR ISOLINES (WebGL2 GLSL3 native fwidth!) ───
    float contourDensity = 16.5;
    float scaled = vHeight * contourDensity;
    float fw = max(fwidth(scaled), 0.025);
    float distToLine = abs(fract(scaled - 0.5) - 0.5);
    float majorLine = 1.0 - smoothstep(0.0, fw * 1.35, distToLine);

    // Finer secondary elevation hairlines between major ridges
    float scaledSub = vHeight * (contourDensity * 2.0);
    float fwSub = max(fwidth(scaledSub), 0.03);
    float subLine = (1.0 - smoothstep(0.0, fwSub * 0.95, abs(fract(scaledSub - 0.5) - 0.5))) * 0.24;

    float contour = max(majorLine, subLine);

    // Organic glowing energy pockets nestled across ridge folds (like Lusion's bright glowing ridges!)
    float energyField = noise(vUv * vec2(7.5, 5.2) + vec2(uTime * 0.14, -uTime * 0.08));
    float energyPocket = smoothstep(0.56, 0.88, energyField) * smoothstep(0.08, 0.45, vHeight);

    // Subtle traveling energy wave surging across the mountain shoulders
    float pulseBase = max(0.0, sin(vUv.x * 9.0 + vHeight * 8.0 - uTime * 1.4));
    float pulse = (pulseBase > 0.0001 ? pow(pulseBase, 5.0) : 0.0) * 0.45;

    // Color palette: deep crimson mountain base → bright crimson contour → hot white/rose energy peaks
    vec3 hazeCol   = vec3(0.14, 0.02, 0.03);
    vec3 baseLine  = vec3(0.75, 0.13, 0.17);
    vec3 brightRed = vec3(1.00, 0.34, 0.38);
    vec3 peakWhite = vec3(1.00, 0.92, 0.93);

    float intensity = clamp(energyPocket * 1.15 + pulse + uBurst * 0.38 + smoothstep(0.45, 0.95, vHeight) * 0.55, 0.0, 1.35);

    vec3 lineCol = mix(baseLine, brightRed, clamp(intensity * 0.85, 0.0, 1.0));
    lineCol = mix(lineCol, peakWhite, clamp(smoothstep(0.42, 0.95, intensity), 0.0, 1.0));

    // Faint atmospheric ridge mist underneath the crisp lines
    float mist = smoothstep(0.06, 0.52, vHeight) * (0.08 + energyPocket * 0.16);
    vec3 col = hazeCol * mist * 2.2 + lineCol * contour * (0.48 + intensity * 0.92);

    // Soft bloom glow right around bright energy contour peaks
    col += mix(brightRed, peakWhite, 0.5) * energyPocket * smoothstep(0.2, 0.85, vHeight) * 0.18;

    float alpha = vValleyMask * clamp(contour * (0.42 + intensity * 0.78) + mist * 0.55, 0.0, 1.0);
    if (alpha < 0.01) discard;

    fragColor = vec4(col, alpha);
  }
`;

/* ═══════════════════════════════════════════════════════════════════
   TEXTURE LOADER & MAIN THREE.JS SCENE CONTROLLER
   ═══════════════════════════════════════════════════════════════════ */

function loadTexture(loader, url) {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.NoColorSpace;
        resolve(tex);
      },
      undefined,
      reject
    );
  });
}

export class HalftoneEngine {
  constructor(canvas, slides, { isMobile = false, reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.slides = slides;
    this.isMobile = isMobile;
    this.reducedMotion = reducedMotion;

    this.textures = [];
    this.ready = false;
    this.disposed = false;

    this.currentIdx = 0;
    this.nextIdx = 0;
    this.progress = 0;
    this.mode = 0;

    this.mouse = new THREE.Vector2(0, 0);
    this.targetMouse = new THREE.Vector2(0, 0);
    this.burst = 0;
    this.time = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    this.camera.position.set(0, 0.05, 4.6);

    // Unified rig — EVERYTHING (portrait + mountains) moves gently TOGETHER so face NEVER breaks!
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.portraitMesh = null;
    this.portraitMat = null;
    this.terrainMesh = null;
    this.terrainMat = null;

    this.buildTerrain();
  }

  buildTerrain() {
    const segX = this.isMobile ? 96 : 180;
    const segY = this.isMobile ? 52 : 96;
    const geo = new THREE.PlaneGeometry(8.6, 3.8, segX, segY);

    this.terrainMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uTime: { value: 0 },
        uBurst: { value: 0 },
      },
      vertexShader: TERRAIN_VERTEX,
      fragmentShader: TERRAIN_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    // Lowered so outer peaks align with NECK level & center dips to white shirt collar start
    this.terrainMesh.rotation.x = -1.16;
    this.terrainMesh.position.set(0, -1.46, 0.22);
    this.terrainMesh.renderOrder = 2;
    this.root.add(this.terrainMesh);
  }

  async init() {
    const loader = new THREE.TextureLoader();
    this.textures = await Promise.all(this.slides.map((s) => loadTexture(loader, s.portrait)));
    if (this.disposed) {
      this.textures.forEach((t) => t.dispose());
      return;
    }

    const geo = new THREE.PlaneGeometry(2.85, 2.85, 1, 1);

    this.portraitMat = new THREE.ShaderMaterial({
      uniforms: {
        uTexA: { value: this.textures[0] },
        uTexB: { value: this.textures[0] },
        uProgress: { value: 0 },
        uMode: { value: this.mode },
        uTime: { value: 0 },
        uDotFreq: { value: this.isMobile ? 128.0 : 178.0 },
      },
      vertexShader: PORTRAIT_VERTEX,
      fragmentShader: PORTRAIT_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });

    this.portraitMesh = new THREE.Mesh(geo, this.portraitMat);
    // Raised slightly so chin/neck sit cleanly above the collar contour valley
    this.portraitMesh.position.set(0, 0.22, 0.0);
    this.portraitMesh.renderOrder = 1;
    this.root.add(this.portraitMesh);

    this.ready = true;
    this.render(0);
  }

  setPair(idxA, idxB, progress) {
    if (!this.ready || !this.textures.length || !this.portraitMat) return;
    const len = this.textures.length;
    const a = ((idxA % len) + len) % len;
    const b = ((idxB % len) + len) % len;

    if (a !== this.currentIdx || b !== this.nextIdx) {
      this.portraitMat.uniforms.uTexA.value = this.textures[a];
      this.portraitMat.uniforms.uTexB.value = this.textures[b];
      this.currentIdx = a;
      this.nextIdx = b;
    }

    this.progress = Math.max(0, Math.min(1, progress));
    this.portraitMat.uniforms.uProgress.value = this.progress;
    this.portraitMat.uniformsNeedUpdate = true;
  }

  setMode(modeIndex) {
    this.mode = modeIndex;
    if (this.portraitMat) {
      this.portraitMat.uniforms.uMode.value = modeIndex;
    }
  }

  setMouse(nx, ny) {
    this.targetMouse.set(nx, ny);
  }

  setBurst(val) {
    this.burst = val;
  }

  resize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.25 : 1.75);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Frame nicely across ultrawide, laptop, and mobile
    this.camera.position.z = w / h < 0.85 ? 6.1 : w / h < 1.25 ? 5.15 : 4.55;
    this.camera.updateProjectionMatrix();
  }

  render(dt = 0.016) {
    if (this.disposed) return;

    this.time += this.reducedMotion ? 0 : dt;
    this.mouse.lerp(this.targetMouse, this.reducedMotion ? 1 : 0.055);

    // Subtle, luxurious UNIFIED camera/rig drift — NEVER breaks or distorts face!
    this.root.rotation.y = this.mouse.x * 0.055;
    this.root.rotation.x = -this.mouse.y * 0.032;
    this.root.position.x = this.mouse.x * 0.075;
    this.root.position.y = this.mouse.y * 0.04;

    if (this.portraitMat) {
      this.portraitMat.uniforms.uTime.value = this.time;
      this.portraitMat.uniforms.uProgress.value = this.progress;
    }
    if (this.terrainMat) {
      this.terrainMat.uniforms.uTime.value = this.time;
      this.terrainMat.uniforms.uBurst.value = this.burst;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.textures.forEach((t) => t.dispose());
    this.portraitMesh?.geometry?.dispose();
    this.portraitMat?.dispose();
    this.terrainMesh?.geometry?.dispose();
    this.terrainMat?.dispose();
    this.renderer.dispose();
  }
}
