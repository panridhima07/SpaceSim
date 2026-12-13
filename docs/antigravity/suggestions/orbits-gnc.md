1. Planetary gravity-assist flybys (hyperbolic deflection and B-plane targeting)
Physics: Passing through a moving planet's gravitational well rotates a spacecraft's planet-relative hyperbolic excess velocity vector without changing its planet-relative speed, exchanging orbital energy and angular momentum with the planet in the heliocentric frame.
Equation/Reference: delta = 2 * arcsin(1 / e) with e = 1 + r_p * v_inf^2 / mu_p and Delta_v_helio = 2 * v_inf * sin(delta / 2) (Bate, Mueller & White, Fundamentals of Astrodynamics; Kizner 1961 B-plane formalism).
Effect size: Delivers 2 to >15 km/s of propellant-free heliocentric delta-v on real missions (Voyager 2 gained >15 km/s across Jupiter, Saturn, and Uranus; Cassini gained ~11 km/s via VVEJGA).
Test check: A Venus flyby (mu_p = 324,859 km^3/s^2) at 300 km altitude (r_p = 6,352 km) with v_inf = 6.0 km/s yields e = 1.7039, turning angle delta = 71.87 deg, and Delta_v_helio = 7.043 km/s.

2. Continuous low-thrust spiral transfers (Edelbaum orbit raising and plane change)
Physics: Continuous low-thrust propulsion spirals an orbit outward over hundreds of revolutions rather than applying impulse at periapsis, forfeiting the Oberth effect and requiring more total delta-v than an impulsive Hohmann transfer.
Equation/Reference: Delta_v = sqrt(v_0^2 + v_f^2 - 2 * v_0 * v_f * cos((pi / 2) * Delta_i)), reducing to Delta_v = v_0 - v_f for coplanar circular transfers (Edelbaum 1961, ARS Journal).
Effect size: Adds ~758 m/s coplanar (~1,700 m/s with a 28.5 deg plane change) over an impulsive LEO-to-GEO Hohmann transfer while extending transfer duration to 3-6 months (e.g., all-electric GEO satellites, SMART-1).
Test check: Coplanar circular transfer from 300 km LEO (r_0 = 6,678 km, v_0 = 7.7258 km/s) to GEO (r_f = 42,164.17 km, v_f = 3.0747 km/s) gives Delta_v = 4.651 km/s (vs 3.893 km/s Hohmann), and 5.951 km/s with Delta_i = 28.5 deg.

3. Deep-space radiometric light-time delay, two-way Doppler, and zero-declination degeneracy
Physics: Finite speed of light creates a round-trip signal delay during which both spacecraft and ground station move, while single-station diurnal Doppler tracking loses out-of-plane observability near zero declination (Hamilton-Melbourne effect).
Equation/Reference: t_2 - t_1 = ||r_sc(t_2) - r_stn(t_1)|| / c, two-way Doppler Delta_f / f_0 = -2 * rho_dot / c, and diurnal range-rate rho_dot(t) = r_dot + omega_E * r_s * cos(delta) * sin(omega_E * t + phi) (Moyer, JPL DSN Observation Formulation).
Effect size: Spacecraft travels ~1.3 km during one-way light time at the Moon (1.28 s) and ~2,600-30,000 km at Mars (4-22 min), while near-zero declination degrades single-station cross-track accuracy from ~1 km to >50 km without Delta-DOR.
Test check: At Mars opposition (0.52 AU = 7.78e7 km), one-way light time is 259.5 s (2,595 km of motion at 10 km/s), and a station with spin radius r_s = 5,200 km at delta = 0 deg sees diurnal Doppler amplitude omega_E * r_s = 0.3792 km/s (two-way Delta_f / f_0 = 2.530e-6).

