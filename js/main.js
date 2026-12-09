import * as THREE from 'three';

const SAVE_KEY = 'trust_surfer_nocoin_save_v1';

const DEFAULT_SAVE = {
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

const CHARACTERS = [
  { id: 'cyber', name: 'Cyber Runner', desc: 'Combinaison cyan rapide et équilibrée.', price: 0, color: 0x38bdf8, board: 0xf97316 },
  { id: 'volt', name: 'Volt Sprinter', desc: 'Énergie néon jaune électrique.', price: 120, color: 0xfacc15, board: 0x22d3ee },
  { id: 'phantom', name: 'Phantom Pulse', desc: 'Silhouette violette furtive.', price: 250, color: 0xc084fc, board: 0xf43f5e }
];

const SHOP_ITEMS = [
  {
    id: 'shieldStart',
    title: '🛡️ Bouclier de départ',
    desc: 'Absorbe 1 collision (pièce ou obstacle) par partie.',
    price: 80,
    oneTime: true
  },
  {
    id: 'scoreBoost',
    title: '⚡ Multiplicateur de Score',
    desc: 'Augmente le gain de score et la prime de survie (+25% / niv., max 3).',
    price: 100,
    maxLevel: 3
  }
];

function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!raw) return structuredClone(DEFAULT_SAVE);
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...raw,
      upgrades: { ...structuredClone(DEFAULT_SAVE.upgrades), ...(raw.upgrades || {}) },
      settings: { ...structuredClone(DEFAULT_SAVE.settings), ...(raw.settings || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

let save = loadSave();
function persistSave() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  refreshAllUI();
}

// --- AUDIO WEB ---
let audioCtx = null;
function playTone(freq, duration, type = 'sine', gainVal = 0.08) {
  if (!save.settings.sound) return;
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // Ignore audio errors when blocked by browser policy
  }
}

function formatChrono(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

// --- DOM REFERENCES ---
const canvas = document.getElementById('game-canvas');
const hudEl = document.getElementById('hud');
const hudScoreEl = document.getElementById('hud-score');
const hudTimerEl = document.getElementById('hud-timer');
const hudDistanceEl = document.getElementById('hud-distance');
const shieldBadgeEl = document.getElementById('shield-badge');

const overlays = {
  'menu-main': document.getElementById('menu-main'),
  'menu-shop': document.getElementById('menu-shop'),
  'menu-characters': document.getElementById('menu-characters'),
  'menu-settings': document.getElementById('menu-settings'),
  'menu-gameover': document.getElementById('menu-gameover')
};

function showScreen(screenId) {
  Object.values(overlays).forEach((el) => {
    el.classList.add('hidden');
    el.classList.remove('active');
  });
  if (screenId && overlays[screenId]) {
    overlays[screenId].classList.remove('hidden');
    overlays[screenId].classList.add('active');
    hudEl.classList.add('hidden');
  } else {
    hudEl.classList.remove('hidden');
  }
}

function refreshAllUI() {
  document.getElementById('menu-best-score').textContent = Math.floor(save.bestScore);
  document.getElementById('menu-best-time').textContent = formatChrono(save.bestTimeMs);
  document.getElementById('menu-coins').textContent = Math.floor(save.coins);
  document.getElementById('shop-coins').textContent = Math.floor(save.coins);
  document.getElementById('char-coins').textContent = Math.floor(save.coins);
  document.getElementById('set-sound').checked = Boolean(save.settings.sound);
  document.getElementById('set-quality').checked = Boolean(save.settings.highQuality);

  renderShop();
  renderCharacters();
  applyCharacterVisuals();
  applyQualitySettings();
}

function renderShop() {
  const container = document.getElementById('shop-items');
  container.innerHTML = '';
  SHOP_ITEMS.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'item-card';

    const title = document.createElement('h3');
    title.textContent = item.title;

    const desc = document.createElement('p');
    desc.textContent = item.desc;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn item-btn';

    if (item.oneTime) {
      const owned = Boolean(save.upgrades[item.id]);
      btn.textContent = owned ? '✓ ACTIF POUR LA PROCHAINE COURSE' : `ACHETER (${item.price} 🪙)`;
      if (owned) {
        btn.classList.add('equipped');
        btn.disabled = true;
      } else {
        btn.addEventListener('click', () => {
          if (save.coins >= item.price) {
            save.coins -= item.price;
            save.upgrades[item.id] = true;
            playTone(620, 0.14, 'triangle', 0.1);
            persistSave();
          }
        });
      }
    } else {
      const lvl = Number(save.upgrades[item.id] || 0);
      const maxed = lvl >= item.maxLevel;
      const cost = item.price * (lvl + 1);
      btn.textContent = maxed ? `MAX (Niv. ${lvl}/${item.maxLevel})` : `AMÉLIORER Niv.${lvl + 1} (${cost} 🪙)`;
      if (maxed) {
        btn.classList.add('equipped');
        btn.disabled = true;
      } else {
        btn.addEventListener('click', () => {
          if (save.coins >= cost) {
            save.coins -= cost;
            save.upgrades[item.id] = lvl + 1;
            playTone(660, 0.14, 'triangle', 0.1);
            persistSave();
          }
        });
      }
    }

    card.append(title, desc, btn);
    container.appendChild(card);
  });
}

