1. Ablative thermal protection (TPS) pyrolysis, blowing blockage, and surface recession
Physics: Ablative heatshields absorb entry energy through endothermic decomposition and inject cool pyrolysis gases into the boundary layer ("blowing"), blocking convective heat transfer while receding the outer surface.
Equation/Reference: Surface energy balance q_conv * (1 - lambda * B') + q_rad - epsilon * sigma * T_w^4 = mdot_a * Q*, where blowing parameter B' = mdot_g / (rho_e * u_e * C_H0) and steady recession rate s_dot = q_net / (rho * Q*) (Kays & Crawford; NASA TN D-6585; FIAT).
Flight effect: Absorbs ~85% of the ~300 MJ/m^2 Apollo lunar-return heat load, cuts convective heating by 40-60% via blowing, and ablates 18-25 mm of Avcoat (~850 kg TPS, ~15% of entry capsule mass).
Test check: At q_net = 5.0 MW/m^2 with effective heat of ablation Q* = 20.0 MJ/kg and density rho = 510 kg/m^3, steady recession rate is s_dot = 0.490 mm/s; Apollo 4 measured ~22 mm stagnation recession (NASA TN D-5880).

2. Real-gas high-temperature dissociation and ionization (variable gamma)
Physics: Above Mach 5, vibrational excitation, O2/N2 dissociation, and ionization absorb shock-layer kinetic energy, lowering the effective specific-heat ratio from 1.4 toward 1.15, shrinking shock standoff distance, and shifting hypersonic center of pressure.
Equation/Reference: Equilibrium Rankine-Hugoniot shock relations with h(p, T) curve fits (Tannehill & Mugge, NASA CR-2470; Anderson, Hypersonic and High-Temperature Gas Dynamics), hypersonic density ratio rho_2/rho_1 = (gamma_eff + 1) / (gamma_eff - 1), and shock standoff delta / R_n = 0.78 / (rho_2/rho_1 - 1).
Flight effect: At Mach 25 (7.5 km/s), dissociation lowers stagnation temperature by ~4x (from ~28,000 K perfect-gas to ~7,200 K), doubles shock density ratio from 6 to ~13.5, and caused a 4-6 deg pitch-up trim anomaly on STS-1 requiring 16 deg body-flap deflection instead of 8 deg.
Test check: Hypersonic Rayleigh Pitot stagnation pressure coefficient shifts from Cp_max = 1.839 (perfect gas gamma = 1.4, density ratio 6.00) to Cp_max = 1.931 (effective gamma = 1.15, density ratio 14.33); equilibrium air at 7.5 km/s and 60 km altitude reaches T_2 ~ 7,200 K (Anderson).

3. Shock-layer radiative heating
Physics: At lunar or interplanetary entry speeds, electronically excited atoms and ions in the high-temperature post-shock layer radiate intense thermal energy directly to the heatshield, scaling steeply with velocity and increasing with nose radius.
Equation/Reference: Tauber-Sutton correlation q_rad = C * R_n^a * rho^b * f(V), with Earth constants C = 4.736e4 W/cm^2 and b = 1.22 (Tauber & Sutton, J. Spacecraft Rockets, 1991; NASA SP-8062).
Flight effect: Accounts for ~30-35% of peak heating on Apollo lunar return (~1.8 MW/m^2 at 11 km/s), ~50% on Stardust (~6 MW/m^2 at 12.6 km/s), and >90% on Galileo Jupiter entry (~350 MW/m^2 at 47.4 km/s).
Test check: In the optically thin limit, q_rad scales as R_n^1 while convective q_conv scales as R_n^(-0.5), so doubling R_n increases q_rad / q_conv by 2^1.5 = 2.828; Project FIRE II (R_n = 0.935 m, 10.48 km/s at 53 km) measured ~3.0 MW/m^2 radiative out of ~11.4 MW/m^2 total heating (NASA TM X-1402).

4. Planetary (non-Earth) atmosphere gas physics and Mars seasonal/dust-storm density swings
Physics: Non-Earth atmospheres such as CO2-dominated Mars and Venus have different molar mass, specific-heat ratio, scale height, and convective heating constants, while Mars also undergoes seasonal polar CO2 condensation and dust-storm upper-atmosphere inflation.
Equation/Reference: Hydrostatic equation dp/dz = -rho * g with R = R_u / M_mol, c = sqrt(gamma * R * T), and Mars Sutton-Graves constant k_SG = 1.9027e-4 W / (m^2 * (kg/m^3)^0.5 * (m/s)^3 * m^0.5) (Mars-GRAM, NASA/TM-2007-214879).
Flight effect: Applying Earth air constants on Mars mispredicts speed of sound by 27% and convective heating by 9.3%, while Mars seasonal CO2 condensation swings surface pressure by 25-30% and global dust storms raise 40-70 km entry density by 200-400% (shifting peak-g altitude up 8-12 km).
Test check: For Mars CO2 (M_mol = 43.34 g/mol, R = 191.84 J/(kg*K), gamma = 1.294) at T = 210 K and g = 3.72 m/s^2, speed of sound is c = 228.3 m/s (vs 290.5 m/s for Earth air at 210 K) and scale height is H = 10.83 km.

5. Bank-angle lifting-entry modulation (crossrange, downrange, and equilibrium glide)
Physics: Rolling a lifting entry vehicle to bank angle sigma partitions aerodynamic lift into vertical flight-path support L * cos(sigma) and lateral heading turn force L * sin(sigma), controlling downrange, crossrange, and landing footprint through timed bank reversals.
Equation/Reference: Heading rate dpsi/dt = L * sin(sigma) / (m * V * cos(gamma)) and equilibrium-glide range R(sigma) = (R_E / 2) * (L/D) * cos(sigma) * ln(1 / (1 - (V_0 / V_c)^2)) (Vinh, Hypersonic and Planetary Entry Flight Mechanics; Loh).
Flight effect: Provides ~2,000 km crossrange on Space Shuttle (L/D ~ 1.1) and +/- 2,500 km downrange control on Apollo (L/D ~ 0.30); on Mars Curiosity (L/D = 0.24), bank reversals shrank the landing ellipse from ~100 km to 20 km x 7 km.
Test check: For equilibrium glide on Earth (R_E = 6,371 km) from V_0 = 0.95 * V_c with L/D = 1.0, exact range is R = 7,416 km at sigma = 0 deg and drops by exactly half to 3,708 km at sigma = 60 deg.

6. Supersonic retropropulsion (SRP) aero-propulsive drag collapse
Physics: Firing rocket engines into an oncoming supersonic freestream creates a detached bow shock ahead of the exhaust plume that shields the vehicle base and collapses aerodynamic pressure drag while inducing unsteady shock-plume oscillations.
Equation/Reference: Thrust coefficient C_T = T / (q_inf * A_ref) governing plume penetration mode and aero-propulsive drag ratio C_D(C_T, M_inf) (Jarvinen & Adams, NASA CR-109771; Korzun, Braun & Cruz, J. Spacecraft Rockets, 2009).
Flight effect: Reduces forebody aerodynamic drag by 50-100% during Falcon 9 Mach 3-6 entry burns (cutting total deceleration by 1-2 g compared to summing thrust plus unpowered drag) and changes human-scale Mars landing propellant mass by 10-25%.
Test check: Wind-tunnel measurements for a 70-deg sphere-cone at Mach 2.4-4.6 show forebody drag C_D falls from ~1.5 at C_T = 0 to < 0.2 (>85% drag loss) once C_T >= 2.0 (Korzun et al., JSR 2009).

7. Hypersonic entry boundary-layer transition heating jump
Physics: When the windward entry boundary layer transitions from laminar to turbulent flowΓÇötriggered by momentum-thickness Reynolds number over edge Mach number or surface roughnessΓÇölocal convective heat flux jumps sharply and shifts peak heating downstream from the stagnation point.
Equation/Reference: Smooth/rough transition criteria Re_theta / M_e >= 150-300 and Re_kk >= 12-43 (Berry & Horvath, J. Spacecraft Rockets, 2008) with Eckert reference-enthalpy Stanton numbers St_lam = 0.332 * Re_x^(-0.5) * Pr^(-2/3) and St_turb = 0.0296 * Re_x^(-0.2) * Pr^(-2/3) (Eckert, 1955).
Flight effect: Increased Mars Curiosity windward heat-shield flux by 2.5-3.0x over laminar predictions (reaching ~2.0 MW/m^2 and sizing PICA thickness); protruding gap fillers on STS-114/128 tripped early transition at Mach 18 instead of Mach 8, raising tile temperatures by 200-350 K.
Test check: At Re_x = 1.0e6 and Pr = 0.72, Eckert turbulent heating gives St_turb = 2.325e-3 versus laminar St_lam = 4.133e-4, an exact 5.625x jump in local heat-transfer coefficient across transition.

8. Shock-shock interference heating (Edney Type IV jet impingement)
Physics: Where an oblique bow shock from a nose, fairing, or core stage intersects the bow shock of an adjacent booster, strut, or wing leading edge, a focused supersonic jet impinges on the surface (Edney Type IV), amplifying local pressure and heating by an order of magnitude.
Equation/Reference: Edney six-type shock-interference classification (Edney, FFA Report 115, 1968; Keyes & Hains, NASA TN D-7139), with Type IV amplification scaling approximately as q_peak / q_stag ~ (p_peak / p_02)^0.85.
Flight effect: Amplifies local heat flux 10-30x over undisturbed stagnation levels; burned through the Inconel-X ventral pylon of the X-15A-2 at Mach 6.7 and requires heavy localized TPS reinforcement on Shuttle Orbiter-tank struts and Starship flap hinges.
Test check: Keyes & Hains (NASA TN D-7139) and Edney (1968) measured Type IV peak heating amplifications of 10-17x undisturbed stagnation heating at Mach 4.6-8.0 (up to 30x at Mach 10-16) and peak surface pressure ratios p_peak / p_02 of 5-12x.

9. TPS in-depth transient conduction and post-peak thermal soak-back
Physics: Thermal energy diffusing inward through a finite-thickness heatshield continues traveling toward the structural bondline long after external heating ends, causing internal structure temperatures to peak minutes after peak heating or even after touchdown.
Equation/Reference: 1D transient heat equation rho * c_p * (dT/dt) = d/dx(k(T) * dT/dx) with convective/radiative outer boundary and structural backface heat capacity (Carslaw & Jaeger; NASA SP-8062).
Flight effect: Dictates 50-80% of required TPS thickness (5-15% of entry dry mass) on reusable tile and capsule systems to keep aluminum/composite bondlines below their 450-530 K structural limits 5-20 minutes after peak heating.
Test check: For a semi-infinite TPS of thermal diffusivity alpha = 2.0e-7 m^2/s subjected to a step surface temperature from T_0 to T_s, temperature at depth x = 0.05 m reaches (T - T_0) / (T_s - T_0) = erfc(1.0) = 0.1573 at t = x^2 / (4 * alpha) = 3,125 s, and a 0.05 m slab has fundamental conduction lag L^2 / (pi^2 * alpha) = 1,267 s.

10. Surface catalycity and non-equilibrium boundary-layer recombination heating
Physics: Dissociated O and N atoms diffusing across a hypersonic boundary layer release their chemical bond energy directly at the surface if the TPS coating is catalytic, whereas low-catalycity glass coatings suppress recombination and substantially lower heat flux.
Equation/Reference: Fay-Riddell stagnation equation (J. Aero. Sci., 1958) with dissociation enthalpy term [1 + (Le^0.52 - 1) * (h_D / h_0)] and Goulard wall-catalycity factor phi_c = 1 / (1 + 0.47 * Sc^(-2/3) * sqrt(2 * beta * rho_e * mu_e) / (rho_w * k_w)) (Goulard, Jet Propulsion, 1958).
Flight effect: Space Shuttle STS-2 through STS-5 catalytic-tile flight experiments measured 30-50% lower convective heating (150-250 K cooler wall temperatures) on low-catalycity RCG tiles than on adjacent catalytic metallic-coated tiles at Mach 15-22.
Test check: In Fay-Riddell at dissociation enthalpy fraction h_D / h_0 = 0.50 and Lewis number Le = 1.4, a fully catalytic wall gives factor 1.096 whereas a zero-catalycity wall (k_w = 0, frozen boundary layer) gives 0.500, an exact 54.4% heating reduction.

11. Hypersonic rarefied and transitional flow aerodynamics (Knudsen-number bridging)
Physics: At high altitudes where the atmospheric mean free path approaches the vehicle size (0.01 < Kn < 10), continuum aerodynamics breaks down, raising drag toward the free-molecular limit, collapsing lift-to-drag ratio toward zero, and shifting pitching trim.
Equation/Reference: Knudsen number Kn = sqrt(pi * gamma / 2) * (M / Re), Schaaf & Chambre free-molecular force equations (1958), and continuum-to-free-molecular bridging functions (Moss & Bird, J. Spacecraft Rockets).
Flight effect: Above 100 km, Space Shuttle L/D collapses from 1.1 to < 0.1 while C_D rises 50-80%; Mars capsule C_D rises 35% (from 1.55 continuum to 2.1 free-molecular) with >5 deg trim shift, governing upper-atmosphere entry RCS fuel consumption.
Test check: For a sphere in hyperthermal (speed ratio -> infinity) diffuse cold-wall free-molecular flow, analytic C_D,fm = 2.000 (Schaaf & Chambre) versus hypersonic continuum Newtonian C_D = 1.000 (exact 2x increase); at gamma = 1.4, M = 20, Re = 300, Kn = 0.0989.

12. Aerodynamic control surfaces and grid-fin transonic choking / hinge-moment reversal
Physics: Reusable boosters and winged entries steer with aerodynamic flaps or lattice grid fins whose lift effectiveness and hinge torque vary strongly with Mach, and grid-fin cells choke across Mach 0.8-1.5, spiking drag and reversing actuator hinge moments.
Equation/Reference: 1D isentropic area-Mach choking relation A/A* = (1/M) * [(1 + ((gamma - 1)/2) * M^2) / ((gamma + 1)/2)]^((gamma + 1)/(2 * (gamma - 1))) (Washington & Miller, AIAA 1998; Burkhalter et al., JSR 1995) and Ackeret supersonic flap slope dC_L/d(delta) = 4 / sqrt(M^2 - 1).
Flight effect: Grid fins provide ~100% of aerodynamic steering authority on Falcon 9 booster descent (enabling < 10 m touchdown accuracy), while transonic choking increases grid-fin drag 2-3x and reverses actuator hinge torque.
Test check: For a grid fin with 15% web blockage (A*/A = 0.85) in gamma = 1.4 air, isentropic choking spans M = 0.610 to M = 1.500 (A/A* = 1.1765); Ackeret flap lift slope at M = 2.0 is exactly 4 / sqrt(3) = 2.309 /rad.

13. Touchdown landing-leg crush dynamics, slope contact, and dynamic tip-over stability
Physics: During asymmetric multi-leg touchdown on sloped terrain with combined vertical and horizontal speeds, crushable honeycomb struts yield at constant plastic load to absorb impact energy without rebound while horizontal momentum creates an overturning moment about the downhill footpad.
Equation/Reference: Plastic crush energy balance F_crush * s = 0.5 * m * v_z^2 + m * g * s and rigid-body angular impulse-momentum tip-over criterion about the downhill pad (Walton et al., NASA TN D-1940; Lavender, NASA TN D-3029).
Flight effect: Apollo LM honeycomb legs absorbed up to 3.0 m/s vertical plus 1.2 m/s horizontal impact on slopes <= 12 deg; exceeding the dynamic tip-over boundary at ~1 m/s horizontal speed caused the 2024 IM-1 Odysseus lunar lander to tip onto its side.
Test check: A 1,000 kg Mars lander (g = 3.72 m/s^2) impacting vertically at 3.0 m/s with total constant crush force 16,000 N requires exact stroke s = 4,500 / (16,000 - 3,720) = 0.366 m; a lander with footpad radius R = 2.0 m and CG height H = 2.5 m tips statically at atan(R / H) = 38.66 deg.

14. Water splashdown impact hydrodynamics (Wagner/von Karman slam loads and buoyancy righting)
Physics: A capsule striking water experiences an impulsive added-mass slam force proportional to impact velocity squared and expanding wetted area, followed by hydrodynamic drag and hydrostatic righting moments that determine upright (Stable 1) versus inverted (Stable 2) flotation.
Equation/Reference: Added-mass water-entry momentum equation F(t) = d/dt(m_a(z) * z_dot) with Wagner free-surface pile-up correction (von Karman, NACA TN 321; Wagner, 1932; NASA/TM-2009-215760).
Flight effect: Produces 15-40 g peak shock pulses lasting 10-30 ms (sizing crew seats and aft structure on Apollo, Orion, and Crew Dragon) and flipped Apollo 11, 12, and 15 into inverted Stable 2 flotation until righting bags inflated.
Test check: For a rigid 2D wedge of deadrise angle beta impacting calm water at constant speed, Wagner's theory predicts peak slam force exactly (pi / 2)^2 = 2.467 times von Karman's momentum value; Apollo CM splashdown at 9.1 m/s and 27.5 deg hang angle produced 15-20 g peak deceleration (NASA TN D-4908).

15. Powered-descent plume-surface interaction (PSI): ground-effect thrust, regolith erosion, and ejecta
Physics: Near touchdown, a landing-engine plume impinging on planetary regolith reflects upward to augment vertical force and base heating while eroding a crater via viscous shear and launching high-speed abrasive ejecta.
Equation/Reference: Roberts erosion rate model mdot_e proportional to (tau - tau_c) / (a * u) (Roberts, NASA TN D-1975; Metzger et al., JGR/AIAA 2009-2020) and normal-shock impingement Rayleigh Pitot pressure p_02 (Vick & Andrews, NASA TN D-3240).
Flight effect: Apollo LM landings eroded ~2.6 tonnes of regolith each, launching dust at 100-2,000 m/s (sandblasting Surveyor 3 from 155 m away and causing zero-visibility brownout below 30 m), while ground effect adds 5-15% vertical force below h/D_e ~ 2.
Test check: Normal impingement of a Mach 3.0, gamma = 1.4 plume yields exact post-shock stagnation pressure ratio p_02 / p_e = 12.06 (Rayleigh Pitot formula); Apollo 11-17 mean regolith erosion per landing is ~2.6 tonnes (Metzger et al., 2011).

16. Supersonic parachute Mach drag loss and forebody wake shielding
Physics: A parachute deployed behind a blunt capsule operates inside the low-dynamic-pressure forebody wake unless trailed 6-10+ body diameters aft, while above Mach 1.2 a canopy bow shock and area-breathing oscillations sharply reduce drag and create large load spikes.
Equation/Reference: Forebody wake dynamic-pressure recovery ratio q_wake / q_inf = f(x / D_b) and Mach-dependent canopy drag curve C_D0(M) (Knacke, Parachute Recovery Systems Design Manual, Ch. 5; Cruz et al., NASA/TM-2013-218029).
Flight effect: Trailing at x / D_b = 4 instead of 10 cuts effective drag by 25-40%; on Mars Disk-Gap-Band chutes (Viking, MSL, Perseverance), C_D0 drops 38% from Mach 0.5 to Mach 2.0 with +/- 30% inflation-area oscillations.
Test check: Published NASA Mars DGB aerodynamics specify C_D0 = 0.62-0.67 for M <= 0.8 dropping to 0.41-0.44 at M = 2.0 (Cruz et al., 2013), and wake pressure ratio q_wake / q_inf ~ 0.65 at x / D_b = 5 rising to ~0.90 at x / D_b = 10 (Knacke Fig. 5-17).

17. Parafoil / ram-air gliding parachute aerodynamics and landing flare
Physics: Ram-air parafoils inflate into a flexible cambered wing producing lift-to-drag ratios of 2.5-4.0, enabling guided upwind approaches and a symmetric pre-touchdown brake flare that converts forward airspeed into near-zero vertical sink rate.
Equation/Reference: Coupled 6-DOF parafoil-payload equations with asymmetric turn and symmetric flare control derivatives dC_L/d(delta_s), dC_D/d(delta_s) (Lingard, AIAA-95-1536; Slegers & Costello, J. Guidance Control Dyn., 2005).
Flight effect: Shrinks landing error from kilometers (round chutes) to < 50 m (SpaceX fairing recovery, X-38 CRV) and cuts vertical touchdown speed from 6-8 m/s to < 1.5 m/s (>95% reduction in impact energy).
Test check: A parafoil with L/D = 3.0, wing loading W/S = 100 N/m^2, and C_L = 0.60 at sea level (rho = 1.225 kg/m^3) trims at glide angle gamma = atan(1/3) = 18.43 deg, airspeed V = sqrt(2 * (W/S) * cos(gamma) / (rho * C_L)) = 16.07 m/s, and sink rate V_z = V * sin(gamma) = 5.08 m/s.

18. Blunt-capsule transonic wake-lag pitch-damping instability
Physics: Between Mach 0.5 and 3.0, separated wake pressure fluctuations lag behind a blunt capsule's pitching motion, causing the pitch-damping sum (C_mq + C_m_alphadot) to turn positive (anti-damping) and amplify angle-of-attack oscillations.
Equation/Reference: Pitch-amplitude growth envelope theta(t) ~ theta_0 * exp(integral [q * S * d^2 / (4 * I * V) * (C_mq + C_m_alphadot)] dt) (Tobak & Wehrend, NACA TN 3788; Schoenenberger et al., NASA/TM-2009-215763).
Flight effect: Amplifies pitch oscillations from ~2 deg at Mach 3 to 15-30+ deg by Mach 1.5 on Viking, Genesis, Stardust, and Mars 2020 capsules, risking parachute fouling or heatshield flip without RCS or drogue stabilization.
Test check: Ballistic-range measurements for a 70-deg sphere-cone at Mach 1.2-1.5 and alpha = 0-10 deg give destabilizing C_mq + C_m_alphadot = +0.2 to +0.5, compared to stabilizing -0.15 at Mach > 4 (Schoenenberger et al., JSR 2014).

19. Coupled parachute-payload pendulum oscillation and canopy porosity stability
Physics: Low-porosity canopies shed alternating vortices that excite coupled canopy-payload pendulum swinging, whereas geometric porosity (slotted, ribbon, or ringsail vents) stabilizes the wake and damps oscillation amplitude.
Equation/Reference: Two-body canopy-payload pendulum equations with apparent-mass tensor and canopy normal-force slope C_n_alpha, with undamped frequency omega_p = sqrt(g / L_eff) (Wolf, J. Aircraft, 1971; Cockrell, AGARD-AG-295; Knacke Ch. 5).
Flight effect: Flat circular canopies oscillate +/- 20-35 deg, adding 2-8 m/s horizontal impact speed (roughly doubling touchdown kinetic energy and risking capsule rollover), whereas 15-20% porosity ringsail chutes damp swings to +/- 5-10 deg.
Test check: A payload suspended L = 25 m beneath a canopy has undamped pendulum period T = 2 * pi * sqrt(L / g) = 10.03 s and reaches peak horizontal swing speed v_h = sqrt(2 * g * L * (1 - cos 30 deg)) = 8.11 m/s at 30 deg amplitude; Knacke Table 5-2 lists flat circular oscillation as +/- 20-30 deg vs ringsail +/- 5-10 deg.

20. Liftoff ignition overpressure (IOP) blast wave and water-deluge attenuation
Physics: Rapid main-engine or solid-booster ignition inside a flame trench emits a transient compression blast wave that reflects upward onto the vehicle base, flaps, and fairing, imposing severe asymmetric structural loads unless quenched by evaporative water deluge.
Equation/Reference: Blast-wave overpressure scaling delta_p proportional to (dT/dt) / (c_0 * r) with evaporative water-injection damping (NASA TM-82411; Eldred, NASA SP-8072).
Flight effect: STS-1 suffered a 15-20 kPa (2.2-2.9 psi) reflected SRB ignition overpressure wave that deflected the Orbiter body flap past yield and buckled forward RCS struts; STS-2 water-deluge modifications cut IOP by ~75% (to 2.5-3.5 kPa) and liftoff acoustic power by 6-12 dB.
Test check: STS-1 flight telemetry measured 15-20 kPa peak IOP at the Orbiter aft fuselage (4x the 4 kPa pre-flight estimate), reduced to 2.5-3.5 kPa after water-trough/deluge retrofit on STS-2 (NASA TM-82411).

21. Entry plasma-sheath RF communication blackout
Physics: Thermal ionization in the hypersonic shock layer forms a free-electron plasma around the vehicle that reflects or attenuates radio waves whenever the local plasma frequency exceeds the communication carrier frequency.
Equation/Reference: Plasma frequency f_p = (1 / (2 * pi)) * sqrt(n_e * e^2 / (epsilon_0 * m_e)) = 8.979 * sqrt(n_e) Hz (n_e in m^-3), with blackout occurring for f_carrier < f_p (NASA SP-252; Rybak & Churchill, IEEE Trans. AES, 1971).
Flight effect: Completely blocks direct-to-ground S-band/VHF telemetry and GPS lock for 3-4 minutes on Apollo, Soyuz, and Crew Dragon LEO entries (85 to 45 km altitude) and 12-16 minutes on Space Shuttle entries.
Test check: Critical electron density for blackout is n_e,crit = 6.00e16 m^-3 at S-band (2.2 GHz) and 8.75e17 m^-3 at X-band (8.4 GHz); RAM-C II measured peak n_e ~ 1.0e18 m^-3 at 61 km and 7.65 km/s, confirming both S- and X-band blackout (NASA TN D-6612).

22. Pre-launch ground-wind Karman vortex shedding (GWL) and launch-tower wake step load
Physics: Crosswinds over a standing cylindrical launcher shed alternating Karman vortices at the Strouhal frequency that lock onto and resonantly excite the cantilevered first bending mode, while clearing the launch tower's aerodynamic shadow creates a sudden lateral load step.
Equation/Reference: Vortex shedding frequency f_s = St * V_wind / D with supercritical St ~ 0.27-0.30 for Re > 1e6 (Reed, NASA SP-8008, Prelaunch Ground Wind Loads).
Flight effect: Drives lateral tip deflections of 0.3-1.0 m on tall launchers (Saturn V, Ares I, SLS), consuming 30-50% of pad structural bending margin and dictating pad dampers and 15-20 m/s ground-wind launch redlines.
Test check: For a D = 5.0 m rocket in a V_wind = 15.0 m/s crosswind at supercritical St = 0.27, vortex shedding occurs at f_s = 0.810 Hz, directly matching typical cantilevered launcher first bending frequencies of 0.5-1.2 Hz (NASA SP-8008).

23. Transonic hammerhead fairing shock-oscillation buffeting
Physics: When a bulbous payload fairing steps down via a boat-tail to a narrower core stage, shock-induced flow separation at Mach 0.75-1.15 generates intense low-frequency alternating pressure fluctuations that excite vehicle bending modes.
Equation/Reference: Strouhal reduced-frequency scaling f = St * V / D (St ~ 0.1-0.3) and fluctuating pressure coefficient C_p,rms = p_rms / q_inf (Coe & Nute, NASA TM X-715; Cole, NASA SP-8001, Buffeting During Atmospheric Ascent).
Flight effect: Produces fluctuating pressures up to ~8 kPa rms at max-q, adding 15-30% to peak ascent structural bending loads on Titan, Atlas-Centaur, and Saturn IB, and caused the 1962 Atlas-Centaur AC-1 structural breakup.
Test check: NASA SP-8001 / Coe & Nute measure peak boat-tail C_p,rms = 0.12-0.20 at Mach 0.85-0.95 for hammerhead diameter ratios D_fairing / D_core = 1.3-1.5 and boat-tail angles >= 15 deg, versus <= 0.02 for a smooth cylinder (6-10x jump).

24. Parachute cluster aerodynamic drag loss and asymmetric opening-load sharing
Physics: Multiple main parachutes flown together interfere aerodynamically to reduce combined drag below the single-canopy sum, and non-simultaneous inflation forces the lead canopy to carry a disproportionate share of the peak opening shock.
Equation/Reference: Cluster drag efficiency eta_c = C_D,cluster / (N * C_D,single) and lead-canopy load asymmetry factor K_c (Knacke, Parachute Recovery Systems Design Manual, Ch. 5.9; Moog et al., NASA CR-171739).
Flight effect: Reduces total drag by 5-15% on 3- and 4-chute clusters (Apollo, Orion, Crew Dragon) and loads the lead canopy to 1.25-1.50x its nominal 1/N share of peak opening shock, sizing canopy risers and attach fittings.
Test check: Knacke Table 5-10 specifies cluster drag efficiency eta_c = 0.94 for 3 canopies and 0.90 for 4 canopies (at suspension-line ratio L_s / D_0 ~ 1.5) and a 1.3-1.4 lead-canopy load factor for 3-chute clusters.

25. Launch-pad flame-trench exhaust reflection, ground-effect thrust transient, and recirculation heating
Physics: During the first 1-3 nozzle-cluster diameters above the pad, exhaust impinging on the deck or flame deflector reflects back onto the vehicle base, altering net liftoff force via ground-effect pressure or entrainment suck-down and driving severe recirculated base heating.
Equation/Reference: Impinging-jet surface pressure and stagnation heating distributions (Donaldson & Snedeker, J. Fluid Mech., 1971) and ground-effect force ratio Delta_F / T = f(h / D_e) (Vick & Andrews, NASA TN D-3240).
Flight effect: Modifies net liftoff thrust by +/- 2-8% during the first 10 m of climb (critically affecting tower-clearance margin on low-T/W vehicles like Saturn V at T/W = 1.15) while imposing 5-15 MW/m^2 on flame deflectors and > 500 kW/m^2 recirculated base heating.
Test check: Flat-pad impingement at h / D_e = 1.5-2.0 produces +3% to +6% ground-effect thrust augmentation whereas narrow recessed trenches induce -1% to -3% entrainment suck-down (NASA TN D-3240), and far-field peak impingement pressure decays as (h / D_e)^(-2) for h / D_e > 10 (Donaldson & Snedeker).
