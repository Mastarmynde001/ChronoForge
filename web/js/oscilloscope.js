/**
 * ChronoForge 1980s Vector CRT Oscilloscope & Cart-Pole Viewport Engine
 * Zero-dependency ES2022 module controlling physics and rendering dual CRT displays.
 */

import * as ChronoForgeWasm from '../wasm/chronoforge.js';
const createChronoForgeModule = ChronoForgeWasm.createChronoForgeModule ?? ChronoForgeWasm.default;
import { AudioManager } from './audio.js';
import { TelemetryFeatureExtractor, StabilityCoPilot } from './copilot.js';

class ChronoForgeApp {
    constructor() {
        this.engine = null;
        this.audio = new AudioManager();
        this.copilot = new StabilityCoPilot();
        this.animationId = null;
        this.frameCount = 0;
        this.latestFeatures = null;
        this.pendingPatch = null;

        // Viewport Canvases & Contexts
        this.cartCanvas = document.getElementById('cartCanvas');
        this.cartCtx = this.cartCanvas.getContext('2d');
        this.scopeCanvas = document.getElementById('scopeCanvas');
        this.scopeCtx = this.scopeCanvas.getContext('2d');

        // Oscilloscope Settings
        this.timebaseMsDiv = 100;     // 100 ms per horizontal division (10 divisions = 1.0 s window)
        this.radPerDiv = 0.1;         // 0.1 rad per vertical division (8 divisions = +-0.4 rad)
        this.decayAlpha = 0.20;       // Phosphor persistence decay (0.1 = long, 0.4 = short)

        // Controller State Cache
        this.kp = 95.0;
        this.ki = 2.0;
        this.kd = 18.5;
        this.noiseStd = 0.015;
        this.setpoint = 0.0;
        this.wasCrashed = false;

        // UI Element References
        this.elements = {
            kpSlider: document.getElementById('kpSlider'),
            kpVal: document.getElementById('kpVal'),
            kiSlider: document.getElementById('kiSlider'),
            kiVal: document.getElementById('kiVal'),
            kdSlider: document.getElementById('kdSlider'),
            kdVal: document.getElementById('kdVal'),
            noiseSlider: document.getElementById('noiseSlider'),
            noiseVal: document.getElementById('noiseVal'),
            setpointSlider: document.getElementById('setpointSlider'),
            setpointVal: document.getElementById('setpointVal'),
            kickNegBtn: document.getElementById('kickNegBtn'),
            kickPosBtn: document.getElementById('kickPosBtn'),
            instabilityBtn: document.getElementById('instabilityBtn'),
            crashResetBtn: document.getElementById('crashResetBtn'),
            audioToggleBtn: document.getElementById('audioToggleBtn'),
            audioLed: document.getElementById('audioLed'),
            timebaseSelect: document.getElementById('timebaseSelect'),
            scaleSelect: document.getElementById('scaleSelect'),
            decaySelect: document.getElementById('decaySelect'),
            hudTime: document.getElementById('hudTime'),
            hudX: document.getElementById('hudX'),
            hudTheta: document.getElementById('hudTheta'),
            hudForce: document.getElementById('hudForce'),
            hudStatus: document.getElementById('hudStatus'),
            engineBanner: document.getElementById('engineBanner'),
            engineBadge: document.getElementById('engineBadge'),
            copilotStateBadge: document.getElementById('copilotStateBadge'),
            metricOvershoot: document.getElementById('metricOvershoot'),
            metricFreq: document.getElementById('metricFreq'),
            metricRms: document.getElementById('metricRms'),
            metricSat: document.getElementById('metricSat'),
            diagnoseBtn: document.getElementById('diagnoseBtn'),
            diagCard: document.getElementById('diagCard'),
            diagModeTag: document.getElementById('diagModeTag'),
            diagText: document.getElementById('diagText'),
            diffKp: document.getElementById('diffKp'),
            diffKi: document.getElementById('diffKi'),
            diffKd: document.getElementById('diffKd'),
            injectGainsBtn: document.getElementById('injectGainsBtn'),
            improvementBadge: document.getElementById('improvementBadge'),
            apiKeyToggle: document.getElementById('apiKeyToggle'),
            apiDrawer: document.getElementById('apiDrawer'),
            apiKeyInput: document.getElementById('apiKeyInput'),
            saveKeyBtn: document.getElementById('saveKeyBtn'),
            clearKeyBtn: document.getElementById('clearKeyBtn')
        };
    }

