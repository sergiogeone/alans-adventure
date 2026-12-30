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
    subtitle: 'Velocidad y fuerza en cuestas',
    maxLevel: 10,
    baseCost: 80,
    costStep: 75,
  },
  {
    key: 'paws',
    name: 'Patas',
    subtitle: 'Suspensión y estabilidad al caer',
    maxLevel: 10,
    baseCost: 70,
    costStep: 65,
  },
  {
    key: 'claws',
    name: 'Zarpas',
    subtitle: 'Agarre al terreno sin patinar',
    maxLevel: 10,
    baseCost: 75,
    costStep: 70,
  },
  {
    key: 'stomach',
    name: 'Estómago',
    subtitle: 'Capacidad de energía por hueso',
    maxLevel: 10,
    baseCost: 90,
    costStep: 80,
  },
];

export function getUpgradeCost(key, currentLevel) {
  const cfg = UPGRADE_CONFIG.find((u) => u.key === key);
  if (!cfg || currentLevel >= cfg.maxLevel) return null;
  return cfg.baseCost + (currentLevel - 1) * cfg.costStep;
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
    maxWheelSpeed: 0.88 + (gallopLvl - 1) * 0.085,
    accelRate: 0.06 + (gallopLvl - 1) * 0.009,
    driveForce: 0.014 + (gallopLvl - 1) * 0.0022,
    maxLinearSpeed: 13.5 + (gallopLvl - 1) * 1.25,
    airTorque: 0.0042 + (pawsLvl - 1) * 0.0003,
    suspensionStiffness: 0.28 + (pawsLvl - 1) * 0.025,
    suspensionDamping: 0.35 + (pawsLvl - 1) * 0.035,
    wheelFriction: Math.min(1.8, biome.baseFriction + (clawsLvl - 1) * 0.09),
    maxEnergy: 100 + (stomachLvl - 1) * 14,
    energyDrainPerSec: Math.max(3.2, 6.2 - (stomachLvl - 1) * 0.22),
  };

  const group = Body.nextGroup(true);
  const startX = 120;
  const groundY = getTerrainY(startX, biomeId);

  const chassis = Bodies.rectangle(startX, groundY - 38, 76, 22, {
    collisionFilter: { group },
    density: 0.0036,
    friction: 0.2,
    frictionAir: 0.02,
    restitution: 0.05,
    label: 'dog-chassis',
  });
  Body.setInertia(chassis, chassis.inertia * 1.8);

  const rearWheel = Bodies.circle(startX - 25, groundY - 16, 15, {
    collisionFilter: { group },
    friction: stats.wheelFriction,
    frictionStatic: stats.wheelFriction * 1.35,
    restitution: 0.06,
    density: 0.0024,
    label: 'dog-wheel',
  });

  const frontWheel = Bodies.circle(startX + 25, groundY - 16, 15, {
    collisionFilter: { group },
    friction: stats.wheelFriction,
    frictionStatic: stats.wheelFriction * 1.35,
    restitution: 0.06,
    density: 0.0028,
    label: 'dog-wheel',
  });

  const headSensor = Bodies.circle(startX - 2, groundY - 72, 12, {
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
      pointA: { x: -24, y: 8 },
      bodyB: rearWheel,
      stiffness: stats.suspensionStiffness,
      damping: stats.suspensionDamping,
      length: 14,
    }),
    Constraint.create({
      bodyA: chassis,
      pointA: { x: -6, y: 2 },
      bodyB: rearWheel,
      stiffness: 0.35,
      damping: 0.3,
      length: Math.hypot(18, 20),
    }),
    // Front suspension (vertical + diagonal brace)
    Constraint.create({
      bodyA: chassis,
      pointA: { x: 24, y: 8 },
      bodyB: frontWheel,
      stiffness: stats.suspensionStiffness,
      damping: stats.suspensionDamping,
      length: 14,
    }),
    Constraint.create({
      bodyA: chassis,
      pointA: { x: 6, y: 2 },
      bodyB: frontWheel,
      stiffness: 0.35,
      damping: 0.3,
      length: Math.hypot(18, 20),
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
        onCrash?.('¡Alan se ha golpeado la cabeza!');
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

  // State for flip detection & stride animation
  let airRotationAccum = 0;
  let lastChassisAngle = chassis.angle;
  let stridePhase = 0;
  let airTimeSec = 0;

  function step(dtMs, input, onFlip) {
    const dtSec = Math.min(0.033, dtMs / 1000);
    ensureChunksAround(chassis.position.x);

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
        stats.maxWheelSpeed,
        rearWheel.angularVelocity + stats.accelRate
      );
      const targetFront = Math.min(
        stats.maxWheelSpeed,
        frontWheel.angularVelocity + stats.accelRate
      );
      Body.setAngularVelocity(rearWheel, targetRear);
      Body.setAngularVelocity(frontWheel, targetFront);

      if (isGrounded) {
        if (chassis.velocity.x < stats.maxLinearSpeed) {
          const fx = Math.cos(chassis.angle) * stats.driveForce;
          const fy = Math.sin(chassis.angle) * stats.driveForce;
          Body.applyForce(chassis, chassis.position, { x: fx, y: fy });
        }
        // Keep dog planted on flat/gentle ground; only allow progressive wheelie on steep climbs
        if (chassis.angle > -0.35 && chassis.angle < 0.45) {
          Body.setAngularVelocity(chassis, chassis.angularVelocity * 0.78);
        } else if (chassis.angle <= -0.35 && chassis.angularVelocity < 0) {
          Body.setAngularVelocity(chassis, chassis.angularVelocity * 0.85);
        }
      } else {
        // Progressive, controllable air rotation for balancing & flips
        const targetAirSpin = Math.max(-maxAirSpin, chassis.angularVelocity - airStepTorque);
        Body.setAngularVelocity(chassis, targetAirSpin);
      }
    } else if (input.brake) {
      const targetRear = Math.max(
        -stats.maxWheelSpeed * 0.7,
        rearWheel.angularVelocity - stats.accelRate * 1.05
      );
      const targetFront = Math.max(
        -stats.maxWheelSpeed * 0.7,
        frontWheel.angularVelocity - stats.accelRate * 1.05
      );
      Body.setAngularVelocity(rearWheel, targetRear);
      Body.setAngularVelocity(frontWheel, targetFront);

      if (isGrounded) {
        if (chassis.velocity.x > -stats.maxLinearSpeed * 0.5) {
          const fx = -Math.cos(chassis.angle) * stats.driveForce * 0.85;
          const fy = -Math.sin(chassis.angle) * stats.driveForce * 0.85;
          Body.applyForce(chassis, chassis.position, { x: fx, y: fy });
        }
        if (chassis.angle > -0.45 && chassis.angle < 0.35) {
          Body.setAngularVelocity(chassis, chassis.angularVelocity * 0.78);
        }
      } else {
        const targetAirSpin = Math.min(maxAirSpin, chassis.angularVelocity + airStepTorque);
        Body.setAngularVelocity(chassis, targetAirSpin);
      }
    } else if (isGrounded) {
      // Natural angular damping when coasting on the ground
      Body.setAngularVelocity(chassis, chassis.angularVelocity * 0.88);
    }

    // Reset collision counter right BEFORE Engine.update so collisionActive populates it for the next frame
    wheelsGrounded = 0;
    Engine.update(engine, dtSec * 1000);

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

    // Advance dog gallop animation phase based on horizontal speed
    const speed = Math.abs(chassis.velocity.x);
    stridePhase += speed * 0.14;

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
    const normAngle = Math.atan2(Math.sin(chassis.angle), Math.cos(chassis.angle));
    return {
      meters,
      speedKmh: Math.round(speed * 6.5),
      isGrounded,
      stridePhase,
      angle: normAngle,
      nearFlip: Math.abs(normAngle) > 0.72,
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
