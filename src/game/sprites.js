import alanDogRun0 from '../assets/alan_dog_run_0.png';
import alanDogRun1 from '../assets/alan_dog_run_1.png';
import alanDogRun2 from '../assets/alan_dog_run_2.png';
import alanDogJump from '../assets/alan_dog_jump.png';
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
    loadImage(alanDogRun0),
    loadImage(alanDogRun1),
    loadImage(alanDogRun2),
    loadImage(alanDogJump),
    loadImage(bgMeadow),
  ]).then(([r0, r1, r2, jmp, bg]) => ({
    alanDogRun: [r0, r1, r2].filter(Boolean),
    alanDogJump: jmp,
    backgrounds: {
      meadow: bg,
      park_stage_1: bg,
    },
  }));

  return cachedPromise;
}