4. Three-body CR3BP manifold dynamics and weak-stability-boundary ballistic capture
Physics: In the simultaneous gravity of two primaries, the conserved Jacobi integral bounds zero-velocity regions and governs stable and unstable invariant manifolds of libration-point orbits, enabling ballistic capture trajectories impossible under patched conics.
Equation/Reference: Rotating-frame CR3BP equations with Jacobi constant C_J = x^2 + y^2 + 2*(1 - mu)/r_1 + 2*mu/r_2 - v^2 (Szebehely, Theory of Orbits; Koon, Lo, Marsden & Ross, Dynamical Systems, the Three-Body Problem and Space Mission Design).
Effect size: Weak-stability-boundary lunar transfers save 100-250 m/s in lunar orbit insertion delta-v over patched-conic transfers (e.g., GRAIL, CAPSTONE, Danuri), while unmaintained halo orbits diverge exponentially with e-folding times of ~2.7 days (Earth-Moon L1/L2) to ~23 days (Sun-Earth L2).
Test check: For Earth-Moon mass ratio mu = 0.0121505856, C_J(L1) = 3.18834 and C_J(L2) = 3.17216; a CR3BP coast conserves C_J identically and cannot transit between Earth and Moon regions when C_J > 3.18834.

5. Finite-burn orbital maneuver losses (gravity-arc / Robbins loss)
Physics: Applying an orbital transfer burn over a finite arc around periapsis spreads thrust across higher altitudes and off-tangential directions, reducing energy gain per unit delta-v relative to an impulsive burn.
Equation/Reference: Delta_v_loss = (1 / 24) * (mu / r_0^3) * t_b^2 * Delta_v_imp for a finite burn of duration t_b centered at radius r_0 (Robbins 1966, AIAA Journal).
Effect size: Costs 65-260 m/s on a single 10-20 minute LEO-to-GTO/TLI burn, forcing low-thrust-to-weight upper stages and lunar missions (e.g., Chandrayaan-3, Mangalyaan) to split departure into multiple perigee-kick burns.
Test check: A Delta_v_imp = 3,100 m/s burn from 200 km LEO (r_0 = 6,578 km) lasting t_b = 600 s incurs a leading-order Robbins loss of 65.1 m/s (2.10% penalty).

6. Torque-free 3-axis rigid-body instability: intermediate-axis flip and energy-dissipation flat spin (major-axis rule)
Physics: In torque-free 3-axis rotation, spinning about the intermediate principal inertia axis is dynamically unstable (Dzhanibekov flip), and internal mechanical energy dissipation at constant angular momentum drives a prolate minor-axis spinner into a flat spin about its maximum-inertia axis.
Equation/Reference: I * omega_dot + omega x (I * omega) = 0 and energy-sink nutation rate theta_dot = -T_dot / (H * omega_s * (1 - I_s / I_t) * sin(theta) * cos(theta)) (Bracewell & Garriott 1958; Hughes, Spacecraft Attitude Dynamics).
Effect size: Causes 90-180 deg uncontrolled attitude inversion within a single orbit (Explorer 1 transitioned from minor-axis spin to a 90 deg flat spin in ~90 minutes due to whip-antenna damping).
Test check: Perturbations about intermediate axis I_2 (I_1 < I_2 < I_3) grow at rate lambda = omega_0 * sqrt((I_3 - I_2)*(I_2 - I_1) / (I_1 * I_3)) = 0.5774 rad/s for I = diag(1, 2, 3) and omega_0 = 1 rad/s; internal dissipation (T_dot < 0) with I_s < I_t drives nutation theta -> 90 deg at constant ||H||.

7. Tesseral and sectoral gravity harmonics (Earth J22 equatorial ellipticity and lunar mascons)
Physics: Longitude-dependent gravity anomalies exert tangential and resonant radial accelerations that drive geostationary longitude libration and rapidly pump eccentricity in low lunar orbits.
Equation/Reference: U_nm = (mu / r) * (R / r)^n * P_nm(sin phi) * (C_nm * cos(m*lambda) + S_nm * sin(m*lambda)) and GEO drift lambda_ddot = 18 * n^2 * (R_E / a)^2 * J_22 * sin(2*(lambda - lambda_22)) (Kaula, Theory of Satellite Geodesy; Vallado).
Effect size: Lunar mascons crash unmaintained 100 km lunar orbits into the surface in as little as 35 days (Apollo 16 subsatellite PFS-2), while Earth's J_22 drives +/-90 deg uncontrolled GEO libration and requires up to 1.76 m/s/yr of east-west station-keeping.
Test check: With Earth J_22 = 1.8155e-6 and lambda_22 = -14.93 deg, small-amplitude GEO libration around the stable longitudes 75.1 deg E and 104.9 deg W has period T_lib = 2*pi / (6 * n * (R_E / a_GEO) * sqrt(J_22)) = 815.5 days and peak longitudinal acceleration 1.70e-3 deg/day^2.