    async init() {
        this._setupCanvasResolution();
        window.addEventListener('resize', () => this._setupCanvasResolution());

        try {
            if (typeof createChronoForgeModule !== 'function') {
                throw new TypeError('createChronoForgeModule export is not a function');
            }
            const Module = await createChronoForgeModule({
                locateFile: (path) => new URL(`../wasm/${path}`, import.meta.url).href
            });
            this.engine = new Module.SimulationEngine();

            if (Module._isWasmFallback) {
                if (this.elements.engineBadge) {
                    this.elements.engineBadge.textContent = 'JS FALLBACK (1000 Hz)';
                    this.elements.engineBadge.classList.add('fallback');
                }
                if (this.elements.engineBanner) {
                    this.elements.engineBanner.style.display = 'flex';
                }
            } else {
                if (this.elements.engineBadge) {
                    this.elements.engineBadge.textContent = 'C++20 WASM CORE ACTIVE';
                    this.elements.engineBadge.classList.remove('fallback');
                }
                if (this.elements.engineBanner) {
                    this.elements.engineBanner.style.display = 'none';
                }
            }
        } catch (err) {
            console.error('Failed to instantiate ChronoForge simulation engine:', err);
            if (this.elements.engineBanner) {
                this.elements.engineBanner.style.display = 'flex';
            }
            return;
        }

        this._bindEventListeners();
        this._syncUiControls();

        // Start 60 FPS animation and physics step loop
        this.startLoop();
    }

    _setupCanvasResolution() {
        const dpr = window.devicePixelRatio || 1;
        [this.cartCanvas, this.scopeCanvas].forEach(canvas => {
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            canvas.width = Math.floor(rect.width * dpr);
            canvas.height = Math.floor(rect.height * dpr);
        });
    }

