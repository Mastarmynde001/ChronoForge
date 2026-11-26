# System Requirements: ChronoForge

## Overview
ChronoForge is an interactive, zero-backend browser application built for the Kiroween 2026 "Frankenstein" category. It stitches together a deterministic C++20 inverted-pendulum physics core, a WebAssembly/Emscripten bridge, an authentic 1980s vector CRT storage oscilloscope interface, and an offline-capable AI stability co-pilot.

---

## Requirement 1: Real-Time C++20 Physics & State Estimation Core

1. **Nonlinear Plant Dynamics (`CartPolePlant`):**
   - Model an inverted pendulum on a cart with cart mass $M$, pole mass $m$, pole half-length $l$, friction $b$, and gravitational acceleration $g$.
   - Continuous state vector $\mathbf{x} = [x, \dot{x}, \theta, \dot{\theta}]^T$, where $\theta = 0\text{ rad}$ represents upright vertical equilibrium.
   - Deterministic 4th-order Runge-Kutta (RK4) integration with fixed timestep $dt = 0.001\text{ s}$ ($1000\text{ Hz}$).
   - Bounded horizontal track with limits at $\pm 2.4\text{ m}$ and pendulum inversion limits at $\pm \pi/2\text{ rad}$.

2. **Angular State Estimator (`KalmanFilter1D`):**
   - Continuous-discrete 1D Kalman filter estimating pendulum angle $\hat{\theta}$ and angular velocity $\hat{\dot{\theta}}$ from noisy encoder readings $z_k = \theta_k + v_k$.
   - Configurable process noise spectral densities ($Q_{angle}, Q_{rate}$) and measurement noise variance ($R_{measure}$).
   - Fast velocity convergence without phase lag to preserve derivative controller damping.

3. **Closed-Loop Controller (`PidController`):**
   - Saturated control force $u \in [-40.0, +40.0]\text{ N}$.
   - Proportional-Integral-Derivative control on angular error with conditional anti-windup integration ($[-25.0, +25.0]\text{ N}$).
   - Cart-centering state feedback ($k_x x + k_v \dot{x}$) maintaining cart position near track center without destabilizing the pole.

4. **Deterministic Simulation Engine (`SimulationEngine`):**
   - High-throughput fixed-capacity ring buffer ($1024$ samples) storing Plain-Old-Data `TelemetrySample` objects.
   - **Zero heap allocations** (`new`, `malloc`, vector resizing) inside the $1000\text{ Hz}$ physics loop.
   - Deterministic SplitMix64 PRNG with Box-Muller transform for reproducible Gaussian sensor noise.

---

## Requirement 2: 1980s CRT Vector Oscilloscope & Viewport UI

1. **CRT Visual Aesthetics:**
   - Dual-viewport green phosphor (`#33ff66`) and amber (`#ffb833`) CRT vector display.
   - Authentic curved glass bezel, inner shadow vignette, subtle scanline overlay, and phosphor bloom glow.
   - Smooth canvas rendering at $60\text{ FPS}$ driven by `engine.stepFrame(16)`.

2. **Trace A: Real-Time Vector Viewport:**
   - Visualizes horizontal track with limit bumpers at $\pm 2.4\text{ m}$.
   - Vector cart body with wheels moving at true position $x$.
   - Rotating pendulum rod with center-of-mass bob at angle $\theta_{true}$.
   - Reference ghost line indicating target angle setpoint.
   - Dynamic vector arrow indicating instantaneous actuator force magnitude and direction.

3. **Trace B: Dual-Channel Storage Oscilloscope:**
   - $10 \times 8$ division graticule grid with axis subdivision ticks.
   - **Channel 1 (Phosphor Green):** Vector plot of filtered estimate $\hat{\theta}$ overlaying noisy scatter dots $\theta_{raw}$.
   - **Channel 2 (Amber):** Scaled actuator control effort $u(t)$.
   - Configurable horizontal timebase ($50$, $100$, $200$, $500\text{ ms/div}$).
   - Configurable vertical deflection ($0.05$, $0.1$, $0.2$, $0.5\text{ rad/div}$).
   - Adjustable phosphor persistence decay trails (Short, Medium, Long).

4. **Hardware Console Controls:**
   - Real-time slide pots and readouts for $K_p$, $K_i$, $K_d$, sensor noise $\sigma$, and setpoint angle $\theta_{ref}$.
   - Momentary disturbance impulse buttons ($\pm 25\text{ N Kick}$).
   - Instability injection preset ($K_p = 22.0, K_i = 0.0, K_d = 1.2$).
   - Master fault reset switch flashing upon divergence or boundary collision.

5. **WebAudio API Sound Synthesis:**
   - Tactile mechanical switch click synthesis upon control adjustment.
   - Dynamic control-effort transformer hum ($60\text{ Hz}$ / $120\text{ Hz}$) modulating volume with actuator force $|u|$.
   - Muted by default with toggle control and active LED indicator.

---

## Requirement 3: AI Stability Co-Pilot & Live Gain Hot-Injection

1. **Telemetry Feature Extractor:**
   - Real-time window analysis over the last $500$ samples from `engine.getRecentHistory(500)`.
   - Computes peak overshoot %, zero-crossing oscillation frequency (Hz), RMS angular error (rad), and actuator saturation %.
   - Classifies system stability into `STABLE`, `UNDERDAMPED_RINGING`, `DIVERGING`, or `CRASHED`.

2. **Dual-Mode Diagnostic Solver:**
   - **Online Cloud LLM Mode:** Optional user-supplied OpenAI or Anthropic API key stored exclusively in browser `sessionStorage`. Sends structured telemetry JSON and receives natural-language root-cause diagnosis with proposed gains.
   - **Deterministic Offline Fallback:** Automatically calculates exact stabilizing gains via closed-loop pole placement from plant parameters ($M, m, l, g$) if no API key is present or network fails.

3. **Live WASM Gain Hot-Injection:**
   - Visual gain diff display ($K_p, K_i, K_d$) comparing active vs. proposed values.
   - One-click `INJECT GAINS INTO WASM` button calling `engine.setPidGains(kp, ki, kd)` live.
   - Automated 1.5-second post-injection settling verification displaying percentage RMS error reduction.

---

## Requirement 4: Verification, Security & Offline Reliability

1. **Native C++20 Test Suite:**
   - Automated testing in `tests/test_engine.cpp` verifying RK4 energy conservation ($< 10^{-6}$ relative error), Kalman noise reduction ($> 4\times$ variance suppression), and nominal + impulse stabilization.
   - Automated build & test hook in `.kiro/hooks/verify-cpp-engine.kiro.hook`.

2. **Zero-Backend Architecture:**
   - Fully client-side execution; requires only a static HTTP web server (`python3 -m http.server 8080 -d web`).
   - Zero hardcoded credentials or external package dependencies.