8. Relativistic navigation clock shift (gravitational blueshift and time dilation)
Physics: General-relativistic gravitational potential differences speed up orbital clocks relative to ground clocks while special-relativistic velocity slows them down, causing a secular timing drift plus an eccentricity-dependent periodic clock offset.
Equation/Reference: d_tau / dt = 1 - (Phi(r) - Phi_0) / c^2 - v^2 / (2 * c^2) and periodic term Delta_t_rel = -2 * (r . v) / c^2 (Ashby 2003, Living Reviews in Relativity; IS-GPS-200).
Effect size: Shifts GPS atomic clocks by +38.6 us/day, causing 11.6 km/day of pseudorange error if uncorrected, plus ~14 m periodic range error for e = 0.02.
Test check: A circular GPS orbit (a = 26,560 km) has net fractional clock rate +4.465e-10 (+38.6 us/day: +45.8 us/day gravitational minus 7.2 us/day kinematic), and Delta_t_rel equals -22.9 ns (-6.87 m) at eccentric anomaly E = pi/2 for e = 0.01.

9. Earth orientation: precession, nutation, polar motion, and UT1-UTC (ICRF-to-ITRF frame transformation)
Physics: Lunisolar torques precess and nutate Earth's spin axis while geophysical mass redistribution shifts the pole relative to the crust and varies Earth's rotation rate, rotating the inertial frame relative to the Earth-fixed frame over time.
Equation/Reference: r_ITRF = W(t) * R_3(ERA(UT1)) * Q(t) * r_ICRF with IAU 2006/2000A precession-nutation Q(t), Earth Rotation Angle ERA, and polar motion W(t) (IERS Conventions 2010; Vallado).
Effect size: Omitting axial precession from J2000 to 2026 shifts inertial-to-ECEF coordinates by ~16.1 km on Earth's surface (~107 km at GEO), while an uncorrected 0.5 s UT1-UTC offset shifts equatorial longitude by 232 m.
Test check: IAU 2006 general precession in longitude (50.288 arcsec/yr; pole shift 20.042 arcsec/yr) rotates Earth's pole by 0.1448 deg over 26 years, producing a 16.11 km equatorial surface displacement (R_E = 6,378.137 km).

10. Atmospheric co-rotation and thermospheric super-rotation (relative airspeed and inclination decay)
Physics: Earth's upper atmosphere rotates with (and slightly faster than) the solid Earth, changing the relative airspeed of orbiting spacecraft and applying a cross-track aerodynamic force on inclined orbits that secularly reduces orbital inclination.
Equation/Reference: v_rel = v_sc - (Lambda * omega_E) x r with super-rotation factor Lambda ~ 1.0-1.3 and drag scaling (1 - (Lambda * omega_E * r / v) * cos(i))^2 (King-Hele, Satellite Orbits in an Atmosphere).
Effect size: Reduces drag by ~12% in equatorial prograde LEO (increases drag by ~13% in retrograde LEO), altering orbital lifetime by months and along-track position by tens of km in weeks, while decaying inclination by 0.01-0.1 deg over a mission.
Test check: At 400 km circular LEO (r = 6,778 km, v = 7.669 km/s, Lambda = 1.0), (v_rel / v)^2 equals 0.8753 for i = 0 deg (prograde) and 1.1330 for i = 180 deg (retrograde).

11. Differential J2 relative motion in rendezvous and phasing (Schweighart-Sedwick / Gim-Alfriend)
Physics: Differences in semi-major axis or inclination between chaser and target create unequal J2 nodal regression and argument-of-latitude rates, generating secular cross-track and along-track drift absent from unperturbed Clohessy-Wiltshire equations.
Equation/Reference: Delta_Omega_dot = -(7 / 2) * Omega_dot * (Delta_a / a) - Omega_dot * tan(i) * Delta_i and J2-perturbed relative dynamics (Schweighart & Sedwick 2002, JGCD; Gim & Alfriend 2003, JGCD).
Effect size: A chaser 20 km below the ISS (i = 51.6 deg) drifts 4.79 km/day cross-track; over a 2-day phasing from a 200 x 400 km insertion orbit, uncompensated differential J2 builds ~0.5 deg RAAN error (~60 m/s plane-change penalty without launch RAAN pre-bias).
Test check: At ISS altitude (a = 6,778 km, i = 51.6 deg, Omega_dot = -5.002 deg/day), Delta_a = -20 km gives Delta_Omega_dot = -0.05166 deg/day and equatorial cross-track drift a * sin(i) * |Delta_Omega_dot| = 4.79 km/day.

