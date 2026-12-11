import * as THREE from "three";

// ============================================================================
// Sabrina《舞繪天跡》3D 多筆觸壓克力水彩與潑漆引擎（AirBrushEngine v3）
// 1. 壓克力水彩筆（acrylic）：半透明暈染＋微厚塗光澤立體彩帶，隨速度變化筆鋒粗細
// 2. 潑灑點點（dots）：大小錯落顏料微粒＋霧光暈點＋香檳金粉散點
// 3. 潑漆 Splash（splash）：高速飛射「啪！」砸開不規則潑墨＋放射飛沫＋重力垂滴定格
// 支援永久留存、逐筆復原（Undo）、柔和消散清除（Clear）與莎繽娜流彩漸層色
// ============================================================================

const SABRINA_SPECTRUM = [
  new THREE.Color("#8a3d58"), // 酒梅紅
  new THREE.Color("#e56a9f"), // 流光粉
  new THREE.Color("#f2a568"), // 暖曦杏
  new THREE.Color("#d6ad6e"), // 香檳金
  new THREE.Color("#8b8ee6"), // 晨霧紫
];

const GOLD_FLECK_COLOR = new THREE.Color("#f0cf8e");

const GLITTER_GOLD_PALETTE = [
  new THREE.Color("#ffe7a8"),
  new THREE.Color("#f0c46c"),
  new THREE.Color("#fff5dc"),
  new THREE.Color("#d9a24c"),
];

const GLITTER_AURORA_PALETTE = [
  new THREE.Color("#ffffff"),
  new THREE.Color("#ffd1ea"),
  new THREE.Color("#c8d6ff"),
  new THREE.Color("#e8c8ff"),
  new THREE.Color("#ffeac4"),
];

