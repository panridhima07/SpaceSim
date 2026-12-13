// Text for the apoapsis / periapsis labels drawn next to the predicted-path markers.

/** Round a distance in km: 1 km below 1,000 km, 10 km below 100,000 km, 100 km above. */
export function roundKm(km: number): number {
  const a = Math.abs(km);
  const q = a < 1000 ? 1 : a < 100_000 ? 10 : 100;
  return Math.round(km / q) * q;
}

export function apsisLabel(kind: 'Ap' | 'Pe', altitudeM: number): string {
  if (!Number.isFinite(altitudeM)) return `${kind} --`;
  const km = roundKm(altitudeM / 1000) || 0; // avoid "-0"
  return `${kind} ${km.toLocaleString('en-US')} km`;
}
