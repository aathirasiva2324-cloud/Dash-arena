'use strict';

/**
 * G0321: DASH ARENA
 * Strictly 2D top-down HTML5 Canvas action survival game.
 */

const CONFIG = {
  ARENA_WIDTH: 1200,
  ARENA_HEIGHT: 760,
  ARENA_PADDING: 28,
  GRID_SIZE: 60,
  HIGH_SCORE_KEY: 'g0321_dash_arena_best',
  UNLOCKED_LEVEL_KEY: 'g0321_dash_arena_unlocked_level',

  LEVELS: {
    1: {
      badge: 'LEVEL 1 • TRAINING',
      title: 'TRAINING ARENA',
      subtitle: 'Learn 8-way movement, kinetic dashing, and dash-combo chaining without time pressure.',
      objective: 'Eliminate 5 Training Drones',
      hazards: 'Slow Chasers • Open Arena',
      difficulty: 'BEGINNER',
    },
    2: {
      badge: 'LEVEL 2 • CHALLENGE',
      title: 'NEON GAUNTLET',
      subtitle: 'Navigate moving laser barriers, rotating blockers, and temporary walls in a tighter arena.',
      objective: 'Eliminate 13 Hostile Units',
      hazards: 'Moving Barriers, Rotators & Temp Walls',
      difficulty: 'CHALLENGE',
    },
  },

  PLAYER: {
    RADIUS: 16,
    SPEED: 310,
    ACCEL: 2400,
    FRICTION: 11,
    MAX_HP: 3,
    DASH_SPEED: 1120,
    DASH_DURATION: 0.145,
    DASH_COOLDOWN: 0.85,
    DASH_BUFFER: 0.12,
    DASH_GRACE: 0.06,
    DASH_REFUND_RATIO: 0.65,
    DASH_DAMAGE: 2,
    HIT_INVULN: 1.1,
    OVERDRIVE_RADIUS: 340,
  },

  COMBO: {
    DURATION: 3.0,
    MAX_MULTIPLIER: 12,
  },

  COLORS: {
    BG: '#080c16',
    GRID: 'rgba(0, 240, 255, 0.065)',
    GRID_ACCENT: 'rgba(0, 240, 255, 0.16)',
    BORDER: '#00f0ff',
    PLAYER: '#00f0ff',
    PLAYER_CORE: '#ffffff',
    DASH_TRAIL: 'rgba(0, 240, 255, 0.45)',
    DRONE: '#ff2a85',
    DART: '#ffb800',
    GOLEM: '#ff4757',
    SENTINEL: '#a855f7',
    PROJECTILE: '#ff3b5c',
    PICKUP: '#00ff9d',
  },
};

/* ============================================================================
   1. INPUT HANDLER
   ============================================================================ */
class InputHandler {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();

    const blockedKeys = new Set([
      'Space',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]);

    window.addEventListener('keydown', (e) => {
      if (blockedKeys.has(e.code)) {
        e.preventDefault();
      }
      if (!this.down.has(e.code)) {
        this.pressed.add(e.code);
      }
      this.down.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.down.clear();
      this.pressed.clear();
    });
  }

  isDown(code) {
    return this.down.has(code);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  anyPressed(codes) {
    for (const c of codes) {
      if (this.pressed.has(c)) return true;
    }
    return false;
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;

    const len = Math.hypot(x, y);
    if (len > 0) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  endFrame() {
    this.pressed.clear();
  }
}

/* ============================================================================
   2. PROCEDURAL 2D ARCADE SOUND FX (Web Audio API)
   ============================================================================ */
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.14, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  dash() {
    this.tone(520, 160, 0.14, 'triangle', 0.16);
  }

  shatter(combo = 1) {
    const base = 280 + Math.min(combo, 10) * 35;
    this.tone(base, base * 1.8, 0.11, 'square', 0.09);
  }

  armorHit() {
    this.tone(180, 95, 0.1, 'sawtooth', 0.11);
  }

  hurt() {
    this.tone(190, 55, 0.24, 'sawtooth', 0.2);
  }

  pickup() {
    this.tone(620, 980, 0.12, 'sine', 0.12);
  }

  overdrive() {
    this.tone(140, 680, 0.32, 'sawtooth', 0.18);
    this.tone(320, 110, 0.36, 'triangle', 0.15);
  }

  waveClear() {
    this.tone(523.25, 550, 0.11, 'triangle', 0.12, 0);
    this.tone(659.25, 690, 0.11, 'triangle', 0.12, 0.08);
    this.tone(783.99, 820, 0.13, 'triangle', 0.13, 0.16);
    this.tone(1046.5, 1080, 0.24, 'sine', 0.14, 0.25);
  }
}

/* ============================================================================
   3. 2D COLLISION SYSTEM
   ============================================================================ */
const CollisionSystem = {
  circleCircle(ax, ay, ar, bx, by, br) {
    const dx = bx - ax;
    const dy = by - ay;
    const distSq = dx * dx + dy * dy;
    const minDist = ar + br;
    if (distSq >= minDist * minDist) {
      return null;
    }
    const dist = Math.sqrt(distSq) || 0.0001;
    return {
      nx: dx / dist,
      ny: dy / dist,
      overlap: minDist - dist,
    };
  },

  segmentCircle(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const closestX = x1 + t * dx;
    const closestY = y1 + t * dy;
    const distSq = (cx - closestX) ** 2 + (cy - closestY) ** 2;
    return distSq <= r * r;
  },

  resolveCircleSegment(entity, x1, y1, x2, y2, halfThick) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = ((entity.x - x1) * dx + (entity.y - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    const ex = entity.x - cx;
    const ey = entity.y - cy;
    const distSq = ex * ex + ey * ey;
    const minDist = entity.radius + halfThick;
    if (distSq >= minDist * minDist) return false;

    const dist = Math.sqrt(distSq) || 0.0001;
    const nx = ex / dist;
    const ny = ey / dist;
    const overlap = minDist - dist;
    entity.x += nx * overlap;
    entity.y += ny * overlap;

    const vn = entity.vx * nx + entity.vy * ny;
    if (vn < 0) {
      entity.vx -= vn * nx;
      entity.vy -= vn * ny;
    }
    return true;
  },

  clampToArena(entity, width, height, padding) {
    const minX = padding + entity.radius;
    const maxX = width - padding - entity.radius;
    const minY = padding + entity.radius;
    const maxY = height - padding - entity.radius;

    let hitWall = false;
    if (entity.x < minX) {
      entity.x = minX;
      if (entity.vx < 0) entity.vx = 0;
      hitWall = true;
    } else if (entity.x > maxX) {
      entity.x = maxX;
      if (entity.vx > 0) entity.vx = 0;
      hitWall = true;
    }

    if (entity.y < minY) {
      entity.y = minY;
      if (entity.vy < 0) entity.vy = 0;
      hitWall = true;
    } else if (entity.y > maxY) {
      entity.y = maxY;
      if (entity.vy > 0) entity.vy = 0;
      hitWall = true;
