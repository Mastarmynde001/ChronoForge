---
inclusion: always
---
# ChronoForge Architecture & Engineering Standards

## Core Stack ("Frankenstein" Chimera)
1. **Physics & Control Core (`engine/`):** Modern C++20 compiled to WebAssembly via Emscripten (`em++` with `--bind` / `embind`).
2. **Retro Oscilloscope UI (`web/`):** Zero-dependency HTML5 Canvas CRT vector oscilloscope + WebAudio API phosphor hum/click synthesis + vanilla ES2022 modules.
3. **AI Stability Co-Pilot (`web/js/copilot.js`):** Analyzes real-time step-response telemetry (overshoot, settling time, oscillation frequency) and outputs structured PID/Kalman gain patches that hot-reload into the live C++ WASM instance.

## Strict C++20 Rules
- Standard: `-std=c++20 -O3 -Wall -Wextra`
- **NEVER** use `using namespace std;` — always use explicit `std::` qualification.
- **Zero heap allocations** (`new`, `malloc`, dynamic `std::vector` resizing) inside the deterministic `step(double dt)` physics/control loop.
- All physical quantities must use SI units (`m`, `kg`, `rad`, `s`, `N`, `N*m`) documented in header comments.

## Repository & Security Hygiene
- Never hardcode API keys; accept optional user-supplied LLM API keys via browser `sessionStorage` with a deterministic local heuristic fallback so the app works 100% offline.
- Keep `/.kiro` committed and synchronized with implementation milestones.
