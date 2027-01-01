import { BIOMES, PIXELS_PER_METER, getTerrainY } from './terrain.js';

/**
 * Renders the HCR2-style 2D cartoon world, deterministic terrain,
 * pickups (bones & coins), rival flags, and animated Dog + Alan.
 */
export function renderGameFrame({
  ctx,
  width,
  height,
  world,
  biomeId,
  rivals,
  timeSec,
  popups,
  sprites,
  isGrounded,
  stridePhase,
  leanAngle = 0,
  actualDx = 0,
  excessSpeed = 0,
  tipWarning = false,
  lowEnergy = false,
  justLanded = false,
}) {
  const biome = BIOMES[biomeId] || BIOMES.meadow;
  const { chassis, rearWheel, frontWheel, loadedChunks } = world;

  const camX = chassis.position.x - width * 0.28;
  const camY = chassis.position.y - height * 0.54;

  // 1. Fixed-scene seamless scrolling background (Fuyu's Sky Run style)
  const bgImg = sprites?.backgrounds?.[biomeId];
  if (bgImg) {
    const scale = height / bgImg.height;
    const bgW = Math.ceil(bgImg.width * scale);
    const period = bgW * 2;
    const scroll = Math.max(0, camX * 0.22);
    const offset = Math.round(scroll % period);
    for (let tileIdx = -1; tileIdx < 4; tileIdx++) {
      const tx = -offset + tileIdx * bgW;
      if (tx + bgW < 0 || tx > width) continue;
      if (Math.abs(tileIdx) % 2 === 1) {
        ctx.save();
        ctx.translate(tx + bgW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(bgImg, 0, 0, bgW, height);
        ctx.restore();
      } else {
        ctx.drawImage(bgImg, tx, 0, bgW, height);
      }
    }
  } else {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, biome.skyTop);
    skyGrad.addColorStop(1, biome.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.save();
  ctx.translate(-camX, -camY);

  // 4. Deterministic Terrain
  const visibleMinX = camX - 80;
  const visibleMaxX = camX + width + 80;

  ctx.beginPath();
  let started = false;
  for (let x = Math.floor(visibleMinX / 16) * 16; x <= visibleMaxX; x += 16) {
    const y = getTerrainY(x, biomeId);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.lineTo(visibleMaxX, camY + height + 300);
  ctx.lineTo(visibleMinX, camY + height + 300);
  ctx.closePath();
  ctx.fillStyle = biome.groundFill;
  ctx.fill();

  // Thick HCR2 grass cap
  ctx.beginPath();
  started = false;
  for (let x = Math.floor(visibleMinX / 16) * 16; x <= visibleMaxX; x += 16) {
    const y = getTerrainY(x, biomeId);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = biome.grassFill;
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.strokeStyle = biome.grassHighlight;
  ctx.stroke();

  // 5. Finish Line (for closed stage mode)
  if (biome.finishMeters) {
    const finishX = 120 + biome.finishMeters * PIXELS_PER_METER;
    if (finishX > visibleMinX - 100 && finishX < visibleMaxX + 100) {
      const fy = getTerrainY(finishX, biomeId);
      drawFinishArch(ctx, finishX, fy);
    }
  }

  // 6. Rival Flags on the terrain
  if (rivals && rivals.length > 0) {
    for (const rival of rivals) {
      const rx = 120 + rival.distance * PIXELS_PER_METER;
      if (rx > visibleMinX - 60 && rx < visibleMaxX + 60) {
        const ry = getTerrainY(rx, biomeId);
        drawRivalFlag(ctx, rx, ry, rival.name, rival.distance);
      }
    }
  }

  // 7. Pickups (Bones & Coins)
  for (const chunk of loadedChunks.values()) {
    for (const item of chunk.pickups) {
      if (item.collected) continue;
      if (item.x < visibleMinX || item.x > visibleMaxX) continue;
      const bob = Math.sin(timeSec * 4.5 + item.x * 0.05) * 4;
      if (item.type === 'bone') {
        drawBone(ctx, item.x, item.y + bob, sprites?.bone);
      } else {
        drawCoin(ctx, item.x, item.y + bob, timeSec);
      }
    }
  }

  // 8. Dog & Alan!
  drawDogAndAlan(
    ctx,
    world,
    timeSec,
    sprites,
    isGrounded,
    stridePhase,
    leanAngle,
    actualDx,
    tipWarning,
    lowEnergy,
    justLanded,
    excessSpeed
  );

  // 9. Floating world popups (+10, BACKFLIP!, ¡SUPERADO!)
  for (const p of popups) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color || '#fde047';
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }

  ctx.restore();
}

function drawCloud(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.arc(24, -6, 26, 0, Math.PI * 2);
  ctx.arc(50, 0, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParallaxHills(ctx, width, height, offset, color, baseY, amp, freq) {
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x <= width; x += 32) {
    const y = baseY + Math.sin((x + offset) * freq) * amp + Math.cos((x + offset) * freq * 0.5) * (amp * 0.4);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawCoin(ctx, x, y, timeSec) {
  ctx.save();
  ctx.translate(x, y);
  const spin = 0.72 + Math.abs(Math.sin(timeSec * 3.5 + x * 0.02)) * 0.28;
  ctx.scale(spin, 1);

  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fillStyle = '#facc15';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#854d0e';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawBone(ctx, x, y, boneSprite) {
  if (boneSprite) {
    ctx.drawImage(
      boneSprite,
      x - boneSprite.width / 2,
      y - boneSprite.height / 2
    );
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.2);

  // Subtle energy aura
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fill();

  ctx.fillStyle = '#fefce8';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3;

  // Bone shaft & knobs
  ctx.beginPath();
  ctx.roundRect(-14, -5, 28, 10, 4);
  ctx.fill();
  ctx.stroke();

  const knobs = [
    [-14, -6],
    [-14, 6],
    [14, -6],
    [14, 6],
  ];
  for (const [kx, ky] of knobs) {
    ctx.beginPath();
    ctx.arc(kx, ky, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawRivalFlag(ctx, x, y, name, distance) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -68);
  ctx.stroke();

  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.lineTo(44, -56);
  ctx.lineTo(0, -44);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  const label = `${name} (${distance}m)`;
  ctx.strokeText(label, 0, -76);
  ctx.fillText(label, 0, -76);
  ctx.restore();
}

function drawFinishArch(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.fillRect(-8, -140, 16, 140);
  ctx.strokeRect(-8, -140, 16, 140);

  // Checkered banner
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 6; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#0f172a' : '#ffffff';
      ctx.fillRect(-36 + col * 12, -165 + row * 12, 12, 12);
    }
  }
  ctx.strokeRect(-36, -165, 72, 24);
  ctx.restore();
}

function drawDogAndAlan(
  ctx,
  world,
  timeSec,
  sprites,
  isGrounded,
  stridePhase,
  leanAngle = 0,
  actualDx = 0,
  tipWarning = false,
  lowEnergy = false,
  justLanded = false,
  excessSpeed = 0
) {
  const { chassis, rearWheel, frontWheel } = world;
  const angle = chassis.angle;
  const normAngle = Math.atan2(Math.sin(angle), Math.cos(angle));

  ctx.save();
  // Pivot at the center of the dog + baby set, with rhythmic gallop bounce
  const bobY = isGrounded && actualDx > 0.2
    ? -Math.abs(Math.sin(stridePhase * 1.05)) * Math.min(3.0, actualDx * 0.45)
    : 0;
  ctx.translate(chassis.position.x, chassis.position.y - 16 + bobY);
  ctx.rotate(angle + leanAngle * 0.28);
  if (justLanded) {
    ctx.scale(1.05, 0.93);
  } else if (excessSpeed > 0) {
    ctx.scale(1 + excessSpeed * 0.11, 1 - excessSpeed * 0.05);
  }

  if (sprites && sprites.gallop && sprites.gallop.length > 0) {
    let sprite = null;
    if (tipWarning && sprites.poseWarning) {
      sprite = sprites.poseWarning;
    } else if (!isGrounded && sprites.poseAir) {
      sprite = sprites.poseAir;
    } else if (justLanded && sprites.poseLand) {
      sprite = sprites.poseLand;
    } else if (lowEnergy && sprites.poseTired) {
      sprite = sprites.poseTired;
    } else if (normAngle < -0.28 && sprites.poseUphill) {
      sprite = sprites.poseUphill;
    } else if (normAngle > 0.28 && sprites.poseDownhill) {
      sprite = sprites.poseDownhill;
    } else {
      const frameIdx =
        actualDx <= 0.08 ? 0 : Math.floor(stridePhase) % sprites.gallop.length;
      sprite = sprites.gallop[frameIdx];
    }

    if (sprite) {
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.arc(rearWheel.position.x, rearWheel.position.y + 22, 11, 0, Math.PI * 2);
      ctx.arc(frontWheel.position.x, frontWheel.position.y + 22, 11, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
  }

  const gallopWave = Math.sin(timeSec * (8 + speed * 1.4));

  // --- DOG ---
  // Wagging tail
  ctx.save();
  ctx.translate(-34, -6);
  ctx.rotate(-0.5 + Math.sin(timeSec * 14) * 0.35);
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(-8, -4, 12, 5, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Animated legs (gallop cycle inspired by Fuyu's Sky Run)
  const drawLeg = (hipX, phase, color) => {
    ctx.save();
    ctx.translate(hipX, 8);
    ctx.rotate(Math.sin(phase) * 0.55);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-6, 0, 12, 22, 6);
    ctx.fill();
    ctx.stroke();
    // Paw
    ctx.beginPath();
    ctx.ellipse(2, 21, 7, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  // Far legs
  drawLeg(-22, timeSec * 12 + Math.PI, '#b45309');
  drawLeg(20, timeSec * 12, '#b45309');

  // Dog torso
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(-34, -14, 68, 28, 14);
  ctx.fill();
  ctx.stroke();

  // Belly highlight
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.ellipse(0, 6, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Near legs
  drawLeg(-20, timeSec * 12, '#f59e0b');
  drawLeg(22, timeSec * 12 + Math.PI, '#f59e0b');

  // Red collar
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(18, -15, 10, 22, 4);
  ctx.fill();
  ctx.stroke();

  // Dog head
  ctx.save();
  ctx.translate(32, -16);
  ctx.rotate(gallopWave * 0.06);
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Snout
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.ellipse(12, 4, 10, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Nose
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(19, 1, 3.8, 0, Math.PI * 2);
  ctx.fill();

  // Floppy ear
  ctx.save();
  ctx.translate(-6, -4);
  ctx.rotate(0.25 + gallopWave * 0.2);
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.ellipse(0, 8, 6, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Eye
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(6, -5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(7, -6, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- ALAN (Baby Rider, fixed character) ---
  ctx.save();
  ctx.translate(-2, -20);

  // Baby torso (cute blue onesie)
  ctx.fillStyle = '#38bdf8';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-10, -14, 20, 20, 8);
  ctx.fill();
  ctx.stroke();

  // Little arm holding collar
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.roundRect(4, -8, 16, 7, 3.5);
  ctx.fill();
  ctx.stroke();

  // Baby head
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, -24, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rosy cheek & big eye
  ctx.fillStyle = '#fda4af';
  ctx.beginPath();
  ctx.arc(5, -20, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(6, -25, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Tiny aviator cap / beanie
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(0, -27, 13, Math.PI, 0);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  // Debug subtle wheel contact shadow (optional, keeps physics grounded visually)
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.arc(rearWheel.position.x, rearWheel.position.y + 13, 8, 0, Math.PI * 2);
  ctx.arc(frontWheel.position.x, frontWheel.position.y + 13, 8, 0, Math.PI * 2);
  ctx.fill();
}
