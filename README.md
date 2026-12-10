# 舞繪天跡・空間光影藝廊（SabrinaSpatialGallery3D）

結合 **「莎文主藝 Sabrinarticle」** 美術館美學與 **「空間感知、控制」** 多模態感測概念的 Three.js 互動 3D 原型。零打包依賴（純靜態 HTML5 / CSS3 / ES Modules），可直接本機預覽，未來也能無痛嵌入 `sabrinarticle.com` 官網或獨立部署至 Cloudflare。

---

## 一、設計亮點（100% 延續 Sabrina 品牌基因）

- **雙重空間氛圍切換（`L` 鍵或右上按鈕）**：
  - **🌙 沉浸劇場黑（`#151219`）**：呼應 `stage.html` 沉浸式舞劇氛圍，透過美術館軌道聚光燈與漂浮香檳金光塵突顯畫作張力。
  - **☀️ 藝廊宣紙白（`#f5f2ed`）**：呼應 `index.html` 美術館留白美學，切換時 3D 霧氣、燈光、展廳地坪與 UI 皆平滑漸變。
- **圓形聖所藝廊建築**：收錄 2026《舞繪天跡》核心大畫與五大生命狀態主題畫（`追逐 → 停下 → 覺察 → 創造 → 存在`），採 4:5 原比例裱框、香檳金懸浮框與壓克力厚塗微起伏反光質感。
- **中央「以身體作為畫筆」動態流體光雕**：五道代表酒梅紅、流光粉、晨霧紫、暖曦杏與香檳金的 3D 彩帶，隨音樂頻譜與手勢舞動能量即時呼吸流轉。

---

## 二、可操控視角與四大空間感測模式

| 控制／感測模式 | 互動方式 | 3D 空間回饋 |
| :--- | :--- | :--- |
| **自由 3D 視角操控** | 滑鼠拖曳旋轉、滾輪縮放、點擊任一畫作平滑運鏡聚焦；底部按鈕或鍵盤 `0`–`6` / `←` `→` / `Space` | 順暢阻尼軌道運鏡、美術館說明牌浮現、聚光燈自動加亮聚焦作品 |
| **✋ AI 21 點手部骨架隔空控制（Webcam）** | 開啟「空間感測控制 → 啟動鏡頭」（Google MediaPipe 100% 瀏覽器本機端推論，影像不上傳） | 張掌 1:1 360° 旋轉視角、捏合上下縮放、食指空中潑畫、左右區停留 **0.85 秒** 切換作品、握拳切換全景 |
| **🧭 空間陀螺儀／虛擬傾斜墊** | 手機／平板可啟用 `DeviceOrientation` 實體陀螺儀（已內建 iOS 權限請求）；Mac 桌面版可直接拖曳「虛擬傾斜羅盤」 | 即時調整空間視角與互動補光角度，展現壓克力畫布與亮粉反光層次 |
| **🎙️ 聲波共振感測（Web Audio）** | 切換官方原創配樂《恩典微光》或開啟「環境麥克風」收音 | 16 段即時音頻頻譜驅動中央舞繪光帶波幅、核心亮度與 1,100 顆金粉粒子流速 |
| **🎨 空中潑畫光軌（Air-Brush）** | 按住 `Shift` 拖曳、開啟「空中潑畫筆刷」（`B` 鍵），或單指食指空中比劃；按 **`C`** 或頂部「清除潑畫」一鍵柔和消散 | 在 3D 藝廊空間中以莎繽娜代表色揮灑漂浮立體顏料與金粉光軌 |

---

## 三、本機啟動方式

因瀏覽器安全政策（ES Modules、攝影機與麥克風權限皆需在 `localhost` 或 `https` 下運作），請執行：

```bash
cd "/Users/chenzhengzhang/Library/Mobile Documents/com~apple~CloudDocs/Projects/空間感知、控制/SabrinaSpatialGallery3D"
./start.sh
```

啟動後瀏覽器會自動開啟 `http://localhost:8088/`。

---

## 四、一鍵發佈到 GitHub Pages（取得免費永久 HTTPS 手機實測網址）

本專案已預先配置好 `.nojekyll`、`.gitignore` 與 `.github/workflows/deploy-pages.yml`，且全站資源均採相對路徑（總大小約 2.7 MB），可直接部署至 GitHub Pages（HTTPS 網址讓 iPhone / Android 的前鏡頭手勢追蹤與陀螺儀完整生效）：

1. 在 GitHub 建立一個新的公開儲存庫（例如 `sabrina-spatial-gallery-3d`）。
2. 在本資料夾執行以下指令推送至 `main`：

```bash
cd "/Users/chenzhengzhang/Library/Mobile Documents/com~apple~CloudDocs/Projects/空間感知、控制/SabrinaSpatialGallery3D"
git init -b main
git add .
git commit -m "Deploy Sabrina Spatial Gallery 3D"
git remote add origin https://github.com/<你的帳號>/sabrina-spatial-gallery-3d.git
git push -u origin main
```

3. 到 GitHub 儲存庫的 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**，約 30 秒後即可取得永久 HTTPS 網址：
   `https://<你的帳號>.github.io/sabrina-spatial-gallery-3d/`

---

## 五、與既有 `AirGestureControl.app` 的串接設計

本原型已內建乾淨的快捷鍵事件層（`[` / `]` 切換作品、`Space` 暫停／續播環景、`L` 切換燈光氛圍、`M` 切換音樂、`B` 切換空中潑畫、`C` 清除潑畫），未來可在 `AirGestureControl` 新增「藝廊模式」，透過 macOS `CGEvent` 送出對應鍵值或本機 WebSocket，即可用 Apple Vision 手部骨架直接隔空操控本 3D 展間。
