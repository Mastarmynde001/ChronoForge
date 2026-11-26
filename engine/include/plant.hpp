#pragma once

#include "types.hpp"

namespace chronoforge {

class CartPolePlant {
public:
    CartPolePlant() = default;

    void reset(const StateVector& initial_state = StateVector{});
    void setParams(const PlantParams& params);
    const PlantParams& params() const noexcept { return params_; }
    const StateVector& state() const noexcept { return state_; }

    /// Injects an instantaneous horizontal velocity impulse corresponding to force_n * dt_impulse.
    void applyImpulse(double force_n, double duration_s = 0.02);

    /// Advances the nonlinear equations of motion by dt [s] using RK4.
    void step(double dt, double control_force_n);

    /// Computes total mechanical energy (kinetic + potential relative to upright = 0) [J].
    double totalEnergy() const noexcept;

private:
    StateVector derivatives(const StateVector& s, double force_n) const noexcept;

    PlantParams params_{};
    StateVector state_{};
};

}  // namespace chronoforge