// Procedural 4-point starlight glitter glint sprite texture
function createGlitterSparkleTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft diamond halo
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx * 0.72);
  halo.addColorStop(0.0, "rgba(255,255,255,1)");
  halo.addColorStop(0.24, "rgba(255,250,235,0.75)");
  halo.addColorStop(0.55, "rgba(255,240,210,0.16)");
  halo.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Crisp 4-point starlight rays (vertical + horizontal)
  const drawRay = (rot, len, thick) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,0.98)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, thick, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawRay(0, cx * 0.92, 3.2);
  drawRay(Math.PI / 2, cx * 0.92, 3.2);
  drawRay(Math.PI / 4, cx * 0.45, 2.0);
  drawRay(-Math.PI / 4, cx * 0.45, 2.0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sampleSabrinaSpectrum(phase, target = new THREE.Color()) {
  const n = SABRINA_SPECTRUM.length;
  const wrapped = ((phase % n) + n) % n;
  const idx = Math.floor(wrapped);
  const frac = wrapped - idx;
  const next = (idx + 1) % n;
  return target.copy(SABRINA_SPECTRUM[idx]).lerp(SABRINA_SPECTRUM[next], frac);
}

// Procedural watercolor-acrylic brushstroke ribbon texture (feathered edges + bristle streaks)
function createAcrylicRibbonTexture() {
  const w = 256;
  const h = 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, w, h);

  // Soft watercolor vertical body gradient (rich center, feathered edges)
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, "rgba(255,255,255,0)");
  vGrad.addColorStop(0.14, "rgba(255,255,255,0.42)");
  vGrad.addColorStop(0.28, "rgba(255,255,255,0.88)");
  vGrad.addColorStop(0.5, "rgba(255,255,255,0.98)");
  vGrad.addColorStop(0.72, "rgba(255,255,255,0.88)");
  vGrad.addColorStop(0.86, "rgba(255,255,255,0.42)");
  vGrad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal acrylic bristle striations for painterly tactility
  for (let i = 0; i < 48; i++) {
    const y = h * (0.12 + Math.random() * 0.76);
    const alpha = 0.08 + Math.random() * 0.16;
    ctx.strokeStyle = i % 3 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(215,210,220,${alpha * 0.65})`;
    ctx.lineWidth = 1 + Math.random() * 2.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      w * 0.33,
      y + (Math.random() - 0.5) * 4,
      w * 0.66,
      y + (Math.random() - 0.5) * 4,
      w,
      y
    );
    ctx.stroke();
  }

  // Slight organic pigment edge pooling (classic watercolor border)
  ctx.strokeStyle = "rgba(255,255,255,0.32)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.2);
  ctx.lineTo(w, h * 0.2);
  ctx.moveTo(0, h * 0.8);
  ctx.lineTo(w, h * 0.8);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural soft watercolor-acrylic dot sprite texture
function createSoftDotTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  grad.addColorStop(0.0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.92)");
  grad.addColorStop(0.8, "rgba(255,255,255,0.42)");
  grad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural organic splash splat texture (starburst acrylic impact + micro-droplets)
function createSplashTexture(seed = 1) {
  const size = 320;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;

  // Deterministic pseudo-random per variant so we get 4 distinct artistic splats
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  ctx.clearRect(0, 0, size, size);

  // 1. Irregular organic main splat blob
  const lobes = 26;
  const pts = [];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const spike = rand() < 0.34 ? 1.25 + rand() * 0.58 : 0.68 + rand() * 0.42;
    const r = size * 0.19 * spike;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }

  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % pts.length];
    const mx = (cur.x + next.x) * 0.5;
    const my = (cur.y + next.y) * 0.5;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(cur.x, cur.y, mx, my);
  }
  ctx.closePath();
  ctx.fill();

  // 2. Radial thrown paint arms (tapered teardrop tongues radiating outward)
  const arms = 11 + Math.floor(rand() * 7);
  for (let i = 0; i < arms; i++) {
    const a = rand() * Math.PI * 2;
    const len = size * (0.22 + rand() * 0.24);
    const baseW = 5 + rand() * 11;
    const tipR = 2.5 + rand() * 6.5;
    const ex = cx + Math.cos(a) * len;
    const ey = cy + Math.sin(a) * len;
    const px = -Math.sin(a);
    const py = Math.cos(a);

    ctx.fillStyle = `rgba(255,255,255,${0.82 + rand() * 0.16})`;
    ctx.beginPath();
    ctx.moveTo(cx + px * baseW, cy + py * baseW);
    ctx.quadraticCurveTo(
      cx + Math.cos(a) * len * 0.52 + px * baseW * 0.35,
      cy + Math.sin(a) * len * 0.52 + py * baseW * 0.35,
      ex + px * tipR * 0.5,
      ey + py * tipR * 0.5
    );
    ctx.arc(ex, ey, tipR, a - Math.PI / 2, a + Math.PI / 2);
    ctx.quadraticCurveTo(
      cx + Math.cos(a) * len * 0.52 - px * baseW * 0.35,
      cy + Math.sin(a) * len * 0.52 - py * baseW * 0.35,
      cx - px * baseW,
      cy - py * baseW
    );
    ctx.closePath();
    ctx.fill();
  }

  // 3. Satellite flying micro-droplets around perimeter
  const sats = 26 + Math.floor(rand() * 14);
  for (let i = 0; i < sats; i++) {
    const a = rand() * Math.PI * 2;
    const dist = size * (0.24 + rand() * 0.24);
    const r = 1.6 + rand() * 5.8;
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a);
    ctx.scale(1.35 + rand() * 0.6, 0.72 + rand() * 0.3);
    ctx.fillStyle = `rgba(255,255,255,${0.72 + rand() * 0.26})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Subtle glossy specular center highlight
  const hiGrad = ctx.createRadialGradient(cx - 12, cy - 14, 4, cx, cy, size * 0.18);
  hiGrad.addColorStop(0, "rgba(255,255,255,0.45)");
  hiGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hiGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.18, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AirBrushEngine {
  constructor(scene, camera, onCountChange = () => {}) {
    this.scene = scene;
    this.camera = camera;
    this.onCountChange = onCountChange;

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    // Shared cached textures & unit geometries (keeps GPU memory super lean)
    this.ribbonTex = createAcrylicRibbonTexture();
    this.dotTex = createSoftDotTexture();
    this.glitterTex = createGlitterSparkleTexture();
    this.splashTextures = [1, 2, 3, 4].map((s) => createSplashTexture(s));
    this.unitSphereGeo = new THREE.SphereGeometry(1, 10, 10);
    this.unitPlaneGeo = new THREE.PlaneGeometry(1, 1);

    // Atomic stroke records for permanent persistence + Undo + Clear
    this.strokes = [];
    this.maxStrokes = 85;
    this.rainbowPhase = 0;

    // Active continuous line strokes keyed by source id ('pointer' | 'hand')
    this.activeLines = new Map();
    // Active dots stroke containers keyed by source id
    this.activeDotStrokes = new Map();

    // Scratch objects
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._tmpColor = new THREE.Color();
    this._camDir = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
  }

  // Project NDC (-1..1) onto a comfortable 3D invisible glass canvas in front of camera
  _projectNDC(ndcX, ndcY, depthOffset = 0) {
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, this.camera);

    // Keep drawing plane naturally positioned relative to camera distance
    const camDist = this.camera.position.length();
    const baseDepth = THREE.MathUtils.clamp(camDist * 0.42, 2.35, 4.35) + depthOffset;
    const pt = new THREE.Vector3();
    this._raycaster.ray.at(baseDepth, pt);
    pt.y = Math.max(0.28, Math.min(5.2, pt.y));
    return pt;
  }

  _isPureGlitter(colorSpec) {
    return colorSpec === "glitter-gold" || colorSpec === "glitter-aurora";
  }

  _pickGlitterColor(colorSpec) {
    if (colorSpec === "glitter-aurora") {
      return GLITTER_AURORA_PALETTE[Math.floor(Math.random() * GLITTER_AURORA_PALETTE.length)].clone();
    }
    if (colorSpec === "glitter-gold") {
      return GLITTER_GOLD_PALETTE[Math.floor(Math.random() * GLITTER_GOLD_PALETTE.length)].clone();
    }
    // Harmonious shimmer for any pigment when ✨ 亮粉 overlay is ON
    const roll = Math.random();
    if (roll < 0.45) {
      return GLITTER_GOLD_PALETTE[Math.floor(Math.random() * GLITTER_GOLD_PALETTE.length)].clone();
    }
    if (roll < 0.72) {
      return new THREE.Color("#fff8ec");
    }
    return this._resolveColor(colorSpec, Math.random() * 1.2, 0.04).lerp(new THREE.Color("#ffffff"), 0.45);
  }

  _spawnGlitterSparkle(record, pos, size, colorSpec) {
    const col = this._pickGlitterColor(colorSpec);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      map: this.glitterTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const sparkle = new THREE.Mesh(this.unitPlaneGeo, mat);
    sparkle.position.copy(pos);
    sparkle.quaternion.copy(this.camera.quaternion);
    sparkle.scale.setScalar(size);
    record.group.add(sparkle);
    record.ownedMaterials.push(mat);
    record.glitters.push({
      mesh: sparkle,
      baseSize: size,
      phase: Math.random() * Math.PI * 2,
      speed: 2.6 + Math.random() * 3.8,
      spin: (Math.random() - 0.5) * 0.6,
    });
  }

  _resolveColor(colorSpec, phaseShift = 0, jitter = 0.03) {
    if (colorSpec === "rainbow") {
      return sampleSabrinaSpectrum(this.rainbowPhase + phaseShift, new THREE.Color());
    }
    if (colorSpec === "glitter-gold") {
      return GLITTER_GOLD_PALETTE[Math.floor(Math.random() * GLITTER_GOLD_PALETTE.length)].clone();
    }
    if (colorSpec === "glitter-aurora") {
      return GLITTER_AURORA_PALETTE[Math.floor(Math.random() * GLITTER_AURORA_PALETTE.length)].clone();
    }
    const c = new THREE.Color(colorSpec || "#8a3d58");
    if (jitter > 0) {
      c.offsetHSL((Math.random() - 0.5) * jitter, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.06);
    }
    return c;
  }

  _pushStroke(record) {
    this.rootGroup.add(record.group);
    this.strokes.push(record);

    // Soft cap to keep framerate buttery on mobile
    while (this.strokes.length > this.maxStrokes) {
      const oldest = this.strokes.shift();
      this._disposeStroke(oldest);
    }
    this.onCountChange(this.getActiveStrokeCount());
  }

  _disposeStroke(record) {
    if (!record) return;
    this.rootGroup.remove(record.group);
    record.ownedGeometries.forEach((g) => g.dispose());
    record.ownedMaterials.forEach((m) => m.dispose());
    record.ownedGeometries.length = 0;
    record.ownedMaterials.length = 0;
  }

  getActiveStrokeCount() {
    let count = 0;
    for (let i = 0; i < this.strokes.length; i++) {
      if (!this.strokes[i].clearing) count++;
    }
    return count;
  }

  // ==========================================================================
  // 1. 壓克力水彩筆（Continuous 3D Calligraphic Ribbon Stroke）
  //    Pre-allocated fixed WebGL buffers + setDrawRange for 100% reliable 60fps
  //    rendering across iOS Safari, Android Chrome, and Desktop WebGL!
  // ==========================================================================
  _createRibbonSegmentMesh(rec) {
    const maxPts = 480;
    const maxVerts = maxPts * 2;
    const maxTris = (maxPts - 1) * 2;

    const positions = new Float32Array(maxVerts * 3);
    const normals = new Float32Array(maxVerts * 3);
    const uvs = new Float32Array(maxVerts * 2);
    const colors = rec.isRainbow ? new Float32Array(maxVerts * 3) : null;
    const indices = new Uint16Array(maxTris * 3);

    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      const o = i * 6;
      indices[o] = a;
      indices[o + 1] = b;
      indices[o + 2] = c;
      indices[o + 3] = b;
      indices[o + 4] = d;
      indices[o + 5] = c;
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(normals, 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(uvs, 2);
    uvAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute("position", posAttr);
    geo.setAttribute("normal", normAttr);
    geo.setAttribute("uv", uvAttr);
    if (colors) {
      const colAttr = new THREE.BufferAttribute(colors, 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("color", colAttr);
    }
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.setDrawRange(0, 0);

    const mesh = new THREE.Mesh(geo, rec.mat);
    mesh.frustumCulled = false;
    rec.group.add(mesh);
    rec.ownedGeometries.push(geo);

    return {
      geo,
      mesh,
      maxPts,
      positions,
      normals,
      uvs,
      colors,
      points: [],
    };
  }

  beginLineStroke(sourceId, ndcX, ndcY, colorSpec, sizeScale = 1.0, options = {}) {
    this.endLineStroke(sourceId);
    const hasGlitter = Boolean(options.glitter) || this._isPureGlitter(colorSpec);
    const pureGlitter = this._isPureGlitter(colorSpec);

    const startPt = this._projectNDC(ndcX, ndcY, 0);
    this.camera.getWorldDirection(this._camDir);
    const normal = this._camDir.clone().negate().normalize();

    const group = new THREE.Group();
    const isRainbow = colorSpec === "rainbow";
    const baseCol = isRainbow
      ? new THREE.Color("#ffffff")
      : pureGlitter
        ? colorSpec === "glitter-gold"
          ? new THREE.Color("#f0c975")
          : new THREE.Color("#e8d9f8")
        : new THREE.Color(colorSpec);

    const mat = new THREE.MeshStandardMaterial({
      color: baseCol,
      emissive: isRainbow ? new THREE.Color("#52364d") : baseCol.clone().multiplyScalar(hasGlitter ? 0.78 : 0.62),
      emissiveIntensity: hasGlitter ? 0.96 : 0.78,
      map: this.ribbonTex,
      vertexColors: isRainbow,
      roughness: hasGlitter ? 0.14 : 0.24,
      metalness: pureGlitter ? 0.82 : hasGlitter ? 0.48 : 0.14,
      transparent: true,
      opacity: pureGlitter ? 0.68 : 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const baseWidth = 0.06 + sizeScale * 0.095; // Crisp, expressive painterly width

    const record = {
      group,
      kind: "acrylic",
      ownedGeometries: [],
      ownedMaterials: [mat],
      popAnims: [],
      drips: [],
      glitters: [],
      clearing: false,
      clearProgress: 0,
      clearSpeed: 3.4,
      // Line-specific live state
      mat,
      colorSpec,
      isRainbow,
      hasGlitter,
      pureGlitter,
      baseWidth,
      normal,
      activeSeg: null,
      totalLen: 0,
      lastTime: performance.now(),
      finished: false,
    };

    const seg = this._createRibbonSegmentMesh(record);
    seg.points.push({
      pos: startPt,
      width: baseWidth * 0.52,
      color: this._resolveColor(colorSpec, 0, 0),
    });
    record.activeSeg = seg;

    // Soft round watercolor start dab so even a quick tap leaves an artistic dot
    const dabMat = new THREE.MeshBasicMaterial({
      color: this._resolveColor(colorSpec, 0, 0),
      map: this.dotTex,
      transparent: true,
      opacity: pureGlitter ? 0.6 : 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const dab = new THREE.Mesh(this.unitPlaneGeo, dabMat);
    dab.position.copy(startPt);
    dab.quaternion.copy(this.camera.quaternion);
    dab.scale.setScalar(baseWidth * 0.95);
    group.add(dab);
    record.ownedMaterials.push(dabMat);

    if (hasGlitter) {
      const startSparkles = pureGlitter ? 4 : 2;
      for (let g = 0; g < startSparkles; g++) {
        const sp = startPt.clone().add(
          new THREE.Vector3(
            (Math.random() - 0.5) * baseWidth * 1.15,
            (Math.random() - 0.5) * baseWidth * 1.15,
            (Math.random() - 0.5) * 0.05
          )
        );
        this._spawnGlitterSparkle(record, sp, (0.045 + Math.random() * 0.065) * (0.7 + sizeScale * 0.4), colorSpec);
      }
    }

    this._pushStroke(record);
    this.activeLines.set(sourceId, record);
    return record;
  }

  extendLineStroke(sourceId, ndcX, ndcY, colorSpec, sizeScale = 1.0, options = {}) {
    let rec = this.activeLines.get(sourceId);
    if (!rec || rec.clearing) {
      return this.beginLineStroke(sourceId, ndcX, ndcY, colorSpec, sizeScale, options);
    }

    let seg = rec.activeSeg;
    const pt = this._projectNDC(ndcX, ndcY, 0);
    const prev = seg.points[seg.points.length - 1];
    const dist = pt.distanceTo(prev.pos);
    if (dist < 0.016) return rec; // Ignore micro jitter

    const now = performance.now();
    const dt = Math.max(0.008, (now - rec.lastTime) / 1000);
    rec.lastTime = now;
    const speed = dist / dt; // world units / sec

    // Calligraphic speed-sensitive thickness: slower = richer impasto, faster = sleek tapered stroke
    const speedFactor = THREE.MathUtils.clamp(1.26 - speed * 0.12, 0.48, 1.3);
    const targetWidth = rec.baseWidth * speedFactor;
    const smoothWidth = prev.width + (targetWidth - prev.width) * 0.44;

    // Adaptive midpoint subdivision for silky smooth curves on fast sweeps
    const steps = Math.min(5, Math.max(1, Math.ceil(dist / 0.065)));
    for (let s = 1; s <= steps; s++) {
      // Seamlessly chain a new ribbon segment if the current fixed buffer nears capacity
      if (seg.points.length >= seg.maxPts - 2) {
        this._syncRibbonSegment(rec, seg, false);
        const carryPt = seg.points[seg.points.length - 1];
        const nextSeg = this._createRibbonSegmentMesh(rec);
        nextSeg.points.push({
          pos: carryPt.pos.clone(),
          width: carryPt.width,
          color: carryPt.color.clone(),
        });
        rec.activeSeg = nextSeg;
        seg = nextSeg;
      }

      const t = s / steps;
      const interpPos = prev.pos.clone().lerp(pt, t);
      interpPos.addScaledVector(rec.normal, (Math.random() - 0.5) * 0.0025);
      const w = THREE.MathUtils.lerp(prev.width, smoothWidth, t);

      rec.totalLen += dist / steps;
      if (rec.isRainbow) {
        this.rainbowPhase += (dist / steps) * 0.65;
      }
      const col = this._resolveColor(rec.colorSpec, 0, 0);
      seg.points.push({ pos: interpPos, width: w, color: col });
    }

    // Glitter starlight flecks along stroke!
    if (rec.hasGlitter) {
      const sparkleCount = rec.pureGlitter ? 3 : 2;
      for (let g = 0; g < sparkleCount; g++) {
        const sp = pt.clone().add(
          new THREE.Vector3(
            (Math.random() - 0.5) * rec.baseWidth * 1.4,
            (Math.random() - 0.5) * rec.baseWidth * 1.4,
            (Math.random() - 0.5) * 0.06
          )
        );
        const sz = (0.036 + Math.random() * 0.072) * (0.72 + sizeScale * 0.42);
        this._spawnGlitterSparkle(rec, sp, sz, rec.colorSpec);
      }
    } else if (Math.random() < 0.22) {
      const sp = pt.clone().add(
        new THREE.Vector3(
          (Math.random() - 0.5) * rec.baseWidth * 1.05,
          (Math.random() - 0.5) * rec.baseWidth * 1.05,
          (Math.random() - 0.5) * 0.04
        )
      );
      this._spawnGlitterSparkle(rec, sp, 0.03 + Math.random() * 0.03, "glitter-gold");
    }

    this._syncRibbonSegment(rec, seg, false);
    return rec;
  }

  endLineStroke(sourceId) {
    const rec = this.activeLines.get(sourceId);
    if (!rec) return;
    rec.finished = true;
    if (rec.activeSeg && rec.activeSeg.points.length >= 2) {
      this._syncRibbonSegment(rec, rec.activeSeg, true);
    }
    this.activeLines.delete(sourceId);
  }

  _syncRibbonSegment(rec, seg, taperEnd = false) {
    const pts = seg.points;
    const n = pts.length;
    if (n < 2) return;

    const { positions, normals, uvs, colors, geo } = seg;
    const nx = rec.normal.x;
    const ny = rec.normal.y;
    const nz = rec.normal.z;

    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();
    let accumU = 0;

    for (let i = 0; i < n; i++) {
      const cur = pts[i];
      if (i === 0) {
        tangent.subVectors(pts[1].pos, cur.pos);
      } else if (i === n - 1) {
        tangent.subVectors(cur.pos, pts[n - 2].pos);
      } else {
        tangent.subVectors(pts[i + 1].pos, pts[i - 1].pos);
      }
      if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
      tangent.normalize();

      if (i > 0) {
        accumU += cur.pos.distanceTo(pts[i - 1].pos) * 1.5;
      }

      // Ribbon width vector perpendicular to stroke tangent & camera-facing plane normal
      side.crossVectors(tangent, rec.normal);
      if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
      side.normalize();

      // Natural entry & exit brush tip taper
      let taper = 1.0;
      if (i < 3) taper *= 0.42 + (i / 3) * 0.58;
      if (taperEnd && i > n - 4) {
        const rem = n - 1 - i;
        taper *= 0.3 + (rem / 3) * 0.7;
      }
      const halfW = cur.width * 0.5 * taper;

      const vi = i * 6;
      positions[vi] = cur.pos.x - side.x * halfW;
      positions[vi + 1] = cur.pos.y - side.y * halfW;
      positions[vi + 2] = cur.pos.z - side.z * halfW;

      positions[vi + 3] = cur.pos.x + side.x * halfW;
      positions[vi + 4] = cur.pos.y + side.y * halfW;
      positions[vi + 5] = cur.pos.z + side.z * halfW;

      normals[vi] = nx;
      normals[vi + 1] = ny;
      normals[vi + 2] = nz;
      normals[vi + 3] = nx;
      normals[vi + 4] = ny;
      normals[vi + 5] = nz;

      const ui = i * 4;
      uvs[ui] = accumU;
      uvs[ui + 1] = 0;
      uvs[ui + 2] = accumU;
      uvs[ui + 3] = 1;

      if (colors) {
        colors[vi] = cur.color.r;
        colors[vi + 1] = cur.color.g;
        colors[vi + 2] = cur.color.b;
        colors[vi + 3] = cur.color.r;
        colors[vi + 4] = cur.color.g;
        colors[vi + 5] = cur.color.b;
      }
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    if (colors && geo.attributes.color) {
      geo.attributes.color.needsUpdate = true;
    }
    geo.setDrawRange(0, (n - 1) * 6);
  }

  // ==========================================================================
  // 2. 潑灑點點（Splatter Dots + Soft Mist + Gold Dust）
  // ==========================================================================
  beginDotStroke(sourceId) {
    const group = new THREE.Group();
    const record = {
      group,
      kind: "dots",
      ownedGeometries: [],
      ownedMaterials: [],
      popAnims: [],
      drips: [],
      glitters: [],
      clearing: false,
      clearProgress: 0,
      clearSpeed: 3.4,
    };
    this._pushStroke(record);
    this.activeDotStrokes.set(sourceId, record);
    return record;
  }

  endDotStroke(sourceId) {
    this.activeDotStrokes.delete(sourceId);
  }

  spawnDotsBurst(ndcX, ndcY, colorSpec, sizeScale = 1.0, options = {}) {
    const { sourceId = null, vx = 0, vy = 0, energy = 0.7, glitter = false } = options;
    const hasGlitter = Boolean(glitter) || this._isPureGlitter(colorSpec);
    const pureGlitter = this._isPureGlitter(colorSpec);

    let record = sourceId ? this.activeDotStrokes.get(sourceId) : null;
    if (!record || record.clearing) {
      record = {
        group: new THREE.Group(),
        kind: "dots",
        ownedGeometries: [],
        ownedMaterials: [],
        popAnims: [],
        drips: [],
        glitters: [],
        clearing: false,
        clearProgress: 0,
        clearSpeed: 3.4,
      };
      this._pushStroke(record);
      if (sourceId) this.activeDotStrokes.set(sourceId, record);
    }

    const origin = this._projectNDC(ndcX, ndcY, (Math.random() - 0.5) * 0.25);
    this._camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.camera.getWorldDirection(this._camDir);

    const count = Math.round((pureGlitter ? 8 : 6) + energy * 7);
    const spread = (0.18 + sizeScale * 0.26) * (0.75 + energy * 0.65);

    if (colorSpec === "rainbow") {
      this.rainbowPhase += 0.28;
    }

    for (let i = 0; i < count; i++) {
      const isStarGlint = pureGlitter ? Math.random() < 0.72 : hasGlitter ? Math.random() < 0.45 : Math.random() < 0.16;

      const angle = Math.random() * Math.PI * 2;
      const dist = Math.pow(Math.random(), 0.72) * spread;
      const driftX = Math.cos(angle) * dist + vx * (0.2 + Math.random() * 0.45);
      const driftY = Math.sin(angle) * dist + vy * (0.2 + Math.random() * 0.45);
      const driftZ = (Math.random() - 0.5) * 0.24;

      const targetPos = origin
        .clone()
        .addScaledVector(this._camRight, driftX)
        .addScaledVector(this._camUp, driftY)
        .addScaledVector(this._camDir, driftZ);
      targetPos.y = Math.max(0.28, Math.min(5.2, targetPos.y));

      if (isStarGlint) {
        const starSz = (0.042 + Math.random() * 0.085) * (0.68 + sizeScale * 0.55);
        this._spawnGlitterSparkle(record, targetPos, starSz, hasGlitter ? colorSpec : "glitter-gold");
        continue;
      }

      const isGold = Math.random() < 0.22;
      const col = isGold ? GOLD_FLECK_COLOR.clone() : this._resolveColor(colorSpec, i * 0.14, 0.045);
      const r = (0.012 + Math.pow(Math.random(), 1.5) * 0.045) * (0.65 + sizeScale * 0.65);

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: isGold || hasGlitter ? 0.92 : 0.62,
        roughness: isGold || hasGlitter ? 0.15 : 0.24,
        metalness: isGold ? 0.88 : hasGlitter ? 0.62 : 0.2,
        transparent: true,
        opacity: 0.9,
      });

      const mesh = new THREE.Mesh(this.unitSphereGeo, mat);
      mesh.position.copy(origin);
      const targetScale = new THREE.Vector3(r * (1.0 + Math.random() * 0.35), r * (0.8 + Math.random() * 0.3), r * 0.75);
      mesh.scale.setScalar(0.001);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);

      record.group.add(mesh);
      record.ownedMaterials.push(mat);
      record.popAnims.push({
        mesh,
        startPos: origin.clone(),
        endPos: targetPos,
        targetScale,
        progress: 0,
        speed: 4.5 + Math.random() * 3.5,
      });
    }

    return record;
  }

  // ==========================================================================
  // 3. 潑漆 Splash（「啪！」飛射砸開＋放射飛沫＋重力垂滴定格）
  // ==========================================================================
  spawnSplashImpact(ndcX, ndcY, colorSpec, sizeScale = 1.0, options = {}) {
    const { vx = 0, vy = 0, power = 1.0, glitter = false } = options;
    const hasGlitter = Boolean(glitter) || this._isPureGlitter(colorSpec);
    const pureGlitter = this._isPureGlitter(colorSpec);

    const group = new THREE.Group();
    const record = {
      group,
      kind: "splash",
      ownedGeometries: [],
      ownedMaterials: [],
      popAnims: [],
      drips: [],
      glitters: [],
      clearing: false,
      clearProgress: 0,
      clearSpeed: 3.2,
    };

    if (colorSpec === "rainbow") {
      this.rainbowPhase += 0.75;
    }

    // Impact plane slightly staggered in depth so overlapping splashes layer crisply
    const impactPos = this._projectNDC(ndcX, ndcY, (Math.random() - 0.5) * 0.16);
    this._camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.camera.getWorldDirection(this._camDir);

    // Launch point closer to the viewer's hand -> rockets forward onto canvas!
    const launchPos = impactPos.clone().addScaledVector(this._camDir, -1.15);

    const primaryColor = this._resolveColor(colorSpec, 0, 0.025);
    const secondaryColor =
      colorSpec === "rainbow"
        ? this._resolveColor("rainbow", 1.15, 0)
        : primaryColor.clone().offsetHSL(0.03, 0.06, 0.12);

    const splatSize = (0.68 + sizeScale * 0.52) * THREE.MathUtils.clamp(0.85 + power * 0.35, 0.85, 1.45);

    // A. Main Acrylic Starburst Splash Core (2 slightly offset layered splats for depth & richness)
    for (let layer = 0; layer < 2; layer++) {
      const tex = this.splashTextures[Math.floor(Math.random() * this.splashTextures.length)];
      const col = layer === 0 ? primaryColor : secondaryColor;
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: layer === 0 ? 0.58 : 0.72,
        map: tex,
        alphaMap: tex,
        roughness: 0.22,
        metalness: layer === 1 ? 0.28 : 0.12,
        transparent: true,
        opacity: layer === 0 ? 0.94 : 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const splat = new THREE.Mesh(this.unitPlaneGeo, mat);
      splat.quaternion.copy(this.camera.quaternion);
      splat.rotateZ(Math.random() * Math.PI * 2);

      const finalPos = impactPos
        .clone()
        .addScaledVector(this._camDir, -layer * 0.014)
        .addScaledVector(this._camRight, layer * (Math.random() - 0.5) * 0.08)
        .addScaledVector(this._camUp, layer * (Math.random() - 0.5) * 0.08);
      splat.position.copy(launchPos);

      const layerScale = splatSize * (layer === 0 ? 1.0 : 0.76);
      const targetScale = new THREE.Vector3(layerScale * (0.94 + Math.random() * 0.16), layerScale, 1);
      splat.scale.setScalar(0.06);

      group.add(splat);
      record.ownedMaterials.push(mat);
      record.popAnims.push({
        mesh: splat,
        startPos: launchPos.clone(),
        endPos: finalPos,
        targetScale,
        progress: 0,
        speed: 6.8 - layer * 0.8, // Snappy ~0.15s "啪！" impact!
        overshoot: 1.12,
      });
    }

    // B. Radiating 3D Paint Streaks & Flying Satellite Droplets + Gold Shimmer Flecks
    const dropletCount = Math.round(20 + power * 10);
    for (let i = 0; i < dropletCount; i++) {
      const isGold = Math.random() < 0.24;
      const col = isGold ? GOLD_FLECK_COLOR.clone() : this._resolveColor(colorSpec, i * 0.1, 0.05);
      const angle = Math.random() * Math.PI * 2;
      const radial = splatSize * (0.28 + Math.pow(Math.random(), 0.75) * 0.58);

      const endPos = impactPos
        .clone()
        .addScaledVector(this._camRight, Math.cos(angle) * radial + vx * 0.45)
        .addScaledVector(this._camUp, Math.sin(angle) * radial + vy * 0.45)
        .addScaledVector(this._camDir, (Math.random() - 0.5) * 0.14);
      endPos.y = Math.max(0.28, Math.min(5.2, endPos.y));

      const r = (0.011 + Math.pow(Math.random(), 1.6) * 0.036) * (0.75 + sizeScale * 0.45);
      const isStreak = !isGold && Math.random() < 0.4;

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: isGold ? 0.96 : 0.64,
        roughness: isGold ? 0.15 : 0.22,
        metalness: isGold ? 0.88 : 0.18,
        transparent: true,
        opacity: 0.92,
      });

      const drop = new THREE.Mesh(this.unitSphereGeo, mat);
      drop.position.copy(launchPos);
      drop.quaternion.copy(this.camera.quaternion);
      drop.rotateZ(angle);
      const targetScale = isStreak
        ? new THREE.Vector3(r * (2.4 + Math.random() * 1.8), r * 0.62, r * 0.5)
        : new THREE.Vector3(r * 1.15, r * 0.9, r * 0.65);
      drop.scale.setScalar(0.001);

      group.add(drop);
      record.ownedMaterials.push(mat);
      record.popAnims.push({
        mesh: drop,
        startPos: impactPos.clone(),
        endPos,
        targetScale,
        progress: -0.06 - Math.random() * 0.08, // bursts right after impact!
        speed: 4.8 + Math.random() * 2.5,
      });
    }

    // C. 2–4 Glossy Gravity Drips oozing smoothly downward and freezing in 3D space!
    const dripCount = 2 + Math.floor(Math.random() * 3);
    for (let d = 0; d < dripCount; d++) {
      const col = this._resolveColor(colorSpec, d * 0.35, 0.02);
      const offsetX = (Math.random() - 0.5) * splatSize * 0.42;
      const offsetY = -splatSize * (0.06 + Math.random() * 0.14);
      const origin = impactPos
        .clone()
        .addScaledVector(this._camRight, offsetX)
        .addScaledVector(this._camUp, offsetY)
        .addScaledVector(this._camDir, -0.008);

      const dripWidth = (0.012 + Math.random() * 0.015) * (0.8 + sizeScale * 0.4);
      const maxLen = Math.min(
        origin.y - 0.26,
        (0.22 + Math.random() * 0.36) * (0.85 + sizeScale * 0.35)
      );
      if (maxLen < 0.08) continue;

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.6,
        roughness: 0.18,
        metalness: 0.22,
        transparent: true,
        opacity: 0.9,
      });

      // Vertical glossy trail + rounded teardrop bead at bottom tip
      const trail = new THREE.Mesh(this.unitSphereGeo, mat);
      trail.position.copy(origin);
      trail.scale.set(dripWidth * 0.72, 0.001, dripWidth * 0.55);

      const tip = new THREE.Mesh(this.unitSphereGeo, mat);
      tip.position.copy(origin);
      tip.scale.set(dripWidth * 1.15, dripWidth * 1.35, dripWidth * 0.85);

      group.add(trail, tip);
      record.ownedMaterials.push(mat);
      record.drips.push({
        trail,
        tip,
        origin,
        dripWidth,
        maxLen,
        elapsed: -0.14 - Math.random() * 0.12, // Start dripping right after splat lands!
        duration: 1.35 + Math.random() * 1.0,
      });
    }

    // D. Sabrina Signature Glitter Dust Burst across the Splash Impact!
    const glitterCount = pureGlitter ? 28 : hasGlitter ? 18 : 6;
    for (let g = 0; g < glitterCount; g++) {
      const a = Math.random() * Math.PI * 2;
      const radial = splatSize * (0.04 + Math.pow(Math.random(), 0.75) * 0.62);
      const gp = impactPos
        .clone()
        .addScaledVector(this._camRight, Math.cos(a) * radial)
        .addScaledVector(this._camUp, Math.sin(a) * radial)
        .addScaledVector(this._camDir, -0.025 + (Math.random() - 0.5) * 0.08);
      gp.y = Math.max(0.28, Math.min(5.2, gp.y));
      const sz = (0.04 + Math.random() * 0.095) * (0.7 + sizeScale * 0.45);
      this._spawnGlitterSparkle(record, gp, sz, hasGlitter ? colorSpec : "glitter-gold");
    }

    this._pushStroke(record);
    return record;
  }

  // ==========================================================================
  // 4. Undo / Clear / Per-Frame Animation Update
  // ==========================================================================
  undo() {
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const rec = this.strokes[i];
      if (!rec.clearing) {
        rec.clearing = true;
        rec.clearProgress = 0;
        rec.clearSpeed = 4.6; // crisp ~0.22s undo dissolve
        // Detach if currently active
        this.activeLines.forEach((val, key) => {
          if (val === rec) this.activeLines.delete(key);
        });
        this.activeDotStrokes.forEach((val, key) => {
          if (val === rec) this.activeDotStrokes.delete(key);
        });
        this.onCountChange(this.getActiveStrokeCount());
        return true;
      }
    }
    return false;
  }

  clearAll() {
    let cleared = 0;
    this.activeLines.clear();
    this.activeDotStrokes.clear();
    for (let i = 0; i < this.strokes.length; i++) {
      const rec = this.strokes[i];
      if (!rec.clearing) {
        rec.clearing = true;
        rec.clearProgress = 0;
        rec.clearSpeed = 3.2; // silky ~0.31s dissolve
        cleared++;
      }
    }
    this.onCountChange(this.getActiveStrokeCount());
    return cleared;
  }

  update(dt, elapsedTime = 0) {
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const rec = this.strokes[i];

      // 1. Dissolve & dispose when undone or cleared
      if (rec.clearing) {
        rec.clearProgress += dt * rec.clearSpeed;
        const k = Math.max(0, 1 - rec.clearProgress);
        rec.group.position.y += dt * 0.24;
        rec.ownedMaterials.forEach((m) => {
          if (m._baseOpacity === undefined) m._baseOpacity = m.opacity;
          m.opacity = m._baseOpacity * k;
        });
        if (rec.clearProgress >= 1) {
          this._disposeStroke(rec);
          this.strokes.splice(i, 1);
        }
        continue;
      }

      // 2. Pop-in / Projectile impact animations
      for (let j = rec.popAnims.length - 1; j >= 0; j--) {
        const a = rec.popAnims[j];
        a.progress += dt * a.speed;
        if (a.progress < 0) continue;
        const p = Math.min(1, a.progress);
        // Smooth ease-out with optional elastic splat overshoot
        const ease = 1 - Math.pow(1 - p, 3);
        const overshoot = a.overshoot ? 1 + Math.sin(p * Math.PI) * (a.overshoot - 1) : 1;
        a.mesh.position.lerpVectors(a.startPos, a.endPos, ease);
        a.mesh.scale.copy(a.targetScale).multiplyScalar(Math.max(0.001, ease * overshoot));
        if (p >= 1) {
          a.mesh.position.copy(a.endPos);
          a.mesh.scale.copy(a.targetScale);
          rec.popAnims.splice(j, 1);
        }
      }

      // 3. Organic gravity drips oozing slowly downward & freezing cleanly
      for (let d = rec.drips.length - 1; d >= 0; d--) {
        const dr = rec.drips[d];
        dr.elapsed += dt;
        if (dr.elapsed < 0) continue;
        const p = Math.min(1, dr.elapsed / dr.duration);
        const ease = 1 - Math.pow(1 - p, 2.4); // starts flowing, slows smoothly, freezes!
        const curLen = Math.max(0.005, dr.maxLen * ease);

        dr.trail.scale.set(dr.dripWidth * 0.68, curLen * 0.5, dr.dripWidth * 0.5);
        dr.trail.position.set(dr.origin.x, dr.origin.y - curLen * 0.5, dr.origin.z);
        dr.tip.position.set(dr.origin.x, dr.origin.y - curLen, dr.origin.z);

        if (p >= 1) {
          rec.drips.splice(d, 1);
        }
      }

      // 4. Real-time sparkling starlight glitter twinkle (faces camera + crisp mica glints!)
      if (rec.glitters && rec.glitters.length > 0) {
        for (let g = 0; g < rec.glitters.length; g++) {
          const gl = rec.glitters[g];
          const wave = 0.5 + 0.5 * Math.sin(elapsedTime * gl.speed + gl.phase);
          const glint = Math.pow(wave, 3.2);
          const scale = gl.baseSize * (0.58 + glint * 0.85);
          gl.mesh.scale.setScalar(scale);
          gl.mesh.quaternion.copy(this.camera.quaternion);
          gl.mesh.rotateZ(gl.phase + elapsedTime * gl.spin);
          gl.mesh.material.opacity = 0.35 + glint * 0.65;
        }
      }
    }
  }
}