12. Eccentric-orbit relative motion (Tschauner-Hempel / Yamanaka-Ankersen equations)
Physics: On an elliptical target orbit, time-varying orbital radius and angular rate couple into the relative dynamics, causing periodic along-track compression and expansion that circular Clohessy-Wiltshire equations cannot represent.
Equation/Reference: Tschauner-Hempel equations in true anomaly f with rho(f) = 1 + e * cos(f) and closed-form Yamanaka-Ankersen state transition matrix (Yamanaka & Ankersen 2002, JGCD).
Effect size: On an e = 0.1 target orbit (e.g., elliptical phasing, lunar NRHO, or Mars orbit) at 10 km mean separation, true physical separation oscillates by ~2.0 km every orbit where circular CW predicts a fixed hold.
Test check: Two vehicles on identical elliptical orbits separated by constant time dt exhibit periapsis-to-apoapsis separation ratio ds_p / ds_a = (1 + e) / (1 - e) = 1.2222 for e = 0.1, and the Yamanaka-Ankersen STM reduces identically to CW as e -> 0.

13. IMU gyroscope bias, random walk, and Schuler-loop navigation drift
Physics: Strapdown gyroscope bias and angular rate noise integrate into unbounded attitude tilt, misaligning sensed specific force relative to gravity and driving Schuler-oscillating horizontal velocity error and linearly growing position drift.
Equation/Reference: omega_meas = (I + S_g) * omega_true + b_g + n_g, Allan variance sigma^2(tau) = N^2 / tau + (0.664 * B)^2 + K^2 * tau / 3, and Schuler frequency omega_S = sqrt(g / R_E) (Titterton & Weston, Strapdown Inertial Navigation Technology; IEEE Std 952).
Effect size: A 0.01 deg/hr navigation-grade RLG drifts ~1.1-1.85 km/hr horizontally in free-inertial mode, while a 1 deg/hr tactical gyro tilts ~0.13 deg during an 8-minute ascent (causing tens of m/s injection error).
Test check: Constant gyro bias b_g = 0.01 deg/hr (4.848e-8 rad/s) in a Schuler loop (T_S = 84.45 min) yields horizontal error delta_x(t) = b_g * R_E * (t - sin(omega_S * t) / omega_S) = 1.355 km at t = 3,600 s.

14. IMU accelerometer bias, scale factor, and vertical-channel radial instability
Physics: Accelerometers sense only non-gravitational specific force (a - g) with bias and scale-factor errors; integrating these errors through an inverse-square gravity field produces burnout velocity errors during ascent and an exponentially unstable vertical position channel.
Equation/Reference: f_meas = (I + S_a) * (a_true - g(r)) + b_a + n_a and vertical error dynamics delta_r_ddot - (2 * g / R_E) * delta_r = delta_f_r (Groves, Principles of GNSS, Inertial, and Multisensor Integrated Navigation Systems).
Effect size: A 100 ppm scale-factor error over 9,300 m/s of ascent delta-v creates 0.93 m/s burnout velocity error (~3 km LEO apogee error), while unaided vertical position error e-folds every 9.5 minutes.
Test check: Surface vertical-channel e-folding time is tau_v = sqrt(R_E / (2 * g)) = 570.3 s, and a 100 ug (9.807e-4 m/s^2) horizontal bias produces peak Schuler position error 2 * b_a * R_E / g = 1.276 km at t = 42.2 min.

