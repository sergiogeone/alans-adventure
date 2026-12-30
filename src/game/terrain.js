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

  // Rhythm: alternating ~65m breath stretches and ~115m hard hill stretches every 180m
  const cyclePos = meters % 180;
  // Smooth blend between 0.55 (breath) and 1.25 (hard hills)
  const rhythmAmp =
    cyclePos < 65
      ? 0.58 + 0.15 * Math.sin((cyclePos / 65) * Math.PI)
      : 1.05 + 0.35 * Math.sin(((cyclePos - 65) / 115) * Math.PI);

  // Teeth after 250m: steeper climbs and sharper launch crests
  const post250 = meters > 250 ? Math.min(1.35, (meters - 250) / 180) : 0;
  const difficulty = (1 + Math.min(0.85, meters / 600)) * rhythmAmp * (1 + post250 * 0.48);

  const seedOffset = (hashString(biomeId) % 1000) * 0.13;

  const wave1 = Math.sin(dist * 0.0024 + seedOffset) * 76 * difficulty;
  const wave2 = Math.sin(dist * 0.0062 + seedOffset * 1.7) * 40 * difficulty;
  const wave3 = Math.sin(dist * 0.0135 + seedOffset * 2.3) * (16 + post250 * 14);
  const gentleSlope = Math.sin(dist * 0.0008) * 55;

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
    const metersStart = (startX - 120) / PIXELS_PER_METER;

    // Spaced bones: ~1 every 4 chunks (120m) early, every 5 chunks (150m) after 300m
    // Placed high on crests/jumps after 300m so you must actively seek them
    const boneInterval = metersStart >= 300 ? 5 : 4;
    if (chunkIdx % boneInterval === 0) {
      const bx = startX + 260 + rng() * (CHUNK_WIDTH - 520);
      const lift = metersStart >= 300 ? 88 + rng() * 28 : 44;
      const by = getTerrainY(bx, biomeId) - lift;
      pickups.push({
        id: `bone-${chunkIdx}`,
        type: 'bone',
        x: bx,
        y: by,
        collected: false,
      });
    }

    // Fewer coins on safe route; more in high aerial arcs (worth +15 vs +5)
    const isAerialArc = rng() < 0.45;
    if (isAerialArc) {
      const arcCount = 3;
      const arcStartX = startX + 200 + rng() * (CHUNK_WIDTH - 480);
      for (let i = 0; i < arcCount; i++) {
        const cx = arcStartX + i * 52;
        const arcLift = 92 + Math.sin((i / (arcCount - 1)) * Math.PI) * 34;
        const cy = getTerrainY(cx, biomeId) - arcLift;
        pickups.push({
          id: `coin-${chunkIdx}-${i}`,
          type: 'coin',
          value: 15,
          x: cx,
          y: cy,
          collected: false,
        });
      }
    } else if (chunkIdx % 2 === 1) {
      const cx = startX + 240 + rng() * (CHUNK_WIDTH - 480);
      const cy = getTerrainY(cx, biomeId) - 36;
      pickups.push({
        id: `coin-${chunkIdx}-0`,
        type: 'coin',
        value: 5,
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

const EXTRA_RIVAL_NAMES = [
  'Marco', 'Valeria', 'Hugo', 'Paula', 'Leo', 'Alba', 'Nico', 'Marta', 'Diego', 'Nora',
];

export function getNextFiveRivals(bestDistance, biomeId) {
  const baseList = MOCK_RIVALS_BY_BIOME[biomeId] || [];
  const ahead = baseList
    .filter((r) => r.distance > bestDistance)
    .sort((a, b) => a.distance - b.distance);

  if (ahead.length >= 5 || biomeId === 'park_stage_1') {
    return ahead.slice(0, 5);
  }

  const result = [...ahead];
  let lastDist = result.length > 0 ? result[result.length - 1].distance : Math.max(bestDistance, 920);
  let idx = 0;
  while (result.length < 5) {
    lastDist += 95 + ((idx * 35) % 90);
    result.push({
      id: `dyn-${lastDist}`,
      name: EXTRA_RIVAL_NAMES[(Math.floor(lastDist / 95) + idx) % EXTRA_RIVAL_NAMES.length],
      distance: lastDist,
    });
    idx++;
  }
  return result;
}
