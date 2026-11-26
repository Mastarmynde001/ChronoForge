#pragma once

#include <cstddef>

namespace chronoforge {

/// Continuous state vector for the cart-pole system (SI units).
struct StateVector {
    double x{0.0};          ///< Cart horizontal position [m]
    double x_dot{0.0};      ///< Cart horizontal velocity [m/s]
    double theta{0.08};     ///< Pendulum angle from upright vertical [rad] (0 = upright)
    double theta_dot{0.0};  ///< Pendulum angular velocity [rad/s]
};

/// Physical plant parameters (SI units).
struct PlantParams {
    double cart_mass{1.0};      ///< Mass of cart M [kg]
    double pole_mass{0.15};     ///< Mass of pendulum bob/rod m [kg]
    double pole_length{0.5};    ///< Half-length to pendulum center of mass l [m]
    double friction{0.05};      ///< Viscous cart track friction b [N*s/m]
    double gravity{9.80665};    ///< Gravitational acceleration g [m/s^2]
    double noise_std{0.015};    ///< Encoder measurement noise std-dev [rad]
};

/// Default LQR / Routh-Hurwitz stabilized PID gains.
struct PidGains {
    double kp{95.0};
    double ki{2.0};
    double kd{18.5};
};

/// 1D Kalman filter continuous-time spectral noise densities.
struct KalmanConfig {
    double q_angle{1e-4};       ///< Process noise spectral density (angle) [rad^2/s]
    double q_rate{10.0};        ///< Process noise spectral density (angular rate) [rad^2/s^3]
    double r_measure{2.25e-4};  ///< Measurement noise variance [rad^2]
};

/// Plain-Old-Data telemetry sample transferred across the WASM boundary.
struct TelemetrySample {
    double time{0.0};           ///< Simulation clock [s]
    double x{0.0};              ///< True cart position [m]
    double x_dot{0.0};          ///< True cart velocity [m/s]
    double theta_true{0.0};     ///< Noise-free pendulum angle [rad]
    double theta_raw{0.0};      ///< Noisy sensor measurement [rad]
    double theta_hat{0.0};      ///< Kalman-filtered angle estimate [rad]
    double theta_dot_hat{0.0};  ///< Kalman-filtered angular velocity [rad/s]
    double control_u{0.0};      ///< Saturated actuator force [N]
    double setpoint{0.0};       ///< Target pendulum angle [rad]
    bool crashed{false};        ///< True if |theta| > pi/2 or |x| > 2.4 m
};

}  // namespace chronoforge