function renderCharacters() {
  const container = document.getElementById('character-items');
  container.innerHTML = '';
  CHARACTERS.forEach((char) => {
    const card = document.createElement('div');
    card.className = 'item-card';

    const title = document.createElement('h3');
    title.textContent = char.name;

    const desc = document.createElement('p');
    desc.textContent = char.desc;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn item-btn';

    const owned = save.ownedChars.includes(char.id);
    const selected = save.selectedChar === char.id;

    if (selected) {
      btn.textContent = '✓ ÉQUIPÉ';
      btn.classList.add('equipped');
      btn.disabled = true;
    } else if (owned) {
      btn.textContent = 'ÉQUIPER';
      btn.addEventListener('click', () => {
        save.selectedChar = char.id;
        playTone(540, 0.12, 'sine', 0.08);
        persistSave();
      });
    } else {
      btn.textContent = `DÉBLOQUER (${char.price} 🪙)`;
      btn.addEventListener('click', () => {
        if (save.coins >= char.price) {
          save.coins -= char.price;
          save.ownedChars.push(char.id);
          save.selectedChar = char.id;
          playTone(720, 0.16, 'triangle', 0.1);
          persistSave();
        }
      });
    }

    card.append(title, desc, btn);
    container.appendChild(card);
  });
}

// --- THREE.JS SCENE ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060b19);
scene.fog = new THREE.FogExp2(0x060b19, 0.015);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 240);
camera.position.set(0, 6.2, 11);
camera.lookAt(0, 1.5, -9);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.05);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xf8fafc, 1.4);
dirLight.position.set(7, 16, 10);
scene.add(dirLight);

// Track & Subway-style lane dividers
const trackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.15 });
const track = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.5, 180), trackMat);
track.position.set(0, -0.25, -70);
track.receiveShadow = true;
scene.add(track);

const LANES = [-3.4, 0, 3.4];
const stripeGeo = new THREE.BoxGeometry(0.16, 0.08, 4.5);
const stripeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55 });
const stripes = [];

for (const x of [-5.1, -1.7, 1.7, 5.1]) {
  for (let z = 12; z >= -130; z -= 9) {
    const s = new THREE.Mesh(stripeGeo, stripeMat);
    s.position.set(x, 0.04, z);
    scene.add(s);
    stripes.push(s);
  }
}

// Side city pillars for motion feel
const pillarGeo = new THREE.BoxGeometry(0.9, 10, 0.9);
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
const pillars = [];
for (const side of [-7.2, 7.2]) {
  for (let z = 10; z >= -130; z -= 18) {
    const p = new THREE.Mesh(pillarGeo, pillarMat);
    p.position.set(side, 4.5, z);
    scene.add(p);
    pillars.push(p);
  }
}

// Player
const playerGroup = new THREE.Group();
const bodyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
const boardMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x9a3412, emissiveIntensity: 0.45 });
const headMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });

const boardMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 2.4), boardMat);
boardMesh.position.y = 0.14;
boardMesh.castShadow = true;

const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.35, 0.88), bodyMat);
torsoMesh.position.y = 0.95;
torsoMesh.castShadow = true;

const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.82, 0.82), headMat);
headMesh.position.y = 2.04;
headMesh.castShadow = true;

const shieldAura = new THREE.Mesh(
  new THREE.SphereGeometry(1.65, 20, 20),
  new THREE.MeshBasicMaterial({ color: 0x34d399, wireframe: true, transparent: true, opacity: 0.45 })
);
shieldAura.position.y = 1.15;
shieldAura.visible = false;