15. IMU coning and sculling finite-rate strapdown integration errors
Physics: Out-of-phase two-axis angular vibration (coning) or combined angular and linear vibration (sculling) produces non-commutative rotation terms missed by naive finite-rate sample integration, creating secular attitude and velocity drift even with noiseless sensors.
Equation/Reference: Bortz rotation-vector equation phi_dot = omega + (1/2) * phi x omega + (1/12) * phi x (phi x omega) and harmonic coning drift omega_drift = (1/2) * A^2 * Omega * (1 - sin(Omega * dt) / (Omega * dt)) (Savage 1998, JGCD).
Effect size: Uncompensated finite-rate integration under rocket-engine vibration causes 0.5-5 deg of spurious attitude drift over an 8-minute ascent (tens of deg/hr), requiring high-rate Bortz/Savage compensation.
Test check: Pure harmonic coning of amplitude A = 0.01 rad at 10 Hz (Omega = 62.832 rad/s) sampled at 100 Hz (dt = 0.01 s) produces 2.027e-4 rad/s (41.80 deg/hr) of spurious z-axis drift under single-step integration.

16. Sun sensor Earth-albedo bias and Earth horizon sensor oblateness/CO2-radiance errors
Physics: Coarse Sun sensors in low orbit experience large directional biases from sunlight reflected by Earth's clouds and surface, while infrared Earth horizon sensors suffer limb-altitude errors from Earth's polar flattening and seasonal stratospheric CO2 radiance shifts.
Equation/Reference: Albedo irradiance E_alb = a_E * E_sun * F_view (Bhanderi 2005) and apparent horizon half-angle rho = arcsin((R_E + h_CO2) / r) (Wertz, Spacecraft Attitude Determination and Control).
Effect size: Earth albedo causes 5-20 deg attitude errors on uncompensated coarse Sun sensors in LEO (a frequent LEO safe-mode anomaly), while Earth polar flattening adds up to 0.23 deg nadir error (plus 0.05-0.1 deg seasonal CO2 bias).
Test check: At 500 km LEO (r = 6,878 km), Earth's polar flattening (R_eq = 6,378.1 km vs R_pol = 6,356.8 km) shifts the geometric limb half-angle arcsin(R / r) from 68.02 deg to 67.55 deg (0.47 deg limb shift, 0.235 deg nadir bias at 45 deg latitude).

17. Star tracker bright-body exclusion blinding, slew-rate smearing, and boresight-roll anisotropy
Physics: Star trackers match imaged star centroids to an onboard catalog, but optical geometry makes boresight roll uncertainty several times worse than cross-boresight axes while bright bodies inside baffle exclusion angles blind the detector and high slew rates smear stars below detection threshold.
Equation/Reference: sigma_roll / sigma_cross = 2 * sqrt(2) / D_rad for circular field-of-view diameter D_rad, and Wahba loss L(A) = (1/2) * sum_i w_i * ||b_i - A * r_i||^2 (Liebe 2002, IEEE Trans. AES; Shuster & Oh 1981 QUEST).
Effect size: Produces total attitude-sensor blackout above 1-3 deg/s slew rates or within 25-45 deg of the Sun (15-30 deg of Earth limb), and 10-50 arcsec boresight roll noise vs 1-5 arcsec pitch/yaw noise (requiring dual orthogonal heads).
Test check: A uniform star field in a 20 deg (0.3491 rad) circular FOV gives sigma_roll / sigma_cross = 8.10, and QUEST recovers exact attitude with L(A) = 0 on two or more non-collinear noiseless vectors.

18. Control Moment Gyroscope (CMG) torque amplification and internal singularities
Physics: Rotating the gimbal of a constant-speed spinning rotor generates a large orthogonal gyroscopic output torque, but specific gimbal alignments collapse the Jacobian rank (det(A * A^T) = 0), creating internal singularities where zero torque can be produced along a singular direction.
Equation/Reference: tau_cmg = -h_0 * A(delta) * delta_dot, singularity condition det(A * A^T) = 0, and singularity-robust steering delta_dot = A^T * (A * A^T + lambda * I)^(-1) * tau_cmd (Wie, Space Vehicle Dynamics and Control; Bedrossian et al. 1990).
Effect size: ISS CMGs deliver up to 258 N*m each (~1,000x typical reaction wheels), while hitting an unescaped internal singularity causes sudden loss of 3-axis torque authority and deg/s attitude excursions requiring thruster takeover.
Test check: A 4-CMG pyramid with skew angle beta = 54.73 deg has an axial momentum envelope of 4 * h_0 * cos(beta) = 2.310 * h_0 and an internal singular surface at 2 * h_0 * cos(beta) = 1.155 * h_0 where det(A * A^T) = 0.

