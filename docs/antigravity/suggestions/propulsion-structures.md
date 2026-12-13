1. Pressurized Thin-Walled Shell Buckling (Combined Axial, Bending, and Internal Pressure)
Physics: Thin cylindrical propellant tanks buckle elastically or plastically under axial thrust and aerodynamic bending loads far below material yield strength, with geometric imperfections sharply reducing critical load while internal ullage pressure stabilizes asymmetric buckling modes.
Equation/Reference: Classical buckling stress sigma_cr = E / sqrt(3*(1 - nu^2)) * (t/R) reduced by empirical knockdown factor gamma per NASA SP-8007 (Buckling of Thin-Walled Circular Cylinders), plus internal pressure stabilization Delta_N_cr = Delta_gamma * p * R.
Flight Effect: Governs 5% to 12% of stage dry mass (shifting LEO payload capacity by 15% to 35%) and causes immediate total vehicle loss if pressurization or axial/bending margin drops below buckling load.
Test Check: For an isotropic cylinder with E = 70 GPa, nu = 0.33, and R/t = 500, classical buckling stress is 85.63 MPa and the NASA SP-8007 lower-bound knockdown factor gamma = 0.3218 gives a critical buckling stress of 27.55 MPa.

2. Turbopump Cavitation and Net Positive Suction Head (NPSH) Breakdown
Physics: When local static pressure at a pump inducer inlet drops below the propellant vapor pressure, vapor cavities form and collapse inside the impeller, causing head breakdown, flow starvation, overspeed, or catastrophic pump destruction.
Equation/Reference: NPSH_available = (p_tank + rho*a*h_liq - Delta_p_line - p_vap) / (rho*g_0) >= NPSH_required = (N*sqrt(Q) / S_s)^(4/3), where S_s is suction specific speed (Brennen, Hydrodynamics of Pumps; NASA SP-8107).
Flight Effect: Sets minimum tank pressurization (adding 1% to 3% of propellant mass in ullage and tank wall mass) and causes 100% thrust loss or turbopump explosion within 0.1 to 1.0 s if inlet head falls below NPSH_required.
Test Check: For LOX at 90.2 K (rho = 1141 kg/m^3, p_vap = 101.3 kPa), p_tank = 250 kPa, h_liq = 10 m at a = 3*g_0 (g_0 = 9.80665 m/s^2), and Delta_p_line = 30 kPa, NPSH_available equals 40.61 m.

3. Combustion Acoustic Instability and Injector Chugging
Physics: Pressure-coupled heat-release fluctuations inside the combustion chamber reinforce acoustic eigenmodes (tangential, radial, longitudinal) or low-frequency feed-coupled chugging whenever pressure and heat-release oscillations are in phase.
Equation/Reference: Rayleigh criterion integral(p' * q'_dot dt) > 0 for instability growth; cylindrical chamber acoustic modes f_mnp = (c / 2) * sqrt((alpha_mn / (pi*R))^2 + (p / L)^2) (Harrje & Reardon, NASA SP-194).
Flight Effect: High-frequency (1 to 10 kHz) tangential modes spike chamber wall heat flux by 3x to 10x and burn through or destroy the thrust chamber in 10 to 100 ms.
Test Check: For a cylindrical chamber of radius R = 0.45 m and gas sound speed c = 1200 m/s, the first tangential mode root alpha_10 = 1.84118 yields an exact eigenfrequency f_1T = 781.4 Hz.

4. POGO Coupled Longitudinal Structure-Propulsion Instability
Physics: Axial structural vibration modes oscillate the feedline liquid column, modulating pump inlet pressure and engine thrust at the structural eigenfrequency in a closed feedback loop that amplifies into severe longitudinal g-oscillations.
Equation/Reference: Coupled modal equation M_n*q_ddot + C_n*q_dot + K_n*q = Phi_n * delta_F(s) linked to feedline inertance, cavitation compliance C_b, and pump gain (m + 1) per NASA SP-8055 (Prevention of Coupled Structure-Propulsion Instability).
Flight Effect: Drives +/- 5 to 15 g axial oscillations at 5 to 25 Hz (reaching 34 g at 16 Hz on the Apollo 13 S-II center engine), risking premature engine cutoff or payload and structural failure without POGO accumulators.
Test Check: A 20 m liquid feedline with effective fluid acoustic speed a_f = 900 m/s has a fundamental open-closed organ-pipe resonance at f_1 = a_f / (4*L) = 11.25 Hz.