playerGroup.add(boardMesh, torsoMesh, headMesh, shieldAura);
playerGroup.position.set(LANES[1], 0, 3);
scene.add(playerGroup);

function applyCharacterVisuals() {
  const char = CHARACTERS.find((c) => c.id === save.selectedChar) || CHARACTERS[0];
  bodyMat.color.setHex(char.color);
  boardMat.color.setHex(char.board);
  boardMat.emissive.setHex(char.board);
}

function applyQualitySettings() {
  const high = Boolean(save.settings.highQuality);
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  dirLight.castShadow = high;
  dirLight.intensity = high ? 1.45 : 1.05;
  scene.fog.density = high ? 0.015 : 0.009;
}

// --- GAMEPLAY STATE ---
let phase = 'menu'; // 'menu' | 'playing' | 'gameover'
let laneIdx = 1;
let vy = 0;
let crouchTimer = 0; // Single-press crouch timer (stays crouched smoothly)
let elapsedMs = 0;
let distanceM = 0;
let score = 0;
let shieldActive = false;
let patternCooldown = 0.5;
const worldItems = [];

// Geometries & Materials for obstacles & No-Coin coins
const coinGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.28, 24);
coinGeo.rotateZ(Math.PI / 2);
const coinMat = new THREE.MeshStandardMaterial({
  color: 0xfacc15,
  emissive: 0xca8a04,
  emissiveIntensity: 0.65,
  metalness: 0.6,
  roughness: 0.2
});

const lowBarrierGeo = new THREE.BoxGeometry(2.45, 1.12, 0.95);
const lowBarrierMat = new THREE.MeshStandardMaterial({
  color: 0xef4444,
  emissive: 0x7f1d1d,
  emissiveIntensity: 0.4
});

// Overhead barrier / gantry: player passes cleanly underneath by pressing crouch ONCE
const highBarrierGeo = new THREE.BoxGeometry(2.55, 1.35, 1.1);
const highBarrierMat = new THREE.MeshStandardMaterial({
  color: 0xa855f7,
  emissive: 0x581c87,
  emissiveIntensity: 0.45
});

function addEntity(mesh, type, hitW, minY, maxY) {
  mesh.castShadow = Boolean(save.settings.highQuality);
  scene.add(mesh);
  worldItems.push({ mesh, type, hitW, minY, maxY });
}

function spawnSubwayPattern() {
  const roll = Math.random();
  const baseZ = -82;

  if (roll < 0.34) {
    // Low barrier on one lane (jump over) + No-Coin coin on another lane to tempt/punish
    const barrierLane = Math.floor(Math.random() * 3);
    const low = new THREE.Mesh(lowBarrierGeo, lowBarrierMat);
    low.position.set(LANES[barrierLane], 0.56, baseZ);
    addEntity(low, 'low', 1.25, 0, 1.18);

    const otherLanes = [0, 1, 2].filter((l) => l !== barrierLane);
    const coinLane = otherLanes[Math.floor(Math.random() * otherLanes.length)];
    const coin = new THREE.Mesh(coinGeo, coinMat);
    coin.position.set(LANES[coinLane], 1.05, baseZ - 4);
    addEntity(coin, 'coin', 1.05, 0.1, 2.2);
  } else if (roll < 0.66) {
    // Overhead bar (single-press crouch to slide underneath)
    const lane = LANES[Math.floor(Math.random() * 3)];
    const high = new THREE.Mesh(highBarrierGeo, highBarrierMat);
    high.position.set(lane, 2.38, baseZ);
    addEntity(high, 'high', 1.3, 1.72, 3.15);
  } else if (roll < 0.88) {
    // Line of 2 No-Coin coins down a lane
    const lane = LANES[Math.floor(Math.random() * 3)];
    for (let k = 0; k < 2; k++) {
      const coin = new THREE.Mesh(coinGeo, coinMat);
      coin.position.set(lane, 1.05, baseZ - k * 5.5);
      addEntity(coin, 'coin', 1.05, 0.1, 2.2);
    }
  } else {
    // Double lane low barriers leaving one safe lane
    const safeLane = Math.floor(Math.random() * 3);
    [0, 1, 2].forEach((l) => {
      if (l !== safeLane) {
        const low = new THREE.Mesh(lowBarrierGeo, lowBarrierMat);
        low.position.set(LANES[l], 0.56, baseZ);
        addEntity(low, 'low', 1.25, 0, 1.18);
      }
    });
  }
}

