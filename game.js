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
    }
    return hitWall;
  },
};

/* ============================================================================
   4. ENTITIES
   ============================================================================ */
class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = 0;
    this.vy = 0;
    this.fx = 1;
    this.fy = 0;
    this.angle = 0;
    this.animTime = 0;
    this.radius = CONFIG.PLAYER.RADIUS;

    this.hp = CONFIG.PLAYER.MAX_HP;
    this.maxHp = CONFIG.PLAYER.MAX_HP;
    this.dashCooldown = 0;
    this.dashTimer = 0;
    this.dashGraceTimer = 0;
    this.dashBufferTimer = 0;
    this.dashReadyFlash = 0;
    this.invulnTimer = 0;
    this.overdrive = 0;

    this.dashDirX = 1;
    this.dashDirY = 0;
    this.dashHitIds = new Set();
    this.dashKills = 0;
    this.trail = [];
    this.motionStreaks = [];
  }

  get isDashing() {
    return this.dashTimer > 0;
  }

  get isInvulnerable() {
    return this.dashTimer > 0 || this.dashGraceTimer > 0 || this.invulnTimer > 0;
  }

  queueDash() {
    this.dashBufferTimer = CONFIG.PLAYER.DASH_BUFFER;
  }

  tryDash(moveVec) {
    if (this.dashCooldown > 0 || this.isDashing) return false;

    if (moveVec.x !== 0 || moveVec.y !== 0) {
      this.dashDirX = moveVec.x;
      this.dashDirY = moveVec.y;
    } else {
      this.dashDirX = this.fx;
      this.dashDirY = this.fy;
    }

    this.fx = this.dashDirX;
    this.fy = this.dashDirY;
    this.angle = Math.atan2(this.fy, this.fx);
    this.dashTimer = CONFIG.PLAYER.DASH_DURATION;
    this.dashGraceTimer = CONFIG.PLAYER.DASH_DURATION + CONFIG.PLAYER.DASH_GRACE;
    this.dashCooldown = CONFIG.PLAYER.DASH_COOLDOWN;
    this.dashBufferTimer = 0;
    this.dashHitIds.clear();
    this.dashKills = 0;
    this.spawnMotionStreaks(5);
    return true;
  }

  spawnMotionStreaks(count) {
    const px = -this.dashDirY;
    const py = this.dashDirX;
    for (let i = 0; i < count; i++) {
      const lateral = (Math.random() - 0.5) * (this.radius * 2.1);
      this.motionStreaks.push({
        x: this.x + px * lateral,
        y: this.y + py * lateral,
        dx: this.dashDirX,
        dy: this.dashDirY,
        len: 28 + Math.random() * 34,
        life: 0.16,
        maxLife: 0.16,
      });
    }
  }

  refundDash() {
    const wasOnCooldown = this.dashCooldown > 0;
    const refund = CONFIG.PLAYER.DASH_COOLDOWN * CONFIG.PLAYER.DASH_REFUND_RATIO;
    this.dashCooldown = Math.max(0, this.dashCooldown - refund);
    if (wasOnCooldown && this.dashCooldown === 0) {
      this.dashReadyFlash = 0.28;
    }
  }

  update(dt, moveVec) {
    this.prevX = this.x;
    this.prevY = this.y;
    this.animTime += dt;

    if (this.dashBufferTimer > 0) {
      this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);
    }
    if (this.dashGraceTimer > 0) {
      this.dashGraceTimer = Math.max(0, this.dashGraceTimer - dt);
    }
    if (this.dashReadyFlash > 0) {
      this.dashReadyFlash = Math.max(0, this.dashReadyFlash - dt);
    }

    if (this.dashCooldown > 0) {
      this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      if (this.dashCooldown === 0) {
        this.dashReadyFlash = 0.28;
      }
    }
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    if (this.isDashing) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.vx = this.dashDirX * CONFIG.PLAYER.DASH_SPEED;
      this.vy = this.dashDirY * CONFIG.PLAYER.DASH_SPEED;
      this.trail.push({
        x: this.x,
        y: this.y,
        angle: this.angle,
        life: 0.24,
        maxLife: 0.24,
      });
      this.spawnMotionStreaks(2);
    } else {
      if (moveVec.x !== 0 || moveVec.y !== 0) {
        // Smooth acceleration toward input direction
        this.vx += moveVec.x * CONFIG.PLAYER.ACCEL * dt;
        this.vy += moveVec.y * CONFIG.PLAYER.ACCEL * dt;
        this.fx = moveVec.x;
        this.fy = moveVec.y;
      } else {
        // Smooth exponential deceleration when no directional key is held
        const decelFactor = Math.exp(-CONFIG.PLAYER.FRICTION * dt);
        this.vx *= decelFactor;
        this.vy *= decelFactor;
        if (Math.hypot(this.vx, this.vy) < 4) {
          this.vx = 0;
          this.vy = 0;
        }
      }

      // Apply light directional drag even while accelerating for tight cornering
      const turnDrag = Math.exp(-3.2 * dt);
      this.vx *= turnDrag;
      this.vy *= turnDrag;

      const speed = Math.hypot(this.vx, this.vy);
      if (speed > CONFIG.PLAYER.SPEED) {
        const scale = CONFIG.PLAYER.SPEED / speed;
        this.vx *= scale;
        this.vy *= scale;
      }

      // Smoothly rotate ship toward facing direction
      const targetAngle = Math.atan2(this.fy, this.fx);
      let diff = targetAngle - this.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.angle += diff * Math.min(1, dt * 16);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt;
      if (this.trail[i].life <= 0) {
        this.trail.splice(i, 1);
      }
    }

    for (let i = this.motionStreaks.length - 1; i >= 0; i--) {
      this.motionStreaks[i].life -= dt;
      if (this.motionStreaks[i].life <= 0) {
        this.motionStreaks.splice(i, 1);
      }
    }
  }

  draw(ctx) {
    // Motion-blur speed streaks during & right after dash
    if (this.motionStreaks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const s of this.motionStreaks) {
        const ratio = s.life / s.maxLife;
        ctx.strokeStyle = `rgba(0, 240, 255, ${(ratio * 0.55).toFixed(3)})`;
        ctx.lineWidth = 2.2 * ratio + 0.5;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.dx * s.len, s.y - s.dy * s.len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Glowing dash ribbon & afterimages
    if (this.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 1; i < this.trail.length; i++) {
        const a = this.trail[i - 1];
        const b = this.trail[i];
        const ratio = b.life / b.maxLife;
        ctx.strokeStyle = `rgba(0, 240, 255, ${(ratio * 0.42).toFixed(3)})`;
        ctx.lineWidth = this.radius * 1.15 * ratio;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const ghost of this.trail) {
      const alpha = (ghost.life / ghost.maxLife) * 0.5;
      ctx.save();
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(ghost.angle);
      ctx.fillStyle = `rgba(120, 248, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(this.radius + 7, 0);
      ctx.lineTo(-this.radius + 2, -this.radius * 0.85);
      ctx.lineTo(-this.radius * 0.4, 0);
      ctx.lineTo(-this.radius + 2, this.radius * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // In-world dash cooldown arc & ready flash around player
    if (this.dashCooldown > 0) {
      const readyRatio = 1 - this.dashCooldown / CONFIG.PLAYER.DASH_COOLDOWN;
      const arcR = this.radius + 11;
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.18)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(this.x, this.y, arcR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0, 240, 255, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(this.x, this.y, arcR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * readyRatio);
      ctx.stroke();
      ctx.restore();
    } else if (this.dashReadyFlash > 0) {
      const flashRatio = this.dashReadyFlash / 0.28;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${(flashRatio * 0.8).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 12 + (1 - flashRatio) * 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Blink when invulnerable from damage
    if (this.invulnTimer > 0 && !this.isDashing && Math.floor(this.invulnTimer * 18) % 2 === 0) {
      return;
    }

    const speed = Math.hypot(this.vx, this.vy);
    const speedRatio = Math.min(1, speed / CONFIG.PLAYER.SPEED);
    const idlePulse = Math.sin(this.animTime * 4.5);

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    // Subtle velocity stretch & wing sweep animation
    const stretchX = this.isDashing ? 1.18 : 1 + speedRatio * 0.08;
    const stretchY = this.isDashing ? 0.86 : 1 - speedRatio * 0.05;
    ctx.scale(stretchX, stretchY);

    // Animated twin-plume plasma thrusters when moving or dashing
    if (speed > 20 || this.isDashing) {
      const flicker = Math.sin(this.animTime * 48) * 3;
      const flameLen = (this.isDashing ? 22 : 6 + speedRatio * 10) + flicker;
      ctx.fillStyle = this.isDashing ? 'rgba(255, 255, 255, 0.92)' : 'rgba(0, 240, 255, 0.8)';

      // Left & right twin thruster plumes
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-this.radius * 0.48, side * 3);
        ctx.lineTo(-this.radius - flameLen, side * 5.5);
        ctx.lineTo(-this.radius * 0.48, side * 8);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Soft readability halo (breathes gently when idle)
    const haloRadius = this.radius + 9 + idlePulse * 1.4;
    ctx.fillStyle = this.isDashing ? 'rgba(0, 240, 255, 0.32)' : 'rgba(0, 240, 255, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // Outer shield arc / ring
    ctx.strokeStyle = this.isDashing ? '#ffffff' : 'rgba(0, 240, 255, 0.85)';
    ctx.lineWidth = this.isDashing ? 3 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius + (this.isDashing ? 5 : 2.5 + idlePulse * 0.6), 0, Math.PI * 2);
    ctx.stroke();

    // Kinetic dash nose cone when dashing
    if (this.isDashing) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(4, 0, this.radius + 7, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
    }

    // Main 2D Interceptor Hull
    const wingSweep = speedRatio * 2.5;
    ctx.fillStyle = this.isDashing ? '#ffffff' : CONFIG.COLORS.PLAYER;
    ctx.strokeStyle = '#040812';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(this.radius + 7, 0);
    ctx.lineTo(-this.radius + 2 - wingSweep, -this.radius * 0.88);
    ctx.lineTo(-this.radius * 0.38, -this.radius * 0.32);
    ctx.lineTo(-this.radius * 0.55, 0);
    ctx.lineTo(-this.radius * 0.38, this.radius * 0.32);
    ctx.lineTo(-this.radius + 2 - wingSweep, this.radius * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wing accent fins
    ctx.strokeStyle = '#c4fcff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(this.radius * 0.45, 0);
    ctx.lineTo(-this.radius * 0.55, -this.radius * 0.5);
    ctx.moveTo(this.radius * 0.45, 0);
    ctx.lineTo(-this.radius * 0.55, this.radius * 0.5);
    ctx.stroke();

    // Dark cockpit visor for sharp silhouette contrast
    ctx.fillStyle = '#061428';
    ctx.beginPath();
    ctx.ellipse(3, 0, 5.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing reactor core
    ctx.fillStyle = CONFIG.COLORS.PLAYER_CORE;
    ctx.beginPath();
    ctx.arc(2, 0, 2.5 + idlePulse * 0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

let nextEnemyId = 1;

class Enemy {
  constructor(type, x, y, wave) {
    this.id = nextEnemyId++;
    this.type = type;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.animTime = Math.random() * 6.28;
    this.hitFlash = 0;
    this.mass = 1;

    const waveBoost = 1 + (wave - 1) * 0.085;

    if (type === 'drone') {
      // Basic chaser: slow in Level 1 training, steady in Wave 2+
      this.radius = 14;
      this.hp = 1;
      this.maxHp = 1;
      this.speed = wave === 1 ? 92 : 148 * waveBoost;
      this.damage = 16;
      this.score = 100;
      this.color = CONFIG.COLORS.DRONE;
    } else if (type === 'dart') {
      // Faster interceptor: leads player velocity & telegraphs lunges
      this.radius = 12;
      this.hp = 1;
      this.maxHp = 1;
      this.speed = 195 * waveBoost;
      this.damage = 20;
      this.score = 150;
      this.color = CONFIG.COLORS.DART;
      this.state = 'intercept';
      this.stateTimer = 1.0 + Math.random() * 0.7;
      this.lungeX = 0;
      this.lungeY = 0;
    } else if (type === 'golem') {
      // Slower armored blocker: heavy mass, blocks movement paths
      this.radius = 26;
      this.hp = 3;
      this.maxHp = 3;
      this.mass = 4;
      this.speed = 84 * Math.min(waveBoost, 1.4);
      this.damage = 24;
      this.score = 280;
      this.color = CONFIG.COLORS.GOLEM;
    } else if (type === 'sentinel') {
      // Ranged orbiter: strafes at range and fires readable bolts
      this.radius = 16;
      this.hp = 1;
      this.maxHp = 1;
      this.speed = 125 * waveBoost;
      this.damage = 15;
      this.score = 190;
      this.color = CONFIG.COLORS.SENTINEL;
      this.fireTimer = 1.4 + Math.random() * 1.0;
      this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    }
  }

  update(dt, player, game) {
    this.animTime += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    if (this.type === 'drone' || this.type === 'golem') {
      this.vx = nx * this.speed;
      this.vy = ny * this.speed;
      this.angle = Math.atan2(ny, nx);
    } else if (this.type === 'dart') {
      this.stateTimer -= dt;
      // Predictive interception point based on player velocity
      const leadTime = Math.min(0.55, dist / 520);
      const aimX = player.x + player.vx * leadTime - this.x;
      const aimY = player.y + player.vy * leadTime - this.y;
      const aimDist = Math.hypot(aimX, aimY) || 1;
      const ix = aimX / aimDist;
      const iy = aimY / aimDist;

      if (this.state === 'intercept') {
        this.vx = ix * this.speed;
        this.vy = iy * this.speed;
        this.angle = Math.atan2(iy, ix);
        if (this.stateTimer <= 0 && dist < 350) {
          this.state = 'telegraph';
          this.stateTimer = 0.45;
          this.lungeX = ix;
          this.lungeY = iy;
          this.vx = 0;
          this.vy = 0;
        }
      } else if (this.state === 'telegraph') {
        this.vx = 0;
        this.vy = 0;
        this.angle = Math.atan2(this.lungeY, this.lungeX);
        if (this.stateTimer <= 0) {
          this.state = 'lunge';
          this.stateTimer = 0.32;
          this.vx = this.lungeX * 500;
          this.vy = this.lungeY * 500;
        }
      } else if (this.state === 'lunge') {
        if (this.stateTimer <= 0) {
          this.state = 'intercept';
          this.stateTimer = 1.25 + Math.random() * 0.65;
        }
      }
    } else if (this.type === 'sentinel') {
      const preferred = 270;
      let radial = 0;
      if (dist > preferred + 40) radial = 1;
      else if (dist < preferred - 40) radial = -0.8;

      const tx = -ny * this.strafeDir;
      const ty = nx * this.strafeDir;

      this.vx = (nx * radial + tx * 0.85) * this.speed;
      this.vy = (ny * radial + ty * 0.85) * this.speed;
      this.angle = Math.atan2(ny, nx);

      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = Math.max(1.15, 2.2 - game.wave * 0.07);
        const baseAngle = Math.atan2(ny, nx);
        if (game.wave >= 2) {
          // Level 2+ twin-bolt spread pattern
          for (const offset of [-0.16, 0.16]) {
            const a = baseAngle + offset;
            game.spawnProjectile(
              this.x + Math.cos(a) * 18,
              this.y + Math.sin(a) * 18,
              Math.cos(a) * 285,
              Math.sin(a) * 285
            );
          }
        } else {
          game.spawnProjectile(this.x + nx * 18, this.y + ny * 18, nx * 270, ny * 270);
        }
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  draw(ctx) {
    const pulse = Math.sin(this.animTime * 6);
    ctx.save();
    ctx.translate(this.x, this.y);

    // Readable lunge telegraph: shrinking lock ring + dashed aim line
    if (this.type === 'dart' && this.state === 'telegraph') {
      const ratio = this.stateTimer / 0.45;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(this.lungeX * 150, this.lungeY * 150);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 184, 0, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 12 * ratio, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle dark halo for instant readability over neon floor patterns
    ctx.fillStyle = 'rgba(4, 7, 15, 0.74)';
    ctx.beginPath();
    ctx.arc(0, 0, this.radius + 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.angle);
    const fill = this.hitFlash > 0 ? '#ffffff' : this.color;
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;

    if (this.type === 'drone') {
      const wingBreath = 1 + pulse * 0.08;
      ctx.beginPath();
      ctx.moveTo(this.radius + 3, 0);
      ctx.lineTo(0, -this.radius * 0.85 * wingBreath);
      ctx.lineTo(-this.radius, 0);
      ctx.lineTo(0, this.radius * 0.85 * wingBreath);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner core eye
      ctx.fillStyle = '#080c16';
      ctx.beginPath();
      ctx.arc(2, 0, 4 + pulse * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.type === 'dart') {
      // Thruster flicker during intercept/lunge
      const flame = this.state === 'lunge' ? 14 : 5 + pulse * 2;
      if (this.state !== 'telegraph') {
        ctx.fillStyle = 'rgba(255, 220, 120, 0.85)';
        ctx.beginPath();
        ctx.moveTo(-this.radius * 0.4, -3);
        ctx.lineTo(-this.radius - flame, 0);
        ctx.lineTo(-this.radius * 0.4, 3);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(this.radius + 6, 0);
      ctx.lineTo(-this.radius, -this.radius * 0.78);
      ctx.lineTo(-this.radius * 0.35, 0);
      ctx.lineTo(-this.radius, this.radius * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.type === 'golem') {
      // Slowly rotating outer armor ring
      ctx.save();
      ctx.rotate(this.animTime * 0.6);
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = Math.cos(a) * this.radius;
        const py = Math.sin(a) * this.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner hexagonal plate
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = Math.cos(a) * (this.radius * 0.62);
        const py = Math.sin(a) * (this.radius * 0.62);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Armor pip indicators (stay upright)
      ctx.rotate(-this.angle);
      for (let i = 0; i < this.maxHp; i++) {
        ctx.fillStyle = i < this.hp ? '#ffffff' : 'rgba(0,0,0,0.55)';
        ctx.fillRect(-10 + i * 8, -3, 5, 6);
      }
    } else if (this.type === 'sentinel') {
      // Charge glow right before firing
      if (this.fireTimer < 0.35) {
        ctx.strokeStyle = 'rgba(255, 59, 92, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, this.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Emitter prongs
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(this.radius - 3, -3, 6, 6);

      ctx.fillStyle = '#080c16';
      ctx.beginPath();
      ctx.arc(0, 0, this.radius * 0.46, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d8b4fe';
      ctx.beginPath();
      ctx.arc(0, 0, 3 + pulse * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/* ============================================================================
   5. MAIN GAME ENGINE
   ============================================================================ */
class DashArenaGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.stage = document.getElementById('stage');

    this.input = new InputHandler();
    this.sfx = new SoundFX();

    // UI elements
    this.ui = {
      score: document.getElementById('hud-score'),
      combo: document.getElementById('hud-combo'),
      comboBar: document.getElementById('hud-combo-bar'),
      wave: document.getElementById('hud-wave'),
      enemies: document.getElementById('hud-enemies'),
      time: document.getElementById('hud-time'),
      best: document.getElementById('hud-best'),
      hpText: document.getElementById('hud-hp-text'),
      hpUnits: Array.from(document.querySelectorAll('#hud-hearts .hp-unit')),
      dashText: document.getElementById('hud-dash-text'),
      dashBar: document.getElementById('hud-dash-bar'),
      odText: document.getElementById('hud-od-text'),
      odBar: document.getElementById('hud-od-bar'),
      btnMute: document.getElementById('btn-mute'),
      btnMenuSound: document.getElementById('btn-menu-sound'),
      btnSetSfx: document.getElementById('btn-set-sfx'),
      btnSetShake: document.getElementById('btn-set-shake'),
      btnPause: document.getElementById('btn-pause'),
      overlayStart: document.getElementById('overlay-start'),
      overlayHowto: document.getElementById('overlay-howto'),
      overlaySettings: document.getElementById('overlay-settings'),
      overlayLevelIntro: document.getElementById('overlay-level-intro'),
      overlayLevelComplete: document.getElementById('overlay-level-complete'),
      overlayPause: document.getElementById('overlay-pause'),
      overlayGameOver: document.getElementById('overlay-gameover'),
      btnSelectL1: document.getElementById('btn-select-l1'),
      btnSelectL2: document.getElementById('btn-select-l2'),
      l2Status: document.getElementById('l2-status'),
      introBadge: document.getElementById('intro-badge'),
      introTitle: document.getElementById('intro-title'),
      introSubtitle: document.getElementById('intro-subtitle'),
      introObjective: document.getElementById('intro-objective'),
      introHazards: document.getElementById('intro-hazards'),
      introDiff: document.getElementById('intro-diff'),
      lcBadge: document.getElementById('lc-badge'),
      lcTitle: document.getElementById('lc-title'),
      lcSubtitle: document.getElementById('lc-subtitle'),
      lcScore: document.getElementById('lc-score'),
      lcTime: document.getElementById('lc-time'),
      lcCombo: document.getElementById('lc-combo'),
      lcKills: document.getElementById('lc-kills'),
      btnNextLevel: document.getElementById('btn-next-level'),
      goScore: document.getElementById('go-score'),
      goBest: document.getElementById('go-best'),
      goWave: document.getElementById('go-wave'),
      goCombo: document.getElementById('go-combo'),
      goKills: document.getElementById('go-kills'),
      goTime: document.getElementById('go-time'),
    };

    this.state = 'start'; // 'start' | 'howto' | 'settings' | 'level_intro' | 'playing' | 'level_complete' | 'paused' | 'gameover'
    this.highScore = this.loadHighScore();
    this.unlockedLevel = this.loadUnlockedLevel();
    this.screenShakeEnabled = true;
    this.selectedLevel = 1;
    this.pendingLevel = 1;
    this.completedLevel = 1;
    this.transitionTimer = 0;
    this.ui.best.textContent = this.highScore.toLocaleString();

    this.dpr = 1;
    this.renderScale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.visualTime = 0;
    this.borderPulse = 0;
    this.floorCanvas = this.createArenaFloorCache();
    this.ambientMotes = this.createAmbientMotes(28);

    this.resetRunState();
    this.bindUI();
    this.syncLevelSelectUI();
    this.handleResize();

    window.addEventListener('resize', () => this.handleResize());
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.handleResize()).observe(this.stage);
    }

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  loadHighScore() {
    try {
      return Number(localStorage.getItem(CONFIG.HIGH_SCORE_KEY)) || 0;
    } catch {
      return 0;
    }
  }

  saveHighScore(val) {
    try {
      localStorage.setItem(CONFIG.HIGH_SCORE_KEY, String(val));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  loadUnlockedLevel() {
    try {
      const saved = Number(localStorage.getItem(CONFIG.UNLOCKED_LEVEL_KEY));
      return saved >= 2 ? 2 : 1;
    } catch {
      return 1;
    }
  }

  saveUnlockedLevel(levelNum) {
    try {
      localStorage.setItem(CONFIG.UNLOCKED_LEVEL_KEY, String(levelNum));
    } catch {
      // Ignore storage errors
    }
  }

  syncLevelSelectUI() {
    const l2Unlocked = this.unlockedLevel >= 2;
    this.ui.btnSelectL2.disabled = !l2Unlocked;
    this.ui.btnSelectL2.classList.toggle('locked', !l2Unlocked);
    this.ui.l2Status.textContent = l2Unlocked ? 'LEVEL 2 • UNLOCKED' : 'LEVEL 2 • LOCKED';

    if (!l2Unlocked && this.selectedLevel > 1) {
      this.selectedLevel = 1;
    }
    this.ui.btnSelectL1.classList.toggle('active', this.selectedLevel === 1);
    this.ui.btnSelectL2.classList.toggle('active', this.selectedLevel === 2);
  }

  selectLevel(levelNum) {
    if (levelNum === 2 && this.unlockedLevel < 2) return;
    this.selectedLevel = levelNum;
    this.syncLevelSelectUI();
  }

  bindUI() {
    this.ui.btnSelectL1.addEventListener('click', () => this.selectLevel(1));
    this.ui.btnSelectL2.addEventListener('click', () => this.selectLevel(2));
    document.getElementById('btn-start').addEventListener('click', () => this.showLevelIntro(this.selectedLevel, true));
    document.getElementById('btn-how-to-play').addEventListener('click', () => {
      this.state = 'howto';
      this.syncOverlays();
    });
    document.getElementById('btn-howto-back').addEventListener('click', () => {
      this.state = 'start';
      this.syncOverlays();
    });
    document.getElementById('btn-settings').addEventListener('click', () => {
      this.state = 'settings';
      this.syncOverlays();
    });
    document.getElementById('btn-settings-back').addEventListener('click', () => {
      this.state = 'start';
      this.syncOverlays();
    });
    this.ui.btnMenuSound.addEventListener('click', () => this.toggleMute());
    this.ui.btnSetSfx.addEventListener('click', () => this.toggleMute());
    this.ui.btnSetShake.addEventListener('click', () => this.toggleScreenShake());
    document.getElementById('btn-reset-progress').addEventListener('click', () => this.resetSavedProgress());
    document.getElementById('btn-deploy').addEventListener('click', () => this.deployPendingLevel());
    this.ui.btnNextLevel.addEventListener('click', () => this.advanceFromLevelComplete());
    document.getElementById('btn-replay-level').addEventListener('click', () => this.showLevelIntro(this.completedLevel, true));
    document.getElementById('btn-menu-lc').addEventListener('click', () => this.returnToMainMenu());
    document.getElementById('btn-menu-pause').addEventListener('click', () => this.returnToMainMenu());
    document.getElementById('btn-menu-go').addEventListener('click', () => this.returnToMainMenu());
    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-restart-pause').addEventListener('click', () => this.restartCurrentLevel());
    document.getElementById('btn-restart').addEventListener('click', () => this.restartCurrentLevel());
    this.ui.btnPause.addEventListener('click', () => this.togglePause());
    this.ui.btnMute.addEventListener('click', () => this.toggleMute());
  }

  handleResize() {
    const rect = this.stage.getBoundingClientRect();
    const w = Math.max(320, rect.width);
    const h = Math.max(240, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);

    const scaleX = w / CONFIG.ARENA_WIDTH;
    const scaleY = h / CONFIG.ARENA_HEIGHT;
    this.renderScale = Math.min(scaleX, scaleY);
    this.offsetX = (w - CONFIG.ARENA_WIDTH * this.renderScale) * 0.5;
    this.offsetY = (h - CONFIG.ARENA_HEIGHT * this.renderScale) * 0.5;
  }

  resetRunState() {
    this.player = new Player(CONFIG.ARENA_WIDTH * 0.5, CONFIG.ARENA_HEIGHT * 0.5);
    this.enemies = [];
    this.spawns = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.rings = [];
    this.slashLines = [];
    this.deathEchoes = [];
    this.obstacles = [];
    this.rotators = [];
    this.tempWalls = [];
    this.texts = [];

    this.score = 0;
    this.wave = 1;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.kills = 0;
    this.elapsed = 0;
    this.shake = 0;
    this.hitStopTimer = 0;
    this.damageFlashTimer = 0;
    this.borderPulse = 0;
    this.transitionTimer = 0;
    this.waveBannerTimer = 0;
    this.waveQueue = [];
    this.spawnTimer = 0;
    this.tutorialMoved = false;
    this.tutorialDashed = false;
  }

  showLevelIntro(levelNum, resetRun = false) {
    if (resetRun) {
      this.resetRunState();
    }
    this.pendingLevel = levelNum;
    const meta = CONFIG.LEVELS[levelNum] || {
      badge: `WAVE ${levelNum} • ENDLESS`,
      title: 'ENDLESS SURVIVAL',
      subtitle: 'Maximum intensity arena survival.',
      objective: `Clear Wave ${levelNum} Hostiles`,
      hazards: 'All Hazards & Elite Enemies',
      difficulty: 'EXTREME',
    };

    this.ui.introBadge.textContent = meta.badge;
    this.ui.introTitle.textContent = meta.title;
    this.ui.introSubtitle.textContent = meta.subtitle;
    this.ui.introObjective.textContent = meta.objective;
    this.ui.introHazards.textContent = meta.hazards;
    this.ui.introDiff.textContent = meta.difficulty;

    this.state = 'level_intro';
    this.syncOverlays();
  }

  deployPendingLevel() {
    this.state = 'playing';
    this.transitionTimer = 0.55;
    this.lastTime = performance.now();
    this.ui.btnPause.textContent = 'PAUSE';
    this.syncOverlays();
    this.startWave(this.pendingLevel);
    this.updateHUD();
  }

  returnToMainMenu() {
    this.state = 'start';
    this.ui.btnPause.textContent = 'PAUSE';
    this.syncLevelSelectUI();
    this.syncOverlays();
  }

  spawnVictoryCelebration() {
    const colors = ['#00ff9d', '#00f0ff', '#ffb800', '#ff2a85'];
    for (let i = 0; i < 4; i++) {
      const fx = 220 + Math.random() * (CONFIG.ARENA_WIDTH - 440);
      const fy = 150 + Math.random() * (CONFIG.ARENA_HEIGHT - 300);
      const c = colors[i % colors.length];
      this.spawnParticles(fx, fy, c, 24, 300);
      this.spawnRing(fx, fy, 110, c, 0.45);
    }
  }

  completeLevel(levelNum) {
    this.completedLevel = levelNum;
    if (levelNum === 1 && this.unlockedLevel < 2) {
      this.unlockedLevel = 2;
      this.saveUnlockedLevel(2);
      this.syncLevelSelectUI();
    }

    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.saveHighScore(this.highScore);
    }

    if (levelNum === 1) {
      this.ui.lcBadge.textContent = 'LEVEL 1 CLEARED';
      this.ui.lcTitle.textContent = 'TRAINING COMPLETE';
      this.ui.lcSubtitle.textContent = 'Level 2: Neon Gauntlet is now unlocked and saved!';
      this.ui.btnNextLevel.textContent = 'NEXT: LEVEL 2 [ENTER]';
    } else {
      this.ui.lcBadge.textContent = 'LEVEL 2 CLEARED';
      this.ui.lcTitle.textContent = 'NEON GAUNTLET CONQUERED';
      this.ui.lcSubtitle.textContent = 'All core levels completed! Continue into Endless Survival or replay.';
      this.ui.btnNextLevel.textContent = 'ENDLESS WAVE 3 [ENTER]';
    }

    const mins = Math.floor(this.elapsed / 60);
    const secs = Math.floor(this.elapsed % 60);
    this.ui.lcScore.textContent = this.score.toLocaleString();
    this.ui.lcTime.textContent = levelNum === 1 ? 'TRAINING' : `${mins}:${String(secs).padStart(2, '0')}`;
    this.ui.lcCombo.textContent = `x${this.maxCombo}`;
    this.ui.lcKills.textContent = String(this.kills);

    this.spawnVictoryCelebration();
    this.state = 'level_complete';
    this.syncOverlays();
  }

  advanceFromLevelComplete() {
    const nextWave = this.completedLevel + 1;
    if (nextWave === 2) {
      this.selectedLevel = 2;
      this.syncLevelSelectUI();
    }
    // Reset player position to center & restore integrity for next level
    this.player.x = CONFIG.ARENA_WIDTH * 0.5;
    this.player.y = CONFIG.ARENA_HEIGHT * 0.5;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.hp = this.player.maxHp;
    this.projectiles = [];
    this.pickups = [];
    this.showLevelIntro(nextWave, false);
  }

  startNewRun() {
    this.showLevelIntro(this.selectedLevel, true);
  }

  restartCurrentLevel() {
    const levelToStart =
      this.state === 'paused' || this.state === 'gameover'
        ? (this.wave <= 2 ? this.wave : 2)
        : this.selectedLevel;
    this.resetRunState();
    this.state = 'playing';
    this.transitionTimer = 0.55;
    this.lastTime = performance.now();
    this.ui.btnPause.textContent = 'PAUSE';
    this.syncOverlays();
    this.startWave(levelToStart);
    this.updateHUD();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.input.down.clear();
      this.ui.btnPause.textContent = 'RESUME';
      this.syncOverlays();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.input.down.clear();
      this.lastTime = performance.now();
      this.ui.btnPause.textContent = 'PAUSE';
      this.syncOverlays();
    }
  }

  toggleMute() {
    this.sfx.muted = !this.sfx.muted;
    const on = !this.sfx.muted;
    this.ui.btnMute.textContent = on ? 'SFX: ON' : 'SFX: OFF';
    this.ui.btnMute.classList.toggle('muted', !on);
    this.ui.btnMenuSound.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
    this.ui.btnSetSfx.textContent = on ? 'ON' : 'OFF';
    this.ui.btnSetSfx.classList.toggle('muted', !on);
  }

  toggleScreenShake() {
    this.screenShakeEnabled = !this.screenShakeEnabled;
    this.ui.btnSetShake.textContent = this.screenShakeEnabled ? 'ON' : 'OFF';
    this.ui.btnSetShake.classList.toggle('muted', !this.screenShakeEnabled);
    if (!this.screenShakeEnabled) this.shake = 0;
  }

  resetSavedProgress() {
    this.highScore = 0;
    this.unlockedLevel = 1;
    this.selectedLevel = 1;
    this.saveHighScore(0);
    this.saveUnlockedLevel(1);
    this.ui.best.textContent = '0';
    this.syncLevelSelectUI();
  }

  syncOverlays() {
    this.ui.overlayStart.classList.toggle('active', this.state === 'start');
    this.ui.overlayHowto.classList.toggle('active', this.state === 'howto');
    this.ui.overlaySettings.classList.toggle('active', this.state === 'settings');
    this.ui.overlayLevelIntro.classList.toggle('active', this.state === 'level_intro');
    this.ui.overlayLevelComplete.classList.toggle('active', this.state === 'level_complete');
    this.ui.overlayPause.classList.toggle('active', this.state === 'paused');
    this.ui.overlayGameOver.classList.toggle('active', this.state === 'gameover');
  }

  getArenaPadding() {
    if (this.wave <= 1) return CONFIG.ARENA_PADDING;
    if (this.wave === 2) return 68;
    return 78;
  }

  setupArenaHazards(waveNum) {
    this.obstacles = [];
    this.rotators = [];
    this.tempWalls = [];
    if (waveNum < 2) return;

    const cx = CONFIG.ARENA_WIDTH * 0.5;
    const cy = CONFIG.ARENA_HEIGHT * 0.5;

    // Vertical & horizontal moving laser-shield barriers
    const moveSpeed = 1.45 + (waveNum - 2) * 0.15;
    this.obstacles.push(
      {
        baseX: 300,
        baseY: cy,
        axis: 'y',
        range: 130,
        speed: moveSpeed,
        phase: 0,
        halfLen: 52,
        halfThick: 8,
        x1: 300,
        y1: cy - 52,
        x2: 300,
        y2: cy + 52,
      },
      {
        baseX: CONFIG.ARENA_WIDTH - 300,
        baseY: cy,
        axis: 'y',
        range: 130,
        speed: moveSpeed,
        phase: Math.PI,
        halfLen: 52,
        halfThick: 8,
        x1: CONFIG.ARENA_WIDTH - 300,
        y1: cy - 52,
        x2: CONFIG.ARENA_WIDTH - 300,
        y2: cy + 52,
      },
      {
        baseX: cx,
        baseY: 185,
        axis: 'x',
        range: 185,
        speed: moveSpeed * 0.9,
        phase: 0.5,
        halfLen: 56,
        halfThick: 8,
        x1: cx - 56,
        y1: 185,
        x2: cx + 56,
        y2: 185,
      },
      {
        baseX: cx,
        baseY: CONFIG.ARENA_HEIGHT - 185,
        axis: 'x',
        range: 185,
        speed: moveSpeed * 0.9,
        phase: Math.PI + 0.5,
        halfLen: 56,
        halfThick: 8,
        x1: cx - 56,
        y1: CONFIG.ARENA_HEIGHT - 185,
        x2: cx + 56,
        y2: CONFIG.ARENA_HEIGHT - 185,
      }
    );

    // Central rotating energy blocker
    this.rotators.push({
      x: cx,
      y: cy,
      angle: 0,
      angVel: 0.85 + Math.min(0.45, (waveNum - 2) * 0.12),
      armLen: 112,
      halfThick: 8,
      arms: waveNum >= 3 ? 4 : 2,
    });

    // Temporary blocking walls with predictable warning -> active -> cooldown cycle
    this.tempWalls.push(
      {
        x1: 430,
        y1: cy - 95,
        x2: 430,
        y2: cy + 95,
        halfThick: 9,
        cycleTimer: 2.0,
        warnDur: 1.6,
        activeDur: 3.4,
        coolDur: 2.6,
      },
      {
        x1: CONFIG.ARENA_WIDTH - 430,
        y1: cy - 95,
        x2: CONFIG.ARENA_WIDTH - 430,
        y2: cy + 95,
        halfThick: 9,
        cycleTimer: 2.0,
        warnDur: 1.6,
        activeDur: 3.4,
        coolDur: 2.6,
      }
    );
  }

  startWave(waveNum) {
    this.wave = waveNum;
    this.waveBannerTimer = 2.0;
    this.waveQueue = [];
    this.setupArenaHazards(waveNum);

    if (waveNum === 1) {
      // Level 1: Beginner-friendly training arena with 5 slow drones
      this.waveQueue = ['drone', 'drone', 'drone', 'drone', 'drone'];
      this.spawnTimer = 0.2;
      return;
    }

    const total = 7 + waveNum * 3;
    for (let i = 0; i < total; i++) {
      const roll = Math.random();
      let type = 'drone';
      if (i === 2) type = 'dart';
      else if (i === 4) type = 'golem';
      else if (roll > 0.68) type = 'dart';
      if (roll > 0.82) type = 'sentinel';
      if (waveNum >= 3 && roll > 0.9) type = 'golem';
      this.waveQueue.push(type);
    }

    this.spawnTimer = 0.2;
  }

  getMaxActiveEnemies() {
    if (this.wave <= 1) return 5;
    return 7 + Math.min(8, (this.wave - 1) * 2);
  }

  queueEnemySpawn(type) {
    const pad = this.getArenaPadding() + 34;
    let bestX = pad;
    let bestY = pad;
    let bestScore = -1;

    for (let attempt = 0; attempt < 24; attempt++) {
      const x = pad + Math.random() * (CONFIG.ARENA_WIDTH - pad * 2);
      const y = pad + Math.random() * (CONFIG.ARENA_HEIGHT - pad * 2);
      const playerDist = Math.hypot(x - this.player.x, y - this.player.y);
      if (playerDist < 210) continue;

      const clearOfRotator = this.rotators.length === 0 || Math.hypot(x - 600, y - 380) > 135;
      const clearOfObstacles = this.obstacles.every((ob) => Math.abs(x - ob.baseX) > 36);
      if (!clearOfRotator || !clearOfObstacles) continue;

      let minEntityDist = Infinity;
      for (const e of this.enemies) {
        minEntityDist = Math.min(minEntityDist, Math.hypot(x - e.x, y - e.y));
      }
      for (const s of this.spawns) {
        minEntityDist = Math.min(minEntityDist, Math.hypot(x - s.x, y - s.y));
      }

      const candidateScore = Math.min(playerDist, 320) + Math.min(minEntityDist, 120);
      if (candidateScore > bestScore) {
        bestScore = candidateScore;
        bestX = x;
        bestY = y;
      }
      if (minEntityDist > 64 && playerDist > 240) break;
    }

    // Fallback: if all random samples were near player, pick farthest corner
    if (bestScore < 0) {
      const corners = [
        [pad, pad],
        [CONFIG.ARENA_WIDTH - pad, pad],
        [pad, CONFIG.ARENA_HEIGHT - pad],
        [CONFIG.ARENA_WIDTH - pad, CONFIG.ARENA_HEIGHT - pad],
      ];
      let maxD = -1;
      for (const [cx, cy] of corners) {
        const d = Math.hypot(cx - this.player.x, cy - this.player.y);
        if (d > maxD) {
          maxD = d;
          bestX = cx;
          bestY = cy;
        }
      }
    }

    const isSpecial = type !== 'drone';
    const warnTime = isSpecial ? 1.05 : 0.7;
    this.spawns.push({
      type,
      isSpecial,
      x: bestX,
      y: bestY,
      timer: warnTime,
      maxTimer: warnTime,
    });
  }

  spawnProjectile(x, y, vx, vy) {
    this.projectiles.push({ x, y, vx, vy, radius: 6 });
  }

  spawnParticles(x, y, color, count = 14, speed = 240) {
    const maxParticles = 220;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxParticles) {
        this.particles.shift();
      }
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        radius: 2 + Math.random() * 3,
        color,
        life: 0.25 + Math.random() * 0.25,
        maxLife: 0.5,
      });
    }
  }

  spawnRing(x, y, maxRadius, color, duration = 0.35) {
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      color,
      life: duration,
      maxLife: duration,
    });
  }

  spawnText(x, y, text, color = '#ffffff', scale = 1) {
    this.texts.push({
      x,
      y,
      text,
      color,
      scale,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  triggerOverdrive() {
    if (this.player.overdrive < 100) return;

    this.player.overdrive = 0;
    this.sfx.overdrive();
    this.shake = Math.max(this.shake, 14);
    this.borderPulse = 1.0;
    this.spawnRing(this.player.x, this.player.y, CONFIG.PLAYER.OVERDRIVE_RADIUS, '#ffb800', 0.45);
    this.spawnRing(this.player.x, this.player.y, CONFIG.PLAYER.OVERDRIVE_RADIUS * 0.7, '#00f0ff', 0.35);

    const rSq = CONFIG.PLAYER.OVERDRIVE_RADIUS ** 2;

    // Clear nearby projectiles
    this.projectiles = this.projectiles.filter((p) => {
      const dSq = (p.x - this.player.x) ** 2 + (p.y - this.player.y) ** 2;
      if (dSq <= rSq) {
        this.spawnParticles(p.x, p.y, CONFIG.COLORS.PROJECTILE, 5, 120);
        return false;
      }
      return true;
    });

    // Shatter nearby enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dSq = (e.x - this.player.x) ** 2 + (e.y - this.player.y) ** 2;
      if (dSq <= rSq) {
        this.destroyEnemy(i, true);
      }
    }
  }

  destroyEnemy(index, fromOverdrive = false) {
    const e = this.enemies[index];
    this.enemies.splice(index, 1);

    this.kills += 1;
    this.comboTimer = CONFIG.COMBO.DURATION;
    const points = e.score * this.combo;
    this.score += points;

    const prevCombo = this.combo;
    this.combo = Math.min(CONFIG.COMBO.MAX_MULTIPLIER, this.combo + 1);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    if (this.combo > prevCombo) {
      this.ui.combo.classList.remove('combo-pop');
      void this.ui.combo.offsetWidth;
      this.ui.combo.classList.add('combo-pop');
    }

    if (!fromOverdrive) {
      this.player.refundDash();
      this.player.overdrive = Math.min(100, this.player.overdrive + (e.type === 'golem' ? 18 : 10));
      this.player.dashKills += 1;
      if (this.player.dashKills >= 2) {
        const chainBonus = this.player.dashKills * 100;
        this.score += chainBonus;
        this.spawnParticles(this.player.x, this.player.y, '#ffb800', 14, 240);
        this.spawnRing(this.player.x, this.player.y, 58, '#ffb800', 0.28);
        this.spawnText(
          this.player.x,
          this.player.y - 26,
          `CHAIN x${this.player.dashKills}! +${chainBonus}`,
          '#ffb800',
          1.22
        );
      }
    }

    if (this.combo === 3 || this.combo === 5 || this.combo === 8 || this.combo === 12) {
      this.borderPulse = Math.max(this.borderPulse, 0.45);
      this.spawnParticles(this.player.x, this.player.y, '#ffb800', 16, 260);
      this.spawnText(this.player.x, this.player.y - 42, `COMBO x${this.combo}!`, '#ff2a85', 1.3);
    }

    this.sfx.shatter(this.combo);
    this.shake = Math.max(this.shake, 5.5);
    if (!fromOverdrive) {
      this.hitStopTimer = 0.018;
      this.slashLines.push({
        x: e.x,
        y: e.y,
        dx: this.player.dashDirX,
        dy: this.player.dashDirY,
        len: e.radius * 2.8 + 26,
        life: 0.18,
        maxLife: 0.18,
      });
    }

    // Enemy disappearance animation (imploding flash + outward shards)
    this.deathEchoes.push({
      x: e.x,
      y: e.y,
      radius: e.radius,
      color: e.color,
      angle: e.angle,
      life: 0.24,
      maxLife: 0.24,
    });

    this.spawnParticles(e.x, e.y, e.color, 20, 300);
    this.spawnParticles(e.x, e.y, '#ffffff', 6, 200);
    this.spawnRing(e.x, e.y, e.radius * 2.8, e.color, 0.26);

    const popupText = prevCombo > 1 ? `+${points} (x${prevCombo})` : `+${points}`;
    const popupColor = prevCombo >= 3 ? '#ffb800' : '#00f0ff';
    this.spawnText(e.x, e.y - 10, popupText, popupColor, prevCombo >= 3 ? 1.15 : 1);

    if (e.type === 'golem' || Math.random() < 0.22) {
      this.pickups.push({
        x: e.x,
        y: e.y,
        radius: 9,
        life: 9.0,
        pulse: 0,
      });
    }
  }

  damagePlayer(amount, sourceX, sourceY) {
    if (this.player.isInvulnerable) return;

    const prevHp = this.player.hp;
    this.player.hp = Math.max(0, this.player.hp - 1);
    this.player.invulnTimer = CONFIG.PLAYER.HIT_INVULN;
    this.combo = 1;
    this.comboTimer = 0;

    // Trigger break animation on the lost health unit in HUD
    const lostUnit = this.ui.hpUnits[this.player.hp];
    if (lostUnit && prevHp > this.player.hp) {
      lostUnit.classList.remove('damaged');
      void lostUnit.offsetWidth;
      lostUnit.classList.add('damaged');
    }

    const dx = this.player.x - sourceX;
    const dy = this.player.y - sourceY;
    const dist = Math.hypot(dx, dy) || 1;
    this.player.vx = (dx / dist) * 340;
    this.player.vy = (dy / dist) * 340;

    this.sfx.hurt();
    this.shake = Math.max(this.shake, 13);
    this.damageFlashTimer = 0.32;
    this.spawnRing(this.player.x, this.player.y, 68, '#ff3b5c', 0.3);
    this.spawnParticles(this.player.x, this.player.y, '#ff3b5c', 18, 280);
    this.spawnText(this.player.x, this.player.y - 14, '-1 LIFE', '#ff3b5c');

    if (this.player.hp <= 0) {
      this.endRun();
    }
  }

  endRun() {
    this.state = 'gameover';
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.saveHighScore(this.highScore);
    }

    const mins = Math.floor(this.elapsed / 60);
    const secs = Math.floor(this.elapsed % 60);
    const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;

    this.ui.goScore.textContent = this.score.toLocaleString();
    this.ui.goBest.textContent = this.highScore.toLocaleString();
    this.ui.goWave.textContent = String(this.wave);
    this.ui.goCombo.textContent = `x${this.maxCombo}`;
    this.ui.goKills.textContent = String(this.kills);
    this.ui.goTime.textContent = timeStr;
    this.ui.best.textContent = this.highScore.toLocaleString();

    this.syncOverlays();
  }

  update(dt) {
    if (this.input.wasPressed('KeyM')) {
      this.toggleMute();
    }

    if ((this.state === 'howto' || this.state === 'settings') && this.input.wasPressed('Escape')) {
      this.returnToMainMenu();
      return;
    }

    if (this.state !== 'paused') {
      this.visualTime += dt;
      if (this.borderPulse > 0) {
        this.borderPulse = Math.max(0, this.borderPulse - dt * 2.2);
      }
      for (const m of this.ambientMotes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x < CONFIG.ARENA_PADDING) m.x = CONFIG.ARENA_WIDTH - CONFIG.ARENA_PADDING;
        if (m.x > CONFIG.ARENA_WIDTH - CONFIG.ARENA_PADDING) m.x = CONFIG.ARENA_PADDING;
        if (m.y < CONFIG.ARENA_PADDING) m.y = CONFIG.ARENA_HEIGHT - CONFIG.ARENA_PADDING;
        if (m.y > CONFIG.ARENA_HEIGHT - CONFIG.ARENA_PADDING) m.y = CONFIG.ARENA_PADDING;
      }
    }

    if (this.state === 'start') {
      if (this.input.anyPressed(['Enter', 'Space'])) {
        this.showLevelIntro(this.selectedLevel, true);
      }
      return;
    }

    if (this.state === 'level_intro') {
      if (this.input.anyPressed(['Enter', 'Space'])) {
        this.deployPendingLevel();
      }
      return;
    }

    if (this.state === 'level_complete') {
      // Keep victory celebration particles & rings animating behind the modal
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        r.radius = 10 + (r.maxRadius - 10) * (1 - r.life / r.maxLife);
        if (r.life <= 0) this.rings.splice(i, 1);
      }
      if (this.input.anyPressed(['Enter', 'Space'])) {
        this.advanceFromLevelComplete();
      }
      return;
    }

    if (this.state === 'gameover') {
      if (this.input.anyPressed(['Enter', 'KeyR'])) {
        this.showLevelIntro(this.selectedLevel, true);
      }
      return;
    }

    if (this.input.anyPressed(['KeyP', 'Escape'])) {
      this.togglePause();
      return;
    }

    if (this.state !== 'playing') return;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    if (this.wave > 1) {
      this.elapsed += dt;
    }
    if (this.transitionTimer > 0) this.transitionTimer = Math.max(0, this.transitionTimer - dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 36);
    if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    if (this.waveBannerTimer > 0) this.waveBannerTimer -= dt;

    // No combo time pressure during Level 1 training
    if (this.wave > 1 && this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        if (this.combo > 1) {
          this.spawnText(this.player.x, this.player.y - 22, 'COMBO LOST', '#8b9bb4', 0.95);
        }
        this.combo = 1;
        this.comboTimer = 0;
      }
    }

    // Player movement & actions
    const moveVec = this.input.getMoveVector();
    if (moveVec.x !== 0 || moveVec.y !== 0) {
      this.tutorialMoved = true;
    }
    if (this.input.anyPressed(['Space', 'ShiftLeft', 'ShiftRight'])) {
      this.player.queueDash();
    }
    if (this.player.dashBufferTimer > 0 && this.player.tryDash(moveVec)) {
      this.tutorialDashed = true;
      this.sfx.dash();
      this.borderPulse = Math.max(this.borderPulse, 0.35);
      this.spawnRing(this.player.x, this.player.y, 46, '#00f0ff', 0.22);
      this.spawnParticles(this.player.x, this.player.y, '#00f0ff', 8, 170);
    }
    if (this.input.wasPressed('KeyE')) {
      this.triggerOverdrive();
    }

    this.player.update(dt, moveVec);
    const activePad = this.getArenaPadding();
    const hitBoundary = CollisionSystem.clampToArena(
      this.player,
      CONFIG.ARENA_WIDTH,
      CONFIG.ARENA_HEIGHT,
      activePad
    );
    if (hitBoundary && this.player.isDashing) {
      this.borderPulse = Math.max(this.borderPulse, 0.5);
    }

    // Update moving obstacles & rotating blockers
    for (const ob of this.obstacles) {
      const offset = Math.sin(this.elapsed * ob.speed + ob.phase) * ob.range;
      if (ob.axis === 'y') {
        const cy = ob.baseY + offset;
        ob.x1 = ob.baseX;
        ob.y1 = cy - ob.halfLen;
        ob.x2 = ob.baseX;
        ob.y2 = cy + ob.halfLen;
      } else {
        const cx = ob.baseX + offset;
        ob.x1 = cx - ob.halfLen;
        ob.y1 = ob.baseY;
        ob.x2 = cx + ob.halfLen;
        ob.y2 = ob.baseY;
      }
      if (!this.player.isDashing) {
        CollisionSystem.resolveCircleSegment(this.player, ob.x1, ob.y1, ob.x2, ob.y2, ob.halfThick);
      }
    }

    for (const rot of this.rotators) {
      rot.angle += rot.angVel * dt;
      if (!this.player.isDashing) {
        for (let a = 0; a < rot.arms; a++) {
          const theta = rot.angle + (Math.PI * 2 * a) / rot.arms;
          const x2 = rot.x + Math.cos(theta) * rot.armLen;
          const y2 = rot.y + Math.sin(theta) * rot.armLen;
          CollisionSystem.resolveCircleSegment(this.player, rot.x, rot.y, x2, y2, rot.halfThick);
        }
      }
    }

    // Temporary blocking walls cycle (warning -> active -> cooldown)
    for (const tw of this.tempWalls) {
      const total = tw.warnDur + tw.activeDur + tw.coolDur;
      tw.cycleTimer = (tw.cycleTimer + dt) % total;
      const isActive = tw.cycleTimer >= tw.warnDur && tw.cycleTimer < tw.warnDur + tw.activeDur;
      tw.isWarning = tw.cycleTimer < tw.warnDur;
      tw.isActive = isActive;
      if (isActive && !this.player.isDashing) {
        CollisionSystem.resolveCircleSegment(this.player, tw.x1, tw.y1, tw.x2, tw.y2, tw.halfThick);
      }
    }

    // Wave spawner with overcrowding cap & progress-based pacing
    if (this.waveQueue.length > 0) {
      this.spawnTimer -= dt;
      const maxActive = this.getMaxActiveEnemies();
      const activeCount = this.enemies.length + this.spawns.length;
      if (this.spawnTimer <= 0 && activeCount < maxActive) {
        const slots = maxActive - activeCount;
        const batch = Math.min(slots, this.wave >= 2 ? 2 : 1);
        for (let i = 0; i < batch && this.waveQueue.length > 0; i++) {
          this.queueEnemySpawn(this.waveQueue.pop());
        }
        const progressFactor = Math.min(0.18, this.kills * 0.004);
        this.spawnTimer =
          this.wave === 1
            ? 0.65
            : Math.max(0.28, 0.74 - this.wave * 0.05 - progressFactor);
      }
    } else if (this.spawns.length === 0 && this.enemies.length === 0) {
      this.sfx.waveClear();
      this.borderPulse = 0.85;
      this.spawnRing(this.player.x, this.player.y, 160, '#00ff9d', 0.45);
      if (this.wave === 1 || this.wave === 2) {
        this.completeLevel(this.wave);
      } else {
        this.spawnText(this.player.x, this.player.y - 26, `WAVE ${this.wave} CLEARED!`, '#00ff9d', 1.25);
        this.startWave(this.wave + 1);
      }
    }

    // Process spawn telegraphs
    for (let i = this.spawns.length - 1; i >= 0; i--) {
      const s = this.spawns[i];
      s.timer -= dt;
      if (s.timer <= 0) {
        this.enemies.push(new Enemy(s.type, s.x, s.y, this.wave));
        this.spawnRing(s.x, s.y, 32, '#ff2a85', 0.2);
        this.spawns.splice(i, 1);
      }
    }

    // Update enemies & check player collisions
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt, this.player, this);
      CollisionSystem.clampToArena(
        e,
        CONFIG.ARENA_WIDTH,
        CONFIG.ARENA_HEIGHT,
        activePad
      );

      for (const ob of this.obstacles) {
        CollisionSystem.resolveCircleSegment(e, ob.x1, ob.y1, ob.x2, ob.y2, ob.halfThick);
      }
      for (const rot of this.rotators) {
        for (let a = 0; a < rot.arms; a++) {
          const theta = rot.angle + (Math.PI * 2 * a) / rot.arms;
          const x2 = rot.x + Math.cos(theta) * rot.armLen;
          const y2 = rot.y + Math.sin(theta) * rot.armLen;
          CollisionSystem.resolveCircleSegment(e, rot.x, rot.y, x2, y2, rot.halfThick);
        }
      }
      for (const tw of this.tempWalls) {
        if (tw.isActive) {
          CollisionSystem.resolveCircleSegment(e, tw.x1, tw.y1, tw.x2, tw.y2, tw.halfThick);
        }
      }

      // Swept collision during dash so fast dashes never tunnel
      const hitDuringDash =
        this.player.isDashing &&
        !this.player.dashHitIds.has(e.id) &&
        CollisionSystem.segmentCircle(
          this.player.prevX,
          this.player.prevY,
          this.player.x,
          this.player.y,
          e.x,
          e.y,
          this.player.radius + e.radius + 4
        );

      if (hitDuringDash) {
        this.player.dashHitIds.add(e.id);
        e.hp -= CONFIG.PLAYER.DASH_DAMAGE;
        if (e.hp <= 0) {
          this.destroyEnemy(i);
          continue;
        } else {
          e.hitFlash = 0.14;
          e.x += this.player.dashDirX * 22;
          e.y += this.player.dashDirY * 22;
          this.sfx.armorHit();
          this.spawnParticles(e.x, e.y, '#ffffff', 8, 180);
          this.spawnText(e.x, e.y - 14, 'ARMOR HIT', '#ffb800');
        }
      } else {
        const col = CollisionSystem.circleCircle(
          this.player.x,
          this.player.y,
          this.player.radius,
          e.x,
          e.y,
          e.radius
        );
        if (col && !this.player.isDashing) {
          if (e.type === 'golem') {
            // Slower heavy blocker physically obstructs player movement
            this.player.x -= col.nx * col.overlap;
            this.player.y -= col.ny * col.overlap;
          }
          this.damagePlayer(e.damage, e.x, e.y);
        }
      }
    }

    // Mass-weighted enemy-to-enemy separation (golems hold ground)
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i];
        const b = this.enemies[j];
        const col = CollisionSystem.circleCircle(a.x, a.y, a.radius, b.x, b.y, b.radius);
        if (col) {
          const totalMass = a.mass + b.mass;
          const aShare = b.mass / totalMass;
          const bShare = a.mass / totalMass;
          a.x -= col.nx * col.overlap * aShare;
          a.y -= col.ny * col.overlap * aShare;
          b.x += col.nx * col.overlap * bShare;
          b.y += col.ny * col.overlap * bShare;
        }
      }
    }

    // Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (
        p.x < CONFIG.ARENA_PADDING ||
        p.x > CONFIG.ARENA_WIDTH - CONFIG.ARENA_PADDING ||
        p.y < CONFIG.ARENA_PADDING ||
        p.y > CONFIG.ARENA_HEIGHT - CONFIG.ARENA_PADDING
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (
        !this.player.isInvulnerable &&
        CollisionSystem.circleCircle(this.player.x, this.player.y, this.player.radius, p.x, p.y, p.radius)
      ) {
        this.projectiles.splice(i, 1);
        this.damagePlayer(14, p.x, p.y);
      }
    }

    // Pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      pk.pulse += dt * 5;
      if (pk.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (
        CollisionSystem.circleCircle(
          this.player.x,
          this.player.y,
          this.player.radius + 6,
          pk.x,
          pk.y,
          pk.radius
        )
      ) {
        const healed = this.player.hp < this.player.maxHp;
        if (healed) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
        }
        this.player.overdrive = Math.min(100, this.player.overdrive + (healed ? 15 : 25));
        this.score += healed ? 50 : 100;
        this.sfx.pickup();
        this.spawnParticles(pk.x, pk.y, CONFIG.COLORS.PICKUP, 10, 150);
        this.spawnText(pk.x, pk.y - 10, healed ? '+1 LIFE' : '+25% OD', CONFIG.COLORS.PICKUP);
        this.pickups.splice(i, 1);
      }
    }

    // Visual effects
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const progress = 1 - r.life / r.maxLife;
      r.radius = 10 + (r.maxRadius - 10) * progress;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y -= 34 * dt;
      t.life -= dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }

    for (let i = this.slashLines.length - 1; i >= 0; i--) {
      this.slashLines[i].life -= dt;
      if (this.slashLines[i].life <= 0) this.slashLines.splice(i, 1);
    }

    for (let i = this.deathEchoes.length - 1; i >= 0; i--) {
      this.deathEchoes[i].life -= dt;
      if (this.deathEchoes[i].life <= 0) this.deathEchoes.splice(i, 1);
    }

    this.updateHUD();
  }

  updateHUD() {
    this.ui.score.textContent = this.score.toLocaleString();
    this.ui.combo.textContent = `x${this.combo}`;
    const comboPct = this.combo > 1 ? Math.max(0, (this.comboTimer / CONFIG.COMBO.DURATION) * 100) : 0;
    this.ui.comboBar.style.width = `${comboPct}%`;
    this.ui.wave.textContent = String(this.wave);

    const remainingEnemies = this.enemies.length + this.spawns.length + this.waveQueue.length;
    this.ui.enemies.textContent = `${remainingEnemies} LEFT`;

    if (this.wave === 1) {
      this.ui.time.textContent = 'TRAIN';
    } else {
      const mins = Math.floor(this.elapsed / 60);
      const secs = Math.floor(this.elapsed % 60);
      this.ui.time.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
    }

    const bestShown = Math.max(this.highScore, this.score);
    this.ui.best.textContent = bestShown.toLocaleString();

    const isLowHp = this.player.hp === 1;
    this.ui.hpUnits.forEach((unit, idx) => {
      unit.classList.toggle('active', idx < this.player.hp);
      unit.classList.toggle('low', isLowHp && idx < this.player.hp);
    });
    this.ui.hpText.textContent = `${this.player.hp} / ${this.player.maxHp}`;

    const dashReadyPct =
      this.player.dashCooldown <= 0
        ? 100
        : (1 - this.player.dashCooldown / CONFIG.PLAYER.DASH_COOLDOWN) * 100;
    this.ui.dashBar.style.width = `${dashReadyPct}%`;
    this.ui.dashText.textContent = this.player.dashCooldown <= 0 ? 'READY' : `${this.player.dashCooldown.toFixed(1)}s`;

    const odPct = Math.floor(this.player.overdrive);
    this.ui.odBar.style.width = `${odPct}%`;
    this.ui.odBar.classList.toggle('ready', odPct >= 100);
    this.ui.odText.textContent = odPct >= 100 ? 'READY!' : `${odPct}%`;
  }

  createAmbientMotes(count) {
    const motes = [];
    const pad = CONFIG.ARENA_PADDING + 12;
    for (let i = 0; i < count; i++) {
      motes.push({
        x: pad + Math.random() * (CONFIG.ARENA_WIDTH - pad * 2),
        y: pad + Math.random() * (CONFIG.ARENA_HEIGHT - pad * 2),
        vx: (Math.random() - 0.5) * 22,
        vy: (Math.random() - 0.5) * 22,
        r: 1 + Math.random() * 1.6,
        alpha: 0.1 + Math.random() * 0.18,
      });
    }
    return motes;
  }

  createArenaFloorCache() {
    const off = document.createElement('canvas');
    off.width = CONFIG.ARENA_WIDTH;
    off.height = CONFIG.ARENA_HEIGHT;
    const c = off.getContext('2d');

    const w = CONFIG.ARENA_WIDTH;
    const h = CONFIG.ARENA_HEIGHT;
    const pad = CONFIG.ARENA_PADDING;
    const innerW = w - pad * 2;
    const innerH = h - pad * 2;
    const cx = w * 0.5;
    const cy = h * 0.5;

    // Outer void frame
    c.fillStyle = '#04070e';
    c.fillRect(0, 0, w, h);

    // Subtle diagonal hazard ticks in the outer frame
    c.strokeStyle = 'rgba(0, 240, 255, 0.11)';
    c.lineWidth = 2;
    c.beginPath();
    for (let i = -h; i < w + h; i += 24) {
      c.moveTo(i, 0);
      c.lineTo(i + 18, 18);
      c.moveTo(i, h);
      c.lineTo(i + 18, h - 18);
    }
    c.stroke();

    // Inner battlefield radial gradient
    const bgGrad = c.createRadialGradient(cx, cy, 40, cx, cy, w * 0.62);
    bgGrad.addColorStop(0, '#0d1629');
    bgGrad.addColorStop(0.55, '#080e1c');
    bgGrad.addColorStop(1, '#050811');
    c.fillStyle = bgGrad;
    c.fillRect(pad, pad, innerW, innerH);

    // Fine 2D tech grid
    c.strokeStyle = 'rgba(0, 240, 255, 0.05)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = pad; x <= w - pad; x += CONFIG.GRID_SIZE) {
      c.moveTo(x, pad);
      c.lineTo(x, h - pad);
    }
    for (let y = pad; y <= h - pad; y += CONFIG.GRID_SIZE) {
      c.moveTo(pad, y);
      c.lineTo(w - pad, y);
    }
    c.stroke();

    // Major sector crosshairs & conduits
    c.strokeStyle = 'rgba(0, 240, 255, 0.13)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(cx, pad);
    c.lineTo(cx, h - pad);
    c.moveTo(pad, cy);
    c.lineTo(w - pad, cy);
    // Diagonal corner conduits
    c.moveTo(pad + 40, pad + 40);
    c.lineTo(cx - 110, cy - 110);
    c.moveTo(w - pad - 40, pad + 40);
    c.lineTo(cx + 110, cy - 110);
    c.moveTo(pad + 40, h - pad - 40);
    c.lineTo(cx - 110, cy + 110);
    c.moveTo(w - pad - 40, h - pad - 40);
    c.lineTo(cx + 110, cy + 110);
    c.stroke();

    // Grid intersection nodes
    c.fillStyle = 'rgba(0, 240, 255, 0.16)';
    for (let x = pad + CONFIG.GRID_SIZE; x < w - pad; x += CONFIG.GRID_SIZE * 2) {
      for (let y = pad + CONFIG.GRID_SIZE; y < h - pad; y += CONFIG.GRID_SIZE * 2) {
        c.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }

    // Central reactor octagon & rings
    c.strokeStyle = 'rgba(0, 240, 255, 0.16)';
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const rx = cx + Math.cos(a) * 145;
      const ry = cy + Math.sin(a) * 145;
      if (i === 0) c.moveTo(rx, ry);
      else c.lineTo(rx, ry);
    }
    c.closePath();
    c.stroke();

    c.strokeStyle = 'rgba(255, 42, 133, 0.14)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(cx, cy, 92, 0, Math.PI * 2);
    c.stroke();

    // Corner sector brackets inside arena
    const bLen = 44;
    const bOff = pad + 14;
    c.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    c.lineWidth = 2;
    c.beginPath();
    // Top-left
    c.moveTo(bOff, bOff + bLen);
    c.lineTo(bOff, bOff);
    c.lineTo(bOff + bLen, bOff);
    // Top-right
    c.moveTo(w - bOff - bLen, bOff);
    c.lineTo(w - bOff, bOff);
    c.lineTo(w - bOff, bOff + bLen);
    // Bottom-left
    c.moveTo(bOff, h - bOff - bLen);
    c.lineTo(bOff, h - bOff);
    c.lineTo(bOff + bLen, h - bOff);
    // Bottom-right
    c.moveTo(w - bOff - bLen, h - bOff);
    c.lineTo(w - bOff, h - bOff);
    c.lineTo(w - bOff, h - bOff - bLen);
    c.stroke();

    return off;
  }

  renderArenaEnergy(ctx) {
    const w = CONFIG.ARENA_WIDTH;
    const h = CONFIG.ARENA_HEIGHT;
    const pad = CONFIG.ARENA_PADDING;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const t = this.visualTime;

    // Subtle rotating central reactor ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.25);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Traveling energy pulses along center axes
    const pulseX = pad + ((t * 190) % (w - pad * 2));
    const pulseY = pad + ((t * 140) % (h - pad * 2));
    ctx.fillStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(pulseX, cy, 3, 0, Math.PI * 2);
    ctx.arc(w - pulseX, cy, 3, 0, Math.PI * 2);
    ctx.arc(cx, pulseY, 3, 0, Math.PI * 2);
    ctx.arc(cx, h - pulseY, 3, 0, Math.PI * 2);
    ctx.fill();

    // Ambient drifting energy motes
    for (const m of this.ambientMotes) {
      ctx.fillStyle = `rgba(0, 240, 255, ${m.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  renderArenaBorders(ctx) {
    const w = CONFIG.ARENA_WIDTH;
    const h = CONFIG.ARENA_HEIGHT;
    const pad = this.getArenaPadding();
    const innerW = w - pad * 2;
    const innerH = h - pad * 2;
    const pulse = 0.55 + Math.sin(this.visualTime * 3.2) * 0.15 + this.borderPulse * 0.4;

    // Shade locked-down outer zone in tighter Level 2+ arenas
    if (pad > CONFIG.ARENA_PADDING) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 42, 85, 0.14)';
      ctx.fillRect(0, 0, w, pad);
      ctx.fillRect(0, h - pad, w, pad);
      ctx.fillRect(0, pad, pad, innerH);
      ctx.fillRect(w - pad, pad, pad, innerH);
      ctx.restore();
    }

    // Outer neon glow halo
    ctx.strokeStyle = `rgba(0, 240, 255, ${(0.18 * pulse).toFixed(3)})`;
    ctx.lineWidth = 10;
    ctx.strokeRect(pad, pad, innerW, innerH);

    // Mid neon glow
    ctx.strokeStyle = `rgba(0, 240, 255, ${(0.42 * pulse).toFixed(3)})`;
    ctx.lineWidth = 5;
    ctx.strokeRect(pad, pad, innerW, innerH);

    // Crisp inner boundary line
    ctx.strokeStyle = this.borderPulse > 0.4 ? '#ffffff' : CONFIG.COLORS.BORDER;
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, innerW, innerH);

    // Corner energy pylons
    const corners = [
      [pad, pad],
      [w - pad, pad],
      [pad, h - pad],
      [w - pad, h - pad],
    ];
    for (const [px, py] of corners) {
      ctx.fillStyle = `rgba(0, 240, 255, ${(0.35 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04070d';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const shakeActive = this.screenShakeEnabled && this.shake > 0;
    const shakeX = shakeActive ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = shakeActive ? (Math.random() - 0.5) * this.shake : 0;

    ctx.setTransform(
      this.dpr * this.renderScale,
      0,
      0,
      this.dpr * this.renderScale,
      (this.offsetX + shakeX) * this.dpr,
      (this.offsetY + shakeY) * this.dpr
    );

    // Cached dark futuristic 2D floor
    ctx.drawImage(this.floorCanvas, 0, 0);

    // Dynamic floor energy effects
    this.renderArenaEnergy(ctx);

    // Glowing arena boundaries & corner pylons
    this.renderArenaBorders(ctx);

    // Moving obstacles & rotating blockers (Level 2+)
    for (const ob of this.obstacles) {
      // Visible rail track so path is 100% readable (horizontal or vertical)
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      if (ob.axis === 'y') {
        ctx.moveTo(ob.baseX, ob.baseY - ob.range - ob.halfLen);
        ctx.lineTo(ob.baseX, ob.baseY + ob.range + ob.halfLen);
      } else {
        ctx.moveTo(ob.baseX - ob.range - ob.halfLen, ob.baseY);
        ctx.lineTo(ob.baseX + ob.range + ob.halfLen, ob.baseY);
      }
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 42, 133, 0.35)';
      ctx.lineWidth = ob.halfThick * 2 + 6;
      ctx.beginPath();
      ctx.moveTo(ob.x1, ob.y1);
      ctx.lineTo(ob.x2, ob.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ff2a85';
      ctx.lineWidth = ob.halfThick * 2;
      ctx.beginPath();
      ctx.moveTo(ob.x1, ob.y1);
      ctx.lineTo(ob.x2, ob.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ob.x1, ob.y1);
      ctx.lineTo(ob.x2, ob.y2);
      ctx.stroke();
      ctx.restore();
    }

    for (const rot of this.rotators) {
      // Sweep radius warning ring
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(rot.x, rot.y, rot.armLen, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.lineCap = 'round';
      for (let a = 0; a < rot.arms; a++) {
        const theta = rot.angle + (Math.PI * 2 * a) / rot.arms;
        const x2 = rot.x + Math.cos(theta) * rot.armLen;
        const y2 = rot.y + Math.sin(theta) * rot.armLen;

        ctx.strokeStyle = 'rgba(255, 184, 0, 0.32)';
        ctx.lineWidth = rot.halfThick * 2 + 6;
        ctx.beginPath();
        ctx.moveTo(rot.x, rot.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.strokeStyle = '#ffb800';
        ctx.lineWidth = rot.halfThick * 2;
        ctx.beginPath();
        ctx.moveTo(rot.x, rot.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(rot.x, rot.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Central hub
      ctx.fillStyle = '#ffb800';
      ctx.beginPath();
      ctx.arc(rot.x, rot.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#080c16';
      ctx.beginPath();
      ctx.arc(rot.x, rot.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Temporary blocking walls (warning dashed line -> solid glowing barrier)
    for (const tw of this.tempWalls) {
      if (tw.isWarning) {
        const blink = 0.4 + Math.abs(Math.sin(this.visualTime * 12)) * 0.5;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 184, 0, ${blink.toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(tw.x1, tw.y1);
        ctx.lineTo(tw.x2, tw.y2);
        ctx.stroke();

        ctx.font = 'bold 10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffb800';
        ctx.fillText('! WALL !', tw.x1, tw.y1 - 10);
        ctx.restore();
      } else if (tw.isActive) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
        ctx.lineWidth = tw.halfThick * 2 + 6;
        ctx.beginPath();
        ctx.moveTo(tw.x1, tw.y1);
        ctx.lineTo(tw.x2, tw.y2);
        ctx.stroke();

        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = tw.halfThick * 2;
        ctx.beginPath();
        ctx.moveTo(tw.x1, tw.y1);
        ctx.lineTo(tw.x2, tw.y2);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tw.x1, tw.y1);
        ctx.lineTo(tw.x2, tw.y2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Color-coded spawn telegraphs with special enemy warning indicators
    const specialLabels = {
      dart: 'INTERCEPTOR',
      golem: 'BLOCKER',
      sentinel: 'SENTINEL',
    };
    for (const s of this.spawns) {
      const ratio = s.timer / s.maxTimer;
      const color = CONFIG.COLORS[s.type.toUpperCase()] || '#ff2a85';
      ctx.save();
      ctx.globalAlpha = 1 - ratio * 0.4;
      ctx.strokeStyle = color;
      ctx.lineWidth = s.isSpecial ? 2.5 : 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 10 + ratio * 24, 0, Math.PI * 2);
      ctx.stroke();

      if (s.isSpecial) {
        // Rotating warning diamond + label before special enemy materializes
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate((1 - ratio) * Math.PI);
        const d = 14 + ratio * 10;
        ctx.beginPath();
        ctx.moveTo(0, -d);
        ctx.lineTo(d, 0);
        ctx.lineTo(0, d);
        ctx.lineTo(-d, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        ctx.font = 'bold 10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(`! ${specialLabels[s.type] || 'SPECIAL'} !`, s.x, s.y - 26);
      }
      ctx.restore();
    }

    // Shockwave rings
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Pickups
    for (const pk of this.pickups) {
      const scale = 1 + Math.sin(pk.pulse) * 0.16;
      ctx.save();
      ctx.translate(pk.x, pk.y);
      ctx.scale(scale, scale);
      ctx.fillStyle = CONFIG.COLORS.PICKUP;
      ctx.beginPath();
      ctx.arc(0, 0, pk.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.5, -5, 3, 10);
      ctx.fillRect(-5, -1.5, 10, 3);
      ctx.restore();
    }

    // Projectiles with outer glow + bright core
    for (const p of this.projectiles) {
      ctx.fillStyle = 'rgba(255, 59, 92, 0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = CONFIG.COLORS.PROJECTILE;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy disappearance echoes
    for (const d of this.deathEchoes) {
      const ratio = d.life / d.maxLife;
      const r = d.radius * (0.25 + ratio * 0.95);
      ctx.save();
      ctx.globalAlpha = ratio * 0.85;
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle + (1 - ratio) * 1.4);
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = d.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Kinetic dash slash lines
    if (this.slashLines.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const s of this.slashLines) {
        const ratio = s.life / s.maxLife;
        const half = s.len * 0.5;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(ratio * 0.9).toFixed(3)})`;
        ctx.lineWidth = 4 * ratio;
        ctx.beginPath();
        ctx.moveTo(s.x - s.dx * half, s.y - s.dy * half);
        ctx.lineTo(s.x + s.dx * half, s.y + s.dy * half);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Enemies & Player
    for (const e of this.enemies) {
      e.draw(ctx);
    }
    this.player.draw(ctx);

    // Glowing particles
    if (this.particles.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const pt of this.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating score / combo popups with pop animation
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      const lifeRatio = Math.max(0, t.life / t.maxLife);
      const pop = (t.scale || 1) * (1 + Math.max(0, lifeRatio - 0.75) * 0.9);
      ctx.save();
      ctx.globalAlpha = lifeRatio;
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }

    // Damage screen flash vignette
    if (this.damageFlashTimer > 0) {
      const alpha = (this.damageFlashTimer / 0.32) * 0.38;
      ctx.save();
      ctx.fillStyle = `rgba(255, 42, 85, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, CONFIG.ARENA_WIDTH, CONFIG.ARENA_HEIGHT);

      ctx.strokeStyle = `rgba(255, 59, 92, ${(alpha * 2.2).toFixed(3)})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(
        CONFIG.ARENA_PADDING,
        CONFIG.ARENA_PADDING,
        CONFIG.ARENA_WIDTH - CONFIG.ARENA_PADDING * 2,
        CONFIG.ARENA_HEIGHT - CONFIG.ARENA_PADDING * 2
      );
      ctx.restore();
    }

    // Level 1 Training Instructions (non-intrusive top banner)
    if (this.wave === 1 && this.state === 'playing') {
      const remaining = this.enemies.length + this.spawns.length + this.waveQueue.length;
      let tip = `DASH THROUGH DRONES TO ELIMINATE (${remaining} LEFT) — CHAIN DASHES FOR COMBO`;
      if (!this.tutorialMoved) {
        tip = 'STEP 1: MOVE AROUND WITH [WASD] OR [ARROW KEYS]';
      } else if (!this.tutorialDashed) {
        tip = 'STEP 2: PRESS [SPACE] OR [SHIFT] TO PERFORM A KINETIC DASH';
      }

      ctx.save();
      ctx.font = '700 14px Consolas, monospace';
      ctx.textAlign = 'center';
      const boxW = Math.min(CONFIG.ARENA_WIDTH - 120, ctx.measureText(tip).width + 36);
      const boxX = (CONFIG.ARENA_WIDTH - boxW) * 0.5;
      ctx.fillStyle = 'rgba(8, 14, 28, 0.84)';
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(boxX, 42, boxW, 30);
      ctx.strokeRect(boxX, 42, boxW, 30);
      ctx.fillStyle = '#e6f1ff';
      ctx.fillText(tip, CONFIG.ARENA_WIDTH * 0.5, 62);
      ctx.restore();
    }

    // Level deploy transition sweep animation
    if (this.transitionTimer > 0) {
      const ratio = this.transitionTimer / 0.55;
      ctx.save();
      ctx.fillStyle = `rgba(0, 240, 255, ${(ratio * 0.25).toFixed(3)})`;
      ctx.fillRect(0, 0, CONFIG.ARENA_WIDTH, CONFIG.ARENA_HEIGHT);
      ctx.strokeStyle = `rgba(0, 240, 255, ${(ratio * 0.85).toFixed(3)})`;
      ctx.lineWidth = 4;
      const sweepR = (1 - ratio) * CONFIG.ARENA_WIDTH * 0.65;
      ctx.beginPath();
      ctx.arc(CONFIG.ARENA_WIDTH * 0.5, CONFIG.ARENA_HEIGHT * 0.5, sweepR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Wave banner
    if (this.waveBannerTimer > 0 && this.state === 'playing') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.waveBannerTimer);
      ctx.font = '800 32px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#00f0ff';
      const bannerText = this.wave === 1 ? 'LEVEL 1: TRAINING ARENA' : `WAVE ${this.wave}`;
      ctx.fillText(bannerText, CONFIG.ARENA_WIDTH * 0.5, 108);
      ctx.restore();
    }
  }

  loop(now) {
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    this.update(dt);
    this.render();
    this.input.endFrame();

    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new DashArenaGame();
});