5. Aeroelastic Body Bending and TVC-Flex Coupling
Physics: Slender launch vehicles flex as free-free beams whose transverse bending modes rotate both the IMU sensor plane and the gimbal thrust vector, risking unstable positive feedback with the flight control system and amplifying structural bending moments.
Equation/Reference: Free-free Euler-Bernoulli beam equation d^2/dx^2(EI(x) * d^2w/dx^2) + mu(x) * d^2w/dt^2 = f_aero(x,t) + F_T * delta(t) * dirac(x - x_g) with modal damping zeta_i = 0.005 to 0.02 (Greensite, NASA CR-829).
Flight Effect: Adds 10% to 30% to peak max-Q bending moments and causes vehicle breakup within seconds if control notch filters fail to stabilize the first bending mode (typically 1.5 to 5 Hz).
Test Check: A uniform free-free beam of length L = 40 m, EI = 1.0e10 N*m^2, and linear mass density mu = 2500 kg/m has a fundamental bending frequency f_1 = (4.73004^2 / (2*pi*L^2)) * sqrt(EI / mu) = 4.451 Hz.

6. Propellant Slosh Modes and Tank Baffle Damping
Physics: Free-surface waves in partially filled propellant tanks under axial acceleration exert lateral forces and pitching moments whose natural frequencies sweep across attitude control bandwidths as propellant drains.
Equation/Reference: Equivalent mechanical pendulum model with fundamental cylindrical slosh frequency omega_1 = sqrt(1.841 * (a/R) * tanh(1.841 * h/R)) and slosh mass fraction m_1/m_liq = 2*R*tanh(1.841*h/R) / (1.841*h*(1.841^2 - 1)) per Abramson, NASA SP-106.
Flight Effect: Slosh engages 20% to 40% of remaining propellant mass, capable of saturating TVC and causing total loss of attitude control (as on Falcon 1 Flight 2), while ring baffles add 0.5% to 1.5% to tank mass.
Test Check: In a cylindrical tank of radius R = 2.0 m filled to h/R = 2.0 under a = 20 m/s^2, the fundamental slosh frequency is 4.288 rad/s (0.682 Hz), and at h/R = 1.0 the first slosh mode contains exactly 43.22% of total liquid mass.

7. Real-Gas Shifting vs. Frozen Chemical Equilibrium Nozzle Expansion
Physics: High-temperature dissociated combustion products recombine as they expand and cool through the nozzle, releasing chemical enthalpy into exhaust kinetic energy until finite reaction kinetics freeze the composition downstream of the throat.
Equation/Reference: Gibbs free energy minimization sum(mu_i * dn_i) = 0 along isentropic expansion s(T, p, Y_i) = const with v_e = sqrt(2*(h_c - h_e)) (Gordon & McBride, NASA RP-1311 / CEA).
Flight Effect: Constant-gamma ideal-gas models mispredict vacuum Isp by 4% to 8% (15 to 35 s on LOX/LH2 and LOX/CH4 stages), creating 350 to 700 m/s delta-v error over an orbital ascent.
Test Check: For LOX/LH2 at p_c = 6.895 MPa (1000 psia) and O/F = 6.0 expanding to 0.1013 MPa, NASA CEA gives a shifting-equilibrium Isp of 390 s versus a frozen-flow Isp of 381 s (a 2.3% difference), and an enthalpy drop Delta_h = 9.85 MJ/kg yields v_e = 4438.5 m/s (Isp = 452.6 s).