    _bindEventListeners() {
        // Gain Sliders
        const updateGains = () => {
            this.kp = parseFloat(this.elements.kpSlider.value);
            this.ki = parseFloat(this.elements.kiSlider.value);
            this.kd = parseFloat(this.elements.kdSlider.value);
            this.elements.kpVal.textContent = this.kp.toFixed(1);
            this.elements.kiVal.textContent = this.ki.toFixed(1);
            this.elements.kdVal.textContent = this.kd.toFixed(1);
            this.engine.setPidGains(this.kp, this.ki, this.kd);
        };

        this.elements.kpSlider.addEventListener('input', () => { updateGains(); this.audio.playClick(0.9); });
        this.elements.kiSlider.addEventListener('input', () => { updateGains(); this.audio.playClick(0.9); });
        this.elements.kdSlider.addEventListener('input', () => { updateGains(); this.audio.playClick(0.9); });

        // Noise & Setpoint Sliders
        this.elements.noiseSlider.addEventListener('input', () => {
            this.noiseStd = parseFloat(this.elements.noiseSlider.value);
            this.elements.noiseVal.textContent = this.noiseStd.toFixed(3);
            this.engine.setPlantParams(1.0, 0.15, 0.5, this.noiseStd);
            this.audio.playClick(0.9);
        });

        this.elements.setpointSlider.addEventListener('input', () => {
            this.setpoint = parseFloat(this.elements.setpointSlider.value);
            this.elements.setpointVal.textContent = (this.setpoint * 180 / Math.PI).toFixed(1) + '°';
            this.engine.setSetpoint(this.setpoint);
            this.audio.playClick(0.9);
        });

        // Disturbance Kicks
        this.elements.kickNegBtn.addEventListener('click', () => {
            this.audio.playClick(0.8);
            this.engine.applyImpulse(-25.0);
        });

        this.elements.kickPosBtn.addEventListener('click', () => {
            this.audio.playClick(1.2);
            this.engine.applyImpulse(25.0);
        });

        // Inject Instability Preset
        this.elements.instabilityBtn.addEventListener('click', () => {
            this.audio.playClick(1.4);
            this.kp = 22.0;
            this.ki = 0.0;
            this.kd = 1.2;
            this.elements.kpSlider.value = this.kp;
            this.elements.kiSlider.value = this.ki;
            this.elements.kdSlider.value = this.kd;
            this.elements.kpVal.textContent = this.kp.toFixed(1);
            this.elements.kiVal.textContent = this.ki.toFixed(1);
            this.elements.kdVal.textContent = this.kd.toFixed(1);
            this.engine.setPidGains(this.kp, this.ki, this.kd);
        });

        // Crash Reset Switch
        this.elements.crashResetBtn.addEventListener('click', () => {
            this.audio.playClick(1.1);
            this.engine.reset();
            this.wasCrashed = false;
            this.elements.crashResetBtn.classList.remove('crashed');
            this.elements.crashResetBtn.textContent = 'SYSTEM OK - RESET';
        });

        // Audio Mute Toggle
        this.elements.audioToggleBtn.addEventListener('click', () => {
            const isMuted = this.audio.toggleMute();
            if (this.elements.audioLed) {
                this.elements.audioLed.classList.toggle('active', !isMuted);
            }
            this.elements.audioToggleBtn.querySelector('.btn-label').textContent = 
                isMuted ? 'AUDIO: MUTED' : 'AUDIO: ACTIVE';
        });

        // Oscilloscope Dials
        this.elements.timebaseSelect.addEventListener('change', (e) => {
            this.timebaseMsDiv = parseInt(e.target.value, 10);
            this.audio.playClick(1.0);
        });

        this.elements.scaleSelect.addEventListener('change', (e) => {
            this.radPerDiv = parseFloat(e.target.value);
            this.audio.playClick(1.0);
        });

        this.elements.decaySelect.addEventListener('change', (e) => {
            this.decayAlpha = parseFloat(e.target.value);
            this.audio.playClick(1.0);
        });

        // Co-Pilot Diagnose & Stabilize Action
        if (this.elements.diagnoseBtn) {
            this.elements.diagnoseBtn.addEventListener('click', async () => {
                this.audio.playClick(1.3);
                this.elements.diagnoseBtn.textContent = 'ANALYZING TELEMETRY...';
                this.elements.diagnoseBtn.disabled = true;

                const history = this._getRecentHistoryNormalized(500);
                const features = TelemetryFeatureExtractor.extract(history);
                this.latestFeatures = features;

                const currentGains = { kp: this.kp, ki: this.ki, kd: this.kd };
                const plantParams = {
                    cart_mass: 1.0,
                    pole_mass: 0.15,
                    pole_length: 0.5,
                    noise_std: this.noiseStd
                };

                const result = await this.copilot.diagnose(features, currentGains, plantParams);
                this.pendingPatch = result;

                this.elements.diagCard.style.display = 'flex';
                this.elements.diagModeTag.textContent = result.mode;
                this.elements.diagText.textContent = `${result.diagnosis}\n${result.rootCause}`;

                this.elements.diffKp.textContent = `${this.kp.toFixed(1)} → ${result.kp.toFixed(1)}`;
                this.elements.diffKi.textContent = `${this.ki.toFixed(1)} → ${result.ki.toFixed(1)}`;
                this.elements.diffKd.textContent = `${this.kd.toFixed(1)} → ${result.kd.toFixed(1)}`;

                this.elements.improvementBadge.style.display = 'none';
                this.elements.diagnoseBtn.textContent = '⚡ DIAGNOSE & STABILIZE';
                this.elements.diagnoseBtn.disabled = false;
            });
        }

        // Co-Pilot Live WASM Gain Hot-Injection
        if (this.elements.injectGainsBtn) {
            this.elements.injectGainsBtn.addEventListener('click', () => {
                if (!this.pendingPatch) return;
                this.audio.playClick(1.4);

                const patch = this.pendingPatch;
                const rmsBefore = this.latestFeatures ? this.latestFeatures.rmsError : 0.05;

                this.kp = patch.kp;
                this.ki = patch.ki;
                this.kd = patch.kd;
                this._syncUiControls();
                this.engine.setPidGains(this.kp, this.ki, this.kd);

                this.elements.injectGainsBtn.textContent = 'GAINS INJECTED [ACTIVE]';
                this.elements.injectGainsBtn.disabled = true;

                // After 1.5 seconds, evaluate before/after RMS error improvement
                setTimeout(() => {
                    const freshHistory = this._getRecentHistoryNormalized(500);
                    const freshFeatures = TelemetryFeatureExtractor.extract(freshHistory);
                    const rmsAfter = freshFeatures.rmsError;

                    const reductionPct = Math.max(0.0, Math.min(100.0, ((rmsBefore - rmsAfter) / Math.max(1e-4, rmsBefore)) * 100.0));

                    this.elements.improvementBadge.style.display = 'block';
                    this.elements.improvementBadge.textContent = 
                        `STABILIZED: RMS error reduced by ${reductionPct.toFixed(1)}% (${rmsBefore.toFixed(4)} → ${rmsAfter.toFixed(4)} rad)`;

                    this.elements.injectGainsBtn.textContent = 'INJECT GAINS INTO WASM';
                    this.elements.injectGainsBtn.disabled = false;
                }, 1500);
            });
        }

        // Optional API Key Drawer Toggle & Actions
        if (this.elements.apiKeyToggle && this.elements.apiDrawer) {
            this.elements.apiKeyToggle.addEventListener('click', () => {
                const isOpen = this.elements.apiDrawer.style.display === 'flex';
                this.elements.apiDrawer.style.display = isOpen ? 'none' : 'flex';
                this.audio.playClick(0.9);
            });
        }

        if (this.elements.saveKeyBtn) {
            this.elements.saveKeyBtn.addEventListener('click', () => {
                const key = (this.elements.apiKeyInput?.value || '').trim();
                const provider = key.startsWith('sk-ant') ? 'anthropic' : 'openai';
                this.copilot.setApiKey(key, provider);
                this.audio.playClick(1.1);
                this.elements.apiDrawer.style.display = 'none';
            });
        }

        if (this.elements.clearKeyBtn) {
            this.elements.clearKeyBtn.addEventListener('click', () => {
                this.copilot.setApiKey('');
                if (this.elements.apiKeyInput) this.elements.apiKeyInput.value = '';
                this.audio.playClick(0.8);
                this.elements.apiDrawer.style.display = 'none';
            });
        }
    }

