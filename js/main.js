import * as THREE from 'three';
import { tryLoadGLB, createHumanoidRunner, createDetailedTrain, createCoinMesh } from './assets3d.js';
import { createRailwayWorld, RAIL_LANES } from './worldBuilder.js';
import { RailwayAudio } from './audioRailway.js';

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
  { id: 'cyber', name: 'Cyber Runner', desc: 'Veste cyan, baskets néon et foulée équilibrée.', price: 0, color: 0x38bdf8, accent: 0xf97316, glb: 'assets/models/cyber.glb' },
  { id: 'volt', name: 'Volt Sprinter', desc: 'Veste dorée haute tension et accents turquoise.', price: 120, color: 0xfacc15, accent: 0x22d3ee, glb: 'assets/models/volt.glb' },
  { id: 'phantom', name: 'Phantom Pulse', desc: 'Veste violette urbaine et reflets corail.', price: 250, color: 0xa855f7, accent: 0xf43f5e, glb: 'assets/models/phantom.glb' }
];

const SHOP_ITEMS = [
  {
    id: 'shieldStart',
    title: '🛡️ Bouclier de départ',
    desc: 'Absorbe 1 collision (pièce, obstacle ou train) par partie.',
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
const railwayAudio = new RailwayAudio(() => Boolean(save.settings.sound));

function persistSave() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  refreshAllUI();
}

function formatChrono(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

// --- DOM ---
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
  rebuildPlayerRig();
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
            railwayAudio.playCoinPickup();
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
            railwayAudio.playCoinPickup();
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
        railwayAudio.playLaneSwitch();
        persistSave();
      });
    } else {
      btn.textContent = `DÉBLOQUER (${char.price} 🪙)`;
      btn.addEventListener('click', () => {
        if (save.coins >= char.price) {
          save.coins -= char.price;
          save.ownedChars.push(char.id);
          save.selectedChar = char.id;
          railwayAudio.playCoinPickup();
          persistSave();
        }
      });
    }

    card.append(title, desc, btn);
    container.appendChild(card);
  });
}

// --- THREE.JS SETUP ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050914);
scene.fog = new THREE.FogExp2(0x050914, 0.012);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 260);
camera.position.set(0, 4.6, 9.2);
camera.lookAt(0, 1.5, -18);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.25);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xf8fafc, 1.7);
dirLight.position.set(9, 18, 12);
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 1;
dirLight.shadow.camera.far = 95;
const dCam = 20;
dirLight.shadow.camera.left = -dCam;
dirLight.shadow.camera.right = dCam;
dirLight.shadow.camera.top = dCam;
dirLight.shadow.camera.bottom = -dCam;
scene.add(dirLight);

const pickupFlash = new THREE.PointLight(0xfef08a, 0, 12);
scene.add(pickupFlash);

const world = createRailwayWorld(scene);

const playerHolder = new THREE.Group();
playerHolder.position.set(RAIL_LANES[1], 0, 3.5);
scene.add(playerHolder);

let currentCharId = null;
let runnerRig = null;
const glbCache = new Map();

async function rebuildPlayerRig() {
  const charCfg = CHARACTERS.find((c) => c.id === save.selectedChar) || CHARACTERS[0];
  if (currentCharId === charCfg.id && runnerRig) return;
  currentCharId = charCfg.id;

  if (runnerRig) {
    playerHolder.remove(runnerRig.root);
  }

  let extGltf = glbCache.get(charCfg.glb);
  if (extGltf === undefined) {
    extGltf = await tryLoadGLB(charCfg.glb);
    glbCache.set(charCfg.glb, extGltf);
  }

  runnerRig = createHumanoidRunner(charCfg, extGltf);
  playerHolder.add(runnerRig.root);
}

function applyQualitySettings() {
  const high = Boolean(save.settings.highQuality);
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  dirLight.castShadow = high;
  dirLight.intensity = high ? 1.7 : 1.15;
  scene.fog.density = high ? 0.012 : 0.008;
}

// --- VISUAL EFFECTS ---
const fxParticles = [];
const burstGeo = new THREE.OctahedronGeometry(0.13, 0);
const burstMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
const dustGeo = new THREE.SphereGeometry(0.12, 8, 8);
const dustMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.45 });

