# Technical Design Document: ChronoForge

## 1. System Architecture
ChronoForge uses a zero-backend, client-side "Frankenstein" architecture where deterministic native C++20 simulation code executes inside a browser WebAssembly sandbox, feeding a high-contrast 1980s vector oscilloscope canvas and an offline-capable AI stability co-pilot.

+-----------------------------------------------------------------------+
| Browser Runtime (Vanilla ES2022 + HTML5 Canvas + WebAudio API)        |
|                                                                       |
|  +-----------------------+     +-----------------------------------+  |
|  | CRT Vector Canvas     |     | AI Stability Co-Pilot             |  |
|  | - Cart-Pole Vector    |     | - Telemetry Feature Extractor     |  |
|  | - Dual-Trace Scope    |     | - LLM API Client (Optional Key)   |  |
|  | - Phosphor Decay      |     | - Offline Pole-Placement Fallback |  |
|  +-----------+-----------+     +-----------------+-----------------+  |
|              ^                                   |                    |
|              | TelemetrySample struct            | setGains(Kp,Ki,Kd) |
|              | (zero-copy WASM heap view)        v                    |
|  +-----------+-----------------------------------+-----------------+  |
|  | Emscripten embind Bridge (chronoforge.js / chronoforge.wasm)    |  |
|  +---------------------------------+-------------------------------+  |
+------------------------------------|----------------------------------+
|
+------------------------------------v----------------------------------+
| C++20 Real-Time Core (engine/include & engine/src)                    |
|  - CartPolePlant (Nonlinear ODEs + RK4 fixed-step dt=0.001s)          |
|  - KalmanFilter1D (Predict/Update angular state estimator)            |
|  - PidController (Anti-windup clamping + derivative low-pass filter)  |
|  - Fixed RingBuffer<TelemetrySample, 1024> (No heap allocations)      |
+-----------------------------------------------------------------------+


---

## 2. Core Components & C++20 Interfaces

### 2.1 `CartPolePlant` (`engine/include/plant.hpp`)
Models a cart of mass $M$ (`kg`) moving along a 1D track with friction $b$, carrying an inverted pendulum of mass $m$ (`kg`) and half-length $l$ (`m`).
* **State Vector:** $\mathbf{x} = [x, \dot{x}, \theta, \dot{\theta}]^T$ where $\theta = 0$ is upright vertical equilibrium.
* **Integration:** Fixed-step RK4 at `dt = 0.001` seconds (`1000 Hz` control loop; `16` substeps per `60 FPS` animation frame).

### 2.2 `KalmanFilter1D` (`engine/include/kalman.hpp`)
Estimates $[\hat{\theta}, \hat{\dot{\theta}}]^T$ from noisy encoder measurements $z_k = \theta_k + v_k$, where $v_k \sim \mathcal{N}(0, R)$ and process noise covariance is $Q$.

### 2.3 `PidController` (`engine/include/pid.hpp`)
Computes control force $u$ (`N`) on the cart:
$$u(t) = K_p e(t) + K_i \int_0^t e(\tau)\,d\tau + K_d \frac{d\hat{\theta}}{dt}$$
* Includes integral anti-windup clamping (`[-50.0, 50.0] N`) and actuator saturation (`±35.0 N`).

### 2.4 Emscripten `embind` API (`engine/src/bindings.cpp`)
Exposes clean C++ methods to JavaScript:
* `SimulationEngine()` — initializes default balanced-pendulum parameters.
* `void stepFrame(int substeps)` — advances physics & control loop deterministically.
* `void applyImpulse(double force_n)` — injects an instantaneous disturbance kick.
* `void setPidGains(double kp, double ki, double kd)` — hot-swaps controller gains.
* `void setPlantParams(double cart_mass, double pole_mass, double pole_length, double noise_std)`
* `void reset()` — restores initial state near upright equilibrium (`theta = 0.08 rad`).
* `TelemetrySample getLatestTelemetry()` — returns POD struct (`time`, `x`, `theta_raw`, `theta_hat`, `theta_dot`, `control_u`, `crashed`).

---

## 3. Sequence Flow: Instability Diagnosis & Live Gain Injection

User clicks "Inject Instability" (e.g. Kp=8, Kd=0.1)
-> JS calls wasmEngine.setPidGains(8, 0, 0.1)
-> Oscilloscope renders growing sinusoidal ringing in theta_hat
User clicks "AI Co-Pilot: Diagnose & Stabilize"
-> copilot.js samples last 500 TelemetrySamples from ring buffer
-> Computes overshoot %, zero-crossing oscillation Hz, and damping ratio
-> IF API key present: queries LLM for JSON { diagnosis, kp, ki, kd }
-> ELSE: computes linearized LQR / critical-damping gains locally
-> UI displays root-cause diagnostic card + proposed gains
User clicks "Apply Patch to C++ Core"
-> JS calls wasmEngine.setPidGains(patch.kp, patch.ki, patch.kd)
-> Oscilloscope trace damps smoothly back to 0.00 rad within < 1.5s


---

## 4. Error Handling & Edge Cases
* **WASM Load Failure:** If WebAssembly instantiation fails or files are missing, display a clear CRT diagnostic banner with the exact `./build_wasm.sh` command.
* **Numerical Divergence Guard:** Clamp state derivatives and check `std::isfinite()` after every RK4 step; if `NaN` or `|theta| > pi/2` occurs, transition cleanly to `crashed = true` instead of propagating `NaN` to Canvas rendering.
* **Offline / Rate-Limited Co-Pilot:** Seamless automatic fallback to the deterministic analytical pole-placement solver so live demos never stall on network latency.

---

## 5. Verification & Testing Strategy
1. **Native C++20 Unit Suite (`tests/test_engine.cpp`):** Automated via `.kiro/hooks/verify-cpp-engine.kiro.hook` on every C++ save; tests RK4 free-fall dynamics, Kalman variance reduction on synthetic Gaussian noise, and closed-loop stabilization from `theta = 0.25 rad` to `< 0.01 rad` within `2.0 s`.
2. **Browser Integration Check:** Verify `60 FPS` frame budget (`< 4 ms` WASM step time per frame) and hot-reload gain injection in Chromium/Firefox.