8. Nozzle Flow Separation and Asymmetric Side Loads
Physics: In overexpanded nozzles at low altitude, ambient air penetrates the boundary layer and separates the supersonic exhaust jet from the nozzle wall, creating asymmetric shock waves that impose large lateral bending loads while raising axial thrust above unseparated predictions.
Equation/Reference: Schmucker separation criterion p_sep / p_a = (1.88 * M_w - 1)^(-0.64) and Summerfield limit p_sep / p_a = 0.35 to 0.40 (Sutton & Biblarz, Rocket Propulsion Elements; Frey & Hagemann, J. Propulsion and Power).
Flight Effect: Caps sea-level nozzle expansion ratio (costing 15 to 30 s vacuum Isp, or 300 to 600 m/s delta-v on first stages) and induces transient side loads of 5% to 10% of rated thrust (over 100 kN on booster engines) that can fracture nozzle extensions or gimbals.
Test Check: At sea level (p_a = 101.325 kPa) and local wall Mach number M_w = 3.0, Schmucker's criterion predicts flow separation at p_sep / p_a = 0.3745, or p_sep = 37.94 kPa.

9. Solid Rocket Motor Grain Regression, Burn-Back Geometry, and Erosive Burning
Physics: Solid propellant surface regression scales as a power law of chamber pressure and accelerates further under high axial core gas velocity (erosive burning), coupling evolving grain geometry directly to instantaneous chamber pressure and thrust.
Equation/Reference: Vieille/Saint-Robert plus Lenoir-Robillard law r = a*P_c^n + alpha_e*G^0.8*D^(-0.2)*exp(-beta_e*rho_p*r/G) with steady equilibrium P_c = (a*rho_p*c_star*(A_b/A_t))^(1/(1 - n)) (Sutton & Biblarz).
Flight Effect: Shapes thrust over a 2x to 4x profile during burn, causes 15% to 40% initial pressure spikes from erosive burning in high-L/D grains (risking case burst), and shifts burn rate and thrust by 5% to 15% over a 30 K grain temperature change.
Test Check: For n = 0.5, a = 3.0e-6 m/(s*Pa^0.5), rho_p = 1750 kg/m^3, c_star = 1550 m/s, and area ratio A_b/A_t = 300, equilibrium chamber pressure is exactly 5.960 MPa and burn rate is 7.324 mm/s.

10. Engine Power-Cycle Coupling (Gas Generator, Expander, and Staged Combustion)
Physics: Turbopump shaft power required to deliver propellants to chamber pressure must match turbine work extracted from propellant flow, imposing an Isp penalty on open gas-generator cycles or chamber-pressure ceilings on closed expander and staged-combustion cycles.
Equation/Reference: Pump power m_dot_p*Delta_p / (rho*eta_p) = turbine power m_dot_t*eta_t*c_p*T_t*(1 - (p_out/p_in)^((gamma - 1)/gamma)), with open-cycle effective Isp = (m_dot_main*Isp_main + m_dot_gg*Isp_gg) / (m_dot_main + m_dot_gg) (Huzel & Huang).
Flight Effect: Open gas-generator dump cuts effective vacuum Isp by 3% to 6% (10 to 20 s, equivalent to 200 to 450 m/s delta-v or 10% to 20% LEO payload mass) relative to staged combustion.
Test Check: Diverting 4% of propellant flow to a gas generator at Isp_gg = 150 s from a 340 s main chamber reduces net Isp to 332.4 s (a 7.6 s loss), and pumping 50 kg/s of LOX (rho = 1141 kg/m^3) across 20 MPa at 70% efficiency requires 1.252 MW of shaft power.

11. Two-Phase, Divergence, and Boundary-Layer Nozzle Losses
Physics: Real nozzles lose exhaust momentum relative to 1D isentropic flow through non-axial geometric divergence, viscous wall boundary layers, and velocity and thermal lag of condensed oxide or soot particles in the gas stream.
Equation/Reference: Conical divergence factor lambda = (1 + cos(alpha)) / 2; particle drag d(v_p)/dx = (18*mu_g / (rho_p*d_p^2*v_p)) * (v_g - v_p) * f(Re_p); total C_F = eta_div * eta_bl * eta_2p * eta_kin * C_F,ideal (JANNAF CPIA 246).
Flight Effect: Reduces delivered vacuum Isp by 2% to 4% on liquid engines and 5% to 8% on aluminized solid motors, costing 150 to 400 m/s of ascent delta-v.
Test Check: A 15-degree half-angle conical nozzle has an exact geometric divergence efficiency of 0.98296 (a 1.70% loss), and a 15% particle mass fraction lagging gas velocity by 15% reduces effective exhaust velocity by 2.25%.