function spawnBurstParticles(x, y, z, count = 10) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(burstGeo, burstMat);
    m.position.set(x, y, z);
    const angle = (i / count) * Math.PI * 2;
    const speed = 2.5 + Math.random() * 3.5;
    scene.add(m);
    fxParticles.push({
      mesh: m,
      vx: Math.cos(angle) * speed,
      vy: 1.5 + Math.random() * 3.2,
      vz: Math.sin(angle) * speed,
      life: 0.36,
      maxLife: 0.36,
      scaleEnd: 0.05
    });
  }
  pickupFlash.position.set(x, y + 0.5, z);
  pickupFlash.intensity = 4.5;
}

function spawnShoeDust(x, y, z, count = 3) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(dustGeo, dustMat);
    m.position.set(x + (Math.random() - 0.5) * 0.45, y + 0.08, z + (Math.random() - 0.5) * 0.3);
    scene.add(m);
    fxParticles.push({
      mesh: m,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 0.6 + Math.random() * 1.1,
      vz: 1.5 + Math.random() * 2.0,
      life: 0.25,
      maxLife: 0.25,
      scaleEnd: 1.7
    });
  }
}

const streaks = [];
const streakGeo = new THREE.BoxGeometry(0.04, 0.04, 3.8);
const streakMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22 });
for (let i = 0; i < 18; i++) {
  const s = new THREE.Mesh(streakGeo, streakMat);
  const side = i % 2 === 0 ? -1 : 1;
  s.position.set(side * (6.2 + (i % 4) * 1.3), 1.5 + (i % 5) * 1.3, -15 - i * 6);
  scene.add(s);
  streaks.push(s);
}

// --- OBSTACLES, TRAINS & COINS ---
const obstacles = [];
const coins = [];

const railBarrierMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.4 });
const stripeYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.3 });
const crateMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
const postMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.38, metalness: 0.55 });
const overheadMat = new THREE.MeshStandardMaterial({
  color: 0xa855f7,
  emissive: 0x581c87,
  emissiveIntensity: 0.48,
  roughness: 0.32
});

function createObstacleMesh(type) {
  const g = new THREE.Group();

  if (type === 'rail_barrier' || type === 'work_barrier') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.95, 0.35), railBarrierMat);
    bar.position.set(0, 0.65, 0);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.24, 0.38), stripeYellowMat);
    band.position.set(0, 0.65, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.35), concreteMat);
    legL.position.set(-1.05, 0.55, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.35), concreteMat);
    legR.position.set(1.05, 0.55, 0);
    g.add(bar, band, legL, legR);
    return { mesh: g, hitW: 1.18, hitHalfZ: 0.25, minY: 0, maxY: 1.08, reqJump: true, reqCrouch: false };
  }

  if (type === 'crate') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.15, 1.75), crateMat);
    box.position.set(0, 0.575, 0);
    g.add(box);
    return { mesh: g, hitW: 0.88, hitHalfZ: 0.85, minY: 0, maxY: 1.12, reqJump: true, reqCrouch: false };
  }

  if (type === 'concrete') {
    const block = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.05, 1.1), concreteMat);
    block.position.set(0, 0.525, 0);
    g.add(block);
    return { mesh: g, hitW: 1.15, hitHalfZ: 0.52, minY: 0, maxY: 1.02, reqJump: true, reqCrouch: false };
  }

  if (type === 'post') {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.2, 14), postMat);
    post.position.set(0, 1.1, 0);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.14), stripeYellowMat);
    sign.position.set(0, 1.85, 0);
    g.add(post, sign);
    return { mesh: g, hitW: 0.55, hitHalfZ: 0.32, minY: 0, maxY: 2.15, reqJump: false, reqCrouch: false };
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.35, 1.25), overheadMat);
  beam.position.set(0, 2.42, 0);
  const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.25), postMat);
  strutL.position.set(-1.25, 3.1, 0);
  const strutR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.25), postMat);
  strutR.position.set(1.25, 3.1, 0);
  g.add(beam, strutL, strutR);
  return { mesh: g, hitW: 1.25, hitHalfZ: 0.58, minY: 1.78, maxY: 3.1, reqJump: false, reqCrouch: true };
}

function spawnCoinAt(x, y, z, phase = 0) {
  const coin = createCoinMesh();
  coin.position.set(x, y, z);
  coin.rotation.y = phase;
  coin.castShadow = Boolean(save.settings.highQuality);
  scene.add(coin);
  coins.push({ mesh: coin, x, y, z, phase });
}