    _syncUiControls() {
        this.elements.kpSlider.value = this.kp;
        this.elements.kpVal.textContent = this.kp.toFixed(1);
        this.elements.kiSlider.value = this.ki;
        this.elements.kiVal.textContent = this.ki.toFixed(1);
        this.elements.kdSlider.value = this.kd;
        this.elements.kdVal.textContent = this.kd.toFixed(1);
        this.elements.noiseSlider.value = this.noiseStd;
        this.elements.noiseVal.textContent = this.noiseStd.toFixed(3);
        this.elements.setpointSlider.value = this.setpoint;
        this.elements.setpointVal.textContent = (this.setpoint * 180 / Math.PI).toFixed(1) + '°';
        if (this.elements.apiKeyInput) {
            this.elements.apiKeyInput.value = this.copilot.getApiKey();
        }
    }

    _getRecentHistoryNormalized(count = 500) {
        if (!this.engine) return [];
        const rawHistory = this.engine.getRecentHistory(count);
        if (!rawHistory) return [];
        try {
            if (typeof rawHistory.size === 'function') {
                const arr = [];
                const len = rawHistory.size();
                for (let i = 0; i < len; ++i) {
                    arr.push(rawHistory.get(i));
                }
                return arr;
            } else if (Array.isArray(rawHistory)) {
                return rawHistory;
            }
            return [];
        } finally {
            if (typeof rawHistory.delete === 'function') {
                rawHistory.delete();
            }
        }
    }

