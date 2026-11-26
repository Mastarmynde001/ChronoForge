#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "${SCRIPT_DIR}/web/wasm"

if ! command -v em++ &> /dev/null; then
    echo "[WARN] em++ (Emscripten) not found in PATH."
    echo "[INFO] If emsdk is installed, run: source /path/to/emsdk/emsdk_env.sh"
    echo "[INFO] Web app will run using the deterministic JavaScript physics engine."
    exit 0
fi

echo "[BUILD] Compiling ChronoForge C++20 core to WebAssembly via Emscripten..."
em++ -std=c++20 -O3 -Wall -Wextra \
    -I"${SCRIPT_DIR}/engine/include" \
    "${SCRIPT_DIR}/engine/src/kalman.cpp" \
    "${SCRIPT_DIR}/engine/src/pid.cpp" \
    "${SCRIPT_DIR}/engine/src/plant.cpp" \
    "${SCRIPT_DIR}/engine/src/simulation.cpp" \
    "${SCRIPT_DIR}/engine/src/bindings.cpp" \
    --bind \
    -s MODULARIZE=1 \
    -s EXPORT_ES6=1 \
    -s EXPORT_NAME="createChronoForgeModule" \
    -s EXPORTED_RUNTIME_METHODS='["cwrap"]' \
    -s ALLOW_MEMORY_GROWTH=1 \
    -o "${SCRIPT_DIR}/web/wasm/chronoforge.js"

echo "[SUCCESS] Compiled web/wasm/chronoforge.js and web/wasm/chronoforge.wasm"