function clearWorldItems() {
  worldItems.forEach((item) => scene.remove(item.mesh));
  worldItems.length = 0;
}

function startRun() {
  clearWorldItems();
  laneIdx = 1;
  vy = 0;
  crouchTimer = 0;
  elapsedMs = 0;
  distanceM = 0;
  score = 0;
  patternCooldown = 0.45;

  shieldActive = Boolean(save.upgrades.shieldStart);
  if (shieldActive) {
    save.upgrades.shieldStart = false;
    persistSave();
  }
  shieldBadgeEl.classList.toggle('hidden', !shieldActive);
  shieldAura.visible = shieldActive;

  playerGroup.position.set(LANES[laneIdx], 0, 3);
  playerGroup.scale.set(1, 1, 1);

  phase = 'playing';
  showScreen(null);
  playTone(480, 0.12, 'triangle', 0.08);
}

function triggerJump() {
  if (phase !== 'playing') return;
  if (playerGroup.position.y <= 0.05) {
    vy = 12.6;
    crouchTimer = 0;
    playTone(520, 0.11, 'sine', 0.08);
  }
}

// Single-press crouch: one tap lowers the player immediately and pulls airborne player down fast
function triggerSinglePressCrouch() {
  if (phase !== 'playing') return;
  crouchTimer = 0.72;
  if (playerGroup.position.y > 0.05) {
    vy = Math.min(vy, -20);
  }
  playTone(260, 0.1, 'triangle', 0.08);
}

function endRun(reason) {
  phase = 'gameover';
  playerGroup.scale.set(1, 1, 1);
  shieldAura.visible = false;
  playTone(170, 0.28, 'sawtooth', 0.1);

  const finalScore = Math.floor(score);
  const boostMult = 1 + Number(save.upgrades.scoreBoost || 0) * 0.25;
  const reward = Math.max(5, Math.floor((finalScore / 25 + elapsedMs / 1000) * boostMult));

  save.coins += reward;
  if (finalScore > save.bestScore) save.bestScore = finalScore;
  if (elapsedMs > save.bestTimeMs) save.bestTimeMs = elapsedMs;
  persistSave();

  document.getElementById('gameover-reason').textContent = reason;
  document.getElementById('go-score').textContent = finalScore;
  document.getElementById('go-time').textContent = formatChrono(elapsedMs);
  document.getElementById('go-distance').textContent = `${Math.floor(distanceM)} m`;
  document.getElementById('go-reward').textContent = `+${reward} 🪙`;
  document.getElementById('go-best').textContent = Math.floor(save.bestScore);

  showScreen('menu-gameover');
}

// --- CONTROLS ---
window.addEventListener('keydown', (e) => {
  if (phase !== 'playing') return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
    e.preventDefault();
  }

  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'q' || e.key === 'Q') {
    if (laneIdx > 0) {
      laneIdx -= 1;
      playTone(390, 0.06, 'sine', 0.06);
    }
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    if (laneIdx < 2) {
      laneIdx += 1;
      playTone(430, 0.06, 'sine', 0.06);
    }
  } else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'z' || e.key === 'Z') {
    triggerJump();
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    triggerSinglePressCrouch();
  }
});

// Touch swipe support
let touchStartX = 0;
let touchStartY = 0;
window.addEventListener('touchstart', (e) => {
  if (e.touches.length > 0) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }
}, { passive: true });

window.addEventListener('touchend', (e) => {
  if (phase !== 'playing' || e.changedTouches.length === 0) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 28) {
    laneIdx = dx < 0 ? Math.max(0, laneIdx - 1) : Math.min(2, laneIdx + 1);
  } else if (Math.abs(dy) > 28) {
    if (dy < 0) triggerJump();
    else triggerSinglePressCrouch();
  }
}, { passive: true });

// --- MENU BUTTONS ---
document.getElementById('btn-play').addEventListener('click', startRun);
document.getElementById('btn-replay').addEventListener('click', startRun);
document.getElementById('btn-shop').addEventListener('click', () => showScreen('menu-shop'));
document.getElementById('btn-characters').addEventListener('click', () => showScreen('menu-characters'));
document.getElementById('btn-settings').addEventListener('click', () => showScreen('menu-settings'));
document.getElementById('btn-go-menu').addEventListener('click', () => {
  phase = 'menu';
  clearWorldItems();
  showScreen('menu-main');
});