19. Free-floating spacecraft-manipulator dynamic coupling during robotic berthing (Generalized Jacobian)
Physics: Moving a robotic arm mounted on a free-floating spacecraft transfers reaction forces and torques into the spacecraft base through momentum conservation, rotating the base and shifting the end-effector away from rigid-base kinematic predictions.
Equation/Reference: v_ee = J_g(q) * q_dot with Generalized Jacobian J_g = J_m - J_b * H_b^(-1) * H_bm coupling base inertia H_b and manipulator inertia H_bm (Umetani & Yoshida 1989, IEEE Trans. Robotics & Automation).
Effect size: Causes 2-10 deg base attitude excursions and 0.1-0.5 m end-effector misses during free-floating satellite capture on 1,000-3,000 kg servicers (e.g., ETS-VII, Orbital Express) if rigid-base kinematics are assumed.
Test check: For a planar 1-DOF arm of inertia I_a rotating by Delta_q on a free-floating base of inertia I_b under zero external torque, angular momentum conservation gives exact base rotation Delta_theta_b = -(I_a / (I_b + I_a)) * Delta_q (-15.0 deg for Delta_q = 90 deg and I_a / I_b = 0.2).

20. Flexible-appendage in-orbit attitude-structure coupling and terminator thermal snap
Physics: Lightly damped flexible solar arrays and booms (0.05-1 Hz, damping ratio ~0.001-0.005) exchange angular momentum with the spacecraft hub and deflect abruptly under thermal gradients at eclipse entry/exit, causing control-structure instability or sustained pointing jitter.
Equation/Reference: Hybrid-coordinate equations I_total * theta_ddot + delta^T * eta_ddot = tau and eta_ddot + 2 * zeta * omega_c * eta_dot + omega_c^2 * eta + delta * theta_ddot = 0 (Likins 1970; Wie, Space Vehicle Dynamics and Control).
Effect size: Can destabilize attitude controllers when modal frequencies approach loop bandwidth; on Hubble Space Telescope, terminator thermal snap of solar arrays excited a 0.1 Hz mode producing >100 milliarcsec jitter (15x the 7 mas pointing requirement).
Test check: For a single flexible mode of cantilever frequency omega_c coupled to a rigid hub, the unconstrained free-free resonant frequency shifts upward to omega_f = omega_c / sqrt(1 - delta^2 / I_total), giving omega_f = 1.4142 * omega_c when delta^2 / I_total = 0.5.

21. GNSS ionospheric plasma dispersion, clock bias, and high-altitude GDOP/sidelobe geometry
Physics: Ionospheric free electrons delay radio navigation pseudoranges inversely with frequency squared, while receiver clock bias and poor satellite geometry (GDOP) amplify range noise, especially above the GNSS constellation where receivers track weak cross-limb sidelobes.
Equation/Reference: rho_i = ||r_i - r_u|| + c * delta_t_u + (40.3 / f^2) * TEC + epsilon_i and PDOP = sqrt(trace((H^T * H)^(-1)_{3x3})) (Misra & Enge, Global Positioning System).
Effect size: Single-frequency L1 ionospheric delay causes 5-50 m position error in LEO (up to 100 m during geomagnetic storms), while GEO and cislunar receivers (e.g., MMS, LuGRE) experience PDOP of 20-100 and 50-500 m position error.
Test check: At GPS L1 (f = 1,575.42 MHz) with vertical TEC = 50 TECU (5e17 el/m^2), vertical ionospheric group delay is 8.12 m, and the dual-frequency ionosphere-free combination (f_1^2 * rho_1 - f_2^2 * rho_2) / (f_1^2 - f_2^2) cancels this first-order delay identically.

