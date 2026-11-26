#include "simulation.hpp"

#include <algorithm>
#include <cmath>
#include <numbers>

namespace chronoforge {

SimulationEngine::SimulationEngine() {
    reset();
}

void SimulationEngine::reset() {
    sim_time_ = 0.0;
    setpoint_rad_ = 0.0;
    head_ = 0;
    count_ = 0;

    StateVector init{};
    init.theta = 0.08;  // Slight initial perturbation [rad] (~4.6 deg)
    plant_.reset(init);
    kalman_.reset(init.theta, init.theta_dot);
    pid_.reset();

    latest_ = TelemetrySample{
        0.0,
        init.x,
        init.x_dot,
        init.theta,
        init.theta,
        init.theta,
        init.theta_dot,
        0.0,
        setpoint_rad_,
        false
    };
    history_[0] = latest_;
    head_ = 1;
    count_ = 1;
}

double SimulationEngine::sampleGaussianNoise(double std_dev) noexcept {
    if (std_dev <= 0.0) {
        return 0.0;
    }
    // SplitMix64 deterministic PRNG + Box-Muller transform (zero heap allocations)
    auto nextUniform = [this]() noexcept -> double {
        rng_state_ += 0x9E3779B97F4A7C15ULL;
        uint64_t z = rng_state_;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        z = z ^ (z >> 31);
        constexpr double inv = 1.0 / static_cast<double>(1ULL << 53);
        const double u = static_cast<double>(z >> 11) * inv;
        return std::clamp(u, 1e-12, 1.0 - 1e-12);
    };

    const double u1 = nextUniform();
    const double u2 = nextUniform();
    const double mag = std::sqrt(-2.0 * std::log(u1));
    const double z0 = mag * std::cos(2.0 * std::numbers::pi * u2);
    return z0 * std_dev;
}

void SimulationEngine::step() {
    if (latest_.crashed) {
        return;
    }

    const StateVector& s = plant_.state();
    const PlantParams& p = plant_.params();

    // 1. Sensor measurement with Gaussian noise
    const double theta_raw = s.theta + sampleGaussianNoise(p.noise_std);

    // 2. Kalman state estimation
    kalman_.update(theta_raw, kFixedDt);
    const double theta_hat = kalman_.angle();
    const double theta_dot_hat = kalman_.rate();

    // 3. PID control computation
    const double u = pid_.compute(setpoint_rad_, theta_hat, theta_dot_hat, s.x, s.x_dot, kFixedDt);

    // 4. Advance nonlinear plant dynamics
    plant_.step(kFixedDt, u);
    sim_time_ += kFixedDt;

    const StateVector& next_s = plant_.state();
    const bool finite_ok = std::isfinite(next_s.x) && std::isfinite(next_s.theta);
    const bool bounds_ok = (std::abs(next_s.theta) <= (std::numbers::pi * 0.5)) &&
                           (std::abs(next_s.x) <= 2.4);
    const bool crashed = !(finite_ok && bounds_ok);

    latest_ = TelemetrySample{
        sim_time_,
        next_s.x,
        next_s.x_dot,
        next_s.theta,
        theta_raw,
        theta_hat,
        theta_dot_hat,
        crashed ? 0.0 : u,
        setpoint_rad_,
        crashed
    };

    history_[head_] = latest_;
    head_ = (head_ + 1) % kBufferCapacity;
    if (count_ < kBufferCapacity) {
        ++count_;
    }
}

void SimulationEngine::stepFrame(int substeps) {
    const int clamped = std::clamp(substeps, 1, 200);
    for (int i = 0; i < clamped; ++i) {
        step();
    }
}

void SimulationEngine::applyImpulse(double force_n) {
    if (!latest_.crashed) {
        plant_.applyImpulse(force_n);
    }
}

void SimulationEngine::setSetpoint(double setpoint_rad) {
    setpoint_rad_ = std::clamp(setpoint_rad, -0.45, 0.45);
}

void SimulationEngine::setPidGains(double kp, double ki, double kd) {
    pid_.setGains(PidGains{kp, ki, kd});
}

void SimulationEngine::setPlantParams(double cart_mass, double pole_mass, double pole_length, double noise_std) {
    PlantParams p = plant_.params();
    p.cart_mass = cart_mass;
    p.pole_mass = pole_mass;
    p.pole_length = pole_length;
    p.noise_std = noise_std;
    plant_.setParams(p);

    KalmanConfig kcfg{};
    kcfg.r_measure = std::max(1e-7, noise_std * noise_std);
    kalman_.setConfig(kcfg);
}

void SimulationEngine::setKalmanParams(double q_angle, double q_rate, double r_measure) {
    kalman_.setConfig(KalmanConfig{q_angle, q_rate, r_measure});
}

std::size_t SimulationEngine::copyRecentHistory(TelemetrySample* out_buffer, std::size_t max_count) const noexcept {
    if (out_buffer == nullptr || max_count == 0 || count_ == 0) {
        return 0;
    }
    const std::size_t n = std::min(count_, max_count);
    const std::size_t start = (head_ + kBufferCapacity - n) % kBufferCapacity;
    for (std::size_t i = 0; i < n; ++i) {
        out_buffer[i] = history_[(start + i) % kBufferCapacity];
    }
    return n;
}

std::vector<TelemetrySample> SimulationEngine::getRecentHistory(std::size_t max_count) const {
    const std::size_t n = std::min(count_, max_count);
    std::vector<TelemetrySample> result(n);
    if (n > 0) {
        copyRecentHistory(result.data(), n);
    }
    return result;
}

}  // namespace chronoforge
