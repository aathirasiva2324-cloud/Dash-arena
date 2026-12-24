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
