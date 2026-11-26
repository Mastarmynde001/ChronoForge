# ChronoForge

> **Kiroween 2026 Hackathon Entry — "Frankenstein" Category**  
> *A chimera of modern native C++20 dynamics, WebAssembly Emscripten bindings, an authentic 1980s vector CRT storage oscilloscope, and an offline-capable AI stability co-pilot.*

---

## 1. Overview

ChronoForge is a zero-backend, client-side real-time inverted pendulum laboratory built for the **Kiroween 2026 "Frankenstein" Category**. It resurrects vintage analog vector test equipment aesthetics and splices them onto modern real-time control theory:

1. **Native C++20 Dynamics Core (`engine/`):** A rigid-body nonlinear physics engine integrating coupled cart-pole equations of motion at 1000 Hz using Runge-Kutta 4th order (RK4), a 1D continuous-discrete Kalman filter for sensor denoising, and a saturated PID controller with anti-windup clamping.
2. **WebAssembly Bridge (`build_wasm.sh` & `engine/src/bindings.cpp`):** High-performance Emscripten `embind` pipeline delivering zero-copy telemetry samples to the browser.
3. **1980s CRT Vector Oscilloscope (`web/`):** Zero-dependency HTML5 Canvas instrument featuring curved bezel styling, scanlines, dual-channel vector plotting with phosphor persistence decay trails, and tactile WebAudio API switch clicks and motor hum.
4. **AI Stability Co-Pilot (`web/js/copilot.js`):** An embedded diagnostic assistant that analyzes live step-response telemetry (overshoot %, oscillation Hz, RMS error, actuator saturation) to diagnose limit-cycle instability and hot-inject stabilizing PID gains into the running C++ core.

---

## 2. System Architecture

```text
+-----------------------------------------------------------------------------------------+
|                                    BROWSER RUNTIME                                      |
|                 (Vanilla ES2022 Modules + HTML5 Canvas + WebAudio API)                  |
|                                                                                         |
|  +---------------------------------------+     +-------------------------------------+  |
|  |     1980s CRT Vector Oscilloscope     |     |        AI Stability Co-Pilot        |  |
|  |                                       |     |                                     |  |
|  |  [Trace A: Cart-Pole Kinematics]      |     |  [Telemetry Feature Extractor]      |  |
|  |  - Cart position x, angle thetaTrue   |     |  - Overshoot, Oscillation Hz, RMS   |  |
|  |  - Target setpoint ghost marker       |     |  - Stability state classification   |  |
|  |  - Horizontal force vector arrow u    |     |                                     |  |
|  |                                       |     |  [Dual-Mode Diagnostic Solver]      |  |
|  |  [Trace B: Dual-Storage Oscilloscope] |     |  - Cloud LLM (OpenAI / Anthropic)   |  |
|  |  - CH1: thetaHat (Kalman) + thetaRaw  |     |  - Offline Analytical LQR Fallback  |  |
|  |  - CH2: Actuator effort u (Amber)     |     |                                     |  |
|  |  - 10x8 graticule, phosphor decay     |     |  [Live Gain Hot-Injection]          |  |
|  +---------------------------------------+     |  - setPidGains(Kp, Ki, Kd)          |  |
|                      ^                         |  - Before/After RMS comparison      |  |
|                      |                         +-------------------------------------+  |
|                      | TelemetrySample POD struct                 |                     |
|                      | (time, x, theta, u, crashed)               v setPidGains(...)    |
|  +-----------------------------------------------------------------------------------+  |
|  |                    Emscripten / WASM Bridge (chronoforge.js)                      |  |
|  +-----------------------------------------------------------------------------------+  |
+------------------------------------------|----------------------------------------------+
                                           |
+------------------------------------------v----------------------------------------------+
|                        C++20 NATIVE CORE (1000 Hz Fixed Step)                           |
|                                                                                         |
|   +-------------------+     +--------------------+     +----------------------------+   |
|   |   CartPolePlant   |     |   KalmanFilter1D   |     |       PidController        |   |
|   |  Nonlinear ODEs   | --> | 1D angular filter  | --> | Saturated control effort   |   |
|   |  RK4 (dt=0.001s)  |     | Q_rate, R_measure  |     | Anti-windup, Cart feedback |   |
|   +-------------------+     +--------------------+     +----------------------------+   |
|                                                                                         |
|   Zero heap allocations in step() | Fixed ring buffer (1024 samples) | SI units only   |
+-----------------------------------------------------------------------------------------+
```