function spawnCoinLine(laneIdx, startZ, count, spacing = 3.4, arcLift = 0, baseElevation = 0.88) {
  const x = RAIL_LANES[laneIdx];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const arcY = arcLift > 0 ? Math.sin(t * Math.PI) * arcLift : 0;
    const y = baseElevation + arcY;
    const z = startZ - i * spacing;
    spawnCoinAt(x, y, z, i * 0.35);
  }
}

function spawnSideCoinLine(xPos, startZ, count, spacing = 3.6, y = 0.92) {
  for (let i = 0; i < count; i++) {
    spawnCoinAt(xPos, y, startZ - i * spacing, i * 0.4);
  }
}

function isLaneClearNear(laneIdx, zPos, minGapZ = 18) {
  const laneX = RAIL_LANES[laneIdx];
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (Math.abs(obs.mesh.position.x - laneX) > 1.2) continue;
    if (Math.abs(obs.z - zPos) < obs.hitHalfZ + minGapZ) {
      return false;
    }
  }
  return true;
}

function spawnTrain(laneIdx, zPos, mode = 'stationary', runSpeed = 28, wagons = 2, options = {}) {
  const isPassenger = Math.random() < 0.62;
  const train = createDetailedTrain(isPassenger ? 'passenger' : 'freight', wagons, options);
  train.group.position.set(RAIL_LANES[laneIdx], 0, zPos);
  scene.add(train.group);

  let speedZ = 0;
  if (mode === 'oncoming') {
    speedZ = runSpeed * 0.52 + 9;
  } else if (mode === 'adjacent_cruise') {
    speedZ = runSpeed * 0.24;
  }

  obstacles.push({
    kind: 'train',
    mode,
    mesh: train.group,
    wheels: train.wheels,
    ramps: train.ramps || [],
    roofY: train.roofY,
    climbable: Boolean(options.climbable || (train.ramps && train.ramps.length > 0)),
    lane: laneIdx,
    z: zPos,
    speedZ,
    hitW: 1.26,
    hitHalfZ: train.length / 2 - 0.15,
    minY: 0,
    maxY: train.height,
    announcedPass: false
  });
}

function spawnObstacle(type, laneIdx, zPos) {
  if (!isLaneClearNear(laneIdx, zPos, 16)) return;
  const spec = createObstacleMesh(type);
  spec.mesh.position.set(RAIL_LANES[laneIdx], 0, zPos);
  spec.mesh.traverse((obj) => {
    if (obj.isMesh) obj.castShadow = Boolean(save.settings.highQuality);
  });
  scene.add(spec.mesh);

  obstacles.push({
    kind: type,
    mesh: spec.mesh,
    wheels: [],
    ramps: [],
    roofY: 0,
    climbable: false,
    lane: laneIdx,
    z: zPos,
    speedZ: 0,
    hitW: spec.hitW,
    hitHalfZ: spec.hitHalfZ,
    minY: spec.minY,
    maxY: spec.maxY,
    reqJump: spec.reqJump,
    reqCrouch: spec.reqCrouch
  });
}

