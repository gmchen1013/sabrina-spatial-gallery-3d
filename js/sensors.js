// 多模態空間感測核心 v2（SpatialSensorHub）
// 1. Google MediaPipe 21 點 AI 手部骨架追蹤（100% 瀏覽器本機 WebAssembly/GPU 推論，影像不上傳）
// 2. 裝置陀螺儀＋桌面虛擬傾斜羅盤
// 3. Web Audio 展場配樂《恩典微光》／環境麥克風聲波共振感測
// 4. 游標空間視差追蹤

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [5, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [9, 13], [13, 14], [14, 15], [15, 16],// Ring
  [13, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [0, 17],
];

const MEDIAPIPE_BUNDLE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs";
const MEDIAPIPE_WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class SpatialSensorHub {
  constructor(callbacks = {}) {
    this.onGestureNav = callbacks.onGestureNav || (() => {});
    this.onGestureOverviewToggle = callbacks.onGestureOverviewToggle || (() => {});
    this.onAirDots = callbacks.onAirDots || (() => {});
    this.onAirSplash = callbacks.onAirSplash || (() => {});
    this.onToast = callbacks.onToast || (() => {});
    this.onWebcamStateChange = callbacks.onWebcamStateChange || (() => {});

    // Unified smoothed telemetry consumed by Three.js every frame
    this.state = {
      yawOffset: 0,         // -1 .. 1 (gyro / virtual pad / cursor parallax)
      pitchOffset: 0,       // -1 .. 1
      motionEnergy: 0,      // 0 .. 1 (hand speed / energy)

      // Real 21-point Hand Skeleton outputs
      handActive: false,
      handGesture: "idle",  // 'idle' | 'palm' | 'pinch' | 'point' | 'fist' | 'dwell_left' | 'dwell_right'
      handGestureLabel: "等待偵測手掌",
      handX: 0.5,           // mirrored 0..1
      handY: 0.5,           // 0..1
      indexTipX: 0.5,       // mirrored 0..1 (precision 3D air-brush tip)
      indexTipY: 0.5,
      orbitVelX: 0,         // smooth angular velocity driven by open palm
      orbitVelY: 0,
      zoomVel: 0,           // smooth zoom velocity driven by pinch drag

      // Sabrina 3-gesture Air Painting telemetry (active when paintingMode === true)
      paintingMode: false,
      paintState: "idle",   // 'idle' | 'line' | 'dots' | 'charge' | 'splash'
      paintLabel: "",
      airCursorX: 0.5,
      airCursorY: 0.5,
      chargeLevel: 0,       // 0..1 fist charge progress for splash throw

      dwellSide: null,      // 'left' | 'right' | 'fist' | null
      dwellProgress: 0,     // 0 .. 1

      gyroActive: false,
      virtualGyroActive: false,
      gyroPitch: 0,
      gyroRoll: 0,

      audioMode: "off",     // 'off' | 'bgm' | 'mic'
      audioBass: 0,
      audioMid: 0,
      audioTreble: 0,
      audioOverall: 0,
      spectrum16: new Array(16).fill(0),

      cursorX: 0,
      cursorY: 0,
    };

    this.sensitivity = 1.0;
    this.paintingMode = false;

    // Webcam + MediaPipe HandLandmarker internals
    this.webcamActive = false;
    this.webcamLoading = false;
    this.videoEl = null;
    this.webcamStream = null;
    this.previewCanvas = null;
    this.previewCtx = null;
    this.handLandmarker = null;
    this.lastVideoTime = -1;

    // Smooth tracking & gesture dwell timers
    this.hasPrevPalm = false;
    this.smoothPalmX = 0.5;
    this.smoothPalmY = 0.5;
    this.prevPalmX = 0.5;
    this.prevPalmY = 0.5;
    this.smoothPinchY = 0.5;
    this.prevPinchY = 0.5;
    this.wasPinching = false;
    this.smoothTipX = 0.5;
    this.smoothTipY = 0.5;
    this.smoothEnergy = 0;

    // Sabrina Painting Choreography state
    this.fistArmedUntil = 0;
    this.fistStartTime = 0;
    this.fistArmedPalmSize = 0;
    this.splashCooldownUntil = 0;
    this.splashFlashUntil = 0;
    this.dotsCooldownUntil = 0;
    this.dotsFlashUntil = 0;
    this.lineHoldUntil = 0;

    this.dwellType = null;      // 'left' | 'right' | 'fist' | null
    this.dwellStart = 0;
    this.dwellCooldownUntil = 0;
    this.lastLandmarks = null;

    // Virtual / Hardware Gyroscope
    this.vGyroX = 0;
    this.vGyroY = 0;
    this.hwGyroX = 0;
    this.hwGyroY = 0;
    this._boundOrientation = this._handleDeviceOrientation.bind(this);

    // Web Audio
    this.audioCtx = null;
    this.analyser = null;
    this.freqData = null;
    this.bgmAudio = null;
    this.bgmSource = null;
    this.micStream = null;
    this.micSource = null;
    this.gainNode = null;

    this._initCursorTracker();
  }

  _initCursorTracker() {
    window.addEventListener(
      "pointermove",
      (e) => {
        this.state.cursorX = (e.clientX / window.innerWidth) * 2 - 1;
        this.state.cursorY = (e.clientY / window.innerHeight) * 2 - 1;
      },
      { passive: true }
    );
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.4, Math.min(2.2, Number(val) || 1.0));
  }

  setPaintingMode(on) {
    this.paintingMode = Boolean(on);
    this.state.paintingMode = this.paintingMode;
    this.fistArmedUntil = 0;
    this.fistStartTime = 0;
    this.state.paintState = "idle";
    this.state.paintLabel = "";
    this.state.chargeLevel = 0;
    this._resetDwell();
    if (this.paintingMode) {
      this.state.orbitVelX = 0;
      this.state.orbitVelY = 0;
      this.state.zoomVel = 0;
    }
  }

  // =========================================================================
  // 1. MediaPipe 21-Point On-Device Hand Skeleton Sensor
  // =========================================================================
  attachPreviewCanvas(canvas) {
    this.previewCanvas = canvas;
    this.previewCtx = canvas ? canvas.getContext("2d") : null;
  }

  async _ensureHandLandmarker() {
    if (this.handLandmarker) return this.handLandmarker;
    this.onToast("⏳ 正在載入本機 AI 手部骨架模型（首次約 2 秒）…");
    const vision = await import(MEDIAPIPE_BUNDLE);
    const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    try {
      this.handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    } catch (_) {
      // Fallback cleanly to CPU delegate if WebGL delegate unavailable
      this.handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    }
    return this.handLandmarker;
  }

  async toggleWebcam() {
    if (this.webcamLoading) return false;
    if (this.webcamActive) {
      this.stopWebcam();
      return false;
    }
    return this.startWebcam();
  }

  async startWebcam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onToast("此瀏覽器不支援攝影機感測（請使用 localhost 或 HTTPS）");
      return false;
    }

    this.webcamLoading = true;
    this.onWebcamStateChange("loading");

    try {
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
          audio: false,
        }),
        this._ensureHandLandmarker(),
      ]);

      this.webcamStream = stream;
      if (!this.videoEl) {
        this.videoEl = document.createElement("video");
        this.videoEl.playsInline = true;
        this.videoEl.muted = true;
      }
      this.videoEl.srcObject = stream;
      await this.videoEl.play();

      this.lastVideoTime = -1;
      this.hasPrevPalm = false;
      this.wasPinching = false;
      this.lastLandmarks = null;
      this.webcamActive = true;
      this.webcamLoading = false;
      this.onWebcamStateChange(true);
      this.onToast("✋ AI 21 點手部骨架追蹤已啟動（100% 本機推論）");
      return true;
    } catch (err) {
      console.error("HandLandmarker / Webcam init failed:", err);
      this.webcamLoading = false;
      this.stopWebcam(true);
      this.onToast("無法啟用攝影機或 AI 手部模型，請確認鏡頭權限與網路連線");
      return false;
    }
  }

  stopWebcam(silent = false) {
    if (this.webcamStream) {
      this.webcamStream.getTracks().forEach((t) => t.stop());
      this.webcamStream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.webcamActive = false;
    this.hasPrevPalm = false;
    this.wasPinching = false;
    this.lastLandmarks = null;
    this.state.handActive = false;
    this.state.handGesture = "idle";
    this.state.handGestureLabel = "已關閉感測";
    this.state.orbitVelX = 0;
    this.state.orbitVelY = 0;
    this.state.zoomVel = 0;
    this.state.motionEnergy = 0;
    this.state.dwellSide = null;
    this.state.dwellProgress = 0;
    if (this.previewCtx && this.previewCanvas) {
      this.previewCtx.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    }
    this.onWebcamStateChange(false);
    if (!silent) this.onToast("已關閉攝影機手勢感測");
  }

  _analyzeHand(lm) {
    const wrist = lm[0];
    const palmSize = Math.max(0.05, dist2D(wrist, lm[9]));

    // Finger extension checks (scale- & angle-invariant; slightly forgiving index for foreshortened pointing)
    const indexUp = dist2D(lm[8], wrist) > dist2D(lm[6], wrist) * 1.07;
    const middleUp = dist2D(lm[12], wrist) > dist2D(lm[10], wrist) * 1.13;
    const ringUp = dist2D(lm[16], wrist) > dist2D(lm[14], wrist) * 1.13;
    const pinkyUp = dist2D(lm[20], wrist) > dist2D(lm[18], wrist) * 1.12;
    const extendedCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;
    const pinchRatio = dist2D(lm[4], lm[8]) / palmSize;

    let gesture = "palm";
    if (pinchRatio < 0.44 && (middleUp || ringUp)) {
      gesture = "pinch";
    } else if (extendedCount === 0) {
      gesture = "fist";
    } else if (indexUp && !middleUp && !ringUp && !pinkyUp) {
      gesture = "point";
    } else if (extendedCount >= 3) {
      gesture = "palm";
    }

    return {
      gesture,
      palmSize,
      indexUp,
      middleUp,
      ringUp,
      pinkyUp,
      extendedCount,
      pinchRatio,
    };
  }

  _updateWebcam(now) {
    if (!this.webcamActive || !this.videoEl || this.videoEl.readyState < 2 || !this.handLandmarker) {
      this.state.orbitVelX *= 0.85;
      this.state.orbitVelY *= 0.85;
      this.state.zoomVel *= 0.85;
      this.smoothEnergy *= 0.88;
      this.state.motionEnergy = this.smoothEnergy;
      this.state.paintState = "idle";
      this.state.chargeLevel = 0;
      return;
    }

    // Run MediaPipe inference whenever a new video frame arrives
    if (this.videoEl.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.videoEl.currentTime;
      const result = this.handLandmarker.detectForVideo(this.videoEl, now);
      this.lastLandmarks = result.landmarks && result.landmarks.length > 0 ? result.landmarks[0] : null;
    }

    const lm = this.lastLandmarks;
    const DWELL_MS = 850; // Snappy, rock-solid hold duration

    if (lm) {
      // Mirrored palm center (wrist + 4 MCP knuckles)
      const rawPalmX =
        1 - (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
      const rawPalmY =
        (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;

      // Mirrored index tip & pinch midpoint
      const rawTipX = 1 - lm[8].x;
      const rawTipY = lm[8].y;
      const rawPinchY = (lm[4].y + lm[8].y) * 0.5;

      if (!this.hasPrevPalm) {
        this.smoothPalmX = rawPalmX;
        this.smoothPalmY = rawPalmY;
        this.prevPalmX = rawPalmX;
        this.prevPalmY = rawPalmY;
        this.smoothTipX = rawTipX;
        this.smoothTipY = rawTipY;
        this.smoothPinchY = rawPinchY;
        this.prevPinchY = rawPinchY;
        this.hasPrevPalm = true;
      } else {
        // Adaptive smoothing: buttery steady when held still, crisp when moving fast
        const step = Math.hypot(rawPalmX - this.smoothPalmX, rawPalmY - this.smoothPalmY);
        const alpha = Math.min(0.46, 0.18 + step * 2.2);
        this.smoothPalmX += (rawPalmX - this.smoothPalmX) * alpha;
        this.smoothPalmY += (rawPalmY - this.smoothPalmY) * alpha;
        const tipStep = Math.hypot(rawTipX - this.smoothTipX, rawTipY - this.smoothTipY);
        const tipAlpha = Math.min(0.55, 0.28 + tipStep * 2.0);
        this.smoothTipX += (rawTipX - this.smoothTipX) * tipAlpha;
        this.smoothTipY += (rawTipY - this.smoothTipY) * tipAlpha;
        this.smoothPinchY += (rawPinchY - this.smoothPinchY) * 0.32;
      }

      const dx = this.smoothPalmX - this.prevPalmX;
      const dy = this.smoothPalmY - this.prevPalmY;
      this.prevPalmX = this.smoothPalmX;
      this.prevPalmY = this.smoothPalmY;

      const speed = Math.hypot(dx, dy);
      const energyTarget = Math.min(1, speed * 26 * this.sensitivity + 0.12);
      this.smoothEnergy += (energyTarget - this.smoothEnergy) * 0.2;
      this.state.motionEnergy = this.smoothEnergy;

      this.state.handActive = true;
      this.state.handX = this.smoothPalmX;
      this.state.handY = this.smoothPalmY;
      this.state.indexTipX = this.smoothTipX;
      this.state.indexTipY = this.smoothTipY;

      const info = this._analyzeHand(lm);
      const { gesture, palmSize, extendedCount, pinchRatio } = info;

      // =====================================================================
      // MODE A: Sabrina 4-Gesture Air Painting Mode (Zero camera/paint clash!)
      //   1. ☝️ 比 1         -> Continuous Heavy-Body Oil Line
      //   2. ✌️ 比 2         -> 360° Rotate 3D Gallery Space (move to new angle!)
      //   3. 🤏 收指輕甩     -> Splatter Dots Burst
      //   4. ✊ → 🖐️ 丟開   -> Explosive Acrylic Splash + Gravity Drips
      // =====================================================================
      if (this.paintingMode) {
        this.state.zoomVel = 0;
        this.wasPinching = false;
        this._resetDwell();

        const isFist = extendedCount === 0;
        const isPoint = gesture === "point";
        const isPeace = info.indexUp && info.middleUp && !info.ringUp && !info.pinkyUp;
        const isOpenBurst = extendedCount >= 3;
        const isGathered = !isPoint && !isPeace && (gesture === "pinch" || pinchRatio < 0.62 || extendedCount <= 2);

        if (isFist) {
          // Arm splash charge!
          this.lineHoldUntil = 0;
          this.state.orbitVelX *= 0.78;
          this.state.orbitVelY *= 0.78;
          if (this.fistStartTime === 0) {
            this.fistStartTime = now;
            this.fistArmedPalmSize = palmSize;
          } else {
            this.fistArmedPalmSize = Math.min(this.fistArmedPalmSize, palmSize);
          }
          this.fistArmedUntil = now + 620;
          const charge = Math.min(1, (now - this.fistStartTime) / 240);
          this.state.chargeLevel = charge;
          this.state.handGesture = "fist";
          this.state.paintState = "charge";
          this.state.airCursorX = this.smoothPalmX;
          this.state.airCursorY = this.smoothPalmY;
          this.state.paintLabel = "✊ 蓄力中…朝鏡頭張掌丟出砸潑漆！";
          this.state.handGestureLabel = "✊ 蓄力中 → 張掌丟出潑漆";
        } else if (now < this.fistArmedUntil && now >= this.splashCooldownUntil && isOpenBurst) {
          // ✊ → 🖐️ THROW DETECTED! Fire explosive splash impact!
          this.lineHoldUntil = 0;
          this.state.orbitVelX = 0;
          this.state.orbitVelY = 0;
          const scaleGain = Math.max(0, (palmSize - this.fistArmedPalmSize) / Math.max(0.05, this.fistArmedPalmSize));
          const power = Math.min(1.5, 0.85 + scaleGain * 2.4 + speed * 14 * this.sensitivity);
          this.fistArmedUntil = 0;
          this.fistStartTime = 0;
          this.splashCooldownUntil = now + 520;
          this.splashFlashUntil = now + 480;

          this.state.chargeLevel = 0;
          this.state.handGesture = "palm";
          this.state.paintState = "splash";
          this.state.airCursorX = this.smoothPalmX;
          this.state.airCursorY = this.smoothPalmY;
          this.state.paintLabel = "💥 Splash！潑墨砸開";
          this.state.handGestureLabel = "💥 潑漆 Splash！";

          this.onAirSplash({
            x: this.smoothPalmX,
            y: this.smoothPalmY,
            vx: dx * 18,
            vy: -dy * 18,
            power,
          });
        } else if (isPeace) {
          // ✌️ Peace sign (2 fingers) -> Smooth 360° Gallery Orbit without leaving Painting Mode!
          this.lineHoldUntil = 0;
          this.fistStartTime = 0;
          this.state.chargeLevel = 0;
          const deadDx = Math.abs(dx) < 0.0018 ? 0 : dx;
          const deadDy = Math.abs(dy) < 0.0018 ? 0 : dy;
          const targetVx = -deadDx * 5.6 * this.sensitivity;
          const targetVy = -deadDy * 3.0 * this.sensitivity;
          this.state.orbitVelX += (targetVx - this.state.orbitVelX) * 0.36;
          this.state.orbitVelY += (targetVy - this.state.orbitVelY) * 0.36;
          this.state.handGesture = "peace";
          this.state.paintState = "orbit";
          this.state.airCursorX = this.smoothPalmX;
          this.state.airCursorY = this.smoothPalmY;
          this.state.paintLabel = "✌️ 雙指滑動旋轉 3D 藝廊空間";
          this.state.handGestureLabel = "✌️ 比 2 旋轉 3D 空間";
        } else if (isPoint || (now < this.lineHoldUntil && info.indexUp && !info.middleUp && extendedCount <= 2)) {
          // ☝️ Index finger pointing -> continuous heavy-body impasto oil brushstroke!
          if (isPoint) this.lineHoldUntil = now + 180;
          this.state.orbitVelX *= 0.78;
          this.state.orbitVelY *= 0.78;
          this.fistStartTime = 0;
          this.state.chargeLevel = 0;
          this.state.handGesture = "point";
          this.state.paintState = "line";
          this.state.airCursorX = this.smoothTipX;
          this.state.airCursorY = this.smoothTipY;
          this.state.paintLabel = "☝️ 壓克力油畫厚塗中";
          this.state.handGestureLabel = "☝️ 比 1 畫厚塗油畫";
        } else {
          // Not fist, not firing splash, not orbiting, not pointing
          this.state.orbitVelX *= 0.8;
          this.state.orbitVelY *= 0.8;
          this.fistStartTime = 0;
          this.state.chargeLevel = 0;
          this.state.airCursorX = this.smoothPalmX;
          this.state.airCursorY = this.smoothPalmY;

          // 🤏 Gathered wrist-flick (or brisk open-hand flick) -> splatter dots!
          const flickThresh = (isGathered ? 0.014 : 0.036) / this.sensitivity;
          if (speed > flickThresh && now >= this.dotsCooldownUntil && now >= this.splashCooldownUntil - 240) {
            this.dotsCooldownUntil = now + 105;
            this.dotsFlashUntil = now + 280;
            this.onAirDots({
              x: isGathered ? this.smoothTipX : this.smoothPalmX,
              y: isGathered ? this.smoothTipY : this.smoothPalmY,
              vx: dx * 22,
              vy: -dy * 22,
              energy: Math.min(1.2, 0.45 + speed * 22 * this.sensitivity),
            });
          }

          if (now < this.splashFlashUntil) {
            this.state.paintState = "splash";
            this.state.paintLabel = "💥 Splash！潑墨砸開";
            this.state.handGestureLabel = "💥 潑漆 Splash！";
          } else if (now < this.dotsFlashUntil) {
            this.state.paintState = "dots";
            this.state.paintLabel = "✨ 輕甩潑灑點點";
            this.state.handGestureLabel = "✨ 輕甩潑灑點點";
          } else {
            this.state.paintState = "idle";
            this.state.handGesture = gesture;
            this.state.paintLabel = "☝️ 畫線 · ✌️ 轉空間 · 🤏 輕甩點點 · ✊→🖐️ 潑漆";
            this.state.handGestureLabel = "🎨 空中創作（比1畫線 / 比2轉空間 / 握拳丟出）";
          }
        }
      } else {
        // ===================================================================
        // MODE B: Gallery Navigation Mode (v2 360° Orbit / Pinch Zoom / Nav)
        // ===================================================================
        this.state.paintState = "idle";
        this.state.paintLabel = "";
        this.state.chargeLevel = 0;

        // Determine edge dwell zone (works even when holding hand completely still!)
        const edgeSide =
          gesture === "palm"
            ? this.smoothPalmX < 0.24
              ? "left"
              : this.smoothPalmX > 0.76
                ? "right"
                : null
            : null;

        if (gesture === "pinch") {
          // Pinch + vertical drag smoothly zooms in/out
          if (!this.wasPinching) {
            this.prevPinchY = this.smoothPinchY;
            this.wasPinching = true;
          }
          const pdy = this.smoothPinchY - this.prevPinchY;
          this.prevPinchY = this.smoothPinchY;
          const deadDy = Math.abs(pdy) < 0.002 ? 0 : pdy;
          this.state.zoomVel += (deadDy * 24 * this.sensitivity - this.state.zoomVel) * 0.32;
          this.state.orbitVelX *= 0.82;
          this.state.orbitVelY *= 0.82;
          this.state.handGesture = "pinch";
          this.state.handGestureLabel = "🤏 捏合上下拖曳縮放";
          this._resetDwell();
        } else {
          this.wasPinching = false;
          this.state.zoomVel *= 0.82;

          if (gesture === "fist") {
            this.state.orbitVelX *= 0.8;
            this.state.orbitVelY *= 0.8;
            this.state.handGesture = "fist";
            this._advanceDwell("fist", DWELL_MS, now, () => {
              this.onGestureOverviewToggle();
            });
            this.state.handGestureLabel = `✊ 握拳切換全景 ${Math.round(this.state.dwellProgress * 100)}%`;
          } else if (edgeSide) {
            this.state.orbitVelX *= 0.8;
            this.state.orbitVelY *= 0.8;
            this.state.handGesture = edgeSide === "left" ? "dwell_left" : "dwell_right";
            this._advanceDwell(edgeSide, DWELL_MS, now, () => {
              this.onGestureNav(edgeSide === "left" ? "prev" : "next");
            });
            this.state.handGestureLabel =
              edgeSide === "left"
                ? `👈 上一幅 ${Math.round(this.state.dwellProgress * 100)}%`
                : `👉 下一幅 ${Math.round(this.state.dwellProgress * 100)}%`;
          } else if (gesture === "point") {
            this.state.orbitVelX *= 0.82;
            this.state.orbitVelY *= 0.82;
            this.state.handGesture = "point";
            this.state.handGestureLabel = "☝️ 開啟潑畫模式即可空中畫線";
            this._resetDwell();
          } else {
            // Open palm in central area: direct 1:1 silky air-drag orbit!
            const deadDx = Math.abs(dx) < 0.0018 ? 0 : dx;
            const deadDy = Math.abs(dy) < 0.0018 ? 0 : dy;
            const targetVx = -deadDx * 5.2 * this.sensitivity;
            const targetVy = -deadDy * 2.8 * this.sensitivity;
            this.state.orbitVelX += (targetVx - this.state.orbitVelX) * 0.35;
            this.state.orbitVelY += (targetVy - this.state.orbitVelY) * 0.35;
            this.state.handGesture = "palm";
            this.state.handGestureLabel = "🖐️ 張掌滑動旋轉視角";
            this._resetDwell();
          }
        }
      }
    } else {
      // No hand in frame -> glide gracefully to stop without snapping back
      this.hasPrevPalm = false;
      this.wasPinching = false;
      this.fistStartTime = 0;
      this.fistArmedUntil = 0;
      this.state.handActive = false;
      this.state.handGesture = "idle";
      this.state.paintState = "idle";
      this.state.paintLabel = "";
      this.state.chargeLevel = 0;
      this.state.handGestureLabel = "請舉起單手對準鏡頭";
      this.state.orbitVelX *= 0.86;
      this.state.orbitVelY *= 0.86;
      this.state.zoomVel *= 0.84;
      this.smoothEnergy *= 0.88;
      this.state.motionEnergy = this.smoothEnergy;
      this._resetDwell();
    }

    this._renderPreview(lm);
  }

  _resetDwell() {
    this.dwellType = null;
    this.state.dwellSide = null;
    this.state.dwellProgress = 0;
  }

  _advanceDwell(type, durationMs, now, onComplete) {
    if (now < this.dwellCooldownUntil) {
      this.state.dwellSide = null;
      this.state.dwellProgress = 0;
      return;
    }
    if (this.dwellType !== type) {
      this.dwellType = type;
      this.dwellStart = now;
      this.state.dwellSide = type;
      this.state.dwellProgress = 0;
    } else {
      const prog = Math.min(1, (now - this.dwellStart) / durationMs);
      this.state.dwellSide = type;
      this.state.dwellProgress = prog;
      if (prog >= 1) {
        this.dwellCooldownUntil = now + 1350;
        this._resetDwell();
        onComplete();
      }
    }
  }

  _renderPreview(lm) {
    if (!this.previewCtx || !this.previewCanvas) return;
    const pw = this.previewCanvas.width;
    const ph = this.previewCanvas.height;
    const ctx = this.previewCtx;

    // Mirrored camera feed
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(this.videoEl, -pw, 0, pw, ph);
    ctx.restore();

    // Subtle Sabrinarticle dark velvet wash
    ctx.fillStyle = "rgba(21, 18, 25, 0.34)";
    ctx.fillRect(0, 0, pw, ph);

    // Highlight active Left/Right edge switching zones (Gallery Navigation Mode only)
    if (!this.paintingMode) {
      const leftHighlight = this.state.dwellSide === "left";
      const rightHighlight = this.state.dwellSide === "right";

      ctx.fillStyle = leftHighlight ? "rgba(197, 155, 95, 0.22)" : "rgba(197, 155, 95, 0.05)";
      ctx.fillRect(0, 0, pw * 0.24, ph);
      ctx.fillStyle = rightHighlight ? "rgba(197, 155, 95, 0.22)" : "rgba(197, 155, 95, 0.05)";
      ctx.fillRect(pw * 0.76, 0, pw * 0.24, ph);

      ctx.strokeStyle = "rgba(197, 155, 95, 0.38)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(pw * 0.24, 0);
      ctx.lineTo(pw * 0.24, ph);
      ctx.moveTo(pw * 0.76, 0);
      ctx.lineTo(pw * 0.76, ph);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw real 21-point golden hand skeleton!
    if (lm) {
      ctx.strokeStyle = "rgba(230, 195, 135, 0.88)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.moveTo((1 - lm[a].x) * pw, lm[a].y * ph);
        ctx.lineTo((1 - lm[b].x) * pw, lm[b].y * ph);
      }
      ctx.stroke();

      for (let i = 0; i < lm.length; i++) {
        const x = (1 - lm[i].x) * pw;
        const y = lm[i].y * ph;
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        ctx.beginPath();
        ctx.arc(x, y, isTip ? 3.2 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = i === 8 && this.state.handGesture === "point" ? "#ff7db3" : isTip ? "#fff5e0" : "#c59b5f";
        ctx.fill();
      }

      // Radial hold ring around palm when dwelling
      const px = this.smoothPalmX * pw;
      const py = this.smoothPalmY * ph;
      if (this.state.dwellProgress > 0) {
        ctx.beginPath();
        ctx.arc(
          px,
          py,
          20,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * this.state.dwellProgress
        );
        ctx.strokeStyle = "#f279a8";
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
    }

    // Live gesture status badge at bottom of preview
    ctx.fillStyle = "rgba(21, 18, 25, 0.78)";
    ctx.fillRect(0, ph - 22, pw, 22);
    ctx.fillStyle = lm ? "#f5e3c3" : "#a99fb0";
    ctx.font = "11px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.state.handGestureLabel, pw / 2, ph - 7);
  }

  // =========================================================================
  // 2. DeviceOrientation Gyroscope + Desktop Virtual Tilt Pad
  // =========================================================================
  async toggleHardwareGyro() {
    if (this.state.gyroActive) {
      window.removeEventListener("deviceorientation", this._boundOrientation);
      this.state.gyroActive = false;
      this.hwGyroX = 0;
      this.hwGyroY = 0;
      this.onToast("已關閉裝置陀螺儀感測");
      return false;
    }

    if (typeof DeviceOrientationEvent === "undefined") {
      this.onToast("此裝置不支援硬體陀螺儀，請直接使用下方「虛擬空間傾斜墊」");
      return false;
    }

    try {
      if (typeof DeviceOrientationEvent.requestPermission === "function") {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== "granted") {
          this.onToast("未授予陀螺儀權限");
          return false;
        }
      }
      window.addEventListener("deviceorientation", this._boundOrientation, true);
      this.state.gyroActive = true;
      this.onToast("📱 裝置陀螺儀已連線（傾斜手機／平板即可環視藝廊）");
      return true;
    } catch (_) {
      this.onToast("無法開啟硬體陀螺儀，請改用下方虛擬空間傾斜墊");
      return false;
    }
  }

  _handleDeviceOrientation(e) {
    if (e.gamma == null || e.beta == null) return;
    const clampedGamma = Math.max(-45, Math.min(45, e.gamma));
    const clampedBeta = Math.max(-45, Math.min(45, e.beta - 45));
    this.hwGyroX = clampedGamma / 45;
    this.hwGyroY = clampedBeta / 45;
    this.state.gyroRoll = Math.round(clampedGamma);
    this.state.gyroPitch = Math.round(clampedBeta);
  }

  setVirtualGyro(nx, ny, active = true) {
    this.vGyroX = Math.max(-1, Math.min(1, nx));
    this.vGyroY = Math.max(-1, Math.min(1, ny));
    this.state.virtualGyroActive =
      active && (Math.abs(this.vGyroX) > 0.01 || Math.abs(this.vGyroY) > 0.01);
    if (!this.state.gyroActive) {
      this.state.gyroRoll = Math.round(this.vGyroX * 42);
      this.state.gyroPitch = Math.round(this.vGyroY * 32);
    }
  }

  resetVirtualGyro() {
    this.vGyroX = 0;
    this.vGyroY = 0;
    this.state.virtualGyroActive = false;
    if (!this.state.gyroActive) {
      this.state.gyroRoll = 0;
      this.state.gyroPitch = 0;
    }
  }

  // =========================================================================
  // 3. Web Audio Acoustic Resonance Engine (BGM《恩典微光》+ Live Mic)
  // =========================================================================
  _ensureAudioCtx() {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContextClass();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.82;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = 0.62;
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume();
    }
  }

  async toggleBgm() {
    if (this.state.audioMode === "bgm") {
      this.stopAudio();
      return "off";
    }
    this.stopMicOnly();
    this._ensureAudioCtx();

    if (!this.bgmAudio) {
      this.bgmAudio = new Audio("./assets/trace_of_light_bgm.m4a");
      this.bgmAudio.loop = true;
      this.bgmAudio.crossOrigin = "anonymous";
      this.bgmSource = this.audioCtx.createMediaElementSource(this.bgmAudio);
      this.bgmSource.connect(this.analyser);
      this.analyser.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
    } else {
      try {
        this.analyser.connect(this.gainNode);
        this.gainNode.connect(this.audioCtx.destination);
      } catch (_) {}
    }

    try {
      await this.bgmAudio.play();
      this.state.audioMode = "bgm";
      this.onToast("♫《恩典微光 Grace in the Light》聲波共振啟動");
      return "bgm";
    } catch (_) {
      this.onToast("瀏覽器阻擋自動播放，請再點擊一次啟動音樂");
      return "off";
    }
  }

  async toggleMic() {
    if (this.state.audioMode === "mic") {
      this.stopAudio();
      return "off";
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onToast("此瀏覽器不支援麥克風聲波感測");
      return "off";
    }

    this.stopBgmOnly();
    this._ensureAudioCtx();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.micStream = stream;
      this.micSource = this.audioCtx.createMediaStreamSource(stream);
      try {
        this.analyser.disconnect(this.gainNode);
      } catch (_) {}
      this.micSource.connect(this.analyser);
      this.state.audioMode = "mic";
      this.onToast("🎙️ 麥克風聲波感測已啟動（試著拍手或播放音樂）");
      return "mic";
    } catch (_) {
      this.onToast("無法取得麥克風權限，可改用《恩典微光》配樂共振");
      return "off";
    }
  }

  stopBgmOnly() {
    if (this.bgmAudio && !this.bgmAudio.paused) this.bgmAudio.pause();
  }

  stopMicOnly() {
    if (this.micSource) {
      try { this.micSource.disconnect(); } catch (_) {}
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  stopAudio() {
    this.stopBgmOnly();
    this.stopMicOnly();
    this.state.audioMode = "off";
    this.state.audioBass = 0;
    this.state.audioMid = 0;
    this.state.audioTreble = 0;
    this.state.audioOverall = 0;
    this.state.spectrum16.fill(0);
  }

  _updateAudio() {
    if (this.state.audioMode === "off" || !this.analyser || !this.freqData) {
      this.state.audioBass *= 0.9;
      this.state.audioMid *= 0.9;
      this.state.audioTreble *= 0.9;
      this.state.audioOverall *= 0.9;
      for (let i = 0; i < 16; i++) this.state.spectrum16[i] *= 0.85;
      return;
    }

    this.analyser.getByteFrequencyData(this.freqData);
    const boost = this.state.audioMode === "mic" ? 1.65 : 1.18;

    const avgRange = (start, end) => {
      let s = 0;
      for (let i = start; i < end; i++) s += this.freqData[i];
      return Math.min(1, (s / Math.max(1, end - start) / 255) * boost);
    };

    const bass = avgRange(1, 10);
    const mid = avgRange(10, 38);
    const treble = avgRange(38, 84);
    const overall = bass * 0.45 + mid * 0.38 + treble * 0.17;

    this.state.audioBass += (bass - this.state.audioBass) * 0.28;
    this.state.audioMid += (mid - this.state.audioMid) * 0.26;
    this.state.audioTreble += (treble - this.state.audioTreble) * 0.24;
    this.state.audioOverall += (overall - this.state.audioOverall) * 0.26;

    for (let i = 0; i < 16; i++) {
      const binStart = Math.floor(i * 4) + 1;
      const val = avgRange(binStart, binStart + 4);
      this.state.spectrum16[i] += (val - this.state.spectrum16[i]) * 0.35;
    }
  }

  // =========================================================================
  // Master Per-Frame Update
  // =========================================================================
  update(now = performance.now()) {
    this._updateWebcam(now);
    this._updateAudio();

    // Spatial parallax offset (Gyro / Virtual Tilt Pad / Gentle Cursor)
    // Note: Webcam now drives true spherical Orbit & Zoom directly in main.js!
    let targetYaw = this.state.cursorX * 0.22;
    let targetPitch = this.state.cursorY * 0.15;

    if (this.state.virtualGyroActive) {
      targetYaw = this.vGyroX * 1.05;
      targetPitch = this.vGyroY * 0.85;
    }
    if (this.state.gyroActive) {
      targetYaw = this.hwGyroX * 1.1;
      targetPitch = this.hwGyroY * 0.9;
    }

    this.state.yawOffset += (targetYaw - this.state.yawOffset) * 0.08;
    this.state.pitchOffset += (targetPitch - this.state.pitchOffset) * 0.08;

    return this.state;
  }
}