    _updateCopilotMetrics(features) {
        if (!features) return;
        const b = this.elements.copilotStateBadge;
        if (b) {
            b.className = 'copilot-state-badge';
            if (features.stabilityState === 'STABLE') {
                b.classList.add('state-stable');
                b.textContent = 'STABLE';
            } else if (features.stabilityState === 'UNDERDAMPED_RINGING') {
                b.classList.add('state-ringing');
                b.textContent = 'UNDERDAMPED RINGING';
            } else if (features.stabilityState === 'DIVERGING') {
                b.classList.add('state-diverging');
                b.textContent = 'DIVERGING';
            } else {
                b.classList.add('state-crashed');
                b.textContent = 'CRASHED';
            }
        }

        if (this.elements.metricOvershoot) {
            this.elements.metricOvershoot.textContent = features.peakOvershootPct.toFixed(1) + '%';
        }
        if (this.elements.metricFreq) {
            this.elements.metricFreq.textContent = features.oscillationHz.toFixed(1) + ' Hz';
        }
        if (this.elements.metricRms) {
            this.elements.metricRms.textContent = features.rmsError.toFixed(4) + ' rad';
        }
        if (this.elements.metricSat) {
            this.elements.metricSat.textContent = features.actuatorSaturationPct.toFixed(0) + '%';
        }
    }

    startLoop() {
        const renderFrame = () => {
            if (this.engine) {
                // 16 deterministic substeps of dt = 0.001 s per 60 FPS frame (~16 ms)
                this.engine.stepFrame(16);

                const t = this.engine.getLatestTelemetry();
                let history = [];
                const rawHistory = this.engine.getRecentHistory(500);

                if (rawHistory) {
                    try {
                        if (typeof rawHistory.size === 'function') {
                            const len = rawHistory.size();
                            for (let i = 0; i < len; ++i) {
                                history.push(rawHistory.get(i));
                            }
                        } else if (Array.isArray(rawHistory)) {
                            history = rawHistory;
                        }
                    } finally {
                        if (typeof rawHistory.delete === 'function') {
                            rawHistory.delete();
                        }
                    }
                }

                // Periodic telemetry feature extraction (~6 Hz)
                this.frameCount = (this.frameCount || 0) + 1;
                if (this.frameCount % 10 === 0) {
                    const features = TelemetryFeatureExtractor.extract(history);
                    this.latestFeatures = features;
                    this._updateCopilotMetrics(features);
                }

                // Check crash transitions
                const isCrashed = t.crashed || this.engine.isCrashed();
                if (isCrashed && !this.wasCrashed) {
                    this.wasCrashed = true;
                    this.elements.crashResetBtn.classList.add('crashed');
                    this.elements.crashResetBtn.textContent = 'SYSTEM CRASHED - CLICK TO RESET';
                    this.audio.playCrashAlarm();
                }

                // Audio continuous hum modulation
                this.audio.updateControlHum(t.controlU || t.control_u || 0.0);

                // Render both viewports
                this._updateHud(t);
                this._renderCartViewport(t);
                this._renderOscilloscopeViewport(history, t);
            }

            this.animationId = requestAnimationFrame(renderFrame);
        };

        this.animationId = requestAnimationFrame(renderFrame);
    }

    _updateHud(t) {
        const time = t.time || 0.0;
        const x = t.x || 0.0;
        const theta = t.thetaTrue ?? t.theta_true ?? 0.0;
        const u = t.controlU ?? t.control_u ?? 0.0;
        const crashed = t.crashed || false;

        this.elements.hudTime.textContent = time.toFixed(2) + 's';
        this.elements.hudX.textContent = (x >= 0 ? '+' : '') + x.toFixed(3) + 'm';
        this.elements.hudTheta.textContent = (theta * 180 / Math.PI).toFixed(2) + '°';
        this.elements.hudForce.textContent = (u >= 0 ? '+' : '') + u.toFixed(1) + 'N';

        if (crashed) {
            this.elements.hudStatus.textContent = 'DIVERGED [FAULT]';
            this.elements.hudStatus.style.color = 'var(--crt-red)';
        } else {
            this.elements.hudStatus.textContent = 'CLOSED LOOP [ACTIVE]';
            this.elements.hudStatus.style.color = 'var(--crt-green)';
        }
    }