function generateWave(sec, runSpeed) {
  const baseZ = -112;
  const difficulty = Math.min(1, sec / 90);
  const climbLane = Math.floor(Math.random() * 3);
  const sideLanes = [0, 1, 2].filter((l) => l !== climbLane);

  const roll = Math.random();

  if (roll < 0.42) {
    const wagons = 2 + (Math.random() < 0.5 ? 1 : 0);
    spawnTrain(climbLane, baseZ, 'stationary', runSpeed, wagons, {
      climbable: true,
      hasRearRamp: true,
      hasFrontRamp: Math.random() < 0.65
    });

    const trainData = createDetailedTrain('passenger', wagons, {});
    const roofCoinY = trainData.roofY + 0.92;
    const halfLen = (wagons * 15) / 2;

    spawnCoinLine(climbLane, baseZ + halfLen - 2.5, 5, 3.4, 0, roofCoinY);
    spawnSideCoinLine(RAIL_LANES[climbLane] + 1.85, baseZ + halfLen - 1, 4, 4.2, 0.92);

    const mode = sec > 10 && Math.random() < 0.38 + difficulty * 0.25 ? 'oncoming' : 'adjacent_cruise';
    spawnTrain(sideLanes[0], baseZ - 14, mode, runSpeed, 2, { climbable: false });
    if (mode === 'oncoming') {
      railwayAudio.playChouChou();
    }

    if (Math.random() < 0.7) {
      spawnObstacle('overhead', sideLanes[1], baseZ - 6);
      spawnCoinLine(sideLanes[1], baseZ - 3, 3, 3.2, 0, 0.55);
    }
  } else if (roll < 0.7) {
    const jumpTypes = ['rail_barrier', 'work_barrier', 'crate', 'concrete'];
    const t1 = jumpTypes[Math.floor(Math.random() * jumpTypes.length)];
    spawnObstacle(t1, climbLane, baseZ);
    spawnCoinLine(climbLane, baseZ + 2.5, 4, 3.0, 1.45, 0.88);

    spawnCoinLine(sideLanes[0], baseZ + 6, 4, 3.4, 0, 0.88);
  } else {
    spawnObstacle('overhead', climbLane, baseZ);
    spawnCoinLine(climbLane, baseZ + 3, 4, 3.2, 0, 0.55);
    spawnObstacle('post', sideLanes[0], baseZ - 8);
    spawnCoinLine(sideLanes[1], baseZ + 5, 4, 3.4, 0, 0.88);
  }
}

function clearEntities() {
  obstacles.forEach((o) => scene.remove(o.mesh));
  obstacles.length = 0;
  coins.forEach((c) => scene.remove(c.mesh));
  coins.length = 0;
  fxParticles.forEach((p) => scene.remove(p.mesh));
  fxParticles.length = 0;
}

// --- GAME PHASE, PHYSICS & ZERO-DELAY INPUTS ---
let phase = 'menu';
let laneIdx = 1;
let vy = 0;
let crouchTimer = 0;
let airJumpsLeft = 1;
let wasAirborne = false;
let wasOnTrain = false;
let cameraLandKick = 0;
let dustTimer = 0;
let elapsedMs = 0;
let distanceM = 0;
let score = 0;
let shieldActive = false;
let waveTimer = 0.55;
let lastZone = 'station';

function currentSupportHeight(x, z) {
  let supportY = 0;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.kind !== 'train' || !obs.climbable) continue;
    const dx = Math.abs(obs.mesh.position.x - x);
    if (dx > obs.hitW + 0.12) continue;

    const relZ = z - obs.z;
    for (let r = 0; r < obs.ramps.length; r++) {
      const ramp = obs.ramps[r];
      if (relZ <= ramp.zNear && relZ >= ramp.zFar) {
        const progress =
          ramp.endSign > 0
            ? THREE.MathUtils.clamp((ramp.zNear - relZ) / ramp.length, 0, 1)
            : THREE.MathUtils.clamp((relZ - ramp.zFar) / ramp.length, 0, 1);
        supportY = Math.max(supportY, progress * ramp.roofY);
      }
    }

    if (Math.abs(relZ) <= obs.hitHalfZ + 0.25) {
      supportY = Math.max(supportY, obs.roofY);
    }
  }
  return supportY;
}

function startRun() {
  clearEntities();
  laneIdx = 1;
  vy = 0;
  crouchTimer = 0;
  airJumpsLeft = 1;
  wasAirborne = false;
  wasOnTrain = false;
  cameraLandKick = 0;
  elapsedMs = 0;
  distanceM = 0;
  score = 0;
  waveTimer = 0.55;

  shieldActive = Boolean(save.upgrades.shieldStart);
  if (shieldActive) {
    save.upgrades.shieldStart = false;
    persistSave();
  }
  shieldBadgeEl.classList.toggle('hidden', !shieldActive);

  playerHolder.position.set(RAIL_LANES[laneIdx], 0, 3.5);
  playerHolder.rotation.set(0, 0, 0);
  runnerRig?.setState('run');
  runnerRig?.triggerImpulse(0.16);

  phase = 'playing';
  showScreen(null);
  railwayAudio.playChouChou();
}

