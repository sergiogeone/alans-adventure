// Deterministic terrain, biomes, and pickup generation for Alan's Adventure.
// Every player gets the exact same hills, coins, and bones for a given biomeId.

export const PIXELS_PER_METER = 32;

export const BIOMES = {
  meadow: {
    id: 'meadow',
    name: 'Pradera Infinita',
    mode: 'endless',
    description: 'Colinas verdes suaves y saltos clásicos para batir tu récord.',
    skyTop: '#38bdf8',
    skyBottom: '#bae6fd',
    hillFar: '#86efac',
    hillMid: '#4ade80',
    groundFill: '#92400e',
    groundStroke: '#451a03',
    grassFill: '#22c55e',
    grassHighlight: '#4ade80',
    gravity: 1.0,
    baseFriction: 0.85,
    finishMeters: null,
  },
  park_stage_1: {
    id: 'park_stage_1',
    name: 'Fase 1: El Parque',
    mode: 'stage',
    description: 'Llega a la meta de 500 m antes de quedarte sin huesos.',
    skyTop: '#60a5fa',
    skyBottom: '#fef08a',
    hillFar: '#a7f3d0',
    hillMid: '#34d399',
    groundFill: '#78350f',
    groundStroke: '#451a03',
    grassFill: '#16a34a',
    grassHighlight: '#4ade80',
    gravity: 1.0,
    baseFriction: 0.88,
    finishMeters: 500,
  },
};

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic terrain height Y (in world pixels, Y increases downward)
 * at horizontal position x (in world pixels).
 */
export function getTerrainY(x, biomeId = 'meadow') {
  const baseY = 420;
  if (x <= 180) return baseY;

  const dist = x - 180;
  const meters = dist / PIXELS_PER_METER;
  // Smooth ramp-in over the first 40 meters so spawn & start are always clean
  const intro = Math.min(1, meters / 40);
  // Progressive difficulty factor (caps gently so it stays playable)
  const difficulty = 1 + Math.min(1.35, meters / 900);

  const seedOffset = (hashString(biomeId) % 1000) * 0.13;

  const wave1 = Math.sin(dist * 0.0022 + seedOffset) * 75 * difficulty;
  const wave2 = Math.sin(dist * 0.0057 + seedOffset * 1.7) * 38 * difficulty;
  const wave3 = Math.sin(dist * 0.0125 + seedOffset * 2.3) * 16;
  const gentleSlope = Math.sin(dist * 0.0007) * 60;

  return baseY + intro * (wave1 + wave2 + wave3 + gentleSlope);
}

/**
 * Generates terrain vertices and deterministic pickups (bones & coins)
 * for chunk index `chunkIdx` (each chunk is CHUNK_WIDTH px).
 */
export const CHUNK_WIDTH = 960;
export const SEGMENT_STEP = 24;

export function generateChunk(chunkIdx, biomeId = 'meadow') {
  const startX = chunkIdx * CHUNK_WIDTH;
  const endX = startX + CHUNK_WIDTH;
  const points = [];

  for (let x = startX; x <= endX; x += SEGMENT_STEP) {
    points.push({ x, y: getTerrainY(x, biomeId) });
  }

  const pickups = [];
  if (chunkIdx >= 1) {
    const rng = mulberry32(hashString(`${biomeId}:chunk:${chunkIdx}`));

    // Deterministic bone placement: 1 bone every chunk (~30m), slightly rarer later
    const boneChance = chunkIdx < 6 ? 1 : 0.82;
    if (rng() < boneChance) {
      const bx = startX + 180 + rng() * (CHUNK_WIDTH - 360);
      const by = getTerrainY(bx, biomeId) - 42;
      pickups.push({
        id: `bone-${chunkIdx}`,
        type: 'bone',
        x: bx,
        y: by,
        collected: false,
      });
    }

    // Deterministic coin arc (3 to 5 coins)
    const arcCount = 3 + Math.floor(rng() * 3);
    const arcStartX = startX + 120 + rng() * (CHUNK_WIDTH - 420);
    for (let i = 0; i < arcCount; i++) {
      const cx = arcStartX + i * 44;
      const arcLift = Math.sin((i / Math.max(1, arcCount - 1)) * Math.PI) * 28;
      const cy = getTerrainY(cx, biomeId) - 38 - arcLift;
      pickups.push({
        id: `coin-${chunkIdx}-${i}`,
        type: 'coin',
        x: cx,
        y: cy,
        collected: false,
      });
    }
  }

  return { chunkIdx, startX, endX, points, pickups };
}

// Mock leaderboard rivals for Phase 1 (replaced by Firestore in Phase 3)
export const MOCK_RIVALS_BY_BIOME = {
  meadow: [
    { id: 'r1', name: 'Carlos', distance: 95 },
    { id: 'r2', name: 'Lucía', distance: 165 },
    { id: 'r3', name: 'Mateo', distance: 240 },
    { id: 'r4', name: 'Sofía', distance: 350 },
    { id: 'r5', name: 'FuyuPro', distance: 490 },
    { id: 'r6', name: 'Elena', distance: 680 },
    { id: 'r7', name: 'Sergio', distance: 920 },
  ],
  park_stage_1: [
    { id: 's1', name: 'Carlos', distance: 120 },
    { id: 's2', name: 'Lucía', distance: 230 },
    { id: 's3', name: 'Mateo', distance: 340 },
    { id: 's4', name: 'Sofía', distance: 420 },
    { id: 's5', name: 'FuyuPro', distance: 500 },
  ],
};

export function getNextFiveRivals(bestDistance, biomeId) {
  const list = MOCK_RIVALS_BY_BIOME[biomeId] || [];
  return list
    .filter((r) => r.distance > bestDistance)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5);
}
