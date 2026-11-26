/**
 * ChronoForge WebAudio API Sound Synthesizer
 * Provides tactile mechanical switch clicks and dynamic control-effort transformer hum.
 * Muted by default to respect browser policies and user comfort.
 */

export class AudioManager {
    constructor() {
        this.ctx = null;
        this.muted = true;

        // Persistent control-effort hum nodes
        this.humOsc = null;
        this.humSubOsc = null;
        this.humGain = null;
        this.masterGain = null;
        this.humInitialized = false;
    }

    /**
     * Initializes AudioContext upon user gesture.
     */
    initContext() {
        if (!this.ctx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return false;
            this.ctx = new AudioContextClass();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
        if (!this.humInitialized && this.ctx) {
            this._setupHumNodes();
        }
        return true;
    }

    _setupHumNodes() {
        if (!this.ctx || this.humInitialized) return;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0.0 : 0.8, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);

        // Primary 60 Hz hum (transformer line frequency)
        this.humOsc = this.ctx.createOscillator();
        this.humOsc.type = 'triangle';
        this.humOsc.frequency.setValueAtTime(60.0, this.ctx.currentTime);

        // Secondary harmonic (120 Hz) for realistic analog motor/choke buzz
        this.humSubOsc = this.ctx.createOscillator();
        this.humSubOsc.type = 'sawtooth';
        this.humSubOsc.frequency.setValueAtTime(120.0, this.ctx.currentTime);

        // Low-pass filter to keep hum warm and not harsh
        const lowpass = this.ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(250.0, this.ctx.currentTime);

        this.humGain = this.ctx.createGain();
        this.humGain.gain.setValueAtTime(0.0, this.ctx.currentTime);

        const subGain = this.ctx.createGain();
        subGain.gain.setValueAtTime(0.3, this.ctx.currentTime);

        this.humOsc.connect(this.humGain);
        this.humSubOsc.connect(subGain);
        subGain.connect(this.humGain);

        this.humGain.connect(lowpass);
        lowpass.connect(this.masterGain);

        this.humOsc.start();
        this.humSubOsc.start();
        this.humInitialized = true;
    }

    /**
     * Toggles mute state and returns current status.
     */
    toggleMute() {
        this.initContext();
        this.muted = !this.muted;

        if (this.masterGain && this.ctx) {
            const targetGain = this.muted ? 0.0 : 0.8;
            this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
            this.masterGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.02);
        }

        if (!this.muted) {
            this.playClick(1.2);
        }

        return this.muted;
    }

    isMuted() {
        return this.muted;
    }

    /**
     * Plays tactile mechanical relay / rotary switch click.
     */
    playClick(pitchMultiplier = 1.0) {
        if (this.muted) return;
        if (!this.initContext()) return;

        const now = this.ctx.currentTime;

        // 1. High-frequency metallic mechanical snap (damped sine)
        const snapOsc = this.ctx.createOscillator();
        const snapGain = this.ctx.createGain();
        snapOsc.type = 'sine';
        snapOsc.frequency.setValueAtTime(1800 * pitchMultiplier, now);
        snapOsc.frequency.exponentialRampToValueAtTime(300 * pitchMultiplier, now + 0.015);

        snapGain.gain.setValueAtTime(0.4, now);
        snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.015);

        snapOsc.connect(snapGain);
        snapGain.connect(this.masterGain);
        snapOsc.start(now);
        snapOsc.stop(now + 0.016);

        // 2. Short noise burst (contact bounce)
        const bufferSize = Math.floor(this.ctx.sampleRate * 0.012);
        const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            output[i] = Math.random() * 2 - 1;
        }

        const whiteNoise = this.ctx.createBufferSource();
        whiteNoise.buffer = noiseBuffer;

        const noiseFilter = this.ctx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.setValueAtTime(2400 * pitchMultiplier, now);
        noiseFilter.Q.setValueAtTime(3.0, now);

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.25, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);

        whiteNoise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(this.masterGain);
        whiteNoise.start(now);
    }

    /**
     * Plays breaker-trip alarm chirp when the cart diverges or crashes.
     */
    playCrashAlarm() {
        if (this.muted) return;
        if (!this.initContext()) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.25);

        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.26);
    }

    /**
     * Updates continuous actuator force hum based on live control force.
     * @param {number} controlU Actuator force in Newtons [-40 to +40]
     */
    updateControlHum(controlU) {
        if (this.muted || !this.humGain || !this.ctx) return;

        const now = this.ctx.currentTime;
        const normForce = Math.min(1.0, Math.abs(controlU || 0.0) / 40.0);
        // Base subtle motor idle (0.01) up to vigorous 0.12 at full actuator saturation
        const targetHumLevel = 0.01 + 0.12 * Math.pow(normForce, 1.4);

        this.humGain.gain.setTargetAtTime(targetHumLevel, now, 0.05);

        // Modulate slight frequency shift with load (+- 8 Hz)
        if (this.humOsc) {
            const freq = 58.0 + 12.0 * normForce;
            this.humOsc.frequency.setTargetAtTime(freq, now, 0.05);
        }
    }
}