document.querySelectorAll('.btn-back').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-target') || 'menu-main';
    showScreen(target);
  });
});

document.getElementById('set-sound').addEventListener('change', (e) => {
  save.settings.sound = e.target.checked;
  persistSave();
});

document.getElementById('set-quality').addEventListener('change', (e) => {
  save.settings.highQuality = e.target.checked;
  persistSave();
});

document.getElementById('btn-reset-save').addEventListener('click', () => {
  save = structuredClone(DEFAULT_SAVE);
  persistSave();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- MAIN LOOP ---
let lastTime = performance.now();
function animate(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (phase === 'playing') {
    elapsedMs += dt * 1000;
    const sec = elapsedMs / 1000;
    const speed = 26 + sec * 0.45;
    const boostMult = 1 + Number(save.upgrades.scoreBoost || 0) * 0.25;

    distanceM += speed * dt;
    score += speed * dt * 2.2 * boostMult;

    // Move road stripes & side pillars
    for (const s of stripes) {
      s.position.z += speed * dt;
      if (s.position.z > 16) s.position.z -= 144;
    }
    for (const p of pillars) {
      p.position.z += speed * dt;
      if (p.position.z > 16) p.position.z -= 144;
    }

    // Horizontal lane interpolation
    playerGroup.position.x += (LANES[laneIdx] - playerGroup.position.x) * Math.min(1, dt * 18);

    // Single-press crouch handling
    if (crouchTimer > 0) crouchTimer = Math.max(0, crouchTimer - dt);
    const crouched = crouchTimer > 0;
    const targetScaleY = crouched ? 0.44 : 1;
    playerGroup.scale.y += (targetScaleY - playerGroup.scale.y) * Math.min(1, dt * 24);

    // Jump & gravity
    vy += -29 * dt;
    playerGroup.position.y += vy * dt;
    if (playerGroup.position.y <= 0) {
      playerGroup.position.y = 0;
      vy = 0;
    }

    // Spawn Subway-style patterns
    patternCooldown -= dt;
    if (patternCooldown <= 0) {
      spawnSubwayPattern();
      patternCooldown = Math.max(0.52, 1.25 - sec * 0.014);
    }

    // Player hitbox Y range
    const playerBottom = playerGroup.position.y;
    const playerTop = playerGroup.position.y + (crouched ? 0.92 : 2.35);

    for (let i = worldItems.length - 1; i >= 0; i--) {
      const item = worldItems[i];
      item.mesh.position.z += speed * dt;
      if (item.type === 'coin') {
        item.mesh.rotation.x += dt * 3.8;
      }

      const dz = Math.abs(item.mesh.position.z - playerGroup.position.z);
      const dx = Math.abs(item.mesh.position.x - playerGroup.position.x);
      const dyOverlap = playerTop >= item.minY && playerBottom <= item.maxY;

      if (dz < 1.05 && dx < item.hitW && dyOverlap) {
        if (shieldActive) {
          shieldActive = false;
          shieldBadgeEl.classList.add('hidden');
          shieldAura.visible = false;
          scene.remove(item.mesh);
          worldItems.splice(i, 1);
          playTone(600, 0.14, 'triangle', 0.1);
        } else if (item.type === 'coin') {
          endRun('⚠️ NO-COIN : Tu as touché une pièce interdite !');
          break;
        } else if (item.type === 'high') {
          endRun('Collision avec un obstacle haut (1 appui sur Bas/S pour baisser) !');
          break;
        } else {
          endRun('Collision avec une barrière basse (Haut / Espace pour sauter) !');
          break;
        }
      } else if (item.mesh.position.z > 16) {
        scene.remove(item.mesh);
        worldItems.splice(i, 1);
      }
    }

    hudScoreEl.textContent = Math.floor(score);
    hudTimerEl.textContent = formatChrono(elapsedMs);
    hudDistanceEl.textContent = `${Math.floor(distanceM)} m`;
  } else {
    // Gentle idle animation in menus
    boardMesh.rotation.y = Math.sin(now * 0.002) * 0.08;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

refreshAllUI();
showScreen('menu-main');
requestAnimationFrame(animate);