#include "pid.hpp"

#include <algorithm>
#include <cmath>

namespace chronoforge {

void PidController::reset() {
    integral_ = 0.0;
}

void PidController::setGains(const PidGains& gains) {
    gains_.kp = std::clamp(gains.kp, 0.0, 500.0);
    gains_.ki = std::clamp(gains.ki, 0.0, 200.0);
    gains_.kd = std::clamp(gains.kd, 0.0, 100.0);
}

double PidController::compute(double setpoint_rad, double angle_hat, double rate_hat,
                              double cart_x, double cart_x_dot, double dt) {
    const double error = angle_hat - setpoint_rad;

    // Conditional integration (anti-windup) near upright equilibrium
    if (std::abs(error) < 0.06 && std::abs(cart_x) < 0.25) {
        integral_ = std::clamp(integral_ + error * dt, -kIntegralLimit, kIntegralLimit);
    } else {
        integral_ *= 0.995;
    }

    // Routh-Hurwitz / LQR-stabilized cart-centering feedback (kx > 0, kv > 0)
    const double kx = 0.15 * gains_.kp;
    const double kv = 0.90 * gains_.kd;
    const double cart_feedback = (kx * cart_x) + (kv * cart_x_dot);

    const double raw_u = (gains_.kp * error) +
                         (gains_.ki * integral_) +
                         (gains_.kd * rate_hat) +
                         cart_feedback;

    return std::clamp(raw_u, -kForceLimit, kForceLimit);
}

}  // namespace chronoforge