12. Plume-Induced Base Drag and Multi-Engine Plume Interaction
Physics: Underexpanded exhaust plumes at high altitude deflect the external freestream and impinge between clustered nozzles, driving hot exhaust recirculation into the vehicle base that modifies base pressure and heats the engine bay.
Equation/Reference: Base force F_base = (p_a - p_base) * A_base governed by Korst/Addy base-pressure correlations and multi-plume reverse-flow impingement models (NASA SP-8045; Musial & Ward, NASA TN D-2090).
Flight Effect: Shifts net ascent thrust by -2% to +3% across transonic and high-altitude flight (150 to 300 m/s delta-v) and produces 100 to 500 kW/m^2 base heat fluxes capable of damaging aft structures.
Test Check: On a 3.7 m diameter stage (A_base = 10.752 m^2) at dynamic pressure q = 30 kPa with plume-aspirated base pressure coefficient C_p,base = -0.35, base drag equals 112.9 kN.

13. Mixture-Ratio Shift, Propellant Utilization, and Unusable Residuals
Physics: Off-nominal tank head pressure, propellant density variations, and turbopump calibration drift shift the actual engine O/F ratio away from nominal, leaving stranded residual propellant in one tank when the other depletes first.
Equation/Reference: Residual mass m_res = m_f0 - m_ox0 / (r_nom + Delta_r) when oxidizer depletes first, with line flow scaling m_dot ~ sqrt(rho * Delta_p) (Sutton & Biblarz; NASA SP-8109).
Flight Effect: Without closed-loop propellant utilization control, a 1% to 2% O/F dispersion strands 1% to 2% of stage propellant as dead mass at burnout, cutting upper-stage delta-v by 100 to 250 m/s (10% to 25% of LEO payload).
Test Check: On an upper stage with 1,500 kg dry mass, 10,000 kg propellant at nominal O/F = 5.0, and Isp = 450 s, a +2% drift to O/F = 5.10 strands 32.68 kg of LH2 at LOX depletion and reduces stage delta-v by 95.1 m/s.

14. Ullage Gas Thermodynamics, Autogenous Pressurization, and Vapor Collapse
Physics: Expanding ullage gas cools adiabatically and transfers heat to cryogenic walls and liquid during tank draining, while condensable autogenous pressurant can collapse rapidly on contact with subcooled liquid during slosh events.
Equation/Reference: Open-system ullage energy balance d(m_u*u_u)/dt = m_dot_in*h_in - m_dot_cond*h_g - p*dV_u/dt - Q_dot_wall - Q_dot_liq (Ring, Rocket Propellant and Pressurization Systems; NASA SP-8079).
Flight Effect: Increases required pressurant mass by 30% to 100% over isothermal estimates (0.5% to 2% of stage propellant mass) and causes 20% to 40% rapid tank pressure drops during slosh that risk buckling or cavitation.
Test Check: Adiabatic expansion of helium (gamma = 1.667) across a 10x volume increase with no inflow drops temperature from 300 K to 64.6 K and pressure to 2.154% of initial pressure, versus 10.0% predicted by an isothermal model (a 4.64x overprediction).

15. Cryogenic Boil-Off, Thermal Stratification, and Self-Pressurization
Physics: Ambient or solar heat leaks through cryogenic tank walls drive buoyant wall boundary layers that collect warm liquid at the free surface, raising vapor pressure and self-pressurization rates far above bulk-mixed fluid predictions.
Equation/Reference: Surface saturation pressure via Clausius-Clapeyron p_sat(T_s) = p_0 * exp(-(h_fg/R_v)*(1/T_s - 1/T_0)) with convective stratification governed by Rayleigh number Ra = g*beta*Delta_T*H^3 / (nu*alpha) (Tatom et al., NASA TN D-2412).
Flight Effect: Causes 0.1% to 5% propellant boil-off per day in orbit (10% to 30% LH2 loss over multi-week missions) and elevates tank vapor pressure by 50 to 150 kPa during pad hold or coast, risking cavitation when warm stratified layers reach the pump near depletion.
Test Check: A 10,000 kg LH2 tank (h_fg = 446 kJ/kg) absorbing a steady 500 W heat leak at constant pressure boils off at 1.121e-3 kg/s, or 96.9 kg/day (0.97%/day).

