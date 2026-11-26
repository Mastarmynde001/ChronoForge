# Implementation Plan: ChronoForge

- [x] 1. Implement C++20 Rigid-Body Physics, Kalman Filter, and PID Core
  - [x] 1.1 Create `engine/include/types.hpp` defining `StateVector`, `PlantParams`, `PidGains`, and POD `TelemetrySample` using SI units (`m`, `kg`, `rad`, `s`, `N`).
  - [x] 1.2 Implement `engine/include/plant.hpp` and `engine/src/plant.cpp` with nonlinear cart-pole equations of motion and a fixed-step RK4 integrator (`dt = 0.001 s`).
  - [x] 1.3 Implement `engine/include/kalman.hpp` and `engine/src/kalman.cpp` for 1D angular position/velocity state estimation with configurable `Q` and `R` covariances.
  - [x] 1.4 Implement `engine/include/pid.hpp` and `engine/src/pid.cpp` with anti-windup clamping and actuator force saturation.
  - [x] 1.5 Implement `engine/include/simulation.hpp` and `engine/src/simulation.cpp` combining plant, Kalman filter, PID controller, deterministic PRNG sensor noise, and a fixed-size `1024`-sample telemetry ring buffer with zero heap allocations in `step()`.

- [x] 2. Create Native C++20 Unit Tests & Emscripten WebAssembly Build Pipeline
  - [x] 2.1 Write `tests/test_engine.cpp` validating RK4 physics accuracy, Kalman noise reduction, and closed-loop stabilization convergence.
  - [x] 2.2 Verify `.kiro/hooks/verify-cpp-engine.kiro.hook` compiles and passes `tests/test_engine.cpp` cleanly under `g++ -std=c++20 -Wall -Wextra`.
  - [x] 2.3 Write `engine/src/bindings.cpp` exposing `SimulationEngine` and `TelemetrySample` via Emscripten `embind`.
  - [x] 2.4 Create `build_wasm.sh` compiling `engine/src/*.cpp` with `em++ -std=c++20 -O3 --bind` into `web/wasm/chronoforge.js` and `web/wasm/chronoforge.wasm`.

- [x] 3. Build 1980s CRT Vector Oscilloscope & Cart-Pole Viewport UI
  - [x] 3.1 Create `web/index.html` and `web/css/crt.css` featuring phosphor-green/amber CRT styling, scanline overlay, physical rotary/slider gain controls, disturbance impulse buttons, and fault reset switch.
  - [x] 3.2 Implement `web/js/oscilloscope.js` rendering the dual-trace HTML5 Canvas waveform display with phosphor persistence trails, graticule scaling, and live cart-pole vector schematic.
  - [x] 3.3 Implement `web/js/audio.js` providing optional WebAudio API tactile switch clicks and control-effort hum synthesis.

- [x] 4. Implement AI Stability Co-Pilot & Live Gain Hot-Injection
  - [x] 4.1 Implement `web/js/copilot.js` telemetry analyzer computing peak overshoot, oscillation frequency, and damping metrics from the live telemetry buffer.
  - [x] 4.2 Add dual-mode solver support: optional OpenAI/Anthropic-compatible LLM API diagnosis (via `sessionStorage` key) plus deterministic offline analytical pole-placement fallback.
  - [x] 4.3 Wire one-click **Inject Gains into WASM** hot-reloading and before/after stabilization comparison readout.

- [x] 5. Final Polish, Documentation & Kiroween Submission Package
  - [x] 5.1 Write comprehensive `README.md` with architecture diagram, build/run instructions, and Kiroween category details.
  - [x] 5.2 Run end-to-end verification in Kiro IDE, confirm all `.kiro/specs`, `.kiro/steering`, and `.kiro/hooks` files are committed cleanly, and record the `< 3 min` YouTube demo.
