#pragma once

#include "types.hpp"

namespace chronoforge {

class PidController {
public:
    PidController() = default;

    void reset();
    void setGains(const PidGains& gains);
    const PidGains& gains() const noexcept { return gains_; }

    /// Computes saturated control force [N] to drive angle_hat toward setpoint_rad.
    double compute(double setpoint_rad, double angle_hat, double rate_hat,
                   double cart_x, double cart_x_dot, double dt);

private:
    PidGains gains_{};
    double integral_{0.0};
    static constexpr double kIntegralLimit = 25.0;
    static constexpr double kForceLimit = 40.0;
};

}  // namespace chronoforge
