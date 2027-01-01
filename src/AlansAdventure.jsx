import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ArrowLeft,
  Bone,
  Coins,
  Flag,
  Flame,
  Infinity as InfinityIcon,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  BIOMES,
  getNextFiveRivals,
} from './game/terrain.js';
import {
  UPGRADE_CONFIG,
  createGameWorld,
  getUpgradeCost,
} from './game/physics.js';
import { renderGameFrame } from './game/renderer.js';
import { loadGameSprites } from './game/sprites.js';
import { sfx } from './game/sfx.js';
import pedalBrakeImg from './assets/sprites/pedal_brake.png';
import pedalGasImg from './assets/sprites/pedal_gas.png';

const STORAGE_KEY = 'alans_adventure_save_v1';

const DEFAULT_SAVE = {
  coins: 0,
  bestByBiome: {
    meadow: 0,
    park_stage_1: 0,
  },
  upgrades: {
    gallop: 1,
    paws: 1,
    claws: 1,
    stomach: 1,
  },
};

const ADVENTURE_STAGES = [
  {
    id: 'park_stage_1',
    name: 'Fase 1: El Parque',
    goal: 'Meta 500 m',
    unlocked: true,
  },
  {
    id: 'lunar_stage_2',
    name: 'Fase 2: Colina Lunar',
    goal: 'Próximamente',
    unlocked: false,
  },
  {
    id: 'arctic_stage_3',
    name: 'Fase 3: Valle Ártico',
    goal: 'Próximamente',
    unlocked: false,
  },
];

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SAVE;
    const parsed = JSON.parse(raw);
    return {
      coins: typeof parsed.coins === 'number' ? parsed.coins : DEFAULT_SAVE.coins,
      bestByBiome: { ...DEFAULT_SAVE.bestByBiome, ...(parsed.bestByBiome || {}) },
      upgrades: { ...DEFAULT_SAVE.upgrades, ...(parsed.upgrades || {}) },
    };
  } catch {
    return DEFAULT_SAVE;
  }
}

function detectTouchDevice() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(pointer: coarse)')?.matches || 'ontouchstart' in window
  );
}

function checkMobilePortrait() {
  if (typeof window === 'undefined') return false;
  return detectTouchDevice() && window.innerHeight > window.innerWidth;
}

