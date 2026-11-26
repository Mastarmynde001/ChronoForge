/**
 * ChronoForge AI Stability Co-Pilot
 * Real-time telemetry feature extraction, dual-mode (LLM / Offline LQR) root-cause solver,
 * and live WASM gain hot-injection with before/after stabilization metrics.
 */

export class TelemetryFeatureExtractor {
    /**
     * Extracts dynamic stability features from recent telemetry samples.
     * @param {Array} history Array of TelemetrySample objects (up to 500)
     * @returns {Object} Extracted metrics and stability classification
     */
    static extract(history) {
        if (!history || history.length === 0) {
            return {
                sampleCount: 0,
                rmsError: 0.0,
                peakOvershootPct: 0.0,
                peakAngleRad: 0.0,
                oscillationHz: 0.0,
                zeroCrossings: 0,
                actuatorSaturationPct: 0.0,
                crashed: false,
                stabilityState: 'STABLE'
            };
        }

        const n = history.length;
        let sumSqErr = 0.0;
        let peakErr = 0.0;
        let zeroCrossings = 0;
        let saturatedCount = 0;
        let isCrashed = false;

        const firstTime = history[0].time || 0.0;
        const lastTime = history[n - 1].time || 0.0;
        const duration = Math.max(0.001, lastTime - firstTime);

        let prevSign = 0;

        for (let i = 0; i < n; i++) {
            const s = history[i];
            const theta = s.thetaHat ?? s.theta_hat ?? s.thetaTrue ?? s.theta_true ?? 0.0;
            const setpoint = s.setpoint ?? 0.0;
            const err = theta - setpoint;
            const u = s.controlU ?? s.control_u ?? 0.0;

            if (s.crashed || Math.abs(theta) >= (Math.PI * 0.5) || Math.abs(s.x || 0.0) >= 2.4) {
                isCrashed = true;
            }

            sumSqErr += err * err;
            const absErr = Math.abs(err);
            if (absErr > peakErr) {
                peakErr = absErr;
            }

            // Zero crossings detection with hysteresis deadband
            const sign = Math.abs(err) > 0.005 ? Math.sign(err) : 0;
            if (sign !== 0 && prevSign !== 0 && sign !== prevSign) {
                zeroCrossings++;
            }
            if (sign !== 0) {
                prevSign = sign;
            }

            // Actuator saturation (limit is +-40 N)
            if (Math.abs(u) >= 39.5) {
                saturatedCount++;
            }
        }

        const rmsError = Math.sqrt(sumSqErr / n);
        const actuatorSaturationPct = (saturatedCount / n) * 100.0;

        // Oscillation frequency = zero-crossings / (2 * duration)
        const oscillationHz = zeroCrossings >= 2 ? (zeroCrossings / 2.0) / duration : 0.0;

        // Overshoot percentage relative to 0.1 rad (~5.7 deg) baseline
        const peakOvershootPct = Math.min(500.0, (peakErr / 0.10) * 100.0);

        // Classify Stability State
        let stabilityState = 'STABLE';
        if (isCrashed) {
            stabilityState = 'CRASHED';
        } else if (rmsError > 0.35 || actuatorSaturationPct > 70.0) {
            stabilityState = 'DIVERGING';
        } else if (zeroCrossings >= 3 || rmsError > 0.025 || oscillationHz > 0.8) {
            stabilityState = 'UNDERDAMPED_RINGING';
        } else {
            stabilityState = 'STABLE';
        }

        return {
            sampleCount: n,
            duration,
            rmsError,
            peakOvershootPct,
            peakAngleRad: peakErr,
            oscillationHz,
            zeroCrossings,
            actuatorSaturationPct,
            crashed: isCrashed,
            stabilityState
        };
    }
}

export class StabilityCoPilot {
    constructor() {
        this.storageKey = 'chronoforge_api_key';
        this.providerKey = 'chronoforge_api_provider'; // 'openai' | 'anthropic'
    }

    getApiKey() {
        return sessionStorage.getItem(this.storageKey) || '';
    }

