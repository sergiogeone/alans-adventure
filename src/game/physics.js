import Matter from 'matter-js';
import {
  BIOMES,
  CHUNK_WIDTH,
  PIXELS_PER_METER,
  generateChunk,
  getTerrainY,
} from './terrain.js';

const { Engine, World, Bodies, Body, Constraint, Events } = Matter;

export const UPGRADE_CONFIG = [
  {
    key: 'gallop',
    name: 'Galope',
    subtitle: 'Sube cuestas antes imposibles',
    maxLevel: 10,
    baseCost: 120,
  },
  {
    key: 'paws',
    name: 'Patas',
    subtitle: 'Estabiliza aterrizajes y vuelcos',
    maxLevel: 10,
    baseCost: 105,
  },
  {
    key: 'claws',
    name: 'Zarpas',
    subtitle: 'Evita patinar en pendientes',
    maxLevel: 10,
    baseCost: 110,
  },
  {
    key: 'stomach',
    name: 'Estómago',
    subtitle: 'Margen real entre huesos',
    maxLevel: 10,
    baseCost: 125,
  },
];

export function getUpgradeCost(key, currentLevel) {
  const cfg = UPGRADE_CONFIG.find((u) => u.key === key);
  if (!cfg || currentLevel >= cfg.maxLevel) return null;
  return Math.round((cfg.baseCost * Math.pow(1.62, currentLevel - 1)) / 5) * 5;
}

