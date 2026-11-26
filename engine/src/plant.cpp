#include "plant.hpp"

#include <algorithm>
#include <cmath>

namespace chronoforge {

void CartPolePlant::reset(const StateVector& initial_state) {
    state_ = initial_state;
}

void CartPolePlant::setParams(const PlantParams& params) {
    params_.cart_mass = std::clamp(params.cart_mass, 0.1, 50.0);
    params_.pole_mass = std::clamp(params.pole_mass, 0.01, 20.0);
    params_.pole_length = std::clamp(params.pole_length, 0.05, 5.0);
    params_.friction = std::clamp(params.friction, 0.0, 10.0);
    params_.gravity = std::clamp(params.gravity, 0.1, 30.0);
    params_.noise_std = std::clamp(params.noise_std, 0.0, 0.5);
}

void CartPolePlant::applyImpulse(double force_n, double duration_s) {
    const double clamped_force = std::clamp(force_n, -200.0, 200.0);
    const double total_mass = params_.cart_mass + params_.pole_mass;
    state_.x_dot += (clamped_force * duration_s) / total_mass;
}

StateVector CartPolePlant::derivatives(const StateVector& s, double force_n) const noexcept {
    const double M = params_.cart_mass;
    const double m = params_.pole_mass;
    const double l = params_.pole_length;
    const double g = params_.gravity;
    const double b = params_.friction;

    const double sin_t = std::sin(s.theta);
    const double cos_t = std::cos(s.theta);
    const double total_mass = M + m;

    // Coupled nonlinear inverted pendulum on a cart (theta = 0 is upright vertical)
    const double temp = (force_n - b * s.x_dot + m * l * s.theta_dot * s.theta_dot * sin_t) / total_mass;
    const double denom = l * (4.0 / 3.0 - (m * cos_t * cos_t) / total_mass);

    const double theta_ddot = (g * sin_t - cos_t * temp) / denom;
    const double x_ddot = temp - (m * l * theta_ddot * cos_t) / total_mass;

    return StateVector{
        s.x_dot,
        x_ddot,
        s.theta_dot,
        theta_ddot
    };
}

void CartPolePlant::step(double dt, double control_force_n) {
    const StateVector k1 = derivatives(state_, control_force_n);

    const StateVector s2{
        state_.x + 0.5 * dt * k1.x,
        state_.x_dot + 0.5 * dt * k1.x_dot,
        state_.theta + 0.5 * dt * k1.theta,
        state_.theta_dot + 0.5 * dt * k1.theta_dot
    };
    const StateVector k2 = derivatives(s2, control_force_n);

    const StateVector s3{
        state_.x + 0.5 * dt * k2.x,
        state_.x_dot + 0.5 * dt * k2.x_dot,
        state_.theta + 0.5 * dt * k2.theta,
        state_.theta_dot + 0.5 * dt * k2.theta_dot
    };
    const StateVector k3 = derivatives(s3, control_force_n);

    const StateVector s4{
        state_.x + dt * k3.x,
        state_.x_dot + dt * k3.x_dot,
        state_.theta + dt * k3.theta,
        state_.theta_dot + dt * k3.theta_dot
    };
    const StateVector k4 = derivatives(s4, control_force_n);

    state_.x += (dt / 6.0) * (k1.x + 2.0 * k2.x + 2.0 * k3.x + k4.x);
    state_.x_dot += (dt / 6.0) * (k1.x_dot + 2.0 * k2.x_dot + 2.0 * k3.x_dot + k4.x_dot);
    state_.theta += (dt / 6.0) * (k1.theta + 2.0 * k2.theta + 2.0 * k3.theta + k4.theta);
    state_.theta_dot += (dt / 6.0) * (k1.theta_dot + 2.0 * k2.theta_dot + 2.0 * k3.theta_dot + k4.theta_dot);
}

double CartPolePlant::totalEnergy() const noexcept {
    const double M = params_.cart_mass;
    const double m = params_.pole_mass;
    const double l = params_.pole_length;
    const double g = params_.gravity;

    const double cos_t = std::cos(state_.theta);
    const double sin_t = std::sin(state_.theta);

    // Kinetic energy of cart + translational/rotational kinetic energy of uniform rod (I = 1/3 m l^2 about COM)
    const double ke_cart = 0.5 * M * state_.x_dot * state_.x_dot;
    const double vx_pole = state_.x_dot + l * state_.theta_dot * cos_t;
    const double vy_pole = -l * state_.theta_dot * sin_t;
    const double ke_pole_trans = 0.5 * m * (vx_pole * vx_pole + vy_pole * vy_pole);
    const double ke_pole_rot = 0.5 * (1.0 / 3.0 * m * l * l) * state_.theta_dot * state_.theta_dot;

    // Potential energy relative to pivot height
    const double pe = m * g * l * cos_t;
    return ke_cart + ke_pole_trans + ke_pole_rot + pe;
}

}  // namespace chronoforge
