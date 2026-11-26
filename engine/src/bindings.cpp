#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>
#include "simulation.hpp"
#include "types.hpp"

using namespace emscripten;
using namespace chronoforge;

EMSCRIPTEN_BINDINGS(chronoforge_module) {
    value_object<TelemetrySample>("TelemetrySample")
        .field("time", &TelemetrySample::time)
        .field("x", &TelemetrySample::x)
        .field("xDot", &TelemetrySample::x_dot)
        .field("thetaTrue", &TelemetrySample::theta_true)
        .field("thetaRaw", &TelemetrySample::theta_raw)
        .field("thetaHat", &TelemetrySample::theta_hat)
        .field("thetaDotHat", &TelemetrySample::theta_dot_hat)
        .field("controlU", &TelemetrySample::control_u)
        .field("setpoint", &TelemetrySample::setpoint)
        .field("crashed", &TelemetrySample::crashed);

    register_vector<TelemetrySample>("TelemetrySampleVector");

    class_<SimulationEngine>("SimulationEngine")
        .constructor<>()
        .function("reset", &SimulationEngine::reset)
        .function("step", &SimulationEngine::step)
        .function("stepFrame", &SimulationEngine::stepFrame)
        .function("applyImpulse", &SimulationEngine::applyImpulse)
        .function("setSetpoint", &SimulationEngine::setSetpoint)
        .function("setPidGains", &SimulationEngine::setPidGains)
        .function("setPlantParams", &SimulationEngine::setPlantParams)
        .function("setKalmanParams", &SimulationEngine::setKalmanParams)
        .function("getLatestTelemetry", &SimulationEngine::getLatestTelemetry)
        .function("getRecentHistory", &SimulationEngine::getRecentHistory)
        .function("isCrashed", &SimulationEngine::isCrashed);
}
#endif
