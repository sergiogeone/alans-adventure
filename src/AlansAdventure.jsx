import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Bone,
  Coins,
  Flag,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  RotateCw,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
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

const STORAGE_KEY = 'alans_adventure_save_v1';

const DEFAULT_SAVE = {
  coins: 150,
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

function checkMobilePortrait() {
  if (typeof window === 'undefined') return false;
  const isCoarse = window.matchMedia?.('(pointer: coarse)')?.matches || 'ontouchstart' in window;
  return isCoarse && window.innerHeight > window.innerWidth;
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

  const [save, setSave] = useState(loadSave);
  const [biomeId, setBiomeId] = useState('meadow');
  const [screen, setScreen] = useState('menu'); // 'menu' | 'playing' | 'gameover' | 'victory'
  const [paused, setPaused] = useState(false);
  const [showGarage, setShowGarage] = useState(false);
  const [muted, setMuted] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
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
      setNativeFullscreen(active);
      if (!active && screen === 'playing') {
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

  const startRun = useCallback(() => {
    sfx.ensureCtx();
    popupsRef.current = [];
    passedRivalsRef.current = new Set();
    tipWarningUntilRef.current = 0;
    inputRef.current = { gas: false, brake: false };

    const world = createGameWorld({
      biomeId,
      upgrades: save.upgrades,
      onCrash: () => {
        if (!worldRef.current || worldRef.current.ended) return;
        worldRef.current.ended = true;
        sfx.playCrash();
        finishRun('gameover', '¡Vuelco!');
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
    setShowGarage(false);
    setScreen('playing');
  }, [biomeId, save.upgrades]);

  const finishRun = useCallback(
    (targetScreen, reason) => {
      const w = worldRef.current;
      if (!w) return;
      const dist = w.distance || 0;
      const earned = w.runCoins || 0;
      const bones = w.bonesCollected || 0;
      const upcoming = getNextFiveRivals(dist, biomeId);
      const nextRivalGap = upcoming.length > 0
        ? { name: upcoming[0].name, remaining: upcoming[0].distance - dist }
        : null;

      setSave((prev) => ({
        ...prev,
        coins: prev.coins + earned,
        bestByBiome: {
          ...prev.bestByBiome,
          [biomeId]: Math.max(prev.bestByBiome[biomeId] || 0, dist),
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

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputRef.current.gas = true;
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputRef.current.brake = true;
      } else if (e.code === 'Escape') {
        if (isFullscreen) {
          handleToggleFullscreen();
        }
        if (screen === 'playing') {
          inputRef.current.gas = false;
          inputRef.current.brake = false;
          setPaused((p) => !p);
        }
      } else if (e.code === 'Space' && (screen === 'gameover' || screen === 'victory')) {
        e.preventDefault();
        startRun();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputRef.current.gas = false;
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputRef.current.brake = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [screen, startRun, isFullscreen, handleToggleFullscreen]);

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
          }
          const isTipWarning = now < tipWarningUntilRef.current;

          // Drain energy (slightly faster when accelerating)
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
            tipWarning: isTipWarning,
            lowEnergy: isLowEnergy,
          };
          w.distance = Math.max(w.distance, stepRes.meters);

          if (w.energy <= 0 && !w.ended) {
            w.ended = true;
            sfx.playCrash();
            finishRun('gameover', 'Sin energía');
          }

          // Closed stage finish check
          if (biome.finishMeters && w.distance >= biome.finishMeters && !w.ended) {
            w.ended = true;
            w.runCoins += 150;
            sfx.playFlip();
            finishRun('victory', '¡Meta alcanzada! Bonus +150 monedas');
          }

          // Check rival overtakes & upcoming rival countdown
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

          // Update popups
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
            tipWarning: Boolean(animStateRef.current.tipWarning),
            lowEnergy: Boolean(animStateRef.current.lowEnergy),
            justLanded: now < (animStateRef.current.justLandedUntil || 0),
          });
        } else {
          // Idle preview background before first run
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

  const currentBest = save.bestByBiome[biomeId] || 0;
  const nextFiveRivals = getNextFiveRivals(currentBest, biomeId);
  const energyPct = Math.max(0, Math.min(100, (hud.energy / hud.maxEnergy) * 100));
  const lowEnergy = energyPct < 25;

  return (
    <div
      ref={containerRef}
      style={{
        position: isFullscreen && externalFullscreen === undefined ? 'fixed' : 'relative',
        inset: isFullscreen && externalFullscreen === undefined ? 0 : undefined,
        zIndex: isFullscreen && externalFullscreen === undefined ? 9999 : undefined,
        width: '100%',
        height: isFullscreen ? '100%' : 'min(78vh, 640px)',
        minHeight: isFullscreen ? 0 : 'min(72vh, 420px)',
        overflow: 'hidden',
        borderRadius: isFullscreen ? 0 : 16,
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

      {/* Top Bar HUD */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 16,
          right: 16,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pointerEvents: 'none',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto' }}>
          <div style={pillStyle('#eab308')}>
            <Coins size={18} />
            <span>{screen === 'playing' ? save.coins + hud.runCoins : save.coins}</span>
          </div>
          {screen === 'playing' && (
            <div style={pillStyle('#38bdf8')}>
              <Flag size={18} />
              <span>
                {hud.distance} m
                {BIOMES[biomeId].finishMeters ? ` / ${BIOMES[biomeId].finishMeters} m` : ''}
              </span>
            </div>
          )}
        </div>

        {/* Energy (Bones) Bar */}
        {screen === 'playing' && (
          <div
            style={{
              flex: '0 1 280px',
              background: 'rgba(15, 23, 42, 0.82)',
              border: `3px solid ${lowEnergy ? '#ef4444' : '#f8fafc'}`,
              borderRadius: 999,
              padding: '4px 10px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Bone size={18} color={lowEnergy ? '#f87171' : '#fef08a'} />
            <div
              style={{
                flex: 1,
                height: 14,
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
                    : 'linear-gradient(90deg, #22c55e, #a3e635)',
                  transition: 'width 80ms linear',
                }}
              />
            </div>
            {lowEnergy && (
              <span style={{ fontSize: 11, fontWeight: 900, color: '#fca5a5' }}>
                ¡HUESO!
              </span>
            )}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
          <button
            onClick={handleToggleFullscreen}
            style={iconBtnStyle}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
          <button onClick={toggleMute} style={iconBtnStyle} title={muted ? 'Activar sonido' : 'Silenciar'}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>

      {/* Tip-Over Warning Border & Badge */}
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
              top: 102,
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(239, 68, 68, 0.95)',
              border: '2px solid #fef08a',
              borderRadius: 999,
              padding: '5px 14px',
              fontWeight: 900,
              fontSize: 13,
              color: '#ffffff',
              pointerEvents: 'none',
              zIndex: 16,
            }}
          >
            ⚠️ ¡CUIDADO, VUELCO!
          </div>
        </>
      )}

      {/* Upcoming Rival Countdown Pill */}
      {screen === 'playing' && hud.nextRival && (
        <div
          style={{
            position: 'absolute',
            top: 64,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(220, 38, 38, 0.92)',
            border: '2px solid #ffffff',
            borderRadius: 999,
            padding: '6px 16px',
            fontWeight: 900,
            fontSize: 14,
            boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
            pointerEvents: 'none',
          }}
        >
          🎯 ¡A {hud.nextRival.remaining} m de {hud.nextRival.name}!
        </div>
      )}

      {/* On-Screen Pedals */}
      {screen === 'playing' && (
        <>
          <button
            type="button"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.brake = true;
            }}
            onPointerUp={() => (inputRef.current.brake = false)}
            onPointerLeave={() => (inputRef.current.brake = false)}
            onPointerCancel={() => (inputRef.current.brake = false)}
            style={{ ...pedalStyle, left: 22, background: 'rgba(239, 68, 68, 0.88)' }}
          >
            <span style={{ pointerEvents: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>FRENO</span>
          </button>
          <button
            type="button"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.gas = true;
            }}
            onPointerUp={() => (inputRef.current.gas = false)}
            onPointerLeave={() => (inputRef.current.gas = false)}
            onPointerCancel={() => (inputRef.current.gas = false)}
            style={{ ...pedalStyle, right: 22, background: 'rgba(34, 197, 94, 0.88)' }}
          >
            <span style={{ pointerEvents: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>GAS</span>
          </button>
        </>
      )}

      {/* Menu Overlay */}
      {screen === 'menu' && (
        <div style={overlayStyle}>
          <div style={cardStyle}>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <span
                style={{
                  background: '#f59e0b',
                  color: '#0f172a',
                  fontWeight: 900,
                  fontSize: 11,
                  padding: '3px 10px',
                  borderRadius: 999,
                  textTransform: 'uppercase',
                }}
              >
                Fase 1 · Alan &amp; Perro
              </span>
              <h1 style={{ margin: '8px 0 4px', fontSize: 30, fontWeight: 900 }}>
                Alan&apos;s Adventure
              </h1>
              <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>
                Recoge huesos para mantener la energía. Controles: ← / → o A / D
              </p>
            </div>

            {/* Biome / Mode Selector */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
              {Object.values(BIOMES).map((b) => {
                const active = b.id === biomeId;
                return (
                  <button
                    key={b.id}
                    onClick={() => setBiomeId(b.id)}
                    style={{
                      textAlign: 'left',
                      padding: 12,
                      borderRadius: 14,
                      border: active ? '3px solid #facc15' : '2px solid #334155',
                      background: active ? '#1e293b' : '#0f172a',
                      color: '#f8fafc',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: 14 }}>{b.name}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>
                      Récord: {save.bestByBiome[b.id] || 0} m
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pre-run Linear Track of Next 5 Rivals */}
            <div
              style={{
                background: '#0f172a',
                border: '2px solid #334155',
                borderRadius: 14,
                padding: 12,
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  fontWeight: 800,
                  marginBottom: 10,
                  color: '#fde047',
                }}
              >
                <span>
                  <Trophy size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  Próximos 5 rivales en este circuito
                </span>
                <span>Tu récord: {currentBest} m</span>
              </div>

              {nextFiveRivals.length === 0 ? (
                <div style={{ fontSize: 12, color: '#86efac', textAlign: 'center', padding: 6 }}>
                  ¡Eres el #1 en este circuito!
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
                  <div
                    style={{
                      padding: '4px 8px',
                      borderRadius: 8,
                      background: '#38bdf8',
                      color: '#0f172a',
                      fontWeight: 900,
                      fontSize: 11,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Tú ({currentBest}m)
                  </div>
                  {nextFiveRivals.map((r) => (
                    <React.Fragment key={r.id}>
                      <div style={{ flex: 1, minWidth: 16, height: 3, background: '#475569' }} />
                      <div
                        style={{
                          padding: '4px 8px',
                          borderRadius: 8,
                          background: '#1e293b',
                          border: '1px solid #ef4444',
                          fontSize: 11,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.name}{' '}
                        <span style={{ color: '#fca5a5' }}>+{r.distance - currentBest}m</span>
                      </div>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>

            {/* Garage Toggle */}
            {showGarage && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  marginBottom: 16,
                }}
              >
                {UPGRADE_CONFIG.map((u) => {
                  const lvl = save.upgrades[u.key] || 1;
                  const cost = getUpgradeCost(u.key, lvl);
                  const canAfford = cost !== null && save.coins >= cost;
                  return (
                    <button
                      key={u.key}
                      onClick={() => handleBuyUpgrade(u.key)}
                      disabled={!canAfford}
                      style={{
                        textAlign: 'left',
                        padding: 10,
                        borderRadius: 12,
                        border: '2px solid #334155',
                        background: '#0f172a',
                        color: '#f8fafc',
                        cursor: canAfford ? 'pointer' : 'not-allowed',
                        opacity: cost === null ? 0.7 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13 }}>
                        <span>{u.name}</span>
                        <span style={{ color: '#38bdf8' }}>Nv.{lvl}</span>
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8', margin: '2px 0 6px' }}>
                        {u.subtitle}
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
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => setShowGarage((v) => !v)}
                style={{
                  ...actionBtnStyle,
                  flex: 1,
                  background: '#334155',
                  color: '#f8fafc',
                }}
              >
                <Wrench size={18} />
                <span>{showGarage ? 'Ocultar Garaje' : 'Garaje del Perro'}</span>
              </button>
              <button
                onClick={startRun}
                style={{
                  ...actionBtnStyle,
                  flex: 1.4,
                  background: 'linear-gradient(180deg, #22c55e, #16a34a)',
                  color: '#ffffff',
                }}
              >
                <Play size={18} />
                <span>¡CORRER!</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {screen === 'playing' && paused && (
        <div style={overlayStyle}>
          <div style={{ ...cardStyle, maxWidth: 360, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 900 }}>
              Juego en pausa
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: 13, color: '#cbd5e1' }}>
              Pulsa Escape o Continuar para seguir corriendo.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => {
                  setPaused(false);
                  setScreen('menu');
                }}
                style={{ ...actionBtnStyle, flex: 1, background: '#334155', color: '#f8fafc' }}
              >
                <span>Menú</span>
              </button>
              <button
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
      {(screen === 'gameover' || screen === 'victory') && (
        <div style={overlayStyle}>
          <div style={{ ...cardStyle, maxWidth: 460, textAlign: 'center' }}>
            <div style={{ fontSize: 38, marginBottom: 4 }}>
              {screen === 'victory' ? '🏆' : '🦴'}
            </div>
            <h2 style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 900 }}>
              {screen === 'victory' ? '¡Fase Completada!' : '¡Fin de la carrera!'}
            </h2>
            <div
              style={{
                display: 'inline-block',
                margin: '0 0 14px',
                padding: '4px 12px',
                borderRadius: 999,
                background: 'rgba(239, 68, 68, 0.2)',
                border: '1.5px solid #f87171',
                fontSize: 13,
                fontWeight: 800,
                color: '#fecaca',
              }}
            >
              {hud.reason}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <div style={statBoxStyle}>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>Distancia</div>
                <div style={{ fontSize: 20, fontWeight: 900, color: '#38bdf8' }}>
                  {hud.distance} m
                </div>
              </div>
              <div style={statBoxStyle}>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>Monedas</div>
                <div style={{ fontSize: 20, fontWeight: 900, color: '#facc15' }}>
                  +{hud.runCoins}
                </div>
              </div>
              <div style={statBoxStyle}>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>Huesos</div>
                <div style={{ fontSize: 20, fontWeight: 900, color: '#86efac' }}>
                  {hud.bones}
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#0f172a',
                border: '1.5px solid #334155',
                borderRadius: 12,
                padding: '8px 12px',
                fontSize: 12,
                fontWeight: 700,
                color: hud.nextRivalGap ? '#fca5a5' : '#86efac',
                marginBottom: 16,
              }}
            >
              {hud.nextRivalGap
                ? `Te faltaron ${hud.nextRivalGap.remaining} m para alcanzar a ${hud.nextRivalGap.name}`
                : '¡Superaste a todos los rivales de este circuito!'}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => {
                  setShowGarage(true);
                  setScreen('menu');
                }}
                style={{ ...actionBtnStyle, flex: 1, background: '#334155', color: '#f8fafc' }}
              >
                <Zap size={18} />
                <span>Garaje</span>
              </button>
              <button
                onClick={startRun}
                style={{
                  ...actionBtnStyle,
                  flex: 1.4,
                  background: 'linear-gradient(180deg, #22c55e, #16a34a)',
                  color: '#ffffff',
                }}
              >
                <RotateCcw size={18} />
                <span>Reintentar</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Portrait Lock Overlay */}
      {isMobilePortrait && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 50,
            background: 'rgba(15, 23, 42, 0.95)',
            backdropFilter: 'blur(6px)',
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
            Alan&apos;s Adventure solo se puede jugar en modo apaisado (horizontal) para que tengas control total de los pedales.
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
    border: `2.5px solid ${borderColor}`,
    borderRadius: 999,
    padding: '5px 12px',
    fontWeight: 900,
    fontSize: 15,
  };
}

const iconBtnStyle = {
  background: 'rgba(15, 23, 42, 0.85)',
  border: '2px solid #475569',
  color: '#f8fafc',
  borderRadius: 999,
  width: 38,
  height: 38,
  display: 'grid',
  placeItems: 'center',
  cursor: 'pointer',
};

const pedalStyle = {
  position: 'absolute',
  bottom: 22,
  width: 112,
  height: 76,
  borderRadius: 18,
  border: '3px solid #ffffff',
  color: '#ffffff',
  fontWeight: 900,
  fontSize: 16,
  cursor: 'pointer',
  boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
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
  padding: '64px 16px 16px',
  overflowY: 'auto',
};

const cardStyle = {
  width: '100%',
  maxWidth: 560,
  background: '#1e293b',
  border: '3px solid #475569',
  borderRadius: 22,
  padding: 20,
  boxShadow: '0 24px 50px rgba(0,0,0,0.55)',
};

const statBoxStyle = {
  background: '#0f172a',
  border: '2px solid #334155',
  borderRadius: 14,
  padding: 12,
};

const actionBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '12px 16px',
  borderRadius: 14,
  border: '2px solid rgba(255,255,255,0.2)',
  fontWeight: 900,
  fontSize: 15,
  cursor: 'pointer',
};