---

## 3. Build & Run Instructions

### Prerequisites
- Modern C++20 compiler (`g++` 11+ or `clang++` 13+)
- Python 3 (for running the local HTTP server)
- *(Optional)* Emscripten SDK (`em++`) if rebuilding the native WebAssembly binary

### 1. Compile & Run C++20 Unit Tests
The C++20 test suite verifies RK4 energy conservation drift ($< 10^{-6}$), Kalman filter sensor noise suppression ($> 4\times$ variance reduction), nominal equilibrium stabilization, and $\pm 25\text{ N}$ impulse recovery:

```bash
g++ -std=c++20 -O2 -Wall -Wextra -Werror -Iengine/include engine/src/*.cpp tests/test_engine.cpp -o /tmp/chronoforge_test \
  && /tmp/chronoforge_test
```

### 2. Compile WebAssembly (Optional)
If Emscripten (`em++`) is installed and active in your PATH:

```bash
./build_wasm.sh
```

*Note: ChronoForge includes an automatic zero-error deterministic JavaScript physics engine fallback in `web/wasm/chronoforge.js`. If `em++` is not installed, the web interface loads and runs identical physics at 60 FPS seamlessly.*

### 3. Launch Local Web Server
Serve the `web/` directory over HTTP:

```bash
python3 -m http.server 8080 -d web
```

Open your browser to:
```
http://localhost:8080/
```

### 4. Automated CI & GitHub Pages Deployment
On every push to `main`, [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) runs the native C++20 unit test gate (`-Wall -Wextra -Werror`), installs Emscripten to compile `web/wasm/chronoforge.{js,wasm}` via `./build_wasm.sh`, and deploys `web/` to GitHub Pages.

---

## 4. How Kiro Was Used

ChronoForge was designed and verified using Kiro's spec-driven development methodology, persistent steering directives, and automated hooks:

1. **Spec-Driven Architecture (`.kiro/specs/chronoforge/`):**
   - [`requirements.md`](.kiro/specs/chronoforge/requirements.md): Exhaustive functional and non-functional specifications covering the physics engine, CRT rendering, dual-mode co-pilot, and security standards.
   - [`design.md`](.kiro/specs/chronoforge/design.md): System architecture, mathematical formulation of cart-pole dynamics, state estimation equations, and sequence flows.
   - [`tasks.md`](.kiro/specs/chronoforge/tasks.md): Phased, step-by-step implementation plan tracking milestones from native rigid-body dynamics through final verification.

2. **Persistent Steering Directives (`.kiro/steering/architecture.md`):**
   - Governed strict engineering rules: zero heap allocations in `step(double dt)`, SI units everywhere, explicit namespace qualification (`std::`), and secure handling of user LLM API keys via browser `sessionStorage` with deterministic offline fallbacks.

3. **Automated Agent Hooks (`.kiro/hooks/`):**
   - [`verify-cpp-engine.kiro.hook`](.kiro/hooks/verify-cpp-engine.kiro.hook): Triggered on every save of `engine/src/*.cpp` and `engine/include/*.hpp` to compile and execute the native unit test suite, ensuring immediate feedback on regressions.

---

## 5. Security & Privacy

- **Zero-Backend Architecture:** 100% of the simulation, rendering, and offline analytical solver code runs client-side in the browser.
- **Session-Only API Keys:** Optional OpenAI or Anthropic API keys entered for cloud-based LLM diagnosis are stored strictly in browser `sessionStorage`. They are never written to disk, sent to any intermediary backend, or committed to version control.
- **Deterministic Offline Fallback:** When no API key is supplied or when offline, the analytical pole-placement solver executes instantly.

---

## 6. License

This project is licensed under the MIT License — see the [`LICENSE`](LICENSE) file for details.