    _renderCartViewport(t) {
        const ctx = this.cartCtx;
        const w = this.cartCanvas.width;
        const h = this.cartCanvas.height;

        // Clear with slight phosphor decay
        ctx.fillStyle = '#060c08';
        ctx.fillRect(0, 0, w, h);

        const x = t.x || 0.0;
        const theta = t.thetaTrue ?? t.theta_true ?? 0.0;
        const setpoint = t.setpoint ?? 0.0;
        const u = t.controlU ?? t.control_u ?? 0.0;
        const crashed = t.crashed || false;

        // Track coordinate mapping (-2.4m to +2.4m mapped across 80% canvas width)
        const trackMargin = w * 0.1;
        const trackWidth = w * 0.8;
        const trackY = h * 0.72;
        const mToPx = trackWidth / 4.8; // 4.8m full scale
        const cartX = (w * 0.5) + (x * mToPx);

        // 1. Draw Track & Boundary Bumpers
        ctx.strokeStyle = '#1b3b28';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(trackMargin, trackY);
        ctx.lineTo(w - trackMargin, trackY);
        ctx.stroke();

        // Track tick marks every 0.5m
        ctx.strokeStyle = '#275239';
        ctx.lineWidth = 1;
        for (let m = -2.4; m <= 2.4; m += 0.4) {
            const tx = (w * 0.5) + (m * mToPx);
            ctx.beginPath();
            ctx.moveTo(tx, trackY - 4);
            ctx.lineTo(tx, trackY + 4);
            ctx.stroke();
        }

        // Limit bumpers at +-2.4m
        ctx.strokeStyle = crashed ? 'var(--crt-red)' : '#ff9900';
        ctx.lineWidth = 4;
        // Left bumper
        ctx.beginPath();
        ctx.moveTo(trackMargin, trackY - 18);
        ctx.lineTo(trackMargin, trackY + 18);
        ctx.stroke();
        // Right bumper
        ctx.beginPath();
        ctx.moveTo(w - trackMargin, trackY - 18);
        ctx.lineTo(w - trackMargin, trackY + 18);
        ctx.stroke();

        // 2. Draw Cart
        const cartW = 64;
        const cartH = 32;
        const cartY = trackY - cartH - 8;

        ctx.shadowColor = crashed ? 'rgba(255, 51, 68, 0.8)' : 'rgba(51, 255, 102, 0.6)';
        ctx.shadowBlur = 12;

        ctx.fillStyle = crashed ? '#2b090d' : '#0d1f14';
        ctx.strokeStyle = crashed ? 'var(--crt-red)' : 'var(--crt-green)';
        ctx.lineWidth = 2.5;

        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(cartX - cartW / 2, cartY, cartW, cartH, 4);
        } else {
            ctx.rect(cartX - cartW / 2, cartY, cartW, cartH);
        }
        ctx.fill();
        ctx.stroke();

        // Wheels
        ctx.fillStyle = '#060a08';
        ctx.beginPath();
        ctx.arc(cartX - cartW * 0.3, trackY - 4, 6, 0, Math.PI * 2);
        ctx.arc(cartX + cartW * 0.3, trackY - 4, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Cart center crosshair
        ctx.strokeStyle = '#2d6b45';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cartX - 10, cartY + cartH / 2);
        ctx.lineTo(cartX + 10, cartY + cartH / 2);
        ctx.moveTo(cartX, cartY + cartH / 2 - 10);
        ctx.lineTo(cartX, cartY + cartH / 2 + 10);
        ctx.stroke();

        // 3. Draw Target Angle (Setpoint) Ghost Indicator
        const pivotX = cartX;
        const pivotY = cartY + 6;
        const poleLenPx = 110;

