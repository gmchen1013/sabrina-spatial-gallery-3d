import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ARTWORKS, PALETTE_SWATCHES, PALETTE_GROUPS, CAMERA_PRESETS } from "./artworks.js?v=12";
import { SpatialSensorHub } from "./sensors.js?v=12";
import { AirBrushEngine } from "./brushEngine.js?v=12";

// ============================================================================
// Procedural Textures (Zero external texture files needed)
// ============================================================================
function createGlowSpriteTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255, 250, 238, 1)");
  grad.addColorStop(0.28, "rgba(235, 200, 140, 0.72)");
  grad.addColorStop(0.65, "rgba(197, 155, 95, 0.16)");
  grad.addColorStop(1, "rgba(197, 155, 95, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createImpastoBumpTexture() {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  // Subtle flowing impasto brushstrokes & shimmer flecks
  for (let i = 0; i < 320; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 18 + Math.random() * 54;
    const angle = Math.sin(x * 0.03) * 0.9 + (Math.random() - 0.5) * 0.5;
    const shade = Math.floor(110 + Math.random() * 55);
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},0.35)`;
    ctx.lineWidth = 1.5 + Math.random() * 4.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * len * 0.5,
      y + Math.sin(angle) * len * 0.5 + 6,
      x + Math.cos(angle) * len,
      y + Math.sin(angle) * len
    );
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createFloorTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#c8c2ba";
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural plaster / terrazzo grain
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.5 + Math.random() * 1.6;
    const v = Math.floor(175 + Math.random() * 48);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

// ============================================================================
// Theme Presets (Stage Dark #151219  <->  Gallery Light #f5f2ed)
// ============================================================================
const THEMES = {
  stage: {
    bg: new THREE.Color(0x151219),
    fogColor: new THREE.Color(0x151219),
    fogDensity: 0.028,
    floorColor: new THREE.Color(0x1d1823),
    pillarColor: new THREE.Color(0x282130),
    plinthColor: new THREE.Color(0x231c2b),
    hemiSky: new THREE.Color(0xf6e6d4),
    hemiGround: new THREE.Color(0x2a1829),
    hemiIntensity: 0.45,
    ambientIntensity: 0.28,
    spotIntensity: 32,
    sculptureLightIntensity: 18,
    puddleOpacity: 0.24,
  },
  gallery: {
    bg: new THREE.Color(0xf5f2ed),
    fogColor: new THREE.Color(0xf5f2ed),
    fogDensity: 0.017,
    floorColor: new THREE.Color(0xeae4dc),
    pillarColor: new THREE.Color(0xfaf8f5),
    plinthColor: new THREE.Color(0xf4efe8),
    hemiSky: new THREE.Color(0xffffff),
    hemiGround: new THREE.Color(0xdccdc0),
    hemiIntensity: 1.45,
    ambientIntensity: 0.65,
    spotIntensity: 19,
    sculptureLightIntensity: 8,
    puddleOpacity: 0.14,
  },
};

// ============================================================================
// Main Application
// ============================================================================
class SabrinaSpatialGallery {
  constructor() {
    this.mount = document.getElementById("canvasMount");
    this.themeName = "stage";
    this.themeLerp = 0; // 0 = stage, 1 = gallery
    this.autoOrbit = true;
    this.brushMode = false;
    this.brushType = "acrylic"; // 'acrylic' | 'dots' | 'splash'
    this.brushSize = 1.0;       // 0.4 .. 2.0
    this.glitterMode = false;   // ✨ 亮粉撒粉特效（可疊加於任意顏料）
    this.activeSwatch = PALETTE_SWATCHES[0].hex;
    this.paletteGroupIdx = 0;
    this.spectrumOpen = false;
    this.focusedArtworkIdx = -1;
    this.hoveredArtworkIdx = -1;

    // Camera transition state
    this.isTransitioning = false;
    this.camTargetPos = new THREE.Vector3(...CAMERA_PRESETS.overview.position);
    this.camTargetLook = new THREE.Vector3(...CAMERA_PRESETS.overview.target);
    this.baseCamOffset = new THREE.Vector3();
    this.appliedSensorOffset = new THREE.Vector3();

    // Scene collections
    this.artworkEntries = [];
    this.interactiveMeshes = [];
    this.ribbons = [];
    this.isPointerPainting = false;
    this.isHandLineDrawing = false;
    this.lastDotPaintTime = 0;
    this.lastPointerNDC = new THREE.Vector2();
    this.activePointers = new Map();
    this.paintingPointerId = null;
    this.touchOrbitOverride = false;

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.clock = new THREE.Clock();

    // Reusable scratch vectors (zero per-frame GC)
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpOffset = new THREE.Vector3();
    this._axisY = new THREE.Vector3(0, 1, 0);
    this._spherical = new THREE.Spherical();

    this._initRenderer();
    this._initSceneAndLighting();
    this._buildSanctuaryArchitecture();
    this._buildArtworksRing();
    this._buildCenterDanceSculpture();
    this._buildShimmerParticles();
    this.brushEngine = new AirBrushEngine(this.scene, this.camera, () => this._syncPaintClearUI());
    this._initSensors();
    this._initUI();
    this._initEvents();

    // Start animation loop
    this._animate();

    // Fade boot overlay smoothly
    setTimeout(() => {
      const boot = document.getElementById("bootOverlay");
      if (boot) boot.classList.add("done");
    }, 450);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.mount.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.1,
      85
    );
    this.camera.position.set(...CAMERA_PRESETS.overview.position);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 15.5;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minPolarAngle = 0.24;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;

    // Immediately yield to user when they drag/zoom
    this.controls.addEventListener("start", () => {
      this.isTransitioning = false;
      this.autoOrbit = false;
      this._updateAutoOrbitUI();
    });
  }

  _initSceneAndLighting() {
    this.scene = new THREE.Scene();
    this.scene.background = THEMES.stage.bg.clone();
    this.scene.fog = new THREE.FogExp2(THEMES.stage.fogColor.getHex(), THEMES.stage.fogDensity);

    this.ambientLight = new THREE.AmbientLight(0xfff4ea, THEMES.stage.ambientIntensity);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(
      THEMES.stage.hemiSky.getHex(),
      THEMES.stage.hemiGround.getHex(),
      THEMES.stage.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    // Overhead museum ceiling key light
    this.keyDirLight = new THREE.DirectionalLight(0xfff0dc, 0.85);
    this.keyDirLight.position.set(4.5, 11, 5.5);
    this.keyDirLight.castShadow = true;
    this.keyDirLight.shadow.mapSize.set(1024, 1024);
    this.keyDirLight.shadow.camera.near = 1;
    this.keyDirLight.shadow.camera.far = 28;
    const d = 11;
    this.keyDirLight.shadow.camera.left = -d;
    this.keyDirLight.shadow.camera.right = d;
    this.keyDirLight.shadow.camera.top = d;
    this.keyDirLight.shadow.camera.bottom = -d;
    this.keyDirLight.shadow.bias = -0.0005;
    this.scene.add(this.keyDirLight);

    // Warm golden light radiating from central sculpture
    this.sculptureLight = new THREE.PointLight(0xe5b979, THEMES.stage.sculptureLightIntensity, 14, 1.8);
    this.sculptureLight.position.set(0, 2.25, 0);
    this.scene.add(this.sculptureLight);

    // Interactive sensor/cursor museum shimmer light (reveals acrylic relief!)
    this.cursorLight = new THREE.PointLight(0xffe1b8, 6.5, 11, 1.7);
    this.cursorLight.position.set(0, 2.4, 3.2);
    this.scene.add(this.cursorLight);
  }

  _buildSanctuaryArchitecture() {
    const floorTex = createFloorTexture();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xc59b5f,
      metalness: 0.82,
      roughness: 0.28,
    });

    // Polished circular sanctuary floor
    this.floorMat = new THREE.MeshStandardMaterial({
      color: THEMES.stage.floorColor.clone(),
      map: floorTex,
      roughness: 0.42,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(19, 80), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Concentric brass/champagne-gold inlaid sanctuary rings
    [2.15, 5.2, 7.35, 9.45].forEach((radius, idx) => {
      const width = idx === 0 || idx === 2 ? 0.045 : 0.024;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - width, radius + width, 96),
        goldMat
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.006;
      this.scene.add(ring);
    });

    // Central circular plinth
    this.plinthMat = new THREE.MeshStandardMaterial({
      color: THEMES.stage.plinthColor.clone(),
      roughness: 0.48,
      metalness: 0.12,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.92, 0.2, 64), this.plinthMat);
    plinth.position.y = 0.1;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.scene.add(plinth);

    const plinthHalo = new THREE.Mesh(new THREE.TorusGeometry(1.73, 0.022, 12, 80), goldMat);
    plinthHalo.rotation.x = Math.PI / 2;
    plinthHalo.position.y = 0.205;
    this.scene.add(plinthHalo);

    // Outer architectural colonnade (12 slender gallery columns + upper cornice)
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: THEMES.stage.pillarColor.clone(),
      roughness: 0.65,
      metalness: 0.08,
    });

    const colRadius = 9.45;
    const colCount = 12;
    for (let i = 0; i < colCount; i++) {
      const angle = (i / colCount) * Math.PI * 2 + Math.PI / 12;
      const x = Math.cos(angle) * colRadius;
      const z = Math.sin(angle) * colRadius;

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 5.8, 24), this.pillarMat);
      col.position.set(x, 2.9, z);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);

      // Gold collar bands
      const collarBottom = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 10, 24), goldMat);
      collarBottom.rotation.x = Math.PI / 2;
      collarBottom.position.set(x, 0.14, z);
      this.scene.add(collarBottom);

      const collarTop = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 10, 24), goldMat);
      collarTop.rotation.x = Math.PI / 2;
      collarTop.position.set(x, 5.62, z);
      this.scene.add(collarTop);
    }

    // Upper cornice halo & lighting track rail
    const cornice = new THREE.Mesh(new THREE.TorusGeometry(colRadius, 0.13, 16, 110), this.pillarMat);
    cornice.rotation.x = Math.PI / 2;
    cornice.position.y = 5.8;
    this.scene.add(cornice);

    const trackRail = new THREE.Mesh(new THREE.TorusGeometry(6.1, 0.032, 12, 96), goldMat);
    trackRail.rotation.x = Math.PI / 2;
    trackRail.position.y = 5.05;
    this.scene.add(trackRail);
  }

  _buildArtworksRing() {
    const loader = new THREE.TextureLoader();
    const bumpTex = createImpastoBumpTexture();
    const glowTex = createGlowSpriteTexture();

    const frameGoldMat = new THREE.MeshStandardMaterial({
      color: 0xc59b5f,
      metalness: 0.82,
      roughness: 0.28,
    });
    const stretcherMat = new THREE.MeshStandardMaterial({
      color: 0x262028,
      roughness: 0.72,
      metalness: 0.1,
    });
    const backingMat = new THREE.MeshStandardMaterial({
      color: 0x18141c,
      roughness: 0.85,
    });

    const ringRadius = 7.35;
    const canvasW = 1.84;
    const canvasH = 2.3; // 4:5 ratio matching 80x100cm

    ARTWORKS.forEach((art, idx) => {
      // Place index 0 straight ahead (-Z) and distribute clockwise
      const angle = -Math.PI / 2 + (idx / ARTWORKS.length) * Math.PI * 2;
      const x = Math.cos(angle) * ringRadius;
      const z = Math.sin(angle) * ringRadius;
      const centerY = 2.18;

      const group = new THREE.Group();
      group.position.set(x, centerY, z);
      group.lookAt(0, centerY, 0);

      // Subtle architectural floating pedestal backing
      const backPlate = new THREE.Mesh(
        new THREE.BoxGeometry(canvasW + 0.14, canvasH + 0.14, 0.045),
        backingMat
      );
      backPlate.position.z = -0.05;
      backPlate.castShadow = true;
      group.add(backPlate);

      // Champagne-gold floating gallery frame bars
      const frameDepth = 0.1;
      const barThick = 0.036;
      const outerW = canvasW + 0.18;
      const outerH = canvasH + 0.18;

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(outerW, barThick, frameDepth), frameGoldMat);
      topBar.position.set(0, outerH / 2 - barThick / 2, -0.01);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(outerW, barThick, frameDepth), frameGoldMat);
      botBar.position.set(0, -outerH / 2 + barThick / 2, -0.01);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barThick, outerH, frameDepth), frameGoldMat);
      leftBar.position.set(-outerW / 2 + barThick / 2, 0, -0.01);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barThick, outerH, frameDepth), frameGoldMat);
      rightBar.position.set(outerW / 2 - barThick / 2, 0, -0.01);
      group.add(topBar, botBar, leftBar, rightBar);

      // Stretcher canvas volume
      const stretcher = new THREE.Mesh(
        new THREE.BoxGeometry(canvasW, canvasH, 0.065),
        stretcherMat
      );
      stretcher.position.z = 0.005;
      stretcher.castShadow = true;
      group.add(stretcher);

      // Artwork front surface with acrylic impasto micro-relief
      const artTex = loader.load(art.image);
      artTex.colorSpace = THREE.SRGBColorSpace;
      artTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

      const canvasMat = new THREE.MeshStandardMaterial({
        map: artTex,
        bumpMap: bumpTex,
        bumpScale: 0.016,
        roughness: 0.36,
        metalness: 0.08,
      });

      const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(canvasW, canvasH), canvasMat);
      canvasMesh.position.z = 0.04;
      canvasMesh.userData = { artworkIndex: idx };
      group.add(canvasMesh);
      this.interactiveMeshes.push(canvasMesh);

      // Subtle hover/focus golden aura outline behind frame
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(art.accentHex),
        transparent: true,
        opacity: 0.0,
      });
      const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(outerW + 0.16, outerH + 0.16), haloMat);
      haloPlane.position.z = -0.075;
      group.add(haloPlane);

      // Suspended gallery track spotlight aimed at canvas
      const spotPos = new THREE.Vector3(Math.cos(angle) * 6.05, 5.0, Math.sin(angle) * 6.05);
      const spot = new THREE.SpotLight(art.lightTint, THEMES.stage.spotIntensity, 12, Math.PI / 5.2, 0.62, 1.5);
      spot.position.copy(spotPos);
      spot.target.position.set(x, centerY - 0.1, z);
      this.scene.add(spot);
      this.scene.add(spot.target);

      // Tiny fixture housing on track rail
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.2, 16), backingMat);
      fixture.position.copy(spotPos);
      fixture.lookAt(x, centerY, z);
      fixture.rotateX(Math.PI / 2);
      this.scene.add(fixture);

      // Soft light pool on floor underneath artwork
      const puddleMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        color: new THREE.Color(art.accentHex),
        transparent: true,
        opacity: THEMES.stage.puddleOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const puddle = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(x, 0.015, z);
      this.scene.add(puddle);

      this.scene.add(group);

      // Precompute ideal camera vantage point right in front of this canvas
      const inward = new THREE.Vector3(-x, 0, -z).normalize();
      const viewPos = new THREE.Vector3(x, centerY - 0.04, z).addScaledVector(inward, 3.25);
      const lookPos = new THREE.Vector3(x, centerY - 0.02, z);

      this.artworkEntries.push({
        art,
        group,
        canvasMesh,
        haloMat,
        spot,
        puddleMat,
        viewPos,
        lookPos,
        baseY: centerY,
      });
    });
  }

  // ==========================================================================
  // Centerpiece: "以身體作為畫筆" Kinetic 3D Dance-Paint Ribbon Sculpture
  // ==========================================================================
  _buildCenterDanceSculpture() {
    this.sculptureGroup = new THREE.Group();
    this.scene.add(this.sculptureGroup);

    const ribbonSpecs = [
      { color: 0x8a3d58, emissive: 0x451829, phase: 0.0, radius: 0.72, turns: 1.85, width: 0.19, speed: 0.65 },
      { color: 0xe66aa0, emissive: 0x5c1d39, phase: 1.25, radius: 0.88, turns: 1.55, width: 0.16, speed: 0.55 },
      { color: 0x8387e0, emissive: 0x262961, phase: 2.52, radius: 0.64, turns: 2.05, width: 0.15, speed: 0.72 },
      { color: 0xf2a568, emissive: 0x5c3214, phase: 3.78, radius: 0.96, turns: 1.45, width: 0.17, speed: 0.48 },
      { color: 0xd8b170, emissive: 0x5c4318, phase: 5.02, radius: 0.52, turns: 2.35, width: 0.11, speed: 0.84 },
    ];

    const segs = 96;
    ribbonSpecs.forEach((spec) => {
      const positions = new Float32Array((segs + 1) * 2 * 3);
      const indices = [];
      for (let i = 0; i < segs; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);

      const mat = new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.emissive,
        emissiveIntensity: 0.65,
        roughness: 0.24,
        metalness: 0.42,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      });

      const mesh = new THREE.Mesh(geo, mat);
      this.sculptureGroup.add(mesh);
      this.ribbons.push({ mesh, geo, mat, spec, segs });
    });

    // Subtle luminous core orb inside the dance ribbons
    const coreGeo = new THREE.IcosahedronGeometry(0.32, 2);
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0xfbe9cf,
      emissive: 0xc59b5f,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.65,
      wireframe: true,
      transparent: true,
      opacity: 0.52,
    });
    this.coreOrb = new THREE.Mesh(coreGeo, this.coreMat);
    this.coreOrb.position.y = 2.05;
    this.sculptureGroup.add(this.coreOrb);

    this._updateDanceRibbons(0, 0, 0, 0);
  }

  _updateDanceRibbons(t, bass, mid, motionEnergy) {
    const energyBoost = 1 + bass * 0.65 + motionEnergy * 0.85;
    const twistExtra = mid * 0.6 + motionEnergy * 0.7;

    this.ribbons.forEach((r) => {
      const { geo, spec, segs, mat } = r;
      const pos = geo.attributes.position.array;

      mat.emissiveIntensity = 0.55 + bass * 0.95 + motionEnergy * 0.8;

      for (let i = 0; i <= segs; i++) {
        const u = i / segs; // 0 -> 1 bottom to top
        const envelope = Math.sin(u * Math.PI); // tapers cleanly at bottom & top
        const y = 0.36 + u * 3.48;

        const theta =
          spec.phase +
          u * Math.PI * 2 * spec.turns +
          t * spec.speed * (0.75 + motionEnergy * 0.55) +
          Math.sin(u * 6.0 - t * 1.4) * 0.25 * energyBoost;

        const radialWave =
          spec.radius *
          (0.32 + 0.78 * Math.pow(envelope, 0.72)) *
          (1 + Math.sin(u * 8.0 - t * 2.1 + spec.phase) * 0.14 * energyBoost) +
          twistExtra * 0.18 * envelope;

        const cx = Math.cos(theta) * radialWave;
        const cz = Math.sin(theta) * radialWave;

        const halfW = spec.width * (0.28 + 0.88 * envelope) * (1 + mid * 0.35);
        const tilt = Math.sin(u * 5 + t + spec.phase) * 0.45;
        const nx = Math.cos(theta) * halfW * Math.cos(tilt);
        const ny = halfW * Math.sin(tilt) + halfW * 0.55;
        const nz = Math.sin(theta) * halfW * Math.cos(tilt);

        const idx = i * 6;
        pos[idx] = cx - nx;
        pos[idx + 1] = y - ny;
        pos[idx + 2] = cz - nz;

        pos[idx + 3] = cx + nx;
        pos[idx + 4] = y + ny;
        pos[idx + 5] = cz + nz;
      }

      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    });

    if (this.coreOrb) {
      const s = 1 + bass * 0.38 + motionEnergy * 0.25 + Math.sin(t * 2.2) * 0.05;
      this.coreOrb.scale.setScalar(s);
      this.coreOrb.rotation.y = t * 0.45;
      this.coreOrb.rotation.x = t * 0.28;
      this.coreMat.emissiveIntensity = 0.8 + bass * 1.3 + motionEnergy * 0.9;
    }
  }

  // ==========================================================================
  // Floating Gold-Dust & Pigment Shimmer Particles
  // ==========================================================================
  _buildShimmerParticles() {
    const count = 1100;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const meta = new Float32Array(count * 3); // radius, angle, speed

    const palette = [
      new THREE.Color(0xe6c387), // champagne gold
      new THREE.Color(0xf7ead4), // warm pearl
      new THREE.Color(0xd96e9a), // rose magenta
      new THREE.Color(0x9a9ee8), // lavender
      new THREE.Color(0x8a3d58), // plum
    ];

    for (let i = 0; i < count; i++) {
      const r = 0.8 + Math.pow(Math.random(), 0.72) * 8.4;
      const a = Math.random() * Math.PI * 2;
      const y = 0.2 + Math.random() * 5.2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(a) * r;

      meta[i * 3] = r;
      meta[i * 3 + 1] = a;
      meta[i * 3 + 2] = 0.12 + Math.random() * 0.38;

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.particleGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.particleMeta = meta;

    this.particleMat = new THREE.PointsMaterial({
      size: 0.14,
      map: createGlowSpriteTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.particles = new THREE.Points(this.particleGeo, this.particleMat);
    this.scene.add(this.particles);
  }

  _updateShimmerParticles(dt, t, audioOverall, motionEnergy) {
    const pos = this.particleGeo.attributes.position.array;
    const count = pos.length / 3;
    const swirlSpeed = 0.12 + audioOverall * 0.45 + motionEnergy * 0.65;
    const riseSpeed = 0.15 + audioOverall * 0.42 + motionEnergy * 0.55;

    for (let i = 0; i < count; i++) {
      const r = this.particleMeta[i * 3];
      let a = this.particleMeta[i * 3 + 1];
      const sp = this.particleMeta[i * 3 + 2];

      a += dt * swirlSpeed * sp;
      this.particleMeta[i * 3 + 1] = a;

      let y = pos[i * 3 + 1] + dt * riseSpeed * sp;
      if (y > 5.5) y = 0.18;

      const breathe = r * (1 + Math.sin(t * 0.9 + i * 0.1) * 0.03 + audioOverall * 0.07);
      pos[i * 3] = Math.cos(a) * breathe;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(a) * breathe;
    }
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleMat.size = 0.12 + audioOverall * 0.09 + motionEnergy * 0.07;
  }

  // ==========================================================================
  // 3D Multi-Brush Painting, Multi-Group Color Studio, Undo & Clear
  // ==========================================================================
  _getActivePaintCount() {
    return this.brushEngine ? this.brushEngine.getActiveStrokeCount() : 0;
  }

  _syncControlsForBrushMode() {
    if (!this.controls) return;
    if (!this.brushMode || this.brushType === "orbit") {
      this.controls.enabled = true;
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      };
    } else if (this.touchOrbitOverride) {
      // Mobile 2-finger rotate/pinch-zoom seamlessly while Brush Mode stays ON!
      this.controls.enabled = true;
      this.controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      };
    } else {
      // Desktop: Left-drag paints, wheel zooms, right-drag orbits!
      // Mobile: 1-finger paints (controls disabled during single touch)
      this.controls.enabled = true;
      this.controls.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      this.controls.touches = {
        ONE: null,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      };
    }
  }

  setBrushType(type, silent = false) {
    if (!["acrylic", "dots", "splash", "orbit"].includes(type)) return;
    this.brushType = type;
    document.querySelectorAll("[data-brush]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.brush === type);
    });
    const isOrbit = type === "orbit";
    this.mount.classList.toggle("brush-mode", this.brushMode && !isOrbit);
    if (this.brushMode) {
      if (isOrbit && this.isHandLineDrawing) {
        this.brushEngine.endLineStroke("hand");
        this.isHandLineDrawing = false;
      }
      this.sensors.setPaintingMode(!isOrbit);
      this._syncControlsForBrushMode();
    }
    if (!silent) {
      const labels = {
        acrylic: "🖌️ 壓克力油畫筆：濃郁不透明厚塗＋3D 立體浮雕光澤筆觸",
        dots: "✨ 潑灑點點：輕點或滑動灑出霧光顏料與金粉",
        splash: "💥 潑漆 Splash：點擊或輕甩畫面，體驗飛射砸開＋自然垂滴",
        orbit: "🧭 轉視角模式：單指拖曳或張掌手勢自由挪動 3D 藝廊，換角度後再點畫筆繼續揮灑！",
      };
      this.showToast(labels[type]);
    }
  }

  setBrushSize(val) {
    this.brushSize = THREE.MathUtils.clamp(Number(val) || 1.0, 0.4, 2.0);
    const dot = document.getElementById("brushSizeDot");
    if (dot) {
      const px = Math.round(5 + this.brushSize * 7.5);
      dot.style.width = `${px}px`;
      dot.style.height = `${px}px`;
    }
  }

  setGlitterMode(on, silent = false) {
    this.glitterMode = Boolean(on);
    const btn = document.getElementById("glitterToggleBtn");
    if (btn) {
      btn.classList.toggle("active", this.glitterMode);
      btn.setAttribute("aria-pressed", String(this.glitterMode));
    }
    if (!silent) {
      this.showToast(
        this.glitterMode
          ? "✨ 亮粉特效已開啟：任意顏色與筆觸皆會閃耀立體星光亮粉！"
          : "已關閉額外亮粉疊加（仍可直接選取專屬亮粉色票）"
      );
    }
  }

  setActiveColor(hex, customFromSpectrum = false) {
    this.activeSwatch = hex;

    // Update size dot preview color
    const dot = document.getElementById("brushSizeDot");
    if (dot) {
      if (hex === "rainbow") {
        dot.style.background = "conic-gradient(#8a3d58, #e56a9f, #f2a568, #d6ad6e, #8b8ee6, #8a3d58)";
      } else if (hex === "glitter-gold") {
        dot.style.background = "radial-gradient(circle at 30% 30%, #fff9e6, #f5cf7a, #c8943e)";
      } else if (hex === "glitter-aurora") {
        dot.style.background = "radial-gradient(circle at 30% 30%, #ffffff, #ffd4ec, #b8ceff)";
      } else {
        dot.style.background = hex;
      }
    }

    // Highlight matching swatches in both studio & left drawer
    document.querySelectorAll(".studio-swatch, .swatch-btn").forEach((el) => {
      el.classList.toggle("active", !customFromSpectrum && el.dataset.hex === hex);
    });

    // Update spectrum button center ring color when custom color selected
    const specBtn = document.getElementById("spectrumToggleBtn");
    if (specBtn) {
      specBtn.classList.toggle("active", customFromSpectrum || this.spectrumOpen);
      const ring = specBtn.querySelector(".spectrum-ring");
      if (ring && hex !== "rainbow" && hex !== "glitter-gold" && hex !== "glitter-aurora") {
        ring.style.background = hex;
      }
    }
  }

  _syncPaintClearUI() {
    const activeCount = this._getActivePaintCount();
    const headerBtn = document.getElementById("headerClearBrushBtn");
    const countEl = document.getElementById("headerPaintCount");
    const drawerBtn = document.getElementById("clearBrushBtn");
    const undoBtn = document.getElementById("brushUndoBtn");
    const studioClearBtn = document.getElementById("brushStudioClearBtn");

    if (headerBtn) {
      const shouldShow = this.brushMode || activeCount > 0;
      headerBtn.classList.toggle("hidden", !shouldShow);
      headerBtn.classList.toggle("has-paint", activeCount > 0);
      headerBtn.classList.toggle("is-empty", activeCount === 0);
    }
    if (countEl) {
      countEl.textContent = String(activeCount);
    }
    if (drawerBtn) {
      drawerBtn.textContent = activeCount > 0 ? `清除潑畫 (${activeCount})` : "清除潑畫 (C)";
    }
    if (undoBtn) {
      undoBtn.disabled = activeCount === 0;
    }
    if (studioClearBtn) {
      studioClearBtn.disabled = activeCount === 0;
    }
    this._syncQuickStartGuide();
  }

  _syncQuickStartGuide() {
    const s1 = document.getElementById("guideStep1");
    const s2 = document.getElementById("guideStep2");
    const s3 = document.getElementById("guideStep3");
    if (!s1 || !s2 || !s3) return;

    const webcamOn = Boolean(this.sensors && this.sensors.webcamActive);
    const gyroOn = Boolean(this.sensors && this.sensors.state && this.sensors.state.gyroActive);
    const step1Done = webcamOn || gyroOn;
    const step2Done = Boolean(this.brushMode);
    const paintCount = this._getActivePaintCount();
    const step3Done = paintCount > 0;

    const applyStep = (el, numElId, defaultNum, subElId, doneText, idleText, isDone, isNext) => {
      el.classList.toggle("is-done", isDone);
      el.classList.toggle("is-next", !isDone && isNext);
      const numEl = document.getElementById(numElId);
      if (numEl) numEl.textContent = isDone ? "✓" : defaultNum;
      const subEl = document.getElementById(subElId);
      if (subEl) subEl.textContent = isDone ? doneText : idleText;
    };

    const s1DoneLabel = webcamOn && gyroOn ? "鏡頭+陀螺儀" : webcamOn ? "鏡頭就緒" : "陀螺儀就緒";
    applyStep(s1, "guideNum1", "①", "guideSub1", s1DoneLabel, "鏡頭 / 陀螺儀", step1Done, !step1Done && !step2Done);
    applyStep(s2, "guideNum2", "②", "guideSub2", "創作工具已開", "油畫 · 亮粉 · 色盤", step2Done, !step2Done && step1Done);
    applyStep(s3, "guideNum3", "③", "guideSub3", `已畫 ${paintCount} 筆`, "空中或觸控作畫", step3Done, step2Done && !step3Done);

    const progressEl = document.getElementById("guideProgressText");
    if (progressEl) {
      const completed = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0);
      progressEl.textContent = completed === 3 ? "✨ 全步驟就緒" : `進度 ${completed} / 3`;
    }
  }

  undoLastStroke() {
    const ok = this.brushEngine.undo();
    if (ok) {
      this.showToast("↶ 已復原上一筆");
    } else {
      this.showToast("目前沒有可復原的筆觸");
    }
  }

  clearPaintTrails() {
    const cleared = this.brushEngine.clearAll();
    if (cleared > 0) {
      this.showToast("✨ 已清除全部空中潑畫");
    } else {
      this.showToast("目前空中沒有潑畫筆觸");
    }
  }

  // ==========================================================================
  // Floating Brush Studio + 3-Group Swipeable Swatches + 2D Color Spectrum
  // ==========================================================================
  _initBrushStudioUI() {
    // 1. Brush type buttons
    document.querySelectorAll("[data-brush]").forEach((btn) => {
      btn.addEventListener("click", () => this.setBrushType(btn.dataset.brush));
    });

    // 2. Brush size slider
    const sizeSlider = document.getElementById("brushSizeSlider");
    if (sizeSlider) {
      sizeSlider.addEventListener("input", (e) => this.setBrushSize(e.target.value));
      this.setBrushSize(sizeSlider.value);
    }

    // 3. Undo, Clear & ✨ Glitter Overlay toggle
    const undoBtn = document.getElementById("brushUndoBtn");
    if (undoBtn) undoBtn.addEventListener("click", () => this.undoLastStroke());
    const studioClearBtn = document.getElementById("brushStudioClearBtn");
    if (studioClearBtn) studioClearBtn.addEventListener("click", () => this.clearPaintTrails());
    const glitterBtn = document.getElementById("glitterToggleBtn");
    if (glitterBtn) glitterBtn.addEventListener("click", () => this.setGlitterMode(!this.glitterMode));

    // 4. 2D Color Spectrum Canvas (Horizontal Hue x Vertical White->Vivid->Black)
    const popover = document.getElementById("spectrumPopover");
    const specToggleBtn = document.getElementById("spectrumToggleBtn");
    const specCloseBtn = document.getElementById("spectrumCloseBtn");
    const specWrap = document.getElementById("spectrumCanvasWrap");
    const specCanvas = document.getElementById("spectrumCanvas");
    const specReticle = document.getElementById("spectrumReticle");
    const specTeardrop = document.getElementById("spectrumTeardrop");

    const drawSpectrumCanvas = () => {
      if (!specCanvas) return;
      const ctx = specCanvas.getContext("2d");
      const w = specCanvas.width;
      const h = specCanvas.height;

      // Horizontal 360-degree hue rainbow
      const hueGrad = ctx.createLinearGradient(0, 0, w, 0);
      hueGrad.addColorStop(0.0, "#ff2a55");
      hueGrad.addColorStop(0.16, "#ff9500");
      hueGrad.addColorStop(0.32, "#ffe033");
      hueGrad.addColorStop(0.48, "#2ed573");
      hueGrad.addColorStop(0.64, "#1e90ff");
      hueGrad.addColorStop(0.8, "#8b5cf6");
      hueGrad.addColorStop(0.92, "#ff4da6");
      hueGrad.addColorStop(1.0, "#ff2a55");
      ctx.fillStyle = hueGrad;
      ctx.fillRect(0, 0, w, h);

      // Vertical overlay: Top pure white -> middle vivid -> bottom deep black
      const lightGrad = ctx.createLinearGradient(0, 0, 0, h);
      lightGrad.addColorStop(0.0, "rgba(255,255,255,0.98)");
      lightGrad.addColorStop(0.44, "rgba(255,255,255,0)");
      lightGrad.addColorStop(0.56, "rgba(0,0,0,0)");
      lightGrad.addColorStop(1.0, "rgba(0,0,0,0.96)");
      ctx.fillStyle = lightGrad;
      ctx.fillRect(0, 0, w, h);
    };
    drawSpectrumCanvas();

    const sampleSpectrumAtClient = (clientX, clientY) => {
      if (!specWrap || !specCanvas) return null;
      const rect = specWrap.getBoundingClientRect();
      const u = THREE.MathUtils.clamp((clientX - rect.left) / rect.width, 0.002, 0.998);
      const v = THREE.MathUtils.clamp((clientY - rect.top) / rect.height, 0.002, 0.998);

      const ctx = specCanvas.getContext("2d");
      const px = Math.min(specCanvas.width - 1, Math.max(0, Math.floor(u * specCanvas.width)));
      const py = Math.min(specCanvas.height - 1, Math.max(0, Math.floor(v * specCanvas.height)));
      const data = ctx.getImageData(px, py, 1, 1).data;
      const hex =
        "#" +
        [data[0], data[1], data[2]]
          .map((n) => n.toString(16).padStart(2, "0"))
          .join("");

      if (specReticle) {
        specReticle.style.left = `${u * 100}%`;
        specReticle.style.top = `${v * 100}%`;
        specReticle.style.background = hex;
      }
      if (specTeardrop) {
        specTeardrop.style.left = `${Math.min(92, Math.max(8, u * 100))}%`;
        specTeardrop.style.top = `${v * rect.height + 10}px`;
        specTeardrop.style.background = hex;
        specTeardrop.classList.add("show");
      }
      this.setActiveColor(hex, true);
      return hex;
    };

    const setSpectrumOpen = (open) => {
      this.spectrumOpen = Boolean(open);
      if (popover) popover.classList.toggle("hidden", !this.spectrumOpen);
      if (specToggleBtn) specToggleBtn.classList.toggle("active", this.spectrumOpen);
      if (!this.spectrumOpen && specTeardrop) specTeardrop.classList.remove("show");
    };
    this._setSpectrumOpen = setSpectrumOpen;

    if (specToggleBtn) {
      specToggleBtn.addEventListener("click", () => setSpectrumOpen(!this.spectrumOpen));
    }
    if (specCloseBtn) {
      specCloseBtn.addEventListener("click", () => setSpectrumOpen(false));
    }

    let specDragging = false;
    if (specWrap) {
      specWrap.addEventListener("pointerdown", (e) => {
        specDragging = true;
        specWrap.setPointerCapture(e.pointerId);
        sampleSpectrumAtClient(e.clientX, e.clientY);
      });
      specWrap.addEventListener("pointermove", (e) => {
        if (specDragging) sampleSpectrumAtClient(e.clientX, e.clientY);
      });
      const finishSpecDrag = () => {
        if (!specDragging) return;
        specDragging = false;
        if (specTeardrop) specTeardrop.classList.remove("show");
      };
      specWrap.addEventListener("pointerup", finishSpecDrag);
      specWrap.addEventListener("pointercancel", finishSpecDrag);
    }

    // 5. 3-Group Swipeable Swatch Strip + Long-Press to Open Spectrum
    const swatchRow = document.getElementById("studioSwatchRow");
    const viewport = document.getElementById("studioSwatchViewport");
    const pagerDots = document.getElementById("palettePagerDots");
    const groupLabel = document.getElementById("paletteGroupLabel");

    const renderPaletteGroup = (idx) => {
      const safeIdx = ((idx % PALETTE_GROUPS.length) + PALETTE_GROUPS.length) % PALETTE_GROUPS.length;
      this.paletteGroupIdx = safeIdx;
      const group = PALETTE_GROUPS[safeIdx];

      if (swatchRow) {
        swatchRow.innerHTML = "";
        group.swatches.forEach((sw) => {
          const btn = document.createElement("button");
          btn.type = "button";
          const specialCls = sw.special ? sw.special : "";
          btn.className = `studio-swatch ${specialCls} ${this.activeSwatch === sw.hex ? "active" : ""}`;
          btn.dataset.hex = sw.hex;
          if (!sw.special) btn.style.background = sw.hex;
          btn.title = `${sw.label}（長按開啟全彩光譜）`;
          btn.setAttribute("aria-label", sw.label);

          // Tap to pick swatch; Long-press (320ms) to open 2D Color Spectrum!
          let holdTimer = null;
          let longPressed = false;
          let wasSwiped = false;
          let downX = 0;
          let downY = 0;

          btn.addEventListener("pointerdown", (e) => {
            longPressed = false;
            wasSwiped = false;
            downX = e.clientX;
            downY = e.clientY;
            clearTimeout(holdTimer);
            holdTimer = setTimeout(() => {
              longPressed = true;
              setSpectrumOpen(true);
              this.showToast("🌈 已開啟光譜選色：滑動挑選任意顏色");
            }, 320);
          });
          btn.addEventListener("pointermove", (e) => {
            if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) {
              wasSwiped = true;
              if (holdTimer) {
                clearTimeout(holdTimer);
                holdTimer = null;
              }
            }
          });
          const clearHold = () => {
            clearTimeout(holdTimer);
            holdTimer = null;
          };
          btn.addEventListener("pointerup", clearHold);
          btn.addEventListener("pointercancel", clearHold);
          btn.addEventListener("click", () => {
            if (longPressed || wasSwiped) return;
            setSpectrumOpen(false);
            this.setActiveColor(sw.hex, false);
          });

          swatchRow.appendChild(btn);
        });
      }

      if (pagerDots) {
        pagerDots.innerHTML = "";
        PALETTE_GROUPS.forEach((g, i) => {
          const dot = document.createElement("button");
          dot.type = "button";
          dot.className = `pager-dot ${i === safeIdx ? "active" : ""}`;
          dot.title = g.label;
          dot.setAttribute("aria-label", g.label);
          dot.addEventListener("click", () => renderPaletteGroup(i));
          pagerDots.appendChild(dot);
        });
      }

      if (groupLabel) {
        groupLabel.textContent = `${group.label} · 長按色票開光譜 · 雙指可轉 3D 視角`;
      }
    };

    const prevBtn = document.getElementById("palettePrevBtn");
    const nextBtn = document.getElementById("paletteNextBtn");
    if (prevBtn) prevBtn.addEventListener("click", () => renderPaletteGroup(this.paletteGroupIdx - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => renderPaletteGroup(this.paletteGroupIdx + 1));

    // Horizontal swipe gesture on the swatch strip to flip between the 3 groups!
    if (viewport) {
      let swipeStartX = null;
      viewport.addEventListener("pointerdown", (e) => {
        swipeStartX = e.clientX;
      });
      viewport.addEventListener("pointerup", (e) => {
        if (swipeStartX === null) return;
        const dx = e.clientX - swipeStartX;
        swipeStartX = null;
        if (Math.abs(dx) > 42) {
          renderPaletteGroup(this.paletteGroupIdx + (dx < 0 ? 1 : -1));
        }
      });
      viewport.addEventListener("pointercancel", () => {
        swipeStartX = null;
      });
    }

    renderPaletteGroup(0);
    this.setActiveColor(this.activeSwatch, false);
  }

  // ==========================================================================
  // Camera Choreography & Artwork Focus
  // ==========================================================================
  flyToPreset(presetKey) {
    const p = CAMERA_PRESETS[presetKey];
    if (!p) return;
    this.focusedArtworkIdx = -1;
    this.camTargetPos.set(...p.position);
    this.camTargetLook.set(...p.target);
    this.isTransitioning = true;
    this.autoOrbit = presetKey === "overview" || presetKey === "sculpture";
    this._hidePlacard();
    this._updateDockActive(presetKey);
    this._updateAutoOrbitUI();
  }

  focusArtwork(idx) {
    const safeIdx = ((idx % ARTWORKS.length) + ARTWORKS.length) % ARTWORKS.length;
    const entry = this.artworkEntries[safeIdx];
    if (!entry) return;

    this.focusedArtworkIdx = safeIdx;
    this.camTargetPos.copy(entry.viewPos);
    this.camTargetLook.copy(entry.lookPos);
    this.isTransitioning = true;
    this.autoOrbit = false;
    this._showPlacard(entry.art, safeIdx);
    this._updateDockActive(`art-${safeIdx}`);
    this._updateAutoOrbitUI();
  }

  stepArtwork(dir) {
    if (this.focusedArtworkIdx < 0) {
      this.focusArtwork(dir > 0 ? 0 : ARTWORKS.length - 1);
    } else {
      this.focusArtwork(this.focusedArtworkIdx + dir);
    }
  }

  setTheme(themeName) {
    this.themeName = themeName === "gallery" ? "gallery" : "stage";
    document.body.dataset.theme = this.themeName;
    const btn = document.getElementById("themeToggleBtn");
    if (btn) {
      btn.innerHTML =
        this.themeName === "stage"
          ? `<span class="dot"></span><span>🌙</span><span class="label-text">沉浸劇場黑</span>`
          : `<span class="dot"></span><span>☀️</span><span class="label-text">藝廊宣紙白</span>`;
      btn.classList.toggle("gold-active", this.themeName === "gallery");
    }
    this.showToast(
      this.themeName === "stage"
        ? "🌙 切換至「沉浸劇場黑」光影空間"
        : "☀️ 切換至「藝廊宣紙白」美術館空間"
    );
  }

  _applyThemeInterpolation(dt) {
    const target = this.themeName === "gallery" ? 1 : 0;
    this.themeLerp += (target - this.themeLerp) * Math.min(1, dt * 4.5);
    const k = this.themeLerp;

    const a = THEMES.stage;
    const b = THEMES.gallery;

    this.scene.background.copy(a.bg).lerp(b.bg, k);
    this.scene.fog.color.copy(a.fogColor).lerp(b.fogColor, k);
    this.scene.fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, k);

    this.floorMat.color.copy(a.floorColor).lerp(b.floorColor, k);
    this.pillarMat.color.copy(a.pillarColor).lerp(b.pillarColor, k);
    this.plinthMat.color.copy(a.plinthColor).lerp(b.plinthColor, k);

    this.hemiLight.color.copy(a.hemiSky).lerp(b.hemiSky, k);
    this.hemiLight.groundColor.copy(a.hemiGround).lerp(b.hemiGround, k);
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, k);
    this.ambientLight.intensity = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, k);

    const spotBase = THREE.MathUtils.lerp(a.spotIntensity, b.spotIntensity, k);
    const puddleOp = THREE.MathUtils.lerp(a.puddleOpacity, b.puddleOpacity, k);
    this.artworkEntries.forEach((entry, idx) => {
      const focusBoost = idx === this.focusedArtworkIdx ? 1.35 : 1.0;
      entry.spot.intensity = spotBase * focusBoost;
      entry.puddleMat.opacity = puddleOp * (idx === this.focusedArtworkIdx ? 1.45 : 1.0);
    });

    this.particleMat.blending = k > 0.55 ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.particleMat.opacity = THREE.MathUtils.lerp(0.82, 0.56, k);
  }

  // ==========================================================================
  // Sensors & UI Wiring
  // ==========================================================================
  _initSensors() {
    this.sensors = new SpatialSensorHub({
      onGestureNav: (dir) => {
        this.stepArtwork(dir === "next" ? 1 : -1);
        this.showToast(dir === "next" ? "👉 隔空手勢 → 下一幅作品" : "👈 隔空手勢 ← 上一幅作品");
      },
      onGestureOverviewToggle: () => {
        if (this.focusedArtworkIdx >= 0) {
          this.flyToPreset("overview");
          this.showToast("✊ 握拳手勢 → 返回全景俯瞰");
        } else {
          this.focusArtwork(0);
          this.showToast("✊ 握拳手勢 → 聚焦《舞繪天跡》");
        }
      },
      onAirDots: ({ x, y, vx, vy, energy }) => {
        if (!this.brushMode) return;
        const nx = x * 2 - 1;
        const ny = -(y * 2 - 1);
        this.brushEngine.spawnDotsBurst(nx, ny, this.activeSwatch, this.brushSize, {
          vx,
          vy,
          energy,
          glitter: this.glitterMode,
        });
      },
      onAirSplash: ({ x, y, vx, vy, power }) => {
        if (!this.brushMode) return;
        const nx = x * 2 - 1;
        const ny = -(y * 2 - 1);
        this.brushEngine.spawnSplashImpact(nx, ny, this.activeSwatch, this.brushSize, {
          vx,
          vy,
          power,
          glitter: this.glitterMode,
        });
      },
      onToast: (msg) => this.showToast(msg),
      onWebcamStateChange: (state) => {
        const btn = document.getElementById("webcamToggleBtn");
        const ph = document.getElementById("webcamPlaceholder");
        if (btn) {
          if (state === "loading") {
            btn.textContent = "載入模型…";
            btn.classList.remove("on");
          } else {
            btn.textContent = state ? "停止感測" : "啟動鏡頭";
            btn.classList.toggle("on", Boolean(state));
          }
        }
        if (ph) {
          if (state === "loading") {
            ph.style.display = "flex";
            ph.innerHTML = "<span>⏳ 載入 21 點手部骨架模型中…</span><span>首次載入約 2 秒（100% 本機執行）</span>";
          } else if (state) {
            ph.style.display = "none";
          } else {
            ph.style.display = "flex";
            ph.innerHTML = "<span>尚未啟動攝影機</span><span>點擊右上「啟動鏡頭」開啟 AI 手勢追蹤</span>";
          }
        }
        this._syncQuickStartGuide();
      },
    });
    this.sensors.attachPreviewCanvas(document.getElementById("webcamPreview"));
  }

  _initUI() {
    // Build bottom artwork buttons
    const dockBar = document.getElementById("dockBar");
    ARTWORKS.forEach((art, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dock-btn";
      btn.dataset.dock = `art-${idx}`;
      btn.textContent = `${art.num} ${art.title}`;
      btn.addEventListener("click", () => this.focusArtwork(idx));
      dockBar.appendChild(btn);
    });

    // Preset buttons
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => this.flyToPreset(btn.dataset.preset));
    });

    // Header buttons
    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      this.setTheme(this.themeName === "stage" ? "gallery" : "stage");
    });

    const drawer = document.getElementById("sensorDrawer");
    const sensorToggleBtn = document.getElementById("sensorPanelToggle");
    const syncDrawerBtn = () => {
      const isOpen = !drawer.classList.contains("collapsed");
      sensorToggleBtn.classList.toggle("active", isOpen);
      document.body.classList.toggle("drawer-open", isOpen);
    };
    sensorToggleBtn.addEventListener("click", () => {
      drawer.classList.toggle("collapsed");
      syncDrawerBtn();
    });
    document.getElementById("closeDrawerBtn").addEventListener("click", () => {
      drawer.classList.add("collapsed");
      syncDrawerBtn();
    });
    if (window.innerWidth <= 780) {
      drawer.classList.add("collapsed");
    }
    syncDrawerBtn();

    // Air-Brush toggle + Floating Brush Studio
    const brushBtn = document.getElementById("brushToggleBtn");
    const brushStudio = document.getElementById("brushStudio");
    const setBrushMode = (on) => {
      this.brushMode = on;
      this.touchOrbitOverride = false;
      if (on && this.brushType === "orbit") {
        this.setBrushType("acrylic", true);
      }
      const isOrbitSubmode = on && this.brushType === "orbit";
      brushBtn.classList.toggle("active", on);
      this.mount.classList.toggle("brush-mode", on && !isOrbitSubmode);
      document.body.classList.toggle("brush-active", on);
      if (brushStudio) brushStudio.classList.toggle("hidden", !on);
      if (!on && this._setSpectrumOpen) this._setSpectrumOpen(false);
      if (!on && this.isHandLineDrawing) {
        this.brushEngine.endLineStroke("hand");
        this.isHandLineDrawing = false;
      }
      this.sensors.setPaintingMode(on && !isOrbitSubmode);
      this._syncControlsForBrushMode();

      const drawerBrushBtn = document.getElementById("drawerBrushToggle");
      if (drawerBrushBtn) {
        drawerBrushBtn.classList.toggle("on", on);
        drawerBrushBtn.textContent = on ? "創作中（點擊結束）" : "開啟潑畫模式";
      }
      if (on) {
        // Automatically pause auto-orbit when entering Painting Mode so the 3D canvas stays steady!
        if (this.autoOrbit) {
          this.autoOrbit = false;
          this._updateAutoOrbitUI();
        }
        // Auto-collapse left drawer on narrow screens so painter gets full 3D canvas
        if (window.innerWidth <= 780) {
          drawer.classList.add("collapsed");
          syncDrawerBtn();
        }
        this.showToast("🎨 空中創作已開啟（已自動暫停環景）：比1畫線 · 比2轉空間 · 輕甩點點 · 握拳丟出潑漆");
      }
      this._syncPaintClearUI();
    };
    brushBtn.addEventListener("click", () => setBrushMode(!this.brushMode));
    document.getElementById("drawerBrushToggle").addEventListener("click", () => setBrushMode(!this.brushMode));
    document.getElementById("brushDoneBtn").addEventListener("click", () => setBrushMode(false));
    document.getElementById("clearBrushBtn").addEventListener("click", () => this.clearPaintTrails());
    document.getElementById("headerClearBrushBtn").addEventListener("click", () => this.clearPaintTrails());

    // Left drawer swatches (synced with Floating Brush Studio)
    const swatchRow = document.getElementById("swatchRow");
    PALETTE_SWATCHES.forEach((sw, i) => {
      const b = document.createElement("button");
      b.type = "button";
      const specialCls = sw.special ? sw.special : "";
      b.className = `swatch-btn ${specialCls} ${i === 0 ? "active" : ""}`;
      b.dataset.hex = sw.hex;
      if (!sw.special) b.style.background = sw.hex;
      b.title = sw.label;
      b.addEventListener("click", () => {
        this.setActiveColor(sw.hex, false);
      });
      swatchRow.appendChild(b);
    });

    // Initialize Floating Brush Studio Toolbar + 3-Group Swatches + 2D Spectrum Picker
    this._initBrushStudioUI();

    // Quick-Start ①②③ Guided Onboarding interactive triggers
    const gStep1 = document.getElementById("guideStep1");
    if (gStep1) {
      gStep1.addEventListener("click", () => {
        if (!this.sensors.webcamActive) {
          this.sensors.toggleWebcam();
        } else {
          this.showToast("✓ 感測已啟動：可用 ☝️ 油畫線 · ✌️ 轉空間 · 🤏 輕甩點點 · ✊→🖐️ 潑漆");
        }
      });
    }
    const gStep2 = document.getElementById("guideStep2");
    if (gStep2) {
      gStep2.addEventListener("click", () => setBrushMode(!this.brushMode));
    }
    const gStep3 = document.getElementById("guideStep3");
    if (gStep3) {
      gStep3.addEventListener("click", () => {
        if (!this.brushMode) setBrushMode(true);
        this.showToast("🎨 直接在畫布上滑動或舉手比 ☝️ 即可揮灑立體壓克力油畫！");
      });
    }
    this._syncQuickStartGuide();

    // Webcam sensor controls
    document.getElementById("webcamToggleBtn").addEventListener("click", () => {
      this.sensors.toggleWebcam();
    });
    document.getElementById("sensitivitySlider").addEventListener("input", (e) => {
      this.sensors.setSensitivity(e.target.value);
      document.getElementById("sensitivityVal").textContent = `${Number(e.target.value).toFixed(1)}×`;
    });

    // Hardware gyro + desktop virtual tilt pad
    const gyroBtn = document.getElementById("gyroToggleBtn");
    gyroBtn.addEventListener("click", async () => {
      const on = await this.sensors.toggleHardwareGyro();
      gyroBtn.classList.toggle("on", on);
      gyroBtn.textContent = on ? "陀螺儀已開啟" : "裝置陀螺儀";
      this._syncQuickStartGuide();
    });

    const gyroPad = document.getElementById("gyroPad");
    const gyroOrb = document.getElementById("gyroOrb");
    let padDragging = false;
    const updatePad = (clientX, clientY) => {
      const rect = gyroPad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const r = rect.width / 2 - 10;
      let dx = (clientX - cx) / r;
      let dy = (clientY - cy) / r;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      gyroOrb.style.left = `${50 + dx * 40}%`;
      gyroOrb.style.top = `${50 + dy * 40}%`;
      this.sensors.setVirtualGyro(dx, dy, true);
    };
    gyroPad.addEventListener("pointerdown", (e) => {
      padDragging = true;
      gyroPad.setPointerCapture(e.pointerId);
      updatePad(e.clientX, e.clientY);
    });
    gyroPad.addEventListener("pointermove", (e) => {
      if (padDragging) updatePad(e.clientX, e.clientY);
    });
    const endPad = () => {
      padDragging = false;
    };
    gyroPad.addEventListener("pointerup", endPad);
    gyroPad.addEventListener("pointercancel", endPad);
    document.getElementById("gyroResetBtn").addEventListener("click", () => {
      gyroOrb.style.left = "50%";
      gyroOrb.style.top = "50%";
      this.sensors.resetVirtualGyro();
    });

    // Audio / Mic Resonance
    const bgmHeaderBtn = document.getElementById("bgmToggleBtn");
    const bgmDrawerBtn = document.getElementById("audioBgmBtn");
    const micDrawerBtn = document.getElementById("audioMicBtn");

    const syncAudioUI = (mode) => {
      bgmHeaderBtn.classList.toggle("active", mode === "bgm");
      bgmHeaderBtn.classList.toggle("gold-active", mode === "mic");
      bgmDrawerBtn.classList.toggle("on", mode === "bgm");
      micDrawerBtn.classList.toggle("on", mode === "mic");
      bgmDrawerBtn.textContent = mode === "bgm" ? "♫ 恩典微光（共振中）" : "♫ 恩典微光 BGM";
      micDrawerBtn.textContent = mode === "mic" ? "🎙️ 麥克風（感測中）" : "🎙️ 環境麥克風";
    };

    const toggleBgmHandler = async () => {
      const mode = await this.sensors.toggleBgm();
      syncAudioUI(mode);
    };
    bgmHeaderBtn.addEventListener("click", toggleBgmHandler);
    bgmDrawerBtn.addEventListener("click", toggleBgmHandler);
    micDrawerBtn.addEventListener("click", async () => {
      const mode = await this.sensors.toggleMic();
      syncAudioUI(mode);
    });

    // Auto orbit toggle
    document.getElementById("autoOrbitBtn").addEventListener("click", () => {
      this.autoOrbit = !this.autoOrbit;
      this._updateAutoOrbitUI();
    });

    // Placard controls
    document.getElementById("placardClose").addEventListener("click", () => {
      this.flyToPreset("overview");
    });
    document.getElementById("placardPrev").addEventListener("click", () => this.stepArtwork(-1));
    document.getElementById("placardNext").addEventListener("click", () => this.stepArtwork(1));

    // Build 16 spectrum bars
    const specContainer = document.getElementById("spectrumBars");
    this.spectrumBarEls = [];
    for (let i = 0; i < 16; i++) {
      const bar = document.createElement("i");
      specContainer.appendChild(bar);
      this.spectrumBarEls.push(bar);
    }

    this._updateDockActive("overview");
    this._updateAutoOrbitUI();
    this._syncPaintClearUI();
  }

  _updateAutoOrbitUI() {
    const btn = document.getElementById("autoOrbitBtn");
    if (btn) btn.classList.toggle("active", this.autoOrbit);
  }

  _updateDockActive(key) {
    document.querySelectorAll("[data-preset], [data-dock]").forEach((el) => {
      const match = el.dataset.preset === key || el.dataset.dock === key;
      el.classList.toggle("active", match);
    });
  }

  _showPlacard(art, idx) {
    const el = document.getElementById("placard");
    document.getElementById("placardEyebrow").textContent = `${art.year} · ${art.chapterEn} · No.${art.num}`;
    document.getElementById("placardTitle").textContent = `《${art.title}》`;
    document.getElementById("placardTitleEn").textContent = art.titleEn;
    document.getElementById("placardSpecs").innerHTML =
      `<strong>藝術家：</strong>莎繽娜 Sabrina Wu<br>` +
      `<strong>敘事章節：</strong>${art.chapter}<br>` +
      `<strong>尺寸媒材：</strong>${art.size}｜${art.medium}`;
    document.getElementById("placardQuote").textContent = art.quote;
    document.getElementById("placardCounter").textContent = `${idx + 1} / ${ARTWORKS.length}`;
    el.classList.remove("hidden");
  }

  _hidePlacard() {
    document.getElementById("placard").classList.add("hidden");
  }

  showToast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // ==========================================================================
  // Input Events (Pointer Picking, Shift+Drag Paint, Keyboard Shortcuts)
  // ==========================================================================
  _initEvents() {
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const hoverTag = document.getElementById("hoverTag");
    let pointerDownPos = { x: 0, y: 0 };

    const clientToNDC = (clientX, clientY) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      return {
        nx: ((clientX - rect.left) / rect.width) * 2 - 1,
        ny: -((clientY - rect.top) / rect.height) * 2 + 1,
      };
    };

    const finishPointerPaint = () => {
      if (!this.isPointerPainting) return;
      this.isPointerPainting = false;
      this.paintingPointerId = null;
      this.brushEngine.endLineStroke("pointer");
      this.brushEngine.endDotStroke("pointer");
      this._syncControlsForBrushMode();
    };

    this.mount.addEventListener("pointerdown", (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

      // Close 2D color spectrum popover cleanly when user starts drawing on canvas
      if (this.spectrumOpen && this._setSpectrumOpen) {
        this._setSpectrumOpen(false);
      }

      // Mobile 2-finger gesture while in brushMode -> smoothly orbit/zoom 3D view!
      if (this.brushMode && this.activePointers.size >= 2) {
        finishPointerPaint();
        this.touchOrbitOverride = true;
        this._syncControlsForBrushMode();
        return;
      }

      const isPrimaryPaintClick =
        (this.brushMode && this.brushType !== "orbit" && (e.pointerType !== "mouse" || e.button === 0)) ||
        (e.shiftKey && e.button === 0);

      if (isPrimaryPaintClick && !this.touchOrbitOverride) {
        this.isPointerPainting = true;
        this.paintingPointerId = e.pointerId;
        this.controls.enabled = false;
        this.isTransitioning = false;
        this.autoOrbit = false;
        this._updateAutoOrbitUI();

        const { nx, ny } = clientToNDC(e.clientX, e.clientY);
        this.lastPointerNDC.set(nx, ny);

        if (this.brushType === "acrylic") {
          this.brushEngine.beginLineStroke("pointer", nx, ny, this.activeSwatch, this.brushSize, {
            glitter: this.glitterMode,
          });
        } else if (this.brushType === "dots") {
          this.brushEngine.beginDotStroke("pointer");
          this.brushEngine.spawnDotsBurst(nx, ny, this.activeSwatch, this.brushSize, {
            sourceId: "pointer",
            energy: 0.85,
            glitter: this.glitterMode,
          });
          this.lastDotPaintTime = performance.now();
        } else if (this.brushType === "splash") {
          this.brushEngine.spawnSplashImpact(nx, ny, this.activeSwatch, this.brushSize, {
            power: 1.05,
            glitter: this.glitterMode,
          });
          this.lastDotPaintTime = performance.now();
        }
      }
    });

    window.addEventListener("pointermove", (e) => {
      const { nx, ny } = clientToNDC(e.clientX, e.clientY);
      this.pointerNDC.set(nx, ny);

      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      }

      if (this.isPointerPainting && e.pointerId === this.paintingPointerId) {
        const vx = (nx - this.lastPointerNDC.x) * 8;
        const vy = (ny - this.lastPointerNDC.y) * 8;
        const moveDist = Math.hypot(nx - this.lastPointerNDC.x, ny - this.lastPointerNDC.y);
        this.lastPointerNDC.set(nx, ny);

        if (this.brushType === "acrylic") {
          this.brushEngine.extendLineStroke("pointer", nx, ny, this.activeSwatch, this.brushSize, {
            glitter: this.glitterMode,
          });
        } else if (this.brushType === "dots") {
          const now = performance.now();
          if (now - this.lastDotPaintTime > 52 && moveDist > 0.008) {
            this.lastDotPaintTime = now;
            this.brushEngine.spawnDotsBurst(nx, ny, this.activeSwatch, this.brushSize, {
              sourceId: "pointer",
              vx,
              vy,
              energy: Math.min(1.2, 0.55 + moveDist * 14),
              glitter: this.glitterMode,
            });
          }
        } else if (this.brushType === "splash") {
          const now = performance.now();
          if (now - this.lastDotPaintTime > 260 && moveDist > 0.045) {
            this.lastDotPaintTime = now;
            this.brushEngine.spawnSplashImpact(nx, ny, this.activeSwatch, this.brushSize, {
              vx,
              vy,
              power: Math.min(1.4, 0.9 + moveDist * 6),
              glitter: this.glitterMode,
            });
          }
        }
        return;
      }

      if (this.brushMode || e.target !== this.renderer.domElement) {
        hoverTag.classList.remove("show");
        return;
      }

      // Hover raycast on artworks
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.artworkIndex;
        this.hoveredArtworkIdx = idx;
        this.mount.classList.add("pointer-hover");
        hoverTag.textContent = `點擊賞析《${ARTWORKS[idx].title}》`;
        hoverTag.style.left = `${e.clientX}px`;
        hoverTag.style.top = `${e.clientY}px`;
        hoverTag.classList.add("show");
      } else {
        this.hoveredArtworkIdx = -1;
        this.mount.classList.remove("pointer-hover");
        hoverTag.classList.remove("show");
      }
    });

    const handlePointerEnd = (e) => {
      this.activePointers.delete(e.pointerId);

      if (this.touchOrbitOverride && this.activePointers.size === 0) {
        this.touchOrbitOverride = false;
        this._syncControlsForBrushMode();
        return;
      }

      if (this.isPointerPainting && e.pointerId === this.paintingPointerId) {
        finishPointerPaint();
        return;
      }

      if (this.brushMode) return;

      // Distinguish crisp click from orbit drag
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved < 6 && e.target === this.renderer.domElement && this.hoveredArtworkIdx >= 0) {
        this.focusArtwork(this.hoveredArtworkIdx);
      }
    };

    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);

    // Keyboard & AirGestureControl bridge shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        this.undoLastStroke();
        return;
      }
      if (e.key >= "1" && e.key <= "6") {
        this.focusArtwork(Number(e.key) - 1);
      } else if (e.key === "0" || e.key === "Escape") {
        if (this.spectrumOpen && this._setSpectrumOpen) {
          this._setSpectrumOpen(false);
        } else {
          this.flyToPreset("overview");
        }
      } else if (e.key === "ArrowRight" || e.key === "]") {
        this.stepArtwork(1);
      } else if (e.key === "ArrowLeft" || e.key === "[") {
        this.stepArtwork(-1);
      } else if (e.key === " ") {
        e.preventDefault();
        this.autoOrbit = !this.autoOrbit;
        this._updateAutoOrbitUI();
      } else if (e.key.toLowerCase() === "l") {
        this.setTheme(this.themeName === "stage" ? "gallery" : "stage");
      } else if (e.key.toLowerCase() === "m") {
        document.getElementById("bgmToggleBtn").click();
      } else if (e.key.toLowerCase() === "b") {
        document.getElementById("brushToggleBtn").click();
      } else if (e.key.toLowerCase() === "g" && this.brushMode) {
        this.setGlitterMode(!this.glitterMode);
      } else if (e.key.toLowerCase() === "z" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        this.undoLastStroke();
      } else if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        this.clearPaintTrails();
      } else if ((e.key === "Backspace" || e.key === "Delete") && this._getActivePaintCount() > 0) {
        e.preventDefault();
        this.clearPaintTrails();
      }
    });
  }

  // ==========================================================================
  // Render & Telemetry Animation Loop
  // ==========================================================================
  _updateTelemetryUI(s) {
    const energyFill = document.getElementById("motionEnergyFill");
    const energyPct = document.getElementById("motionEnergyPct");
    if (energyFill) {
      const pct = Math.round(s.motionEnergy * 100);
      energyFill.style.width = `${pct}%`;
      energyPct.textContent = `${pct}%`;
    }

    const rollEl = document.getElementById("gyroRollVal");
    const pitchEl = document.getElementById("gyroPitchVal");
    if (rollEl) rollEl.textContent = `${s.gyroRoll}°`;
    if (pitchEl) pitchEl.textContent = `${s.gyroPitch}°`;

    // Dwell edge indicators
    const leftInd = document.getElementById("dwellLeft");
    const rightInd = document.getElementById("dwellRight");
    if (leftInd && rightInd) {
      leftInd.classList.toggle("show", s.dwellSide === "left");
      rightInd.classList.toggle("show", s.dwellSide === "right");
      if (s.dwellSide === "left") {
        leftInd.querySelector(".dwell-ring").textContent = `${Math.round(s.dwellProgress * 100)}%`;
      }
      if (s.dwellSide === "right") {
        rightInd.querySelector(".dwell-ring").textContent = `${Math.round(s.dwellProgress * 100)}%`;
      }
    }

    // 16-band audio spectrum bars
    if (this.spectrumBarEls) {
      for (let i = 0; i < 16; i++) {
        const h = Math.max(10, Math.round(s.spectrum16[i] * 100));
        this.spectrumBarEls[i].style.height = `${h}%`;
      }
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const now = performance.now();

    const s = this.sensors.update(now);
    this._updateTelemetryUI(s);
    this._applyThemeInterpolation(dt);

    // 1. Update kinetic dance-paint sculpture, shimmer particles & 3D multi-brush strokes
    this._updateDanceRibbons(t, s.audioBass, s.audioMid, s.motionEnergy);
    this._updateShimmerParticles(dt, t, s.audioOverall, s.motionEnergy);
    this.brushEngine.update(dt, t);

    // 2. Sabrina 3-Gesture Air Painting: ☝️ Index finger continuous line + luminous Air Cursor
    const airCursor = document.getElementById("airCursor");
    const airCursorRing = document.getElementById("airCursorRing");
    const airCursorLabel = document.getElementById("airCursorLabel");

    const showAirCursor = this.sensors.webcamActive && this.brushMode && this.brushType !== "orbit" && s.handActive;
    if (showAirCursor) {
      if (s.paintState === "line") {
        const tipNDCX = s.indexTipX * 2 - 1;
        const tipNDCY = -(s.indexTipY * 2 - 1);
        if (!this.isHandLineDrawing) {
          this.brushEngine.beginLineStroke("hand", tipNDCX, tipNDCY, this.activeSwatch, this.brushSize, {
            glitter: this.glitterMode,
          });
          this.isHandLineDrawing = true;
        } else {
          this.brushEngine.extendLineStroke("hand", tipNDCX, tipNDCY, this.activeSwatch, this.brushSize, {
            glitter: this.glitterMode,
          });
        }
      } else if (this.isHandLineDrawing) {
        this.brushEngine.endLineStroke("hand");
        this.isHandLineDrawing = false;
      }

      if (airCursor) {
        airCursor.classList.remove("hidden");
        airCursor.dataset.state = s.paintState;
        airCursor.style.left = `${s.airCursorX * 100}%`;
        airCursor.style.top = `${s.airCursorY * 100}%`;
        if (airCursorRing) {
          const ringColor =
            s.paintState === "charge" || s.paintState === "orbit"
              ? "#ffe0a3"
              : this.activeSwatch === "rainbow"
                ? "#e56a9f"
                : this.activeSwatch === "glitter-gold"
                  ? "#f5cf7a"
                  : this.activeSwatch === "glitter-aurora"
                    ? "#d8c8ff"
                    : this.activeSwatch;
          airCursorRing.style.borderColor = ringColor;
          airCursorRing.style.color = ringColor;
        }
        if (airCursorLabel) {
          airCursorLabel.textContent = s.paintLabel;
        }
      }
    } else {
      if (this.isHandLineDrawing) {
        this.brushEngine.endLineStroke("hand");
        this.isHandLineDrawing = false;
      }
      if (airCursor) {
        airCursor.classList.add("hidden");
      }
    }

    // 3. Subtle breathing & hover/focus highlight on artworks
    this.artworkEntries.forEach((entry, idx) => {
      const isFocused = idx === this.focusedArtworkIdx;
      const isHovered = idx === this.hoveredArtworkIdx;
      const targetHalo = isFocused ? 0.42 : isHovered ? 0.25 : 0.0;
      entry.haloMat.opacity += (targetHalo - entry.haloMat.opacity) * Math.min(1, dt * 8);
      entry.group.position.y = entry.baseY + Math.sin(t * 0.9 + idx * 1.05) * 0.025;
    });

    // 4. Move interactive shimmer light according to spatial sensors / hand / cursor
    const lightYaw = s.handActive ? (s.handX - 0.5) * 2.2 : s.yawOffset * 1.4;
    const lightPitch = s.handActive ? (s.handY - 0.5) * 1.6 : s.pitchOffset;
    const lightAngle = lightYaw + t * 0.12;
    this.cursorLight.position.set(
      Math.sin(lightAngle) * 4.2,
      2.35 - lightPitch * 1.2,
      Math.cos(lightAngle) * 4.2
    );
    this.sculptureLight.intensity =
      THREE.MathUtils.lerp(THEMES.stage.sculptureLightIntensity, THEMES.gallery.sculptureLightIntensity, this.themeLerp) *
      (1 + s.audioBass * 0.65 + s.motionEnergy * 0.45);

    // 5. Restore pure base camera position before OrbitControls / choreography
    this.camera.position.sub(this.appliedSensorOffset);

    // Direct 1:1 Hand Skeleton Spherical Orbit & Pinch Zoom (stays where you turn it!)
    const hasHandCameraInput =
      Math.abs(s.orbitVelX) > 0.0005 ||
      Math.abs(s.orbitVelY) > 0.0005 ||
      Math.abs(s.zoomVel) > 0.0005;

    if (hasHandCameraInput) {
      this.isTransitioning = false;
      if (this.autoOrbit) {
        this.autoOrbit = false;
        this._updateAutoOrbitUI();
      }
      this._tmpOffset.copy(this.camera.position).sub(this.controls.target);
      this._spherical.setFromVector3(this._tmpOffset);
      this._spherical.theta += s.orbitVelX * dt * 14;
      this._spherical.phi = THREE.MathUtils.clamp(
        this._spherical.phi + s.orbitVelY * dt * 8,
        0.26,
        Math.PI * 0.485
      );
      this._spherical.radius = THREE.MathUtils.clamp(
        this._spherical.radius + s.zoomVel * dt * 16,
        2.0,
        15.0
      );
      this._tmpOffset.setFromSpherical(this._spherical);
      this.camera.position.copy(this.controls.target).add(this._tmpOffset);
    } else if (this.isTransitioning) {
      const alpha = Math.min(1, dt * 4.2);
      this.camera.position.lerp(this.camTargetPos, alpha);
      this.controls.target.lerp(this.camTargetLook, alpha);
      if (
        this.camera.position.distanceTo(this.camTargetPos) < 0.03 &&
        this.controls.target.distanceTo(this.camTargetLook) < 0.03
      ) {
        this.isTransitioning = false;
      }
    } else if (this.autoOrbit) {
      // Gentle museum breathing orbit: ~120s/rev quiet, ~60-90s/rev with music, ~45s/rev at max peak
      const baseRadPerSec = (Math.PI * 2) / 120;
      const peakBoostRadPerSec = (Math.PI * 2) / 45 - baseRadPerSec;
      const rotAngle = dt * (baseRadPerSec + s.audioOverall * peakBoostRadPerSec);
      this._tmpOffset.copy(this.camera.position).sub(this.controls.target);
      this._tmpOffset.applyAxisAngle(this._axisY, rotAngle);
      this.camera.position.copy(this.controls.target).add(this._tmpOffset);
    }

    // Update OrbitControls cleanly on base camera (zero sensor drift)
    this.controls.update();

    // Apply reversible spatial sensor look offset (gyro / virtual pad / gentle cursor)
    // Lock cursor-parallax wobble to 0 in brushMode so the 3D canvas stays rock-solid under the crosshair!
    this._tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._tmpUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const sensorStrength =
      s.gyroActive || s.virtualGyroActive ? 1.15 : this.brushMode ? 0 : 0.24;

    this.appliedSensorOffset
      .set(0, 0, 0)
      .addScaledVector(this._tmpRight, s.yawOffset * sensorStrength)
      .addScaledVector(this._tmpUp, -s.pitchOffset * sensorStrength * 0.65);

    this.camera.position.add(this.appliedSensorOffset);
    this.camera.lookAt(this.controls.target);
    this.camera.updateMatrixWorld();

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  try {
    new SabrinaSpatialGallery();
  } catch (err) {
    const status = document.getElementById("bootStatus");
    if (status) {
      status.textContent = `載入 Three.js 發生錯誤：${err.message}（請確認網路連線或透過 start.sh 啟動本機伺服器）`;
    }
    console.error(err);
  }
});