export default function AlansAdventure({ onToggleFullscreen, isFullscreen: externalFullscreen } = {}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const worldRef = useRef(null);
  const spritesRef = useRef(null);
  const animStateRef = useRef({ isGrounded: true, stridePhase: 0, leanAngle: 0, actualDx: 0 });
  const inputRef = useRef({ gas: false, brake: false });
  const popupsRef = useRef([]);
  const passedRivalsRef = useRef(new Set());
  const tipWarningUntilRef = useRef(0);
  const wasNativeFsRef = useRef(false);

  const [save, setSave] = useState(loadSave);
  const [menuTab, setMenuTab] = useState('infinito'); // 'infinito' | 'aventura' | 'taller'
  const [biomeId, setBiomeId] = useState('meadow');
  const [selectedStageId, setSelectedStageId] = useState('park_stage_1');
  const [screen, setScreen] = useState('menu'); // 'menu' | 'playing' | 'gameover' | 'victory'
  const [paused, setPaused] = useState(false);
  const [pressedPedal, setPressedPedal] = useState({ brake: false, gas: false });
  const [muted, setMuted] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [isTouch] = useState(detectTouchDevice);
  const [isMobilePortrait, setIsMobilePortrait] = useState(checkMobilePortrait);

  const isFullscreen =
    externalFullscreen !== undefined ? externalFullscreen : (nativeFullscreen || pseudoFullscreen);

  const [hud, setHud] = useState({
    distance: 0,
    runCoins: 0,
    bones: 0,
    energy: 100,
    maxEnergy: 100,
    reason: '',
    nextRival: null,
    nextRivalGap: null,
    tipWarning: false,
  });

  useEffect(() => {
    loadGameSprites().then((loaded) => {
      if (loaded) spritesRef.current = loaded;
    });
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobilePortrait(checkMobilePortrait());
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      const wasActive = wasNativeFsRef.current;
      wasNativeFsRef.current = active;
      setNativeFullscreen(active);
      if (wasActive && !active && screen === 'playing') {
        setPaused(true);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [screen]);

  const requestFullscreenOnStart = useCallback(() => {
    if (!isFullscreen) {
      if (onToggleFullscreen) {
        onToggleFullscreen();
      } else {
        setPseudoFullscreen(true);
        if (document.fullscreenEnabled && containerRef.current?.requestFullscreen) {
          containerRef.current.requestFullscreen().catch(() => {});
        }
      }
    }
    window.screen?.orientation?.lock?.('landscape').catch(() => {});
  }, [isFullscreen, onToggleFullscreen]);

  const handleToggleFullscreen = useCallback(() => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
    } else if (isFullscreen) {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      setPseudoFullscreen(false);
    } else {
      setPseudoFullscreen(true);
      if (document.fullscreenEnabled && containerRef.current?.requestFullscreen) {
        containerRef.current.requestFullscreen().catch(() => {});
      }
    }
    window.screen?.orientation?.lock?.('landscape').catch(() => {});
  }, [onToggleFullscreen, isFullscreen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch {
      // ignore storage errors
    }
  }, [save]);

  const toggleMute = () => {
    const next = !muted;
    sfx.muted = next;
    setMuted(next);
  };

  const finishRun = useCallback(
    (targetScreen, reason, activeBiomeId) => {
      const bId = activeBiomeId || biomeId;
      const w = worldRef.current;
      if (!w) return;
      const dist = w.distance || 0;
      const earned = w.runCoins || 0;
      const bones = w.bonesCollected || 0;
      const upcoming = getNextFiveRivals(dist, bId);
      const nextRivalGap = upcoming.length > 0
        ? { name: upcoming[0].name, remaining: upcoming[0].distance - dist }
        : null;

      setSave((prev) => ({
        ...prev,
        coins: prev.coins + earned,
        bestByBiome: {
          ...prev.bestByBiome,
          [bId]: Math.max(prev.bestByBiome[bId] || 0, dist),
        },
      }));

      setHud((prev) => ({
        ...prev,
        distance: dist,
        runCoins: earned,
        bones,
        reason,
        nextRivalGap,
        tipWarning: false,
      }));
      setPaused(false);
      setScreen(targetScreen);
    },
    [biomeId]
  );

  const startRun = useCallback(
    (targetBiomeId) => {
      const activeBiome = targetBiomeId || biomeId;
      setBiomeId(activeBiome);
      requestFullscreenOnStart();
      sfx.ensureCtx();
      popupsRef.current = [];
      passedRivalsRef.current = new Set();
      tipWarningUntilRef.current = 0;
      inputRef.current = { gas: false, brake: false };

      const world = createGameWorld({
        biomeId: activeBiome,
        upgrades: save.upgrades,
        onCrash: (cause) => {
          if (!worldRef.current || worldRef.current.ended) return;
          worldRef.current.ended = true;
          sfx.playCrash();
          finishRun('gameover', cause || '¡Vuelco!', activeBiome);
        },
        onPickup: (item) => {
          if (!worldRef.current || worldRef.current.ended) return;
          if (item.type === 'coin') {
            const val = item.value || 10;
            sfx.playCoin();
            worldRef.current.runCoins += val;
            popupsRef.current.push({
              x: item.x,
              y: item.y - 10,
              text: `+${val}`,
              color: '#fde047',
              life: 1.0,
            });
          } else if (item.type === 'bone') {
            sfx.playBone();
            const wasLow = worldRef.current.energy < worldRef.current.stats.maxEnergy * 0.5;
            worldRef.current.bonesCollected += 1;
            worldRef.current.energy = worldRef.current.stats.maxEnergy;
            popupsRef.current.push({
              x: item.x,
              y: item.y - 12,
              text: wasLow ? '¡ENERGÍA FULL!' : '+ENERGÍA',
              color: '#86efac',
              life: 1.2,
            });
          }
        },
      });

      world.ended = false;
      world.runCoins = 0;
      world.bonesCollected = 0;
      world.lastFlipAt = 0;
      world.flipCombo = 0;
      world.distance = 0;
      world.energy = world.stats.maxEnergy;
      worldRef.current = world;
      animStateRef.current = { isGrounded: true, stridePhase: 0, leanAngle: 0, actualDx: 0 };

      setHud({
        distance: 0,
        runCoins: 0,
        bones: 0,
        energy: world.stats.maxEnergy,
        maxEnergy: world.stats.maxEnergy,
        reason: '',
        nextRival: null,
        nextRivalGap: null,
        tipWarning: false,
      });
      setPaused(false);
      setScreen('playing');
    },
    [biomeId, save.upgrades, finishRun, requestFullscreenOnStart]
  );

  // Keyboard controls (desktop)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputRef.current.gas = true;
        setPressedPedal((p) => (p.gas ? p : { ...p, gas: true }));
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputRef.current.brake = true;
        setPressedPedal((p) => (p.brake ? p : { ...p, brake: true }));
      } else if (e.code === 'Escape') {
        if (isFullscreen) {
          handleToggleFullscreen();
        }
        if (screen === 'playing') {
          inputRef.current.gas = false;
          inputRef.current.brake = false;
          setPressedPedal({ brake: false, gas: false });
          setPaused((p) => !p);
        }
      } else if (e.code === 'Space' && (screen === 'gameover' || screen === 'victory')) {
        e.preventDefault();
        startRun(biomeId);
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputRef.current.gas = false;
        setPressedPedal((p) => (!p.gas ? p : { ...p, gas: false }));
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputRef.current.brake = false;
        setPressedPedal((p) => (!p.brake ? p : { ...p, brake: false }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [screen, biomeId, startRun, isFullscreen, handleToggleFullscreen]);

  // Main animation & physics loop
  useEffect(() => {
    let rafId;
    let lastTime = performance.now();
    const biome = BIOMES[biomeId] || BIOMES.meadow;
    const rivals = getNextFiveRivals(save.bestByBiome[biomeId] || 0, biomeId);

    const loop = (now) => {
      const dtMs = Math.min(40, now - lastTime);
      lastTime = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
          canvas.width = Math.floor(rect.width * dpr);
          canvas.height = Math.floor(rect.height * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        const w = worldRef.current;
        if (w && screen === 'playing' && !w.ended && !isMobilePortrait && !paused) {
          const stepRes = w.step(dtMs, inputRef.current, () => {
            sfx.playFlip();
            const isChain = w.lastFlipAt > 0 && now - w.lastFlipAt <= 4000;
            w.flipCombo = isChain ? w.flipCombo + 1 : 1;
            w.lastFlipAt = now;
            const bonus = 50 * w.flipCombo;
            w.runCoins += bonus;
            popupsRef.current.push({
              x: w.chassis.position.x,
              y: w.chassis.position.y - 75,
              text: w.flipCombo > 1 ? `¡VOLTERETA x${w.flipCombo}! +${bonus}` : `¡VOLTERETA! +${bonus}`,
              color: '#f472b6',
              life: 1.4,
            });
          });

          const wasGrounded = animStateRef.current.isGrounded;
          if (!wasGrounded && stepRes.isGrounded) {
            animStateRef.current.justLandedUntil = now + 220;
          }

          if (stepRes.nearFlip) {
            tipWarningUntilRef.current = Math.max(tipWarningUntilRef.current, now + 600);
            animStateRef.current.tipDir = stepRes.flipDir;
          }
          const isTipWarning = now < tipWarningUntilRef.current;

          const drainMult = inputRef.current.gas ? 1.25 : 0.85;
          w.energy = Math.max(
            0,
            w.energy - w.stats.energyDrainPerSec * drainMult * (dtMs / 1000)
          );

          const isLowEnergy = w.energy < w.stats.maxEnergy * 0.25;
          animStateRef.current = {
            ...animStateRef.current,
            isGrounded: stepRes.isGrounded,
            stridePhase: stepRes.stridePhase,
            leanAngle: stepRes.leanAngle,
            actualDx: stepRes.actualDx,
            excessSpeed: stepRes.excessSpeed || 0,
            tipWarning: isTipWarning,
            lowEnergy: isLowEnergy,
          };
          w.distance = Math.max(w.distance, stepRes.meters);

          if (w.energy <= 0 && !w.ended) {
            w.ended = true;
            sfx.playCrash();
            finishRun('gameover', '¡Sin energía!', biomeId);
          }

          if (biome.finishMeters && w.distance >= biome.finishMeters && !w.ended) {
            w.ended = true;
            w.runCoins += 150;
            sfx.playFlip();
            finishRun('victory', '¡Meta alcanzada! Bonus +150 monedas', biomeId);
          }

          let upcomingRival = null;
          for (const rival of rivals) {
            if (w.distance >= rival.distance && !passedRivalsRef.current.has(rival.id)) {
              passedRivalsRef.current.add(rival.id);
              sfx.playOvertake();
              w.runCoins += 25;
              popupsRef.current.push({
                x: w.chassis.position.x,
                y: w.chassis.position.y - 95,
                text: `¡${rival.name} superado! +25`,
                color: '#38bdf8',
                life: 1.5,
              });
            } else if (w.distance < rival.distance && !upcomingRival) {
              const remaining = rival.distance - w.distance;
              if (remaining <= 85) {
                upcomingRival = { name: rival.name, remaining };
              }
            }
          }

          popupsRef.current = popupsRef.current
            .map((p) => ({ ...p, y: p.y - 0.7, life: p.life - 0.018 }))
            .filter((p) => p.life > 0);

          setHud((prev) => ({
            ...prev,
            distance: w.distance,
            runCoins: w.runCoins,
            bones: w.bonesCollected || 0,
            energy: w.energy,
            maxEnergy: w.stats.maxEnergy,
            reason: '',
            nextRival: upcomingRival,
            tipWarning: isTipWarning,
            tipDir: animStateRef.current.tipDir || 'back',
          }));
        }

        if (w) {
          renderGameFrame({
            ctx,
            width: rect.width,
            height: rect.height,
            world: w,
            biomeId,
            rivals,
            timeSec: now / 1000,
            popups: popupsRef.current,
            sprites: spritesRef.current,
            isGrounded: animStateRef.current.isGrounded,
            stridePhase: animStateRef.current.stridePhase,
            leanAngle: animStateRef.current.leanAngle,
            actualDx: animStateRef.current.actualDx,
            excessSpeed: animStateRef.current.excessSpeed || 0,
            tipWarning: Boolean(animStateRef.current.tipWarning),
            lowEnergy: Boolean(animStateRef.current.lowEnergy),
            justLanded: now < (animStateRef.current.justLandedUntil || 0),
          });
        } else {
          const bgImg = spritesRef.current?.backgrounds?.[biomeId];
          if (bgImg) {
            const scale = rect.height / bgImg.height;
            const bgW = Math.ceil(bgImg.width * scale);
            for (let tx = 0; tx < rect.width; tx += bgW) {
              ctx.drawImage(bgImg, tx, 0, bgW, rect.height);
            }
          } else {
            const grad = ctx.createLinearGradient(0, 0, 0, rect.height);
            grad.addColorStop(0, biome.skyTop);
            grad.addColorStop(1, biome.skyBottom);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, rect.width, rect.height);
          }
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [biomeId, screen, save.bestByBiome, finishRun, isMobilePortrait, paused]);

  const handleBuyUpgrade = (key) => {
    const lvl = save.upgrades[key] || 1;
    const cost = getUpgradeCost(key, lvl);
    if (cost === null || save.coins < cost) return;
    sfx.playCoin();
    setSave((prev) => ({
      ...prev,
      coins: prev.coins - cost,
      upgrades: {
        ...prev.upgrades,
        [key]: lvl + 1,
      },
    }));
  };

  const meadowBest = save.bestByBiome.meadow || 0;
  const meadowRivals = getNextFiveRivals(meadowBest, 'meadow');
  const nextMeadowRival = meadowRivals[0] || null;
  const energyPct = Math.max(0, Math.min(100, (hud.energy / hud.maxEnergy) * 100));
  const lowEnergy = energyPct < 25;
  const warnEnergy = energyPct >= 25 && energyPct < 45;

  const controlsLine = isTouch
    ? 'Controles: usa los pedales FRENO (izq.) y GAS (der.) en pantalla.'
    : 'Controles: usa ← / → o A / D para acelerar, frenar y equilibrarte.';

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        background: '#0f172a',
        color: '#f8fafc',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />

      {/* In-Game HUD (only during playing / gameover / victory) */}
      {screen !== 'menu' && (
        <div
          style={{
            position: 'absolute',
            top: 'max(10px, env(safe-area-inset-top))',
            left: 'max(12px, env(safe-area-inset-left))',
            right: 'max(12px, env(safe-area-inset-right))',
            zIndex: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            pointerEvents: 'none',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
            <div style={pillStyle('#eab308')}>
              <Coins size={16} />
              <span>{screen === 'playing' ? save.coins + hud.runCoins : save.coins}</span>
            </div>
            {screen === 'playing' && (
              <div style={pillStyle('#38bdf8')}>
                <Flag size={16} />
                <span>
                  {hud.distance} m
                  {BIOMES[biomeId]?.finishMeters ? ` / ${BIOMES[biomeId].finishMeters} m` : ''}
                </span>
              </div>
            )}
          </div>

          {screen === 'playing' && (
            <div
              style={{
                flex: '0 1 260px',
                background: 'rgba(15, 23, 42, 0.84)',
                border: `2.5px solid ${lowEnergy ? '#ef4444' : warnEnergy ? '#facc15' : '#f8fafc'}`,
                borderRadius: 999,
                padding: '4px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Bone size={16} color={lowEnergy ? '#f87171' : warnEnergy ? '#fde047' : '#fef08a'} />
              <div
                style={{
                  flex: 1,
                  height: 12,
                  background: '#1e293b',
                  borderRadius: 999,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${energyPct}%`,
                    height: '100%',
                    background: lowEnergy
                      ? 'linear-gradient(90deg, #dc2626, #f87171)'
                      : warnEnergy
                        ? 'linear-gradient(90deg, #eab308, #fde047)'
                        : 'linear-gradient(90deg, #22c55e, #a3e635)',
                    transition: 'width 80ms linear',
                  }}
                />
              </div>
              {lowEnergy ? (
                <span style={{ fontSize: 11, fontWeight: 900, color: '#fca5a5' }}>
                  ¡HUESO!
                </span>
              ) : warnEnergy ? (
                <span style={{ fontSize: 10, fontWeight: 900, color: '#fde047' }}>
                  BAJA
                </span>
              ) : null}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
            {screen === 'playing' && (
              <button
                type="button"
                onClick={() => {
                  inputRef.current.gas = false;
                  inputRef.current.brake = false;
                  setPaused((p) => !p);
                }}
                style={iconBtnStyle}
                title="Pausar"
                aria-label="Pausar"
              >
                <Pause size={17} />
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              style={iconBtnStyle}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              style={iconBtnStyle}
              title={muted ? 'Activar sonido' : 'Silenciar'}
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
            >
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
          </div>
        </div>
      )}

      {/* Tip-Over Warning (only near point of no return >66 deg) */}
      {screen === 'playing' && hud.tipWarning && (
        <>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              boxShadow: 'inset 0 0 0 7px rgba(239, 68, 68, 0.92)',
              pointerEvents: 'none',
              zIndex: 15,
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: 'max(48px, calc(env(safe-area-inset-top) + 38px))',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(220, 38, 38, 0.95)',
              border: '2px solid #fef08a',
              borderRadius: 999,
              padding: '3px 12px',
              fontWeight: 900,
              fontSize: 12,
              color: '#ffffff',
              pointerEvents: 'none',
              zIndex: 16,
              whiteSpace: 'nowrap',
            }}
          >
            {hud.tipDir === 'front' ? '¡Pulsa GAS!' : '¡Suelta GAS! / ¡FRENO!'}
          </div>
        </>
      )}

      {/* Upcoming Rival Countdown Pill */}
      {screen === 'playing' && hud.nextRival && (
        <div
          style={{
            position: 'absolute',
            top: hud.tipWarning
              ? 'max(80px, calc(env(safe-area-inset-top) + 70px))'
              : 'max(48px, calc(env(safe-area-inset-top) + 38px))',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(220, 38, 38, 0.92)',
            border: '2px solid #ffffff',
            borderRadius: 999,
            padding: '4px 14px',
            fontWeight: 900,
            fontSize: 13,
            boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
            pointerEvents: 'none',
          }}
        >
          🎯 ¡A {hud.nextRival.remaining} m de {hud.nextRival.name}!
        </div>
      )}

      {/* On-Screen Pedals (Vertical HCR-style Sprites with Icon, Text & Press State) */}
      {screen === 'playing' && (
        <>
          <button
            type="button"
            aria-label="FRENO"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.brake = true;
              setPressedPedal((p) => ({ ...p, brake: true }));
            }}
            onPointerUp={() => {
              inputRef.current.brake = false;
              setPressedPedal((p) => ({ ...p, brake: false }));
            }}
            onPointerLeave={() => {
              inputRef.current.brake = false;
              setPressedPedal((p) => ({ ...p, brake: false }));
            }}
            onPointerCancel={() => {
              inputRef.current.brake = false;
              setPressedPedal((p) => ({ ...p, brake: false }));
            }}
            style={{
              ...pedalStyle,
              left: 'max(14px, env(safe-area-inset-left))',
              bottom: 'max(10px, env(safe-area-inset-bottom))',
              width: 72,
              height: 108,
              opacity: 0.94,
              transform: pressedPedal.brake ? 'scale(0.91) translateY(4px)' : 'scale(1)',
              transition: 'transform 60ms ease-out',
            }}
          >
            <img
              src={pedalBrakeImg}
              alt=""
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
                filter: pressedPedal.brake
                  ? 'brightness(1.18) drop-shadow(0 2px 6px rgba(239,68,68,0.65))'
                  : 'drop-shadow(0 6px 12px rgba(0,0,0,0.45))',
              }}
            />
            <span
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 8,
                transform: 'translateX(-50%)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                background: 'rgba(15, 23, 42, 0.88)',
                border: '1.5px solid #fca5a5',
                borderRadius: 8,
                padding: '2px 6px',
                fontSize: 10,
                fontWeight: 900,
                color: '#ffffff',
                pointerEvents: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <ArrowLeft size={11} />
              FRENO
            </span>
          </button>
          <button
            type="button"
            aria-label="GAS"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.gas = true;
              setPressedPedal((p) => ({ ...p, gas: true }));
            }}
            onPointerUp={() => {
              inputRef.current.gas = false;
              setPressedPedal((p) => ({ ...p, gas: false }));
            }}
            onPointerLeave={() => {
              inputRef.current.gas = false;
              setPressedPedal((p) => ({ ...p, gas: false }));
            }}
            onPointerCancel={() => {
              inputRef.current.gas = false;
              setPressedPedal((p) => ({ ...p, gas: false }));
            }}
            style={{
              ...pedalStyle,
              right: 'max(14px, env(safe-area-inset-right))',
              bottom: 'max(10px, env(safe-area-inset-bottom))',
              width: 66,
              height: 118,
              opacity: 0.94,
              transform: pressedPedal.gas ? 'scale(0.91) translateY(4px)' : 'scale(1)',
              transition: 'transform 60ms ease-out',
            }}
          >
            <img
              src={pedalGasImg}
              alt=""
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
                filter: pressedPedal.gas
                  ? 'brightness(1.18) drop-shadow(0 2px 6px rgba(34,197,94,0.65))'
                  : 'drop-shadow(0 6px 12px rgba(0,0,0,0.45))',
              }}
            />
            <span
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 8,
                transform: 'translateX(-50%)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                background: 'rgba(15, 23, 42, 0.88)',
                border: '1.5px solid #86efac',
                borderRadius: 8,
                padding: '2px 7px',
                fontSize: 10,
                fontWeight: 900,
                color: '#ffffff',
                pointerEvents: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <Flame size={11} color="#86efac" />
              GAS
            </span>
          </button>
        </>
      )}

      {/* Landscape-First Menu (Fixed Left Sidebar + Non-Scrolling Right Panel) */}
      {screen === 'menu' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 25,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
            paddingLeft: 'env(safe-area-inset-left)',
            paddingRight: 'env(safe-area-inset-right)',
          }}
        >
          {/* Left Fixed Vertical Sidebar */}
          <aside
            style={{
              width: 'clamp(148px, 24vw, 205px)',
              flexShrink: 0,
              background: 'rgba(15, 23, 42, 0.94)',
              borderRight: '2px solid #334155',
              padding: '12px 10px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ padding: '2px 6px 6px', borderBottom: '1px solid #334155' }}>
                <div style={{ fontSize: 15, fontWeight: 900, lineHeight: 1.15, color: '#facc15' }}>
                  Alan&apos;s Adventure
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700 }}>
                  Fuyu &amp; Alan
                </div>
              </div>

              {[
                { id: 'infinito', label: 'Infinito', icon: InfinityIcon },
                { id: 'aventura', label: 'Aventura', icon: MapIcon },
                { id: 'taller', label: 'Taller', icon: Wrench },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = menuTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMenuTab(tab.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '9px 10px',
                      borderRadius: 11,
                      border: active ? '2px solid #facc15' : '2px solid transparent',
                      background: active ? '#1e293b' : 'transparent',
                      color: active ? '#fde047' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <Icon size={17} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Sidebar Controls: Coins, Mute, Fullscreen */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  ...pillStyle('#eab308'),
                  justifyContent: 'center',
                  padding: '5px 10px',
                  fontSize: 14,
                }}
              >
                <Coins size={15} />
                <span>{save.coins}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={toggleMute}
                  style={iconBtnStyle}
                  title={muted ? 'Activar sonido' : 'Silenciar'}
                  aria-label={muted ? 'Activar sonido' : 'Silenciar'}
                >
                  {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  style={iconBtnStyle}
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                >
                  {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                </button>
              </div>
            </div>
          </aside>

          {/* Right Content Panel (No Scroll) */}
          <main
            style={{
              flex: 1,
              minWidth: 0,
              padding: '12px 18px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              overflow: 'hidden',
              gap: 10,
            }}
          >
            {menuTab === 'infinito' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>Pradera Infinita</h2>
                      <p style={{ margin: '2px 0 0', fontSize: 12, color: '#cbd5e1' }}>
                        {BIOMES.meadow.description}
                      </p>
                    </div>
                    <div style={{ ...pillStyle('#38bdf8'), fontSize: 13, padding: '5px 12px' }}>
                      <Trophy size={15} />
                      <span>Tu récord: {meadowBest} m</span>
                    </div>
                  </div>

                  {/* Next Rival Card */}
                  <div
                    style={{
                      background: 'rgba(15, 23, 42, 0.85)',
                      border: '2px solid #334155',
                      borderRadius: 14,
                      padding: '10px 14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#fde047' }}>
                      {nextMeadowRival
                        ? `Próximo rival: ${nextMeadowRival.name} (+${nextMeadowRival.distance - meadowBest} m)`
                        : '¡Eres el #1 en Pradera Infinita!'}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {meadowRivals.slice(0, 3).map((r) => (
                        <span
                          key={r.id}
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 8,
                            background: '#1e293b',
                            border: '1px solid #475569',
                            color: '#e2e8f0',
                          }}
                        >
                          {r.name} +{r.distance - meadowBest}m
                        </span>
                      ))}
                    </div>
                  </div>

                  <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>
                    {controlsLine}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => startRun('meadow')}
                  style={{
                    ...actionBtnStyle,
                    width: '100%',
                    padding: '13px 18px',
                    fontSize: 17,
                    background: 'linear-gradient(180deg, #22c55e, #16a34a)',
                    color: '#ffffff',
                  }}
                >
                  <Play size={20} />
                  <span>¡CORRER!</span>
                </button>
              </>
            )}

            {menuTab === 'aventura' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Aventura · Fases</h2>
                    <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>
                      {controlsLine}
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                    {ADVENTURE_STAGES.map((st) => {
                      const active = st.unlocked && selectedStageId === st.id;
                      const best = save.bestByBiome[st.id] || 0;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={!st.unlocked}
                          onClick={() => st.unlocked && setSelectedStageId(st.id)}
                          style={{
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 14,
                            border: active ? '2.5px solid #facc15' : '2px solid #334155',
                            background: st.unlocked ? '#1e293b' : 'rgba(15, 23, 42, 0.7)',
                            color: '#f8fafc',
                            opacity: st.unlocked ? 1 : 0.55,
                            cursor: st.unlocked ? 'pointer' : 'not-allowed',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 800, fontSize: 13 }}>
                            <span>{st.name}</span>
                            {!st.unlocked && <Lock size={14} color="#94a3b8" />}
                          </div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>{st.goal}</div>
                          <div style={{ fontSize: 12, fontWeight: 800, color: st.unlocked ? '#38bdf8' : '#64748b' }}>
                            {st.unlocked ? `Récord: ${best} m` : 'Bloqueado'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => startRun(selectedStageId)}
                  style={{
                    ...actionBtnStyle,
                    width: '100%',
                    padding: '13px 18px',
                    fontSize: 17,
                    background: 'linear-gradient(180deg, #22c55e, #16a34a)',
                    color: '#ffffff',
                  }}
                >
                  <Play size={20} />
                  <span>¡CORRER!</span>
                </button>
              </>
            )}

            {menuTab === 'taller' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Taller de Fuyu</h2>
                  <span style={{ fontSize: 12, color: '#fde047', fontWeight: 800 }}>
                    Mejora sin salir de aquí
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gridTemplateRows: '1fr 1fr',
                    gap: 10,
                    flex: 1,
                    minHeight: 0,
                  }}
                >
                  {UPGRADE_CONFIG.map((u) => {
                    const lvl = save.upgrades[u.key] || 1;
                    const cost = getUpgradeCost(u.key, lvl);
                    const canAfford = cost !== null && save.coins >= cost;
                    return (
                      <button
                        key={u.key}
                        type="button"
                        onClick={() => handleBuyUpgrade(u.key)}
                        disabled={!canAfford}
                        style={{
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 14,
                          border: canAfford ? '2px solid #eab308' : '2px solid #334155',
                          background: 'rgba(15, 23, 42, 0.88)',
                          color: '#f8fafc',
                          cursor: canAfford ? 'pointer' : 'not-allowed',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 14 }}>
                            <span>{u.name}</span>
                            <span style={{ color: '#38bdf8' }}>Nv.{lvl}</span>
                          </div>
                          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                            {u.subtitle}
                          </div>
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 900,
                            color: cost === null ? '#86efac' : canAfford ? '#facc15' : '#64748b',
                          }}
                        >
                          {cost === null ? 'MÁXIMO' : `Mejorar · ${cost} 🪙`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </main>
        </div>
      )}

      {/* Pause Overlay */}
      {screen === 'playing' && paused && (
        <div style={overlayStyle}>
          <div style={{ ...cardStyle, maxWidth: 360, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 900 }}>
              Juego en pausa
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#cbd5e1' }}>
              {isTouch
                ? 'Toca Continuar para seguir corriendo.'
                : 'Pulsa Escape o Continuar para seguir corriendo.'}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setScreen('menu');
                }}
                style={{ ...actionBtnStyle, flex: 1, background: '#334155', color: '#f8fafc' }}
              >
                <span>Menú</span>
              </button>
              <button
                type="button"
                onClick={() => setPaused(false)}
                style={{
                  ...actionBtnStyle,
                  flex: 1.4,
                  background: 'linear-gradient(180deg, #22c55e, #16a34a)',
                  color: '#ffffff',
                }}
              >
                <Play size={18} />
                <span>Continuar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over / Victory Overlay */}
      {(screen === 'gameover' || screen === 'victory') && (() => {
        const suggestedKey =
          hud.reason === '¡Sin energía!'
            ? 'stomach'
            : hud.reason === '¡Cuesta imposible!'
              ? 'gallop'
              : 'paws';
        const suggestedName =
          suggestedKey === 'stomach'
            ? 'Estómago'
            : suggestedKey === 'gallop'
              ? 'Galope'
              : 'Patas';
        const suggestedCost = getUpgradeCost(suggestedKey, save.upgrades[suggestedKey] || 1);
        const suggestionText =
          screen === 'victory'
            ? hud.reason
            : hud.reason === '¡Sin energía!'
              ? '¡Sin energía! → mejora Estómago'
              : hud.reason === '¡Cuesta imposible!'
                ? '¡Cuesta imposible! → mejora Galope'
                : '¡Vuelco! → mejora Patas';

        return (
          <div style={overlayStyle}>
            <div style={{ ...cardStyle, maxWidth: 450, padding: '12px 16px', textAlign: 'center' }}>
              <h2 style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <span>{screen === 'victory' ? '🏆' : '🦴'}</span>
                <span>{screen === 'victory' ? '¡Fase Completada!' : '¡Fin de la carrera!'}</span>
              </h2>
              <div
                style={{
                  display: 'inline-block',
                  margin: '0 0 8px',
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: screen === 'victory' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                  border: `1.5px solid ${screen === 'victory' ? '#4ade80' : '#f87171'}`,
                  fontSize: 12,
                  fontWeight: 800,
                  color: screen === 'victory' ? '#bbf7d0' : '#fecaca',
                }}
              >
                {suggestionText}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div style={{ ...statBoxStyle, padding: '6px 8px' }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>Distancia</div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: '#38bdf8' }}>
                    {hud.distance} m
                  </div>
                </div>
                <div style={{ ...statBoxStyle, padding: '6px 8px' }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>Monedas</div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: '#facc15' }}>
                    +{hud.runCoins}
                  </div>
                </div>
                <div style={{ ...statBoxStyle, padding: '6px 8px' }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>Huesos</div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: '#86efac' }}>
                    {hud.bones}
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: '#0f172a',
                  border: '1.5px solid #334155',
                  borderRadius: 10,
                  padding: '5px 10px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: hud.nextRivalGap ? '#fca5a5' : '#86efac',
                  marginBottom: 9,
                }}
              >
                {hud.nextRivalGap
                  ? `Te faltaron ${hud.nextRivalGap.remaining} m para alcanzar a ${hud.nextRivalGap.name}`
                  : '¡Superaste a los 5 próximos rivales!'}
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    setMenuTab('taller');
                    setScreen('menu');
                  }}
                  style={{ ...actionBtnStyle, flex: 1.2, padding: '9px 12px', background: '#334155', color: '#f8fafc', fontSize: 12.5 }}
                >
                  <Wrench size={15} />
                  <span>
                    {suggestedCost !== null
                      ? `Taller · ${suggestedName} (${suggestedCost} 🪙)`
                      : 'Ir al Taller'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => startRun(biomeId)}
                  style={{
                    ...actionBtnStyle,
                    flex: 1.1,
                    padding: '9px 12px',
                    fontSize: 14,
                    background: 'linear-gradient(180deg, #22c55e, #16a34a)',
                    color: '#ffffff',
                  }}
                >
                  <RotateCcw size={15} />
                  <span>Reintentar</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Mobile Portrait Lock Overlay (no header or external elements) */}
      {isMobilePortrait && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: '#0f172a',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: 24,
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#facc15' }}>
            <Smartphone size={40} style={{ transform: 'rotate(90deg)' }} />
            <RotateCw size={28} />
          </div>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>
            Gira tu móvil en horizontal
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', maxWidth: 280 }}>
            Alan&apos;s Adventure solo se puede jugar en modo apaisado (horizontal).
          </p>
        </div>
      )}
    </div>
  );
}

function pillStyle(borderColor) {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: 'rgba(15, 23, 42, 0.85)',
    border: `2px solid ${borderColor}`,
    borderRadius: 999,
    padding: '4px 10px',
    fontWeight: 900,
    fontSize: 14,
  };
}

const iconBtnStyle = {
  background: 'rgba(15, 23, 42, 0.85)',
  border: '2px solid #475569',
  color: '#f8fafc',
  borderRadius: 999,
  width: 36,
  height: 36,
  display: 'grid',
  placeItems: 'center',
  cursor: 'pointer',
};

const pedalStyle = {
  position: 'absolute',
  background: 'transparent',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
};

const overlayStyle = {
  position: 'absolute',
  inset: 0,
  zIndex: 25,
  background: 'rgba(15, 23, 42, 0.68)',
  backdropFilter: 'blur(4px)',
  display: 'grid',
  placeItems: 'center',
  paddingTop: 'max(54px, env(safe-area-inset-top))',
  paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
  paddingLeft: 'max(16px, env(safe-area-inset-left))',
  paddingRight: 'max(16px, env(safe-area-inset-right))',
};

const cardStyle = {
  width: '100%',
  maxWidth: 560,
  background: '#1e293b',
  border: '3px solid #475569',
  borderRadius: 20,
  padding: 16,
  boxShadow: '0 24px 50px rgba(0,0,0,0.55)',
};

const statBoxStyle = {
  background: '#0f172a',
  border: '2px solid #334155',
  borderRadius: 12,
  padding: 10,
};

const actionBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '11px 16px',
  borderRadius: 14,
  border: '2px solid rgba(255,255,255,0.2)',
  fontWeight: 900,
  fontSize: 15,
  cursor: 'pointer',
};