        if (Math.abs(setpoint) > 0.001) {
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = '#ffb833';
            ctx.lineWidth = 1.5;
            ctx.shadowBlur = 4;
            ctx.shadowColor = 'var(--crt-amber-glow)';
            ctx.beginPath();
            ctx.moveTo(pivotX, pivotY);
            ctx.lineTo(pivotX + Math.sin(setpoint) * poleLenPx, pivotY - Math.cos(setpoint) * poleLenPx);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // 4. Draw Pendulum Rod & COM Bob (theta = 0 is straight UP)
        const bobX = pivotX + Math.sin(theta) * poleLenPx;
        const bobY = pivotY - Math.cos(theta) * poleLenPx;

        ctx.shadowBlur = 14;
        ctx.shadowColor = crashed ? 'var(--crt-red-glow)' : 'var(--crt-green-glow)';
        ctx.strokeStyle = crashed ? 'var(--crt-red)' : '#80ffaa';
        ctx.lineWidth = 4;

        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(bobX, bobY);
        ctx.stroke();

        // Pivot bearing
        ctx.fillStyle = '#11291b';
        ctx.beginPath();
        ctx.arc(pivotX, pivotY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // COM Bob
        ctx.fillStyle = crashed ? '#ff3344' : 'var(--crt-green)';
        ctx.beginPath();
        ctx.arc(bobX, bobY, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 5. Dynamic Horizontal Control Force Vector Arrow (u)
        if (Math.abs(u) > 0.5) {
            const arrowLen = (u / 40.0) * (w * 0.18);
            const arrowY = cartY + cartH / 2;
            const startX = u > 0 ? (cartX + cartW / 2) : (cartX - cartW / 2);
            const endX = startX + arrowLen;

            ctx.shadowColor = 'var(--crt-amber-glow)';
            ctx.strokeStyle = 'var(--crt-amber)';
            ctx.fillStyle = 'var(--crt-amber)';
            ctx.lineWidth = 3;

            ctx.beginPath();
            ctx.moveTo(startX, arrowY);
            ctx.lineTo(endX, arrowY);
            ctx.stroke();

            // Arrow head
            const headSize = 8;
            const dir = u > 0 ? 1 : -1;
            ctx.beginPath();
            ctx.moveTo(endX, arrowY);
            ctx.lineTo(endX - (dir * headSize), arrowY - headSize * 0.6);
            ctx.lineTo(endX - (dir * headSize), arrowY + headSize * 0.6);
            ctx.closePath();
            ctx.fill();
        }

        ctx.shadowBlur = 0;
    }

    _renderOscilloscopeViewport(history, latest) {
        const ctx = this.scopeCtx;
        const w = this.scopeCanvas.width;
        const h = this.scopeCanvas.height;

        // Phosphor persistence decay fade
        ctx.fillStyle = `rgba(5, 11, 7, ${this.decayAlpha})`;
        ctx.fillRect(0, 0, w, h);

        // 1. Draw 10x8 Division Graticule Grid
        this._drawGraticule(ctx, w, h);

        if (!history || history.length < 2) return;

        // Scope Window Parameters
        const totalDurationSec = (this.timebaseMsDiv * 10) / 1000.0; // 10 divisions wide
        const now = latest.time || (history[history.length - 1].time || 0.0);
        const startTime = now - totalDurationSec;

        const radFullScale = this.radPerDiv * 8.0; // 8 divisions total height (+- 4 div)
        const centerY = h / 2;

        // Filter and map samples within time window
        const visibleSamples = [];
        for (let i = 0; i < history.length; i++) {
            const s = history[i];
            const t = s.time || 0.0;
            if (t >= startTime - 0.02) {
                const px = ((t - startTime) / totalDurationSec) * w;
                visibleSamples.push({ px, ...s });
            }
        }

        if (visibleSamples.length < 2) return;

        // 2. Draw Trace 2 (Amber): Control Force u [-40 to +40 N mapped to +- 3.5 divisions]
        ctx.shadowColor = 'rgba(255, 184, 51, 0.4)';
        ctx.shadowBlur = 6;
        ctx.strokeStyle = '#b37700';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < visibleSamples.length; i++) {
            const s = visibleSamples[i];
            const u = s.controlU ?? s.control_u ?? 0.0;
            const normU = u / 40.0; // -1.0 to +1.0
            const py = centerY - (normU * (h * 0.38));
            if (i === 0) ctx.moveTo(s.px, py);
            else ctx.lineTo(s.px, py);
        }
        ctx.stroke();

        // 3. Draw Trace 1a: thetaRaw (Noisy Sensor Points / Faint Scatter)
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#227733';
        for (let i = 0; i < visibleSamples.length; i += 2) {
            const s = visibleSamples[i];
            const thRaw = s.thetaRaw ?? s.theta_raw ?? 0.0;
            const py = centerY - (thRaw / radFullScale) * h;
            ctx.fillRect(s.px - 0.75, py - 0.75, 1.5, 1.5);
        }

        // 4. Draw Trace 1b (Phosphor Green Glowing Vector): thetaHat (Kalman Filter Estimate)
        ctx.shadowColor = 'var(--crt-green-glow)';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = 'var(--crt-green)';
        ctx.lineWidth = 2.0;

        ctx.beginPath();
        for (let i = 0; i < visibleSamples.length; i++) {
            const s = visibleSamples[i];
            const thHat = s.thetaHat ?? s.theta_hat ?? 0.0;
            const py = centerY - (thHat / radFullScale) * h;
            if (i === 0) ctx.moveTo(s.px, py);
            else ctx.lineTo(s.px, py);
        }
        ctx.stroke();

        // 5. Draw Target Setpoint Reference Line (Faint Amber Dash)
        const setpoint = latest.setpoint || 0.0;
        const setpointY = centerY - (setpoint / radFullScale) * h;
        ctx.strokeStyle = 'rgba(255, 184, 51, 0.45)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, setpointY);
        ctx.lineTo(w, setpointY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.shadowBlur = 0;
    }

    _drawGraticule(ctx, w, h) {
        const numCols = 10;
        const numRows = 8;
        const colWidth = w / numCols;
        const rowHeight = h / numRows;

        ctx.lineWidth = 1;
        ctx.strokeStyle = '#0f2417';

        // Major Division Lines
        ctx.beginPath();
        for (let c = 1; c < numCols; c++) {
            const x = c * colWidth;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
        }
        for (let r = 1; r < numRows; r++) {
            const y = r * rowHeight;
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
        }
        ctx.stroke();

        // Center Crosshair Lines (Brighter)
        const centerX = w / 2;
        const centerY = h / 2;
        ctx.strokeStyle = '#1d422a';
        ctx.beginPath();
        ctx.moveTo(centerX, 0);
        ctx.lineTo(centerX, h);
        ctx.moveTo(0, centerY);
        ctx.lineTo(w, centerY);
        ctx.stroke();

        // Minor Subdivision Ticks on Axes
        ctx.strokeStyle = '#275939';
        ctx.beginPath();
        // Horizontal ticks on center line (5 ticks per div)
        const xTickStep = colWidth / 5;
        for (let x = 0; x <= w; x += xTickStep) {
            ctx.moveTo(x, centerY - 3);
            ctx.lineTo(x, centerY + 3);
        }
        // Vertical ticks on center line (5 ticks per div)
        const yTickStep = rowHeight / 5;
        for (let y = 0; y <= h; y += yTickStep) {
            ctx.moveTo(centerX - 3, y);
            ctx.lineTo(centerX + 3, y);
        }
        ctx.stroke();

        // Channel Legend in Top Corners
        ctx.font = '10px Courier New, monospace';
        ctx.fillStyle = 'var(--crt-green)';
        ctx.fillText(`CH1: θ_hat [${this.radPerDiv} rad/div]`, 10, 16);

        ctx.fillStyle = 'var(--crt-amber)';
        ctx.fillText(`CH2: Force u [10 N/div]`, 10, 30);

        ctx.fillStyle = '#659e79';
        ctx.fillText(`TIMEBASE: ${this.timebaseMsDiv} ms/div`, w - 160, 16);
    }
}

// Instantiate on DOM load
window.addEventListener('DOMContentLoaded', () => {
    const app = new ChronoForgeApp();
    app.init();
});