export function createGameWorld({ biomeId, upgrades, onCrash, onPickup }) {
  const biome = BIOMES[biomeId] || BIOMES.meadow;
  const engine = Engine.create({
    gravity: { x: 0, y: biome.gravity },
    positionIterations: 8,
    velocityIterations: 6,
  });

  // Upgrade-derived physical stats
  const gallopLvl = upgrades.gallop || 1;
  const pawsLvl = upgrades.paws || 1;
  const clawsLvl = upgrades.claws || 1;
  const stomachLvl = upgrades.stomach || 1;

  const stats = {
    maxWheelSpeed: 0.46 + (gallopLvl - 1) * 0.06,
    accelRate: 0.036 + (gallopLvl - 1) * 0.0055,
    driveForce: 0.0085 + (gallopLvl - 1) * 0.0016,
    baseMaxLinearSpeed: 6.4 + (gallopLvl - 1) * 0.78,
    airTorque: 0.004 + (pawsLvl - 1) * 0.00035,
    suspensionStiffness: 0.25 + (pawsLvl - 1) * 0.028,
    suspensionDamping: 0.32 + (pawsLvl - 1) * 0.045,
    landingDamp: Math.max(0.62, 0.84 - (pawsLvl - 1) * 0.024),
    wheelFriction: Math.min(1.9, 0.68 + (clawsLvl - 1) * 0.13),
    maxEnergy: 100 + (stomachLvl - 1) * 18,
    energyDrainPerSec: Math.max(3.4, 5.2 - (stomachLvl - 1) * 0.22),
  };

  const group = Body.nextGroup(true);
  const startX = 120;
  const groundY = getTerrainY(startX, biomeId);

  const chassis = Bodies.rectangle(startX, groundY - 48, 96, 26, {
    collisionFilter: { group },
    density: 0.0036,
    friction: 0.2,
    frictionAir: 0.02,
    restitution: 0.05,
    label: 'dog-chassis',
  });
  Body.setInertia(chassis, chassis.inertia * 1.8);

  const rearWheel = Bodies.circle(startX - 36, groundY - 25, 24, {
    collisionFilter: { group },
    friction: stats.wheelFriction,
    frictionStatic: stats.wheelFriction * 1.35,
    restitution: 0.06,
    density: 0.0022,
    label: 'dog-wheel',
  });

  const frontWheel = Bodies.circle(startX + 36, groundY - 25, 24, {
    collisionFilter: { group },
    friction: stats.wheelFriction,
    frictionStatic: stats.wheelFriction * 1.35,
    restitution: 0.06,
    density: 0.0026,
    label: 'dog-wheel',
  });

  const headSensor = Bodies.circle(startX - 2, groundY - 84, 13, {
    collisionFilter: { group },
    density: 0.0004,
    friction: 0.1,
    restitution: 0.1,
    label: 'alan-head',
  });

  const constraints = [
    // Rear suspension (vertical + diagonal brace)
    Constraint.create({
      bodyA: chassis,
      pointA: { x: -34, y: 10 },
      bodyB: rearWheel,
      stiffness: stats.suspensionStiffness,
      damping: stats.suspensionDamping,
      length: 14,
    }),
    Constraint.create({
      bodyA: chassis,
      pointA: { x: -10, y: 4 },
      bodyB: rearWheel,
      stiffness: 0.35,
      damping: 0.3,
      length: Math.hypot(26, 19),
    }),
    // Front suspension (vertical + diagonal brace)
    Constraint.create({
      bodyA: chassis,
      pointA: { x: 34, y: 10 },
      bodyB: frontWheel,
      stiffness: stats.suspensionStiffness,
      damping: stats.suspensionDamping,
      length: 14,
    }),
    Constraint.create({
      bodyA: chassis,
      pointA: { x: 10, y: 4 },
      bodyB: frontWheel,
      stiffness: 0.35,
      damping: 0.3,
      length: Math.hypot(26, 19),
    }),
    // Alan's head attached to the dog's back
    Constraint.create({
      bodyA: chassis,
      pointA: { x: -2, y: -10 },
      bodyB: headSensor,
      stiffness: 0.75,
      damping: 0.4,
      length: 24,
    }),
    Constraint.create({
      bodyA: chassis,
      pointA: { x: -16, y: -8 },
      bodyB: headSensor,
      stiffness: 0.65,
      damping: 0.4,
      length: Math.hypot(14, 26),
    }),
    Constraint.create({
      bodyA: chassis,
      pointA: { x: 14, y: -8 },
      bodyB: headSensor,
      stiffness: 0.65,
      damping: 0.4,
      length: Math.hypot(16, 26),
    }),
  ];

  World.add(engine.world, [
    chassis,
    rearWheel,
    frontWheel,
    headSensor,
    ...constraints,
  ]);

  // Left boundary wall so player can't reverse off the world
  const leftWall = Bodies.rectangle(-40, 200, 80, 1400, {
    isStatic: true,
    label: 'boundary',
  });
  World.add(engine.world, leftWall);

  // Terrain chunk management
  const loadedChunks = new Map();
  const terrainBodiesByChunk = new Map();

  function ensureChunksAround(x) {
    const currentChunk = Math.floor(x / CHUNK_WIDTH);
    for (let idx = Math.max(0, currentChunk - 1); idx <= currentChunk + 2; idx++) {
      if (!loadedChunks.has(idx)) {
        const chunk = generateChunk(idx, biomeId);
        loadedChunks.set(idx, chunk);

        const segBodies = [];
        const thickness = 48;
        for (let i = 0; i < chunk.points.length - 1; i++) {
          const p1 = chunk.points[i];
          const p2 = chunk.points[i + 1];
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy);
          const angle = Math.atan2(dy, dx);
          const cx = (p1.x + p2.x) / 2;
          const cy = (p1.y + p2.y) / 2 + thickness / 2;

          const seg = Bodies.rectangle(cx, cy, len + 2, thickness, {
            isStatic: true,
            angle,
            friction: 1.0,
            restitution: 0.02,
            label: 'terrain',
          });
          segBodies.push(seg);
        }
        terrainBodiesByChunk.set(idx, segBodies);
        World.add(engine.world, segBodies);
      }
    }

    // Clean up far-behind chunks
    for (const [idx, bodies] of terrainBodiesByChunk.entries()) {
      if (idx < currentChunk - 3) {
        World.remove(engine.world, bodies);
        terrainBodiesByChunk.delete(idx);
        loadedChunks.delete(idx);
      }
    }
  }

  ensureChunksAround(startX);

  let wheelsGrounded = 0;
  Events.on(engine, 'collisionStart', (event) => {
    for (const pair of event.pairs) {
      const a = pair.bodyA.label;
      const b = pair.bodyB.label;
      if (
        (a === 'alan-head' && b === 'terrain') ||
        (b === 'alan-head' && a === 'terrain')
      ) {
        triggerCrash('¡Vuelco!');
      }
    }
  });

  Events.on(engine, 'collisionActive', (event) => {
    let grounded = 0;
    for (const pair of event.pairs) {
      const a = pair.bodyA.label;
      const b = pair.bodyB.label;
      if (
        (a === 'dog-wheel' && b === 'terrain') ||
        (b === 'dog-wheel' && a === 'terrain')
      ) {
        grounded++;
      }
    }
    wheelsGrounded = grounded;
  });

  // State for flip detection, stride animation, Alan lean & stuck detection
  let airRotationAccum = 0;
  let lastChassisAngle = chassis.angle;
  let stridePhase = 0;
  let airTimeSec = 0;
  let leanAngle = 0;
  let maxXReached = startX;
  let stuckTimerSec = 0;
  let crashed = false;

  function triggerCrash(cause) {
    if (crashed) return;
    crashed = true;
    onCrash?.(cause);
  }

  function step(dtMs, input, onFlip) {
    const dtSec = Math.min(0.033, dtMs / 1000);
    ensureChunksAround(chassis.position.x);

    const prevX = chassis.position.x;
    const currentMeters = Math.max(0, (prevX - startX) / PIXELS_PER_METER);
    const effectiveMaxLinearSpeed =
      stats.baseMaxLinearSpeed + Math.min(3.8, currentMeters / 160);
    const effectiveMaxWheelSpeed =
      stats.maxWheelSpeed + Math.min(0.28, currentMeters / 550);

    const isGrounded = wheelsGrounded > 0;
    if (isGrounded) {
      airTimeSec = 0;
    } else {
      airTimeSec += dtSec;
    }
    // Progressive air spin: gentle for the first 0.28s off a crest, then ramps up for intentional flips
    const airRamp = Math.min(1, Math.max(0.2, (airTimeSec - 0.12) / 0.45));
    const maxAirSpin = 0.068 * airRamp;
    const airStepTorque = stats.airTorque * 1.15 * airRamp;

    if (input.gas) {
      const targetRear = Math.min(
        effectiveMaxWheelSpeed,
        rearWheel.angularVelocity + stats.accelRate
      );
      const targetFront = Math.min(
        effectiveMaxWheelSpeed,
        frontWheel.angularVelocity + stats.accelRate
      );
      Body.setAngularVelocity(rearWheel, targetRear);
      Body.setAngularVelocity(frontWheel, targetFront);

      if (isGrounded) {
        if (chassis.velocity.x < effectiveMaxLinearSpeed) {
          const fx = Math.cos(chassis.angle) * stats.driveForce;
          const fy = Math.sin(chassis.angle) * stats.driveForce;
          Body.applyForce(chassis, chassis.position, { x: fx, y: fy });
        }
        // Keep dog planted on flat/gentle ground (Patas improves damping); lift nose on steep climbs
        if (chassis.angle > -0.26 && chassis.angle < 0.45) {
          Body.setAngularVelocity(chassis, chassis.angularVelocity * stats.landingDamp);
        } else if (chassis.angle <= -0.26) {
          Body.setAngularVelocity(
            chassis,
            Math.max(-0.06, chassis.angularVelocity - 0.0026)
          );
        }
      } else {
        // Progressive, controllable air rotation for balancing & flips
        const targetAirSpin = Math.max(-maxAirSpin, chassis.angularVelocity - airStepTorque);
        Body.setAngularVelocity(chassis, targetAirSpin);
      }
    } else if (input.brake) {
      if (isGrounded) {
        if (chassis.velocity.x > 0.45) {
          // Firmly brake forward motion and stabilize pitch
          Body.setAngularVelocity(rearWheel, rearWheel.angularVelocity * 0.72);
          Body.setAngularVelocity(frontWheel, frontWheel.angularVelocity * 0.72);
          const fx = -Math.cos(chassis.angle) * stats.driveForce * 0.9;
          const fy = -Math.sin(chassis.angle) * stats.driveForce * 0.9;
          Body.applyForce(chassis, chassis.position, { x: fx, y: fy });
        } else {
          // Very slow reverse only for extreme cases needing a little momentum
          const reverseWheelLimit = -0.14;
          const reverseAccel = stats.accelRate * 0.35;
          Body.setAngularVelocity(
            rearWheel,
            Math.max(reverseWheelLimit, rearWheel.angularVelocity - reverseAccel)
          );
          Body.setAngularVelocity(
            frontWheel,
            Math.max(reverseWheelLimit, frontWheel.angularVelocity - reverseAccel)
          );
          if (chassis.velocity.x > -1.7) {
            const fx = -Math.cos(chassis.angle) * stats.driveForce * 0.22;
            const fy = -Math.sin(chassis.angle) * stats.driveForce * 0.22;
            Body.applyForce(chassis, chassis.position, { x: fx, y: fy });
          }
        }
        // Drop the nose visibly if wheelieing, otherwise stabilize pitch
        if (chassis.angle < -0.05) {
          Body.setAngularVelocity(chassis, Math.min(0.038, chassis.angularVelocity + 0.0042));
        } else {
          Body.setAngularVelocity(chassis, chassis.angularVelocity * Math.min(0.75, stats.landingDamp));
        }
      } else {
        // Full air control for stabilizing rotation / frontflips
        const targetAirSpin = Math.min(maxAirSpin, chassis.angularVelocity + airStepTorque);
        Body.setAngularVelocity(chassis, targetAirSpin);
      }
    } else if (isGrounded) {
      // Natural angular damping when coasting on the ground
      Body.setAngularVelocity(chassis, chassis.angularVelocity * stats.landingDamp);
    }

    // Reset collision counter right BEFORE Engine.update so collisionActive populates it for the next frame
    wheelsGrounded = 0;
    Engine.update(engine, dtSec * 1000);

    // Immediate head-ground check so Alan never slides upside-down for seconds
    const headTerrainY = getTerrainY(headSensor.position.x, biomeId);
    if (headSensor.position.y + 8 >= headTerrainY) {
      triggerCrash('¡Vuelco!');
    }

    // Stuck-on-hill check: no >0.5m progress for 5 seconds after passing start
    if (chassis.position.x > maxXReached + 16) {
      maxXReached = chassis.position.x;
      stuckTimerSec = 0;
    } else if ((chassis.position.x - startX) / PIXELS_PER_METER >= 8 && input.gas) {
      stuckTimerSec += dtSec;
      if (stuckTimerSec >= 5.0) {
        triggerCrash('¡Cuesta imposible!');
      }
    } else if (!input.gas) {
      stuckTimerSec = Math.max(0, stuckTimerSec - dtSec * 0.5);
    }

    // Flip tracking
    const deltaAngle = chassis.angle - lastChassisAngle;
    lastChassisAngle = chassis.angle;
    if (wheelsGrounded === 0) {
      airRotationAccum += deltaAngle;
    } else {
      if (Math.abs(airRotationAccum) >= Math.PI * 1.65) {
        const type = airRotationAccum < 0 ? 'BACKFLIP' : 'FRONTFLIP';
        onFlip?.(type);
      }
      airRotationAccum = 0;
    }

    const actualDx = Math.abs(chassis.position.x - prevX);
    const actualSpeed = actualDx / dtSec;
    const speedKmhExact = (actualSpeed / PIXELS_PER_METER) * 3.6;

    // Advance gallop cycle only when grounded; scales with speed up to 35 km/h (~2.25 cycles/sec max)
    if (wheelsGrounded > 0 && actualDx > 0.08) {
      const speedRatio = Math.min(1, speedKmhExact / 35);
      stridePhase += 13.5 * speedRatio * dtSec;
    }

    const excessSpeed = Math.max(0, Math.min(1, (speedKmhExact - 35) / 25));
    const normAngle = Math.atan2(Math.sin(chassis.angle), Math.cos(chassis.angle));
    // Smooth lean for Alan based on slope + throttle/brake + excess speed
    const accelLean = (input.gas ? 0.1 : input.brake ? -0.1 : 0) + excessSpeed * 0.08;
    const targetLean = Math.max(-0.26, Math.min(0.28, normAngle * 0.25 + accelLean));
    leanAngle += (targetLean - leanAngle) * Math.min(1, dtSec * 8);

    // Pickup collision check
    const px = chassis.position.x;
    const py = chassis.position.y;
    for (const chunk of loadedChunks.values()) {
      for (const item of chunk.pickups) {
        if (item.collected) continue;
        const dist = Math.hypot(item.x - px, item.y - py);
        if (dist < 48) {
          item.collected = true;
          onPickup?.(item);
        }
      }
    }

    const meters = Math.max(0, Math.floor((chassis.position.x - startX) / PIXELS_PER_METER));
    return {
      meters,
      speedKmh: Math.round(speedKmhExact),
      excessSpeed,
      isGrounded: wheelsGrounded > 0,
      stridePhase,
      leanAngle,
      actualDx,
      angle: normAngle,
      nearFlip: Math.abs(normAngle) > 1.15,
      flipDir: normAngle < 0 ? 'back' : 'front',
    };
  }

  return {
    engine,
    chassis,
    rearWheel,
    frontWheel,
    headSensor,
    stats,
    loadedChunks,
    step,
  };
}