16. Throttling-Induced Combustion Efficiency and Chamber Pressure Scaling
Physics: Throttling a liquid engine lowers injector pressure drop quadratically with mass flow, degrading atomization and c* efficiency while reducing chamber-to-ambient pressure ratio and risking low-frequency chugging instability.
Equation/Reference: m_dot = P_c * A_t / (eta_c* * c*_ideal) with fixed-orifice injector drop Delta_p_inj = m_dot^2 / (2*rho*(C_d*A_inj)^2) and chugging stability criterion Delta_p_inj / P_c >= 0.15 to 0.20 (Sutton & Biblarz; NASA SP-8089).
Flight Effect: Deep throttling (to 10% to 40% thrust) lowers c* efficiency by 2% to 6% and sea-level Isp by 10% to 25%, adding 50 to 150 m/s propellant penalty on powered landings and triggering chugging without variable-area injectors.
Test Check: Throttling a fixed-orifice injector with nominal stiffness Delta_p_inj / P_c = 0.20 down to 40% flow cuts Delta_p_inj to 16% of nominal while P_c falls to 40%, reducing Delta_p_inj / P_c to 0.08 (below the 0.15 stability boundary).

17. Regenerative Cooling Heat Transfer, Channel Pressure Drop, and Film-Cooling Isp Penalty
Physics: Intense convective throat heat transfer demands high-velocity coolant flow through milled chamber channels (imposing large pump pressure penalties) and fuel-rich wall film cooling (which lowers outer-stream specific impulse).
Equation/Reference: Bartz throat heat-transfer correlation h_g = (0.026 / D_t^0.2) * (mu^0.2*c_p / Pr^0.6) * (P_c/c_star)^0.8 * (D_t/r_c)^0.1 * (A_t/A)^0.9 * sigma and Fourier wall conduction q_w = k*(T_wg - T_wc)/t_w (Bartz, Jet Propulsion 1957; Huzel & Huang).
Flight Effect: Throat heat fluxes of 40 to 150 MW/m^2 drive 2 to 8 MPa cooling-jacket pressure drops (+15% to 30% fuel-pump power) and 3% to 10% film-cooling flows that cost 1% to 3% Isp (30 to 100 m/s delta-v).
Test Check: Under Bartz scaling, doubling P_c from 10 MPa to 20 MPa at fixed throat diameter increases peak throat heat flux by 2^0.8 = 1.741x, and conducting 80 MW/m^2 across a 1.0 mm copper liner (k = 320 W/(m*K)) creates a 250 K wall temperature drop.

18. Draining Vortex Pull-Through and Hydrostatic Acceleration Head
Physics: High axial ascent acceleration multiplies hydrostatic fluid pressure at the aft tank dome while swirl and sink-flow drawdown near depletion pull ullage gas into the outlet before the tank empties.
Equation/Reference: Aft bulkhead hydrostatic pressure p_aft = p_ullage + rho*a*h_liq; critical non-swirling dip depth h_crit / d_out = 0.69 * Fr^0.4 with Froude number Fr = v_out / sqrt(a*d_out) (NASA SP-8079).
Flight Effect: Hydrostatic g-head at 4 to 5 g adds 200 to 600 kPa to aft tank pressure (driving 40% to 60% of lower barrel wall thickness), while vortex pull-through strands 0.3% to 1.0% residual propellant (30 to 90 m/s upper-stage delta-v) without anti-vortex baffles.
Test Check: A 15 m column of LOX (rho = 1141 kg/m^3) under 4.0 g (39.227 m/s^2) adds 671.4 kPa of hydrostatic pressure at the aft bulkhead.