22. Rendezvous proximity sensor lever-arm offset, range-dependent bearing noise, and plume/glint dropout
Physics: Optical, LIDAR, and radar rendezvous sensors measure range and bearing between sensor-mounted and target-mounted reference frames rather than centers of mass, coupling target attitude errors through the lever arm and scaling cross-range uncertainty linearly with distance while remaining susceptible to sun-glint and plume blinding.
Equation/Reference: r_meas = r_rel + A_target^T * p_target - A_chaser^T * p_sensor + noise and cross-range uncertainty sigma_cross = r * sigma_theta (Fehse, Automated Rendezvous and Docking of Spacecraft).
Effect size: A 5 m target CG-to-port lever arm rotated by 2 deg of target attitude error displaces the apparent docking port by 17.5 cm (exceeding the IDSS 10 cm lateral capture envelope), and 1 mrad bearing noise produces 10 m cross-track error at 10 km range.
Test check: A 5.0 m lever arm rotated by 2.0 deg produces a lateral offset of 5.0 * sin(2 deg) = 0.1745 m, and 1.0 mrad bearing noise at r = 10 km gives sigma_cross = 10.0 m.

23. Free-molecular aerodynamic disturbance torque in LEO (CP-CG offset)
Physics: Rarefied upper-atmospheric molecules impinging on a spacecraft whose center of pressure is offset from its center of mass exert a continuous attitude disturbance torque scaling with local thermospheric density and surface momentum accommodation.
Equation/Reference: tau_aero = sum_i (r_i - r_cg) x F_i with F_i = -(1/2) * rho * v_rel^2 * C_D * A_i * v_hat_rel (Sentman free-molecular model; Wertz; Moe & Moe 2005).
Effect size: Largest environmental attitude disturbance torque below ~500 km altitude, reaching 1e-4 to 1 N*m on large LEO spacecraft (up to ~1 N*m on ISS) and ~1e-6 N*m on CubeSats (~10x gravity-gradient torque), driving reaction-wheel and CMG momentum buildup.
Test check: A 10 m^2 flat panel normal to flow (C_D = 2.2) at rho = 3e-12 kg/m^3 and v_rel = 7,670 m/s with a 0.5 m perpendicular CP-CG offset produces tau_aero = 9.71e-4 N*m.

24. Residual magnetic-dipole disturbance torque in Earth's magnetic field
Physics: Uncompensated electric current loops and ferromagnetic components inside a spacecraft create a residual magnetic dipole moment that interacts with Earth's geomagnetic field to exert a continuous attitude disturbance torque.
Equation/Reference: tau_mag = m_res x B with dipole field B(r) = (mu_0 / (4*pi)) * (3 * (M_E . r_hat) * r_hat - M_E) / r^3 or IGRF harmonics (Wertz, Spacecraft Attitude Determination and Control).
Effect size: Dominant environmental attitude disturbance between ~500 and 1,500 km altitude, producing 3e-5 to 5e-4 N*m for typical 1-10 A*m^2 spacecraft residual dipoles and saturating reaction wheels in hours.
Test check: At 500 km altitude (r = 6,878 km, equatorial dipole field B = 3.12e-5 * (R_E / r)^3 = 24.9 uT), a perpendicular 1.0 A*m^2 residual dipole experiences tau_mag = 2.49e-5 N*m at the magnetic equator and 4.98e-5 N*m at the magnetic poles.

25. Solar radiation pressure disturbance torque (CP-CG offset and specular/diffuse reflection)
Physics: Momentum transfer from absorbed, specularly reflected, and diffusely reflected sunlight acting on spacecraft surfaces whose center of pressure is offset from the center of mass generates a persistent attitude torque.
Equation/Reference: dF_srp = -P_0 * cos(theta) * [(1 - rho_s) * s_hat + 2 * (rho_s * cos(theta) + (1/3) * rho_d) * n_hat] * dA and tau_srp = integral (r - r_cg) x dF_srp with P_0 = 4.54e-6 N/m^2 at 1 AU (Wertz; Wie, Space Vehicle Dynamics and Control).
Effect size: Dominant environmental attitude disturbance at GEO and in deep space, generating 1e-5 to 2e-4 N*m on large GEO satellites and JWST's sunshield, driving daily momentum desaturation (and providing primary roll-trim authority for Kepler K2).
Test check: A 20 m^2 flat panel at 1 AU normal to the Sun (theta = 0) with specular reflectivity rho_s = 0.2, diffuse reflectivity rho_d = 0.1, and 1.0 m CP-CG offset yields force 1.150e-4 N and torque 1.150e-4 N*m.