    setApiKey(key, provider = 'openai') {
        if (!key) {
            sessionStorage.removeItem(this.storageKey);
            sessionStorage.removeItem(this.providerKey);
        } else {
            sessionStorage.setItem(this.storageKey, key.trim());
            sessionStorage.setItem(this.providerKey, provider);
        }
    }

    isOnlineMode() {
        return Boolean(this.getApiKey());
    }

    /**
     * Solves for optimal stabilizing gains and provides an engineering diagnosis.
     * Tries LLM if API key configured; automatically falls back to analytical pole placement.
     */
    async diagnose(features, currentGains, plantParams) {
        const apiKey = this.getApiKey();

        if (apiKey) {
            try {
                const llmResult = await this._queryLLM(apiKey, features, currentGains, plantParams);
                if (llmResult && Number.isFinite(llmResult.kp) && Number.isFinite(llmResult.kd)) {
                    return {
                        ...llmResult,
                        mode: 'LLM (Cloud AI)'
                    };
                }
            } catch (err) {
                console.warn('[CoPilot] LLM query failed, falling back to analytical pole placement:', err?.message || 'Network/timeout');
            }
        }

        // Offline Analytical Pole-Placement Fallback
        return {
            ...this._solveAnalytic(features, currentGains, plantParams),
            mode: 'Analytical LQR (Deterministic Fallback)'
        };
    }

    /**
     * Deterministic analytical pole-placement solver.
     */
    _solveAnalytic(features, currentGains, plantParams) {
        const M = plantParams.cart_mass || plantParams.cartMass || 1.0;
        const m = plantParams.pole_mass || plantParams.poleMass || 0.15;
        const l = plantParams.pole_length || plantParams.poleLength || 0.5;
        const g = plantParams.gravity || 9.80665;

        // Nonlinear inverted pendulum linearization around theta = 0:
        // ddot(theta) = (g/D) * theta - (1 / (Mtot * D)) * u
        const Mtot = M + m;
        const D = l * (4.0 / 3.0 - (m / Mtot));
        const a_theta = g / D;               // Unstable gravitational torque coefficient (~16.3)
        const b_force = 1.0 / (Mtot * D);    // Control input effectiveness (~1.446)

        // Desired closed-loop inverted pendulum response:
        // Natural frequency wn = 11.0 rad/s (faster than sqrt(a_theta) = 4.04 rad/s)
        // Damping ratio zeta = 1.05 (slightly overdamped to kill ringing)
        const wn = 11.0;
        const zeta = 1.05;

        // Closed-loop poles: s^2 + 2*zeta*wn*s + wn^2 = 0
        // (a_theta - b_force * Kp) = -wn^2  =>  Kp = (wn^2 + a_theta) / b_force
        const optimalKp = Math.round(((wn * wn + a_theta) / b_force) * 10.0) / 10.0; // ~95.0
        const optimalKd = Math.round(((2.0 * zeta * wn) / b_force) * 10.0) / 10.0;    // ~18.5
        const optimalKi = 2.0;

        // Generate tailored engineering root-cause explanation
        let diagnosis = '';
        let rootCause = '';

        if (features.crashed) {
            diagnosis = 'System divergence / Cart-pole boundary crash detected.';
            rootCause = `Actuator force was insufficient to overcome gravitational inverted-pendulum moment (g/D = ${a_theta.toFixed(1)} s^-2). Derivative gain (${currentGains.kd.toFixed(1)}) failed to prevent runaway angular acceleration.`;
        } else if (features.stabilityState === 'UNDERDAMPED_RINGING') {
            diagnosis = `Underdamped limit-cycle resonance at ${features.oscillationHz.toFixed(1)} Hz.`;
            rootCause = `Derivative damping Kd (${currentGains.kd.toFixed(1)}) is too low for the current natural frequency, causing resonant phase lag. Actuator saturation is at ${features.actuatorSaturationPct.toFixed(0)}%.`;
        } else if (features.stabilityState === 'DIVERGING') {
            diagnosis = 'Growing instability / Closed-loop divergence.';
            rootCause = `Proportional gain Kp (${currentGains.kp.toFixed(1)}) is deficient relative to the open-loop pole (+${Math.sqrt(a_theta).toFixed(2)} rad/s), inducing positive pole drift.`;
        } else {
            diagnosis = 'Nominal equilibrium maintained with acceptable damping.';
            rootCause = 'Current gain set keeps the system poles comfortably inside the stable left half-plane. Fine-tuning Kp/Kd preserves optimal disturbance rejection.';
        }

        return {
            diagnosis,
            rootCause,
            kp: optimalKp,
            ki: optimalKi,
            kd: optimalKd
        };
    }