19. Thrust Vector Misalignment, Canted Nozzle Cosine Loss, and Gimbal Actuator Dynamics
Physics: Nozzle cant angles, manufacturing thrust-axis misalignments, and finite gimbal actuator bandwidth and rate limits produce axial thrust cosine losses, continuous trim torques, and attitude control phase lag.
Equation/Reference: Axial efficiency cos(theta_cant); disturbance torque tau_d = F * (r_cg_offset + L_gimbal * sin(delta_misalign)); rate-limited second-order actuator delta(s)/delta_cmd(s) = omega_n^2 / (s^2 + 2*zeta*omega_n*s + omega_n^2) (Greensite; Wie).
Flight Effect: Canted booster nozzles (5 to 12 deg) incur 0.4% to 2.2% cosine thrust loss (20 to 100 m/s delta-v), while 0.5 deg misalignment on a 1 MN engine imposes over 100 kN*m of continuous trim torque and actuator rate saturation triggers limit-cycle oscillations.
Test Check: A 10-degree nozzle cant incurs an exact 1.519% axial thrust loss (1 - cos(10 deg)), and a 0.5-degree misalignment on a 1.0 MN engine 15.0 m aft of the center of mass generates 130.9 kN*m of torque.

20. Engine Startup and Shutdown Thrust Transients and Tail-Off Impulse
Physics: Finite valve sequencing, turbopump spin-up inertia, and chamber/manifold inventory blowdown produce multi-second startup thrust ramps and post-cutoff tail-off impulse rather than instantaneous step changes in thrust.
Equation/Reference: Chamber pressure transient dP_c/dt = (R*T_c / V_c) * (m_dot_in - P_c*A_t / c_star) with residence time constant tau_c = L_star / (c_star * Gamma^2) and tail-off impulse I_tail = integral(F(t) dt) (Sutton & Biblarz; NASA SP-8087).
Flight Effect: Imparts 10 to 60 m/s of residual delta-v dispersion (30 to 150 km apogee error at orbital insertion if uncompensated) and generates asymmetric multi-engine liftoff forces requiring hold-down clamps and staggered ignition.
Test Check: For L_star = 1.2 m, c_star = 1800 m/s, and gamma = 1.2 (Gamma = 0.6485), instantaneous propellant shutoff yields an exact chamber pressure decay time constant tau_c = 1.585 ms before accounting for manifold blowdown.

21. Vibroacoustic Liftoff and Transonic Buffeting Structural Loads
Physics: Supersonic exhaust jet mixing near the launch pad reflects broadband acoustic energy onto the fairing and payload, while transonic shock-boundary-layer oscillations drive intense localized panel buffet and random structural vibration.
Equation/Reference: Acoustic power W_a = eta_a * (1/2) * F * v_e (eta_a = 0.005 to 0.01), OASPL = 10*log10(p_rms^2 / p_ref^2), and Miles' equation g_rms = sqrt((pi/2) * f_n * Q * PSD(f_n)) (Eldred, NASA SP-8072; NASA-STD-7001).
Flight Effect: Subjects payloads to 140 to 155 dB external acoustic fields and 5 to 15 g_rms random vibration, driving 5% to 15% of fairing and avionics mounting mass and causing fatigue failures in solar arrays or electronics if unmitigated.
Test Check: A single-degree-of-freedom mount with f_n = 100 Hz and Q = 10 under a flat acceleration PSD of 0.10 g^2/Hz experiences an exact Miles RMS response of 12.53 g_rms.

22. Propellant Settling, Capillary Surface Tension, and Ullage Burn Physics
Physics: During microgravity coasts, capillary surface tension dominates over residual drag, causing liquid to climb tank walls and vapor ullage to migrate over the outlet until an axial ullage acceleration restores a high Bond number before engine restart.
Equation/Reference: Bond number Bo = rho*a*R^2 / sigma_s (requiring Bo >> 10 for stable settling), ballistic settling time t_settle = sqrt(2*L_ullage / a), and Taylor-bubble rise speed v_b = 0.35*sqrt(a*D) (Dodge, NASA SP-106; NASA SP-8079).
Flight Effect: Consumes 0.1% to 0.5% of upper-stage propellant per restart (10 to 40 m/s delta-v over multi-burn missions) and causes immediate turbopump overspeed or flameout if vapor enters the feedline at ignition.
Test Check: For LOX (rho = 1141 kg/m^3, sigma_s = 0.0132 N/m) in a 1.5 m radius tank, achieving Bo = 50 requires a settling acceleration of 2.57e-4 m/s^2 (26.2 micro-g), and a 2.0 m ullage gap settles ballistically in 20.0 s at a = 0.01 m/s^2.

