#pragma once

#include "types.hpp"

namespace chronoforge {

class KalmanFilter1D {
public:
    KalmanFilter1D() = default;

    void reset(double initial_angle = 0.0, double initial_rate = 0.0);
    void setConfig(const KalmanConfig& cfg);

    /// Runs predict + measurement update for noisy angle measurement z_rad over timestep dt [s].
    void update(double z_rad, double dt);

    double angle() const noexcept { return theta_hat_; }
    double rate() const noexcept { return theta_dot_hat_; }

private:
    KalmanConfig cfg_{};
    double theta_hat_{0.0};
    double theta_dot_hat_{0.0};

    // 2x2 error covariance matrix P
    double p00_{1e-3};
    double p01_{0.0};
    double p10_{0.0};
    double p11_{1e-2};
};

}  // namespace chronoforge