    /**
     * Optional LLM-based diagnostic solver.
     */
    async _queryLLM(apiKey, features, currentGains, plantParams) {
        const provider = sessionStorage.getItem(this.providerKey) || 'openai';
        const isAnthropic = provider === 'anthropic' || apiKey.startsWith('sk-ant');

        const prompt = `You are ChronoForge AI Co-Pilot, an expert in nonlinear inverted-pendulum control theory and Kalman filtering.
Analyze this real-time cart-pole telemetry:
- State: ${features.stabilityState}
- RMS Angular Error: ${features.rmsError.toFixed(4)} rad
- Peak Overshoot: ${features.peakOvershootPct.toFixed(1)}% (${(features.peakAngleRad * 180 / Math.PI).toFixed(2)} deg)
- Oscillation Frequency: ${features.oscillationHz.toFixed(2)} Hz (Zero crossings: ${features.zeroCrossings})
- Actuator Saturation: ${features.actuatorSaturationPct.toFixed(1)}%
- Plant: Cart M=${plantParams.cart_mass || 1.0}kg, Pole m=${plantParams.pole_mass || 0.15}kg, length=${plantParams.pole_length || 0.5}m, noise=${plantParams.noise_std || 0.015}rad
- Current Gains: Kp=${currentGains.kp}, Ki=${currentGains.ki}, Kd=${currentGains.kd}

Return STRICT JSON ONLY with format:
{
  "diagnosis": "Short 1-sentence diagnostic status",
  "rootCause": "Detailed control engineering explanation of the poles and phase margin",
  "kp": <number between 80.0 and 120.0>,
  "ki": <number between 1.0 and 5.0>,
  "kd": <number between 14.0 and 22.0>
}`;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);

        try {
            let response;
            if (isAnthropic) {
                response = await fetch('https://api.anthropic.com/v1/messages', {
                    method: 'POST',
                    headers: {
                        'x-api-key': apiKey,
                        'anthropic-version': '2023-06-01',
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify({
                        model: 'claude-3-haiku-20240307',
                        max_tokens: 300,
                        messages: [{ role: 'user', content: prompt }]
                    }),
                    signal: controller.signal
                });
            } else {
                response = await fetch('https://api.openai.com/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${apiKey}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        model: 'gpt-4o-mini',
                        response_format: { type: 'json_object' },
                        messages: [{ role: 'user', content: prompt }]
                    }),
                    signal: controller.signal
                });
            }

            clearTimeout(timeoutId);
            if (!response.ok) {
                throw new Error(`API returned HTTP ${response.status}`);
            }

            const data = await response.json();
            let jsonText = '';
            if (isAnthropic) {
                jsonText = data.content?.[0]?.text || '';
            } else {
                jsonText = data.choices?.[0]?.message?.content || '';
            }

            const parsed = JSON.parse(jsonText);
            const parsedKp = parseFloat(parsed.kp);
            const parsedKi = parseFloat(parsed.ki);
            const parsedKd = parseFloat(parsed.kd);

            const safeKp = Number.isFinite(parsedKp) ? Math.max(0.0, Math.min(250.0, parsedKp)) : 95.0;
            const safeKi = Number.isFinite(parsedKi) ? Math.max(0.0, Math.min(50.0, parsedKi)) : 2.0;
            const safeKd = Number.isFinite(parsedKd) ? Math.max(0.0, Math.min(50.0, parsedKd)) : 18.5;

            return {
                diagnosis: String(parsed.diagnosis || 'LLM stabilization diagnosis complete'),
                rootCause: String(parsed.rootCause || 'Gains adjusted via LLM pole placement recommendations'),
                kp: safeKp,
                ki: safeKi,
                kd: safeKd
            };
        } finally {
            clearTimeout(timeoutId);
        }
    }
}
