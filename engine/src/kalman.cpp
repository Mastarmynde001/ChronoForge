#include "kalman.hpp"

#include <algorithm>

namespace chronoforge {

void KalmanFilter1D::reset(double initial_angle, double initial_rate) {
    theta_hat_ = initial_angle;
    theta_dot_hat_ = initial_rate;
    p00_ = 1e-4;
    p01_ = 0.0;
    p10_ = 0.0;
    p11_ = 1e-3;
}

void KalmanFilter1D::setConfig(const KalmanConfig& cfg) {
    cfg_.q_angle = std::clamp(cfg.q_angle, 1e-9, 10.0);
    cfg_.q_rate = std::clamp(cfg.q_rate, 1e-9, 10.0);
    cfg_.r_measure = std::clamp(cfg.r_measure, 1e-8, 1.0);
}

void KalmanFilter1D::update(double z_rad, double dt) {
    // 1. Predict state: x_k|k-1 = F * x_k-1|k-1
    theta_hat_ += dt * theta_dot_hat_;

    // Predict covariance with dt-scaled process noise: P_k|k-1 = F * P * F^T + Q * dt
    const double p00_pred = p00_ + dt * (p10_ + p01_) + dt * dt * p11_ + (cfg_.q_angle * dt);
    const double p01_pred = p01_ + dt * p11_;
    const double p10_pred = p10_ + dt * p11_;
    const double p11_pred = p11_ + (cfg_.q_rate * dt);

    // 2. Innovation: y = z - H * x_k|k-1  (H = [1, 0])
    const double innovation = z_rad - theta_hat_;
    const double s = p00_pred + cfg_.r_measure;

    // Kalman gain K = P * H^T * S^-1
    const double k0 = p00_pred / s;
    const double k1 = p10_pred / s;

    // Update state estimate
    theta_hat_ += k0 * innovation;
    theta_dot_hat_ += k1 * innovation;

    // Update covariance: P = (I - K*H) * P_pred
    p00_ = (1.0 - k0) * p00_pred;
    p01_ = (1.0 - k0) * p01_pred;
    p10_ = p10_pred - k1 * p00_pred;
    p11_ = p11_pred - k1 * p01_pred;
}

}  // namespace chronoforge
