export const SAVE_KEY = 'trust_surfer_3d_save_v2';

export const DEFAULT_SAVE = {
  bestScore: 0,
  bestTimeMs: 0,
  coins: 50,
  selectedChar: 'cyber',
  ownedChars: ['cyber'],
  upgrades: {
    shieldStart: false,
    scoreBoost: 0
  },
  settings: {
    sound: true,
    highQuality: true
  }
};

export const CHARACTERS = [
  {
    id: 'cyber',
    name: 'Cyber Runner',
    desc: 'Veste cyan, baskets néon et foulée équilibrée sur rails et toits.',
    price: 0,
    color: 0x38bdf8,
    accent: 0xf97316,
    glb: 'assets/models/cyber.glb'
  },
  {
    id: 'volt',
    name: 'Volt Sprinter',
    desc: 'Veste dorée haute tension et baskets turquoise réactives.',
    price: 120,
    color: 0xfacc15,
    accent: 0x22d3ee,
    glb: 'assets/models/volt.glb'
  },
  {
    id: 'phantom',
    name: 'Phantom Pulse',
    desc: 'Veste violette urbaine et reflets corail pour les toits de trains.',
    price: 250,
    color: 0xa855f7,
    accent: 0xf43f5e,
    glb: 'assets/models/phantom.glb'
  }
];

export const SHOP_ITEMS = [
  {
    id: 'shieldStart',
    title: '🛡️ Bouclier de départ',
    desc: 'Absorbe 1 collision dangereuse (obstacle ou train) par partie.',
    price: 80,
    oneTime: true
  },
  {
    id: 'scoreBoost',
    title: '⚡ Multiplicateur de Score',
    desc: 'Augmente le score et la prime de survie (+25% / niv., max 3).',
    price: 100,
    maxLevel: 3
  }
];

export const PHYSICS = {
  baseSpeed: 29,
  maxSpeed: 54,
  speedRampPerSec: 0.44,
  gravity: -32,
  jumpVelocity: 13.8,
  airJumpVelocity: 13.4,
  fastDropVelocity: -25,
  crouchDuration: 0.68,
  laneLerpSpeed: 22,
  playerStandHeight: 1.88,
  playerCrouchHeight: 0.92,
  coinCollectRadiusX: 0.72,
  coinCollectRadiusZ: 0.58,
  coinCollectHalfY: 0.62,
  coinScoreValue: 25
};

export const ZONES = [
  { id: 'station', label: 'GARE CENTRALE', lengthMeters: 180 },
  { id: 'tunnel', label: 'TUNNEL MÉTRO', lengthMeters: 180 },
  { id: 'open', label: 'VIADUC & VOIES', lengthMeters: 180 }
];