23. Cryogenic Thermal Shrinkage, Pressure Stiffening, and Material Strength Degradation
Physics: Cryogenic tank fill contracts metallic walls (generating high thermal stresses at warm-cold joints while increasing yield strength), internal pressure causes axial deformation through Poisson coupling, and ascent aeroheating degrades alloy yield strength.
Equation/Reference: Thermal strain epsilon_th = integral(alpha(T) dT); membrane stresses sigma_hoop = p*R/t and sigma_axial = p*R/(2*t) yielding axial strain epsilon_z = (1 - 2*nu)*p*R / (2*E*t) (Bruhn; MMPDS).
Flight Effect: Contracts a 30 m aluminum LH2 tank by ~120 mm (inducing >100 MPa stresses at constrained feedlines and interstage joints) while aeroheating Al-2219 from 300 K to 500 K reduces yield strength by 25% to 40%.
Test Check: Cooling a 30.0 m Al-2219 tank from 293 K to 20 K (Delta_L/L = -4.15e-3) shortens it by 124.5 mm, whereas pressurizing a 2.5 m radius, 4.0 mm wall aluminum barrel (E = 70 GPa, nu = 0.33) to 300 kPa produces sigma_hoop = 187.5 MPa, sigma_axial = 93.75 MPa, and 13.7 mm of axial elongation.

24. Feedline Water Hammer and Valve-Closure Pressure Surges
Physics: Rapidly closing main propellant valves decelerates high-velocity liquid columns, launching elastic compression waves through feedlines and bellows that spike local pressure well above steady operating limits.
Equation/Reference: Joukowsky surge Delta_p = rho * a_eff * Delta_v with compliant-pipe wave speed a_eff = sqrt((K / rho) / (1 + (K*D)/(E*t))) (Wylie & Streeter, Fluid Transients in Systems; NASA SP-8119).
Flight Effect: Fast valve closures (< 50 ms) generate 2 to 10 MPa pressure spikes (2x to 5x steady feedline pressure), requiring controlled valve ramp profiles, surge suppressors, or thicker plumbing (0.2% to 0.5% stage dry mass) to prevent line rupture.
Test Check: Instantaneously arresting a 10 m/s LOX flow (rho = 1141 kg/m^3, K = 0.95 GPa) in a steel pipe (E = 200 GPa, D/t = 40) yields an effective wave speed of 836.5 m/s and a Joukowsky pressure spike of 9.54 MPa.

25. Stage Separation Dynamics, Tip-Off Impulse, and Interstage Recontact
Physics: Asymmetric pusher forces, residual first-stage thrust tail-off, and differential drag across the interstage plane impart relative angular tip-off rates that can swing the upper-stage nozzle into the retreating interstage wall.
Equation/Reference: Tip-off angular rate omega_tip = (F_sep * e_offset * Delta_t) / I_pitch and radial clearance margin r_clear(t) = R_interstage - R_nozzle - x_sep(t)*theta_rel(t) (NASA SP-8056, Flight Separation Mechanisms).
Flight Effect: Imparts 0.5 to 5 deg/s tip-off rates costing 5 to 20 m/s of equivalent propellant and gravity loss during separation coast, and causes mission-ending nozzle recontact if tail-off or premature ignition closes clearance (as on Falcon 1 Flight 3).
Test Check: A 10 kN pneumatic pusher acting for 0.15 s at a 0.80 m radial offset on an upper stage with pitch inertia I_pitch = 40,000 kg*m^2 imparts an exact tip-off rate of 0.030 rad/s (1.72 deg/s).
