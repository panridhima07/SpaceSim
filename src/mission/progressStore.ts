// Best star rating per mission, kept in localStorage on this device. Never throws.

const KEY = 'astra.missionStars';

type Stars = 0 | 1 | 2 | 3;

function clamp(n: unknown): Stars {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, Math.floor(n))) as Stars;
}

function readAll(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, number>;
  } catch {
    /* corrupt or unavailable */
  }
  return {};
}

export function bestStars(missionId: string): Stars {
  const all = readAll();
  return Object.prototype.hasOwnProperty.call(all, missionId) ? clamp(all[missionId]) : 0;
}

/** Stores the rating if it beats the saved one. True when it is a new best. */
export function recordStars(missionId: string, stars: Stars): boolean {
  const next = clamp(stars);
  const all = readAll();
  const prev = Object.prototype.hasOwnProperty.call(all, missionId) ? clamp(all[missionId]) : 0;
  if (next <= prev) return false;
  try {
    all[missionId] = next;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    return false;
  }
  return true;
}

export function clearProgress(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
