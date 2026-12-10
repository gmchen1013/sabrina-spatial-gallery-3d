#!/bin/zsh
# 一鍵啟動「舞繪天跡・空間光影藝廊 3D 原型」本機預覽伺服器
set -e

PORT="${1:-8088}"
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "============================================================"
echo "  莎文主藝 Sabrinarticle｜舞繪天跡 3D 空間光影藝廊原型"
echo "  本機網址：http://localhost:${PORT}/"
echo "  提示：localhost 支援攝影機與麥克風空間感測權限"
echo "  按 Ctrl + C 即可停止伺服器"
echo "============================================================"

(sleep 1 && open "http://localhost:${PORT}/") &
python3 -m http.server "${PORT}" --directory "${DIR}"
