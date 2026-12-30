import gallop0 from '../assets/sprites/gallop_0.png';
import gallop1 from '../assets/sprites/gallop_1.png';
import gallop2 from '../assets/sprites/gallop_2.png';
import gallop3 from '../assets/sprites/gallop_3.png';
import gallop4 from '../assets/sprites/gallop_4.png';
import gallop5 from '../assets/sprites/gallop_5.png';
import poseAir from '../assets/sprites/pose_air.png';
import poseLand from '../assets/sprites/pose_land.png';
import poseUphill from '../assets/sprites/pose_uphill.png';
import poseDownhill from '../assets/sprites/pose_downhill.png';
import poseWarning from '../assets/sprites/pose_warning.png';
import poseTired from '../assets/sprites/pose_tired.png';
import boneSprite from '../assets/sprites/bone.png';
import bgMeadow from '../assets/bg_meadow.jpg';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let cachedPromise = null;

export function loadGameSprites() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedPromise) return cachedPromise;

  cachedPromise = Promise.all([
    loadImage(gallop0),
    loadImage(gallop1),
    loadImage(gallop2),
    loadImage(gallop3),
    loadImage(gallop4),
    loadImage(gallop5),
    loadImage(poseAir),
    loadImage(poseLand),
    loadImage(poseUphill),
    loadImage(poseDownhill),
    loadImage(poseWarning),
    loadImage(poseTired),
    loadImage(boneSprite),
    loadImage(bgMeadow),
  ]).then(([g0, g1, g2, g3, g4, g5, air, land, uphill, downhill, warning, tired, bone, bg]) => ({
    gallop: [g0, g1, g2, g3, g4, g5].filter(Boolean),
    poseAir: air,
    poseLand: land,
    poseUphill: uphill,
    poseDownhill: downhill,
    poseWarning: warning,
    poseTired: tired,
    bone,
    backgrounds: {
      meadow: bg,
      park_stage_1: bg,
    },
  }));

  return cachedPromise;
}
