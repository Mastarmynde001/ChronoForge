#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

#include "kalman.hpp"
#include "pid.hpp"
#include "plant.hpp"
#include "types.hpp"

namespace chronoforge {

class SimulationEngine {
public:
    static constexpr std::size_t kBufferCapacity = 1024;
    static constexpr double kFixedDt = 0.001;  // 1000 Hz deterministic step

    SimulationEngine();

    void reset();
    void step();
    void stepFrame(int substeps);

    void applyImpulse(double force_n);
    void setSetpoint(double setpoint_rad);
    void setPidGains(double kp, double ki, double kd);
    void setPlantParams(double cart_mass, double pole_mass, double pole_length, double noise_std);
    void setKalmanParams(double q_angle, double q_rate, double r_measure);

    TelemetrySample getLatestTelemetry() const noexcept { return latest_; }
    PidGains getPidGains() const noexcept { return pid_.gains(); }
    PlantParams getPlantParams() const noexcept { return plant_.params(); }
    bool isCrashed() const noexcept { return latest_.crashed; }

    /// Copies up to max_count most recent samples in chronological order into out_buffer.
    std::size_t copyRecentHistory(TelemetrySample* out_buffer, std::size_t max_count) const noexcept;

    /// Returns up to max_count most recent samples in a std::vector.
    std::vector<TelemetrySample> getRecentHistory(std::size_t max_count = 500) const;

private:
    double sampleGaussianNoise(double std_dev) noexcept;

    CartPolePlant plant_{};
    KalmanFilter1D kalman_{};
    PidController pid_{};

    double sim_time_{0.0};
    double setpoint_rad_{0.0};
    uint64_t rng_state_{0x9E3779B97F4A7C15ULL};

    TelemetrySample latest_{};
    std::array<TelemetrySample, kBufferCapacity> history_{};
    std::size_t head_{0};
    std::size_t count_{0};
};

}  // namespace chronoforge
