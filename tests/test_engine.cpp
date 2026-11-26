#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>

#include "plant.hpp"
#include "simulation.hpp"

namespace {

bool check(bool cond, const char* msg) {
    if (!cond) {
        std::cerr << "[FAIL] " << msg << "\n";
        return false;
    }
    return true;
}

}  // namespace

int main() {
    using namespace chronoforge;
    std::cout << std::fixed << std::setprecision(6);
    bool all_ok = true;

    // Test 1: Zero-friction free-fall RK4 energy conservation
    {
        CartPolePlant plant;
        PlantParams p{};
        p.friction = 0.0;
        plant.setParams(p);
        plant.reset(StateVector{0.0, 0.0, 0.35, 0.0});

        const double e_initial = plant.totalEnergy();
        for (int i = 0; i < 2000; ++i) {
            plant.step(0.001, 0.0);
        }
        const double e_final = plant.totalEnergy();
        const double rel_err = std::abs(e_final - e_initial) / std::abs(e_initial);
        std::cout << "[INFO] Test 1: e_init=" << e_initial << ", e_final=" << e_final
                  << ", rel_err=" << std::scientific << rel_err << std::fixed << "\n";
        if (check(rel_err < 1e-6, "RK4 energy drift exceeded 1e-6")) {
            std::cout << "[PASS] Test 1: RK4 energy conservation\n";
        } else {
            all_ok = false;
        }
    }

    // Test 2: Kalman filter reduces high sensor noise (sigma = 0.05 rad) while remaining balanced
    {
        SimulationEngine sim;
        sim.setPlantParams(1.0, 0.15, 0.5, 0.05);

        for (int i = 0; i < 1500; ++i) {
            sim.step();
        }

        double raw_sq_err = 0.0;
        double hat_sq_err = 0.0;
        constexpr int samples = 1000;
        for (int i = 0; i < samples; ++i) {
            sim.step();
            const TelemetrySample t = sim.getLatestTelemetry();
            const double e_raw = t.theta_raw - t.theta_true;
            const double e_hat = t.theta_hat - t.theta_true;
            raw_sq_err += e_raw * e_raw;
            hat_sq_err += e_hat * e_hat;
        }
        const double raw_mse = raw_sq_err / samples;
        const double hat_mse = hat_sq_err / samples;
        const double ratio = hat_mse / raw_mse;
        std::cout << "[INFO] Test 2: crashed=" << sim.isCrashed()
                  << ", raw_mse=" << raw_mse << ", hat_mse=" << hat_mse
                  << ", ratio=" << ratio << "\n";
        if (check(!sim.isCrashed() && hat_mse < raw_mse * 0.25, "Kalman filter failed to suppress sensor noise")) {
            std::cout << "[PASS] Test 2: Kalman noise suppression (" << (1.0 / ratio) << "x variance reduction)\n";
        } else {
            all_ok = false;
        }
    }

    // Test 3: Closed-loop stabilization & 25 N impulse recovery
    {
        SimulationEngine sim;
        for (int i = 0; i < 3500; ++i) {
            sim.step();
        }
        const TelemetrySample settled = sim.getLatestTelemetry();
        std::cout << "[INFO] Test 3a (Nominal 3.5s): theta=" << settled.theta_true
                  << " rad, x=" << settled.x << " m, crashed=" << settled.crashed << "\n";
        if (!check(!settled.crashed && std::abs(settled.theta_true) < 0.01 && std::abs(settled.x) < 0.03,
                   "Failed nominal stabilization")) {
            all_ok = false;
        }

        sim.applyImpulse(25.0);
        for (int i = 0; i < 3500; ++i) {
            sim.step();
        }
        const TelemetrySample after = sim.getLatestTelemetry();
        std::cout << "[INFO] Test 3b (Post-Impulse +3.5s): theta=" << after.theta_true
                  << " rad, x=" << after.x << " m, crashed=" << after.crashed << "\n";
        if (check(!after.crashed && std::abs(after.theta_true) < 0.01 && std::abs(after.x) < 0.05,
                  "Failed to recover from 25 N impulse")) {
            std::cout << "[PASS] Test 3: Closed-loop stabilization & impulse rejection\n";
        } else {
            all_ok = false;
        }
    }

    if (!all_ok) {
        std::cerr << "One or more ChronoForge engine tests FAILED.\n";
        return 1;
    }

    std::cout << "All ChronoForge C++20 engine tests passed.\n";
    return 0;
}