function triggerJump() {
  if (phase !== 'playing') return;
  const groundY = currentSupportHeight(playerHolder.position.x, playerHolder.position.z);
  const nearSupport = playerHolder.position.y <= groundY + 0.35;

  if (nearSupport) {
    vy = 13.8;
    airJumpsLeft = 1;
    crouchTimer = 0;
    wasOnTrain = false;
    wasAirborne = true;
    runnerRig?.setState('jump');
    runnerRig?.triggerImpulse(0.18);
    spawnShoeDust(playerHolder.position.x, playerHolder.position.y, playerHolder.position.z, 4);
    railwayAudio.playJump();
  } else if (airJumpsLeft > 0) {
    airJumpsLeft -= 1;
    vy = 13.4;
    crouchTimer = 0;
    wasOnTrain = false;
    wasAirborne = true;
    runnerRig?.setState('jump');
    runnerRig?.triggerImpulse(0.2);
    spawnShoeDust(playerHolder.position.x, playerHolder.position.y, playerHolder.position.z, 3);
    railwayAudio.playJump();
  }
}

function triggerSinglePressCrouch() {
  if (phase !== 'playing') return;
  crouchTimer = 0.68;
  const groundY = currentSupportHeight(playerHolder.position.x, playerHolder.position.z);
  if (playerHolder.position.y > groundY + 0.08) {
    vy = Math.min(vy, -25);
  }
  runnerRig?.setState('slide');
  runnerRig?.triggerImpulse(0.12);
  spawnShoeDust(playerHolder.position.x, playerHolder.position.y, playerHolder.position.z, 4);
  railwayAudio.playSlide();
}

function endRun(reason) {
  phase = 'gameover';
  crouchTimer = 0;
  runnerRig?.setState('crash');
  railwayAudio.playBrake();
  railwayAudio.playCrash();
  railwayAudio.updateContinuous(0, false, 0, false, false);

  const finalScore = Math.floor(score);
  const boostMult = 1 + Number(save.upgrades.scoreBoost || 0) * 0.25;
  const reward = Math.max(5, Math.floor((finalScore / 22 + elapsedMs / 1000) * boostMult));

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

window.addEventListener('keydown', (e) => {
  if (phase !== 'playing') return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
    e.preventDefault();
  }

  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'q' || e.key === 'Q') {
    if (laneIdx > 0) {
      laneIdx -= 1;
      crouchTimer = 0;
      railwayAudio.playLaneSwitch();
    }
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    if (laneIdx < 2) {
      laneIdx += 1;
      crouchTimer = 0;
      railwayAudio.playLaneSwitch();
    }
  } else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'z' || e.key === 'Z') {
    triggerJump();
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    triggerSinglePressCrouch();
  }
});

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
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24) {
    laneIdx = dx < 0 ? Math.max(0, laneIdx - 1) : Math.min(2, laneIdx + 1);
    railwayAudio.playLaneSwitch();
  } else if (Math.abs(dy) > 24) {
    if (dy < 0) triggerJump();
    else triggerSinglePressCrouch();
  }
}, { passive: true });

// --- UI EVENTS ---
document.getElementById('btn-play').addEventListener('click', startRun);
document.getElementById('btn-replay').addEventListener('click', startRun);
document.getElementById('btn-shop').addEventListener('click', () => showScreen('menu-shop'));
document.getElementById('btn-characters').addEventListener('click', () => showScreen('menu-characters'));
document.getElementById('btn-settings').addEventListener('click', () => showScreen('menu-settings'));
document.getElementById('btn-go-menu').addEventListener('click', () => {
  phase = 'menu';
  clearEntities();
  railwayAudio.updateContinuous(0, false, 0, false, false);
  runnerRig?.setState('run');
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
  currentCharId = null;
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
  const timeSec = now / 1000;

  if (pickupFlash.intensity > 0) {
    pickupFlash.intensity = Math.max(0, pickupFlash.intensity - dt * 22);
  }

  for (let i = fxParticles.length - 1; i >= 0; i--) {
    const p = fxParticles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      fxParticles.splice(i, 1);
      continue;
    }
    p.vy -= 14 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    const ratio = 1 - p.life / p.maxLife;
    const sc = THREE.MathUtils.lerp(1, p.scaleEnd, ratio);
    p.mesh.scale.setScalar(Math.max(0.05, sc));
  }

  if (phase === 'playing') {
    elapsedMs += dt * 1000;
    const sec = elapsedMs / 1000;
    const runSpeed = Math.min(54, 29 + sec * 0.44);
    const speedRatio = (runSpeed - 25) / 28;
    const boostMult = 1 + Number(save.upgrades.scoreBoost || 0) * 0.25;

    distanceM += runSpeed * dt;
    score += runSpeed * dt * 2.5 * boostMult;

    const zoneCycle = Math.floor(distanceM / 180) % 3;
    const zoneName = zoneCycle === 0 ? 'station' : zoneCycle === 1 ? 'tunnel' : 'open';
    if (zoneName !== lastZone) {
      lastZone = zoneName;
      railwayAudio.setZone(zoneName);
    }

    world.updateWorld(dt, runSpeed, Boolean(save.settings.highQuality));

    for (const s of streaks) {
      s.position.z += runSpeed * 1.45 * dt;
      if (s.position.z > 14) s.position.z -= 108;
    }

    const targetX = RAIL_LANES[laneIdx];
    const prevX = playerHolder.position.x;
    playerHolder.position.x += (targetX - playerHolder.position.x) * Math.min(1, dt * 22);
    playerHolder.rotation.z = THREE.MathUtils.clamp((prevX - playerHolder.position.x) * 0.16, -0.24, 0.24);

    if (crouchTimer > 0) {
      crouchTimer = Math.max(0, crouchTimer - dt);
    }
    const isCrouching = crouchTimer > 0;

    const supportY = currentSupportHeight(playerHolder.position.x, playerHolder.position.z);
    const canLandOnRoof = supportY > 0.15 && playerHolder.position.y <= supportY + 0.25 && vy <= 1.5;

    if (canLandOnRoof) {
      if (wasAirborne || !wasOnTrain) {
        railwayAudio.playLand(true);
        runnerRig?.triggerImpulse(0.16);
        cameraLandKick = 0.16;
        spawnShoeDust(playerHolder.position.x, supportY, playerHolder.position.z, 4);
      }
      playerHolder.position.y = supportY;
      vy = 0;
      airJumpsLeft = 1;
      wasAirborne = false;
      wasOnTrain = true;
    } else {
      vy += -32 * dt;
      playerHolder.position.y += vy * dt;

      if (playerHolder.position.y <= 0) {
        if (wasAirborne || wasOnTrain) {
          railwayAudio.playLand(false);
          runnerRig?.triggerImpulse(0.18);
          cameraLandKick = 0.2;
          spawnShoeDust(playerHolder.position.x, 0, playerHolder.position.z, 5);
        }
        playerHolder.position.y = 0;
        vy = 0;
        airJumpsLeft = 1;
        wasAirborne = false;
        wasOnTrain = false;
      } else {
        wasAirborne = true;
        if (playerHolder.position.y < supportY - 0.1) {
          wasOnTrain = false;
        }
      }
    }

    const groundedNow = !wasAirborne || canLandOnRoof;
    railwayAudio.updateContinuous(dt, true, speedRatio, groundedNow, wasOnTrain);

    if (groundedNow) {
      dustTimer -= dt;
      if (dustTimer <= 0) {
        dustTimer = 0.19;
        spawnShoeDust(playerHolder.position.x, playerHolder.position.y, playerHolder.position.z, 1);
      }
    }

    if (playerHolder.position.y > supportY + 0.14) {
      runnerRig?.setState('jump');
    } else if (isCrouching) {
      runnerRig?.setState('slide');
    } else {
      runnerRig?.setState('run');
    }

    runnerRig?.update(dt, timeSec, runSpeed / 28, shieldActive, isCrouching);

    const targetFov = 62 + speedRatio * 5.5;
    if (Math.abs(camera.fov - targetFov) > 0.02) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
    if (cameraLandKick > 0) {
      cameraLandKick = Math.max(0, cameraLandKick - dt * 1.4);
    }

    camera.position.x += (playerHolder.position.x * 0.68 - camera.position.x) * Math.min(1, dt * 11);
    camera.position.y += (4.5 + playerHolder.position.y * 0.65 - cameraLandKick - camera.position.y) * Math.min(1, dt * 11);
    camera.position.z += (9.0 - camera.position.z) * Math.min(1, dt * 11);
    camera.lookAt(playerHolder.position.x * 0.48, 1.5 + playerHolder.position.y * 0.55, -18);

    waveTimer -= dt;
    if (waveTimer <= 0) {
      generateWave(sec, runSpeed);
      waveTimer = Math.max(0.68, 1.42 - sec * 0.009);
    }

    const pBot = playerHolder.position.y;
    const pTop = playerHolder.position.y + (isCrouching ? 0.92 : 1.88);
    const pX = playerHolder.position.x;
    const pZ = playerHolder.position.z;

    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.z += runSpeed * dt;
      c.mesh.position.z = c.z;
      const liveY = c.y + Math.sin(timeSec * 4.6 + c.phase) * 0.08;
      c.mesh.position.y = liveY;
      c.mesh.rotation.y += dt * 4.5;

      const hitCoinZ = Math.abs(c.z - pZ) < 0.58;
      const hitCoinX = Math.abs(c.x - pX) < 0.72;
      const hitCoinY = pTop >= liveY - 0.62 && pBot <= liveY + 0.62;

      if (hitCoinZ && hitCoinX && hitCoinY) {
        railwayAudio.playCoinPickup();
        spawnBurstParticles(c.x, liveY, c.z, 10);
        if (shieldActive) {
          shieldActive = false;
          shieldBadgeEl.classList.add('hidden');
          scene.remove(c.mesh);
          coins.splice(i, 1);
        } else {
          endRun('⚠️ MODE NO-COIN : Tu as touché une pièce dorée !');
          break;
        }
      } else if (c.z > 18) {
        scene.remove(c.mesh);
        coins.splice(i, 1);
      }
    }

    if (phase !== 'playing') {
      renderer.render(scene, camera);
      requestAnimationFrame(animate);
      return;
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      obs.z += (runSpeed + obs.speedZ) * dt;
      obs.mesh.position.z = obs.z;

      if (!obs.announcedPass && obs.kind === 'train' && Math.abs(obs.z - pZ) < 26) {
        obs.announcedPass = true;
        railwayAudio.playTrainPass(obs.mode === 'oncoming' ? 1.0 : 0.65);
      }

      if (obs.wheels && obs.wheels.length > 0) {
        for (const w of obs.wheels) {
          w.rotation.x += (runSpeed + obs.speedZ) * dt * 2.5;
        }
      }

      if (obs.kind === 'train' && obs.climbable && wasOnTrain && Math.abs(obs.mesh.position.x - pX) < obs.hitW) {
        continue;
      }

      const dz = Math.abs(obs.z - pZ);
      const dx = Math.abs(obs.mesh.position.x - pX);
      const dy = pTop >= obs.minY + 0.06 && pBot <= obs.maxY - 0.04;

      if (dz < obs.hitHalfZ + 0.36 && dx < obs.hitW && dy) {
        if (shieldActive) {
          shieldActive = false;
          shieldBadgeEl.classList.add('hidden');
          scene.remove(obs.mesh);
          obstacles.splice(i, 1);
          railwayAudio.playBrake();
        } else if (obs.kind === 'train') {
          const msg =
            obs.mode === 'oncoming'
              ? 'Collision frontale avec un train arrivant de face !'
              : 'Collision avec un train sur la voie !';
          endRun(msg);
          break;
        } else if (obs.reqCrouch) {
          endRun('Obstacle suspendu touché (1 appui sur Bas / S pour glisser) !');
          break;
        } else if (obs.reqJump) {
          endRun('Barrière ou bloc touché (Haut / Espace pour sauter) !');
          break;
        } else {
          endRun('Poteau touché ! Change de voie pour esquiver.');
          break;
        }
      } else if (obs.z - obs.hitHalfZ > 22) {
        scene.remove(obs.mesh);
        obstacles.splice(i, 1);
      }
    }

    hudScoreEl.textContent = Math.floor(score);
    hudTimerEl.textContent = formatChrono(elapsedMs);
    hudDistanceEl.textContent = `${Math.floor(distanceM)} m`;
  } else {
    runnerRig?.setState('run');
    runnerRig?.update(dt, timeSec, 0.75, false, false);
    world.updateWorld(dt, 14, Boolean(save.settings.highQuality));
    camera.position.lerp(new THREE.Vector3(0, 4.6, 9.2), Math.min(1, dt * 6));
    camera.lookAt(0, 1.5, -18);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

refreshAllUI();
showScreen('menu-main');
requestAnimationFrame(animate);