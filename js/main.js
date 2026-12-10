import * as THREE from 'three';
import { BLOCK_CHARACTERS, COSMETIC_ITEMS, tryLoadGLB, createHumanoidRunner, createDetailedTrain, createCoinMesh } from './assets3d.js';
import { createRailwayWorld, RAIL_LANES } from './worldBuilder.js';
import { RailwayAudio } from './audioRailway.js';

const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="12" fill="#1e293b"/><rect x="24" y="20" width="48" height="48" rx="6" fill="#38bdf8"/><rect x="34" y="36" width="10" height="10" fill="#0f172a"/><rect x="52" y="36" width="10" height="10" fill="#0f172a"/><rect x="36" y="54" width="24" height="6" fill="#0f172a"/></svg>`
  );

function byId(id) {
  return document.getElementById(id);
}

let currentUser = null;
let tabLeaseId = '';
let pendingAvatarData = '';
let profileAvatarDraft = '';
let activeLeaderboardTab = 'nocoin';
let leaderboardCache = { byNoCoin: [], byScore: [], byTime: [] };
let dayCycleMode = 'auto'; // 'auto' | 'day' | 'night'

const railwayAudio = new RailwayAudio(() => Boolean(currentUser?.settings?.sound ?? true));

function formatChrono(ms) {
  const totalSec = Math.max(0, Number(ms || 0) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((Number(ms || 0) % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (tabLeaseId) headers['x-tab-lease'] = tabLeaseId;
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur HTTP ${res.status}`);
  }
  return data;
}

function readImageFileAsDataUrl(file, cb) {
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    setAuthFeedback('Format accepté : PNG, JPG ou WEBP.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 128, 128);
      cb(c.toDataURL('image/jpeg', 0.82));
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

const authScreen = byId('auth-screen');
const authFeedback = byId('auth-feedback');
const formLogin = byId('form-login');
const formRegister = byId('form-register');
const formRecover = byId('form-recover');

const hudEl = byId('hud');
const hudScoreEl = byId('hud-score');
const hudTimerEl = byId('hud-timer');
const hudNoCoinEl = byId('hud-nocoin');
const hudRunCoinsEl = byId('hud-run-coins');
const hudGoldEl = byId('hud-gold');
const hudJumpStateEl = byId('hud-jump-state');
const hudGoldTimerEl = byId('hud-gold-timer');

const overlays = {
  'menu-main': byId('menu-main'),
  'menu-shop': byId('menu-shop'),
  'menu-leaderboard': byId('menu-leaderboard'),
  'menu-profile': byId('menu-profile'),
  'menu-servers': byId('menu-servers'),
  'menu-settings': byId('menu-settings'),
  'menu-gameover': byId('menu-gameover')
};

function setAuthFeedback(msg, type = 'error') {
  if (!authFeedback) return;
  if (!msg) {
    authFeedback.classList.add('hidden');
    authFeedback.textContent = '';
    return;
  }
  authFeedback.textContent = msg;
  authFeedback.className = `mc-feedback ${type}`;
}

function showScreen(screenId) {
  if (!currentUser) {
    authScreen?.classList.remove('hidden');
    authScreen?.classList.add('active');
    Object.values(overlays).forEach((el) => el?.classList.add('hidden'));
    hudEl?.classList.add('hidden');
    return;
  }
  authScreen?.classList.add('hidden');
  authScreen?.classList.remove('active');

  Object.values(overlays).forEach((el) => {
    el?.classList.add('hidden');
    el?.classList.remove('active');
  });

  if (screenId && overlays[screenId]) {
    overlays[screenId].classList.remove('hidden');
    overlays[screenId].classList.add('active');
    hudEl?.classList.add('hidden');
  } else {
    hudEl?.classList.remove('hidden');
  }
}

function avatarSrc(user) {
  return user && user.avatarData ? user.avatarData : DEFAULT_AVATAR;
}

function refreshAllUI() {
  if (!currentUser) {
    showScreen(null);
    return;
  }

  const av = avatarSrc(currentUser);
  if (byId('top-avatar')) byId('top-avatar').src = av;
  if (byId('top-username')) byId('top-username').textContent = currentUser.displayName || currentUser.username;
  if (byId('top-gold-countdown')) byId('top-gold-countdown').textContent = `+1 GOLD dans ${currentUser.nextGoldInSec || 30}s`;
  if (hudGoldTimerEl) hudGoldTimerEl.textContent = `+1 GOLD dans ${currentUser.nextGoldInSec || 30}s`;

  if (byId('menu-gold')) byId('menu-gold').textContent = Math.floor(currentUser.gold || 0);
  if (byId('menu-coins')) byId('menu-coins').textContent = Math.floor(runCoins || 0);
  if (byId('shop-gold')) byId('shop-gold').textContent = Math.floor(currentUser.gold || 0);
  if (hudGoldEl) hudGoldEl.textContent = Math.floor(currentUser.gold || 0);

  if (byId('prof-username-tag')) byId('prof-username-tag').textContent = `@${currentUser.username}`;
  if (byId('prof-avatar')) byId('prof-avatar').src = profileAvatarDraft || av;
  if (byId('prof-gold')) byId('prof-gold').textContent = Math.floor(currentUser.gold || 0);
  if (byId('prof-best-time')) byId('prof-best-time').textContent = formatChrono(currentUser.bestTimeMs);
  if (byId('prof-best-nocoin')) byId('prof-best-nocoin').textContent = formatChrono(currentUser.bestNoCoinMs);
  if (byId('prof-runs')) byId('prof-runs').textContent = Math.floor(currentUser.totalRuns || 0);
  if (byId('prof-best-score')) byId('prof-best-score').textContent = Math.floor(currentUser.bestScore || 0);

  if (byId('set-sound')) byId('set-sound').checked = Boolean(currentUser.settings?.sound ?? true);
  if (byId('set-quality')) byId('set-quality').checked = Boolean(currentUser.settings?.highQuality ?? true);

  renderShop();
  renderProfileOwnedChars();
  renderLeaderboard();
  rebuildPlayerRig();
  applyQualitySettings();
}

function renderShop() {
  if (!currentUser) return;
  const charGrid = byId('shop-characters');
  const cosGrid = byId('shop-cosmetics');
  if (!charGrid || !cosGrid) return;
  charGrid.innerHTML = '';
  cosGrid.innerHTML = '';

  const ownedChars = Array.isArray(currentUser.ownedChars) ? currentUser.ownedChars : ['cyber'];
  const ownedItems = Array.isArray(currentUser.ownedItems) ? currentUser.ownedItems : ['skin_cyber_classic'];

  BLOCK_CHARACTERS.forEach((ch) => {
    const owned = ownedChars.includes(ch.id);
    const equipped = currentUser.selectedChar === ch.id;
    const card = document.createElement('div');
    card.className = 'shop-card';

    const swatch = document.createElement('div');
    swatch.className = 'shop-swatch';
    swatch.style.background = ch.cssGrad;

    const title = document.createElement('strong');
    title.textContent = ch.name;

    const price = document.createElement('div');
    price.className = 'shop-price';
    price.textContent = ch.price === 0 ? 'GRATUIT' : `${ch.price} GOLD`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mc-btn sm';
    if (equipped) {
      btn.textContent = '✓ ÉQUIPÉ';
      btn.classList.add('mc-btn-slate');
      btn.disabled = true;
    } else if (owned) {
      btn.textContent = 'ÉQUIPER';
      btn.classList.add('mc-btn-emerald');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const data = await api('/api/shop/equip', { method: 'POST', body: JSON.stringify({ itemId: ch.id }) });
          currentUser = data.user;
          railwayAudio.playLaneSwitch();
          refreshAllUI();
        } catch (e) {
          alert(e.message);
        } finally {
          btn.disabled = false;
        }
      });
    } else {
      btn.textContent = `ACHETER (${ch.price} GOLD)`;
      btn.classList.add('mc-btn-gold');
      btn.disabled = (currentUser.gold || 0) < ch.price;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const data = await api('/api/shop/purchase', {
            method: 'POST',
            body: JSON.stringify({ itemId: ch.id, leaseId: tabLeaseId })
          });
          currentUser = data.user;
          railwayAudio.playCoinPickup();
          refreshAllUI();
        } catch (e) {
          alert(e.message);
        } finally {
          btn.disabled = false;
        }
      });
    }

    card.append(swatch, title, price, btn);
    charGrid.appendChild(card);
  });

  COSMETIC_ITEMS.forEach((item) => {
    const owned = ownedItems.includes(item.id);
    const equipped = currentUser.selectedTrail === item.trail;
    const card = document.createElement('div');
    card.className = 'shop-card';

    const swatch = document.createElement('div');
    swatch.className = 'shop-swatch';
    swatch.style.background = item.colorHex;

    const title = document.createElement('strong');
    title.textContent = item.name;

    const price = document.createElement('div');
    price.className = 'shop-price';
    price.textContent = item.price === 0 ? 'INCLUS' : `${item.price} GOLD`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mc-btn sm';
    if (equipped) {
      btn.textContent = '✓ ACTIF';
      btn.classList.add('mc-btn-slate');
      btn.disabled = true;
    } else if (owned) {
      btn.textContent = 'ÉQUIPER';
      btn.classList.add('mc-btn-emerald');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const data = await api('/api/shop/equip', { method: 'POST', body: JSON.stringify({ itemId: item.id }) });
          currentUser = data.user;
          railwayAudio.playLaneSwitch();
          refreshAllUI();
        } catch (e) {
          alert(e.message);
        } finally {
          btn.disabled = false;
        }
      });
    } else {
      btn.textContent = `ACHETER (${item.price} GOLD)`;
      btn.classList.add('mc-btn-gold');
      btn.disabled = (currentUser.gold || 0) < item.price;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const data = await api('/api/shop/purchase', {
            method: 'POST',
            body: JSON.stringify({ itemId: item.id, leaseId: tabLeaseId })
          });
          currentUser = data.user;
          railwayAudio.playCoinPickup();
          refreshAllUI();
        } catch (e) {
          alert(e.message);
        } finally {
          btn.disabled = false;
        }
      });
    }

    card.append(swatch, title, price, btn);
    cosGrid.appendChild(card);
  });
}

function renderProfileOwnedChars() {
  if (!currentUser) return;
  const wrap = byId('prof-owned-chars');
  if (!wrap) return;
  wrap.innerHTML = '';
  (currentUser.ownedChars || ['cyber']).forEach((cid) => {
    const ch = BLOCK_CHARACTERS.find((x) => x.id === cid);
    const pill = document.createElement('span');
    pill.className = 'mc-pill';
    pill.textContent = ch ? ch.name : cid;
    wrap.appendChild(pill);
  });
}

async function fetchLeaderboard() {
  if (!currentUser) return;
  try {
    leaderboardCache = await api('/api/leaderboard');
    renderLeaderboard();
  } catch {}
}

function renderLeaderboard() {
  const listEl = byId('leaderboard-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  const rows =
    activeLeaderboardTab === 'score'
      ? leaderboardCache.byScore
      : activeLeaderboardTab === 'time'
      ? leaderboardCache.byTime
      : leaderboardCache.byNoCoin;

  if (!rows || rows.length === 0) {
    listEl.innerHTML = '<p class="mc-muted">Aucun joueur classé pour le moment.</p>';
    return;
  }

  rows.forEach((r, idx) => {
    const row = document.createElement('div');
    row.className = `lb-row ${idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : ''}`;

    const rank = document.createElement('div');
    rank.className = 'lb-rank';
    rank.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;

    const av = document.createElement('img');
    av.className = 'mc-avatar sm';
    av.src = r.avatarData || DEFAULT_AVATAR;
    av.alt = r.displayName || r.username;

    const name = document.createElement('div');
    name.className = 'lb-name';
    name.textContent = r.displayName || r.username;

    const val = document.createElement('div');
    val.className = 'lb-val';
    if (activeLeaderboardTab === 'score') {
      val.textContent = `${Math.floor(r.best_score || 0)} PTS`;
    } else if (activeLeaderboardTab === 'time') {
      val.textContent = formatChrono(r.best_time_ms || 0);
    } else {
      val.textContent = formatChrono(r.best_no_coin_ms || 0);
    }

    row.append(rank, av, name, val);
    listEl.appendChild(row);
  });
}

function switchAuthTab(tab) {
  document.querySelectorAll('#auth-screen .mc-tab').forEach((t) => t.classList.remove('active'));
  formLogin?.classList.add('hidden');
  formRegister?.classList.add('hidden');
  formRecover?.classList.add('hidden');
  setAuthFeedback('');

  if (tab === 'register') {
    byId('tab-register')?.classList.add('active');
    formRegister?.classList.remove('hidden');
  } else if (tab === 'recover') {
    byId('tab-recover')?.classList.add('active');
    formRecover?.classList.remove('hidden');
  } else {
    byId('tab-login')?.classList.add('active');
    formLogin?.classList.remove('hidden');
  }
}

function bindAllUIEvents() {
  byId('tab-login')?.addEventListener('click', () => switchAuthTab('login'));
  byId('tab-register')?.addEventListener('click', () => switchAuthTab('register'));
  byId('tab-recover')?.addEventListener('click', () => switchAuthTab('recover'));

  byId('toggle-login-pw')?.addEventListener('click', () => {
    const inp = byId('login-password');
    if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  if (byId('reg-avatar-preview')) byId('reg-avatar-preview').src = DEFAULT_AVATAR;
  byId('reg-avatar-file')?.addEventListener('change', (e) => {
    readImageFileAsDataUrl(e.target.files?.[0], (dataUrl) => {
      pendingAvatarData = dataUrl;
      if (byId('reg-avatar-preview')) byId('reg-avatar-preview').src = dataUrl;
    });
  });

  formLogin?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthFeedback('');
    try {
      const identifier = (byId('login-identifier')?.value || '').trim();
      const password = byId('login-password')?.value || '';
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password })
      });
      currentUser = data.user;
      tabLeaseId = data.leaseId || '';
      profileAvatarDraft = '';
      if (byId('prof-display-name')) byId('prof-display-name').value = currentUser.displayName || currentUser.username;
      refreshAllUI();
      showScreen('menu-main');
      fetchLeaderboard();
    } catch (err) {
      setAuthFeedback(err.message, 'error');
    }
  });

  formRegister?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthFeedback('');
    try {
      const username = (byId('reg-username')?.value || '').trim();
      const email = (byId('reg-email')?.value || '').trim();
      const password = byId('reg-password')?.value || '';
      const confirmPassword = byId('reg-confirm')?.value || '';

      const data = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username,
          email,
          password,
          confirmPassword,
          avatarData: pendingAvatarData
        })
      });
      currentUser = data.user;
      tabLeaseId = data.leaseId || '';
      pendingAvatarData = '';
      profileAvatarDraft = '';
      if (byId('prof-display-name')) byId('prof-display-name').value = currentUser.displayName || currentUser.username;
      refreshAllUI();
      showScreen('menu-main');
      fetchLeaderboard();
    } catch (err) {
      setAuthFeedback(err.message, 'error');
    }
  });

  formRecover?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthFeedback('');
    try {
      const email = (byId('rec-email')?.value || '').trim();
      const newPassword = byId('rec-password')?.value || '';
      const data = await api('/api/auth/recover', {
        method: 'POST',
        body: JSON.stringify({ email, newPassword })
      });
      setAuthFeedback(data.message || 'Mot de passe mis à jour.', 'ok');
      switchAuthTab('login');
    } catch (err) {
      setAuthFeedback(err.message, 'error');
    }
  });

  byId('btn-logout')?.addEventListener('click', async () => {
    phase = 'menu';
    clearEntities();
    railwayAudio.updateContinuous(0, false, 0, false, false);
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    currentUser = null;
    tabLeaseId = '';
    showScreen(null);
  });

  byId('prof-avatar-file')?.addEventListener('change', (e) => {
    readImageFileAsDataUrl(e.target.files?.[0], (dataUrl) => {
      profileAvatarDraft = dataUrl;
      if (byId('prof-avatar')) byId('prof-avatar').src = dataUrl;
    });
  });

  byId('btn-save-profile')?.addEventListener('click', async () => {
    if (!currentUser) return;
    const displayName = (byId('prof-display-name')?.value || '').trim();
    const payload = { displayName };
    if (profileAvatarDraft) payload.avatarData = profileAvatarDraft;
    try {
      const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify(payload) });
      currentUser = data.user;
      profileAvatarDraft = '';
      railwayAudio.playCoinPickup();
      refreshAllUI();
      alert('Profil enregistré.');
    } catch (err) {
      alert(err.message);
    }
  });

  byId('btn-shop')?.addEventListener('click', () => {
    refreshAllUI();
    showScreen('menu-shop');
  });
  byId('btn-leaderboard')?.addEventListener('click', () => {
    fetchLeaderboard();
    showScreen('menu-leaderboard');
  });
  byId('btn-profile')?.addEventListener('click', () => {
    if (currentUser && byId('prof-display-name')) {
      byId('prof-display-name').value = currentUser.displayName || currentUser.username;
      profileAvatarDraft = '';
    }
    refreshAllUI();
    showScreen('menu-profile');
  });
  byId('btn-servers')?.addEventListener('click', () => showScreen('menu-servers'));
  byId('btn-settings')?.addEventListener('click', () => showScreen('menu-settings'));

  byId('btn-play')?.addEventListener('click', startRun);
  byId('btn-replay')?.addEventListener('click', startRun);
  byId('btn-go-menu')?.addEventListener('click', () => {
    phase = 'menu';
    clearEntities();
    railwayAudio.updateContinuous(0, false, 0, false, false);
    runnerRig?.setState('run');
    showScreen('menu-main');
  });

  document.querySelectorAll('.lb-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.lb-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeLeaderboardTab = btn.getAttribute('data-lb') || 'nocoin';
      renderLeaderboard();
    });
  });

  document.querySelectorAll('.srv-join').forEach((btn) => {
    btn.addEventListener('click', () => startRun());
  });

  document.querySelectorAll('.mc-overlay .mc-btn[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target') || 'menu-main';
      showScreen(target);
    });
  });

  byId('set-sound')?.addEventListener('change', async (e) => {
    if (!currentUser) return;
    const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ settings: { sound: e.target.checked } }) });
    currentUser = data.user;
  });

  byId('set-quality')?.addEventListener('change', async (e) => {
    if (!currentUser) return;
    const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ settings: { highQuality: e.target.checked } }) });
    currentUser = data.user;
    applyQualitySettings();
  });

  // Raccourci pratique : touche T pour basculer Auto / Jour / Nuit à tout moment
  window.addEventListener('keydown', (e) => {
    if (e.key === 't' || e.key === 'T') {
      dayCycleMode = dayCycleMode === 'auto' ? 'day' : dayCycleMode === 'day' ? 'night' : 'auto';
      updateDayNightTheme(elapsedMs / 1000, phase === 'playing');
    }
  });
}

bindAllUIEvents();

setInterval(async () => {
  if (!currentUser || document.hidden) return;
  try {
    const data = await api('/api/gold/tick', { method: 'POST', body: JSON.stringify({ leaseId: tabLeaseId }) });
    if (data.leaseId) tabLeaseId = data.leaseId;
    currentUser = data.user;
    if (byId('top-gold-countdown')) byId('top-gold-countdown').textContent = `+1 GOLD dans ${currentUser.nextGoldInSec}s`;
    if (hudGoldTimerEl) hudGoldTimerEl.textContent = `+1 GOLD dans ${currentUser.nextGoldInSec}s`;
    if (byId('menu-gold')) byId('menu-gold').textContent = Math.floor(currentUser.gold || 0);
    if (byId('shop-gold')) byId('shop-gold').textContent = Math.floor(currentUser.gold || 0);
    if (hudGoldEl) hudGoldEl.textContent = Math.floor(currentUser.gold || 0);
    if (byId('prof-gold')) byId('prof-gold').textContent = Math.floor(currentUser.gold || 0);
  } catch {}
}, 5000);

const canvas = byId('game-canvas');
const scene = new THREE.Scene();

const DAY_SKY = new THREE.Color(0x60a5fa);
const NIGHT_SKY = new THREE.Color(0x070d1b);
const DAY_HEMI_SKY = new THREE.Color(0xe0f2fe);
const NIGHT_HEMI_SKY = new THREE.Color(0xbae6fd);
const DAY_HEMI_GND = new THREE.Color(0x334155);
const NIGHT_HEMI_GND = new THREE.Color(0x0f172a);
const DAY_SUN = new THREE.Color(0xfffbeb);
const NIGHT_SUN = new THREE.Color(0xcbd5e1);

scene.background = NIGHT_SKY.clone();
scene.fog = new THREE.FogExp2(NIGHT_SKY.getHex(), 0.0105);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 260);
camera.position.set(0, 4.6, 9.2);
camera.lookAt(0, 1.5, -18);

const renderer = canvas
  ? new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  : null;

if (renderer) {
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
}

const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x0f172a, 1.3);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.75);
dirLight.position.set(10, 18, 12);
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 1;
dirLight.shadow.camera.far = 95;
const dCam = 20;
dirLight.shadow.camera.left = -dCam;
dirLight.shadow.camera.right = dCam;
dirLight.shadow.camera.top = dCam;
dirLight.shadow.camera.bottom = -dCam;
scene.add(dirLight);

let currentDayFactor = 0; // 0 = Nuit, 1 = Jour plein
function updateDayNightTheme(runSec, isPlaying) {
  let targetDayFactor = 0.25;
  if (dayCycleMode === 'day') {
    targetDayFactor = 1;
  } else if (dayCycleMode === 'night') {
    targetDayFactor = 0;
  } else if (isPlaying) {
    // Alternance fluide Jour / Nuit toutes les ~35 secondes en course
    targetDayFactor = 0.5 + 0.5 * Math.sin((runSec / 35) * Math.PI * 2 - Math.PI / 2);
  } else {
    const hour = new Date().getHours();
    targetDayFactor = hour >= 7 && hour < 19 ? 0.85 : 0.1;
  }

  currentDayFactor += (targetDayFactor - currentDayFactor) * 0.04;

  const skyCol = NIGHT_SKY.clone().lerp(DAY_SKY, currentDayFactor);
  scene.background = skyCol;
  if (scene.fog) {
    scene.fog.color.copy(skyCol);
    scene.fog.density = THREE.MathUtils.lerp(0.011, 0.0068, currentDayFactor);
  }

  hemiLight.color.copy(NIGHT_HEMI_SKY).lerp(DAY_HEMI_SKY, currentDayFactor);
  hemiLight.groundColor.copy(NIGHT_HEMI_GND).lerp(DAY_HEMI_GND, currentDayFactor);
  hemiLight.intensity = THREE.MathUtils.lerp(1.25, 1.65, currentDayFactor);

  dirLight.color.copy(NIGHT_SUN).lerp(DAY_SUN, currentDayFactor);
  dirLight.intensity = THREE.MathUtils.lerp(1.5, 2.2, currentDayFactor);
  dirLight.position.set(
    THREE.MathUtils.lerp(-10, 14, currentDayFactor),
    THREE.MathUtils.lerp(14, 24, currentDayFactor),
    12
  );

  if (renderer) {
    renderer.toneMappingExposure = THREE.MathUtils.lerp(1.12, 1.22, currentDayFactor);
  }
}

const world = createRailwayWorld(scene);

const playerHolder = new THREE.Group();
playerHolder.position.set(RAIL_LANES[1], 0, 3.5);
scene.add(playerHolder);

let currentCharId = null;
let runnerRig = null;
const glbCache = new Map();

async function rebuildPlayerRig() {
  const charId = currentUser?.selectedChar || 'cyber';
  const charCfg = BLOCK_CHARACTERS.find((c) => c.id === charId) || BLOCK_CHARACTERS[0];
  if (currentCharId === charCfg.id && runnerRig) return;
  currentCharId = charCfg.id;

  if (runnerRig) playerHolder.remove(runnerRig.root);
  const glbPath = `assets/models/${charCfg.id}.glb`;
  let extGltf = glbCache.get(glbPath);
  if (extGltf === undefined) {
    extGltf = await tryLoadGLB(glbPath);
    glbCache.set(glbPath, extGltf);
  }
  runnerRig = createHumanoidRunner(charCfg, extGltf);
  playerHolder.add(runnerRig.root);
}

function applyQualitySettings() {
  if (!renderer) return;
  const high = Boolean(currentUser?.settings?.highQuality ?? true);
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  dirLight.castShadow = high;
}

const fxParticles = [];
const burstGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const burstMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

function spawnBurst(x, y, z, colorHex = 0xfacc15, count = 8) {
  const mat = colorHex === 0xfacc15 ? burstMat : new THREE.MeshBasicMaterial({ color: colorHex });
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(burstGeo, mat);
    m.position.set(x, y, z);
    const a = (i / count) * Math.PI * 2;
    scene.add(m);
    fxParticles.push({ mesh: m, vx: Math.cos(a) * 3.2, vy: 2.2 + Math.random() * 2.5, vz: Math.sin(a) * 3.2, life: 0.32, maxLife: 0.32 });
  }
}

const obstacles = [];
const coins = [];

const barrierMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.4 });
const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.3 });
const overheadMat = new THREE.MeshStandardMaterial({ color: 0x9333ea, roughness: 0.35, metalness: 0.35 });

function createObstacleMesh(type) {
  const g = new THREE.Group();
  if (type === 'barrier') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.92, 0.36), barrierMat);
    bar.position.set(0, 0.62, 0);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.22, 0.4), yellowMat);
    band.position.set(0, 0.62, 0);
    g.add(bar, band);
    return { mesh: g, hitW: 1.16, hitHalfZ: 0.24, minY: 0, maxY: 1.04 };
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.3, 1.2), overheadMat);
  beam.position.set(0, 2.45, 0);
  g.add(beam);
  return { mesh: g, hitW: 1.24, hitHalfZ: 0.56, minY: 1.82, maxY: 3.1 };
}

function spawnCoinAt(x, y, z, phase = 0) {
  const coin = createCoinMesh();
  coin.position.set(x, y, z);
  coin.rotation.y = phase;
  scene.add(coin);
  coins.push({ mesh: coin, x, y, z, phase });
}

function spawnRailCoinLine(laneIdx, startZ, count, spacing = 3.4, arcLift = 0, baseY = 0.86) {
  const x = RAIL_LANES[laneIdx];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const y = baseY + (arcLift > 0 ? Math.sin(t * Math.PI) * arcLift : 0);
    spawnCoinAt(x, y, startZ - i * spacing, i * 0.35);
  }
}

function spawnTrain(laneIdx, zPos, mode = 'stationary', runSpeed = 29, wagons = 2, options = {}) {
  const train = createDetailedTrain(Math.random() < 0.6 ? 'passenger' : 'freight', wagons, options);
  train.group.position.set(RAIL_LANES[laneIdx], 0, zPos);
  scene.add(train.group);

  let speedZ = 0;
  if (mode === 'oncoming') speedZ = runSpeed * 0.5 + 8;
  else if (mode === 'adjacent_cruise') speedZ = runSpeed * 0.22;

  obstacles.push({
    kind: 'train',
    mode,
    mesh: train.group,
    wheels: train.wheels,
    ramps: train.ramps || [],
    roofY: train.roofY,
    climbable: Boolean(options.climbable),
    lane: laneIdx,
    z: zPos,
    speedZ,
    hitW: 1.22,
    hitHalfZ: train.length / 2 - 0.12,
    minY: 0,
    maxY: train.height,
    announcedPass: false
  });
}

function spawnObstacle(type, laneIdx, zPos) {
  const spec = createObstacleMesh(type);
  spec.mesh.position.set(RAIL_LANES[laneIdx], 0, zPos);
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
    maxY: spec.maxY
  });
}

function generateWave(sec, runSpeed) {
  const baseZ = -112;
  const trainLane = Math.floor(Math.random() * 3);
  const otherLanes = [0, 1, 2].filter((l) => l !== trainLane);

  const wagons = 2 + (Math.random() < 0.45 ? 1 : 0);
  spawnTrain(trainLane, baseZ, 'stationary', runSpeed, wagons, { climbable: true, hasRearRamp: true, hasFrontRamp: true });

  spawnRailCoinLine(otherLanes[0], baseZ + 12, 5, 3.5, 0, 0.86);

  if (Math.random() < 0.65) {
    spawnObstacle('barrier', otherLanes[1], baseZ - 4);
    spawnRailCoinLine(otherLanes[1], baseZ - 1.5, 4, 3.1, 1.35, 0.86);
  } else {
    spawnObstacle('overhead', otherLanes[1], baseZ - 4);
    spawnRailCoinLine(otherLanes[1], baseZ - 1.5, 4, 3.2, 0, 0.52);
  }

  if (sec > 8 && Math.random() < 0.4) {
    spawnTrain(otherLanes[1], baseZ - 26, 'oncoming', runSpeed, 2, { climbable: false });
    railwayAudio.playChouChou();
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

let phase = 'menu';
let laneIdx = 1;
let vy = 0;
let crouchTimer = 0;
let grounded = true;
let wasOnTrain = false;
let elapsedMs = 0;
let noCoinMs = 0;
let runCoins = 0;
let score = 0;
let waveTimer = 0.6;
let trailTimer = 0;

function currentSupportHeight(x, z) {
  let supportY = 0;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.kind !== 'train' || !obs.climbable) continue;
    if (Math.abs(obs.mesh.position.x - x) > obs.hitW + 0.16) continue;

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
    if (Math.abs(relZ) <= obs.hitHalfZ + 0.35) {
      supportY = Math.max(supportY, obs.roofY);
    }
  }
  return supportY;
}

function startRun() {
  if (!currentUser) return;
  clearEntities();
  laneIdx = 1;
  vy = 0;
  crouchTimer = 0;
  grounded = true;
  wasOnTrain = false;
  elapsedMs = 0;
  noCoinMs = 0;
  runCoins = 0;
  score = 0;
  waveTimer = 0.6;

  playerHolder.position.set(RAIL_LANES[laneIdx], 0, 3.5);
  playerHolder.rotation.set(0, 0, 0);
  runnerRig?.setState('run');
  runnerRig?.triggerImpulse(0.16);

  phase = 'playing';
  showScreen(null);
  railwayAudio.playChouChou();
}

function triggerSingleJump() {
  if (phase !== 'playing') return;
  const groundY = currentSupportHeight(playerHolder.position.x, playerHolder.position.z);
  const onSurface = grounded || playerHolder.position.y <= groundY + 0.18;
  if (!onSurface) return;

  vy = 16.0;
  grounded = false;
  wasOnTrain = false;
  crouchTimer = 0;
  runnerRig?.setState('jump');
  runnerRig?.triggerImpulse(0.18);
  railwayAudio.playJump();
}

function triggerSlide() {
  if (phase !== 'playing') return;
  crouchTimer = 0.68;
  const groundY = currentSupportHeight(playerHolder.position.x, playerHolder.position.z);
  if (playerHolder.position.y > groundY + 0.08) {
    vy = Math.min(vy, -25);
  }
  runnerRig?.setState('slide');
  railwayAudio.playSlide();
}

async function endRun(reason) {
  phase = 'gameover';
  crouchTimer = 0;
  runnerRig?.setState('crash');
  railwayAudio.playBrake();
  railwayAudio.playCrash();
  railwayAudio.updateContinuous(0, false, 0, false, false);

  const finalScore = Math.floor(score);
  const finalTime = Math.floor(elapsedMs);
  const finalNoCoin = Math.floor(noCoinMs);

  if (byId('gameover-reason')) byId('gameover-reason').textContent = reason;
  if (byId('go-score')) byId('go-score').textContent = finalScore;
  if (byId('go-time')) byId('go-time').textContent = formatChrono(finalTime);
  if (byId('go-nocoin')) byId('go-nocoin').textContent = formatChrono(finalNoCoin);
  if (byId('go-coins')) byId('go-coins').textContent = runCoins;
  showScreen('menu-gameover');

  if (currentUser) {
    try {
      const data = await api('/api/runs/submit', {
        method: 'POST',
        body: JSON.stringify({ score: finalScore, timeMs: finalTime, noCoinMs: finalNoCoin })
      });
      currentUser = data.user;
      refreshAllUI();
      fetchLeaderboard();
    } catch {}
  }
}

window.addEventListener('keydown', (e) => {
  if (!currentUser || phase !== 'playing') return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();

  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'q' || e.key === 'Q') {
    if (laneIdx > 0) {
      laneIdx -= 1;
      railwayAudio.playLaneSwitch();
    }
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    if (laneIdx < 2) {
      laneIdx += 1;
      railwayAudio.playLaneSwitch();
    }
  } else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'z' || e.key === 'Z') {
    triggerSingleJump();
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    triggerSlide();
  }
});

let touchX = 0;
let touchY = 0;
window.addEventListener('touchstart', (e) => {
  if (e.touches.length > 0) {
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
  }
}, { passive: true });

window.addEventListener('touchend', (e) => {
  if (!currentUser || phase !== 'playing' || e.changedTouches.length === 0) return;
  const dx = e.changedTouches[0].clientX - touchX;
  const dy = e.changedTouches[0].clientY - touchY;
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24) {
    laneIdx = dx < 0 ? Math.max(0, laneIdx - 1) : Math.min(2, laneIdx + 1);
    railwayAudio.playLaneSwitch();
  } else if (Math.abs(dy) > 24) {
    if (dy < 0) triggerSingleJump();
    else triggerSlide();
  }
}, { passive: true });

window.addEventListener('resize', () => {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
function animate(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now / 1000;

  for (let i = fxParticles.length - 1; i >= 0; i--) {
    const p = fxParticles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      fxParticles.splice(i, 1);
      continue;
    }
    p.vy -= 12 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
  }

  if (currentUser && phase === 'playing') {
    elapsedMs += dt * 1000;
    noCoinMs += dt * 1000;
    const sec = elapsedMs / 1000;
    const runSpeed = Math.min(52, 29 + sec * 0.42);
    score += runSpeed * dt * 2.5;

    updateDayNightTheme(sec, true);
    world.updateWorld(dt, runSpeed, Boolean(currentUser.settings?.highQuality ?? true));

    const targetX = RAIL_LANES[laneIdx];
    playerHolder.position.x += (targetX - playerHolder.position.x) * Math.min(1, dt * 22);

    if (crouchTimer > 0) crouchTimer = Math.max(0, crouchTimer - dt);
    const isCrouching = crouchTimer > 0;

    const supportY = currentSupportHeight(playerHolder.position.x, playerHolder.position.z);
    const canLandOnRoof = supportY > 0.15 && playerHolder.position.y <= supportY + 0.48 && vy <= 4.0;

    if (canLandOnRoof) {
      if (!grounded || !wasOnTrain) railwayAudio.playLand(true);
      playerHolder.position.y = supportY;
      vy = 0;
      grounded = true;
      wasOnTrain = true;
    } else {
      vy += -32 * dt;
      playerHolder.position.y += vy * dt;
      if (playerHolder.position.y <= 0) {
        if (!grounded || wasOnTrain) railwayAudio.playLand(false);
        playerHolder.position.y = 0;
        vy = 0;
        grounded = true;
        wasOnTrain = false;
      } else {
        grounded = false;
        if (playerHolder.position.y < supportY - 0.15) wasOnTrain = false;
      }
    }

    const canJumpNow = grounded || playerHolder.position.y <= supportY + 0.18;
    if (hudJumpStateEl) {
      hudJumpStateEl.textContent = canJumpNow ? '1 SAUT DISPONIBLE (PAS DE DOUBLE SAUT)' : 'EN L’AIR — 0 SAUT RESTANT';
    }

    const trailColor =
      currentUser.selectedTrail === 'cyan'
        ? 0x38bdf8
        : currentUser.selectedTrail === 'gold'
        ? 0xfacc15
        : currentUser.selectedTrail === 'crimson'
        ? 0xf43f5e
        : null;
    if (trailColor) {
      trailTimer -= dt;
      if (trailTimer <= 0) {
        trailTimer = 0.08;
        spawnBurst(playerHolder.position.x, playerHolder.position.y + 0.8, playerHolder.position.z + 0.35, trailColor, 2);
      }
    }

    railwayAudio.updateContinuous(dt, true, (runSpeed - 25) / 28, grounded, wasOnTrain);

    if (!grounded) runnerRig?.setState('jump');
    else if (isCrouching) runnerRig?.setState('slide');
    else runnerRig?.setState('run');
    runnerRig?.update(dt, timeSec, runSpeed / 28, isCrouching);

    camera.position.x += (playerHolder.position.x * 0.65 - camera.position.x) * Math.min(1, dt * 11);
    camera.position.y += (4.5 + playerHolder.position.y * 0.65 - camera.position.y) * Math.min(1, dt * 11);
    camera.lookAt(playerHolder.position.x * 0.45, 1.5 + playerHolder.position.y * 0.55, -18);

    waveTimer -= dt;
    if (waveTimer <= 0) {
      generateWave(sec, runSpeed);
      waveTimer = Math.max(0.75, 1.45 - sec * 0.008);
    }

    const pBot = playerHolder.position.y;
    const pTop = playerHolder.position.y + (isCrouching ? 0.92 : 1.88);
    const pX = playerHolder.position.x;
    const pZ = playerHolder.position.z;

    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.z += runSpeed * dt;
      c.mesh.position.z = c.z;
      const liveY = c.y + Math.sin(timeSec * 4.5 + c.phase) * 0.08;
      c.mesh.position.y = liveY;
      c.mesh.rotation.y += dt * 4.4;

      if (Math.abs(c.z - pZ) < 0.58 && Math.abs(c.x - pX) < 0.72 && pTop >= liveY - 0.6 && pBot <= liveY + 0.6) {
        railwayAudio.playCoinPickup();
        spawnBurst(c.x, liveY, c.z, 0xfacc15, 8);
        runCoins += 1;
        score += 30;
        noCoinMs = 0;
        scene.remove(c.mesh);
        coins.splice(i, 1);
      } else if (c.z > 18) {
        scene.remove(c.mesh);
        coins.splice(i, 1);
      }
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      obs.z += (runSpeed + obs.speedZ) * dt;
      obs.mesh.position.z = obs.z;

      if (!obs.announcedPass && obs.kind === 'train' && Math.abs(obs.z - pZ) < 25) {
        obs.announcedPass = true;
        railwayAudio.playTrainPass(obs.mode === 'oncoming' ? 1.0 : 0.65);
      }

      for (const w of obs.wheels || []) {
        w.rotation.x += (runSpeed + obs.speedZ) * dt * 2.4;
      }

      const onClimbableTrain =
        obs.kind === 'train' &&
        obs.climbable &&
        Math.abs(obs.mesh.position.x - pX) < obs.hitW + 0.14 &&
        pBot >= obs.roofY - 0.52;

      if (onClimbableTrain) continue;

      const dz = Math.abs(obs.z - pZ);
      const dx = Math.abs(obs.mesh.position.x - pX);
      const dy = pTop >= obs.minY + 0.08 && pBot <= obs.maxY - 0.06;

      if (dz < obs.hitHalfZ + 0.32 && dx < obs.hitW && dy) {
        endRun(obs.kind === 'train' ? 'Collision avec un train !' : 'Collision avec un obstacle !');
        break;
      } else if (obs.z - obs.hitHalfZ > 22) {
        scene.remove(obs.mesh);
        obstacles.splice(i, 1);
      }
    }

    if (hudScoreEl) hudScoreEl.textContent = Math.floor(score);
    if (hudTimerEl) hudTimerEl.textContent = formatChrono(elapsedMs);
    if (hudNoCoinEl) hudNoCoinEl.textContent = formatChrono(noCoinMs);
    if (hudRunCoinsEl) hudRunCoinsEl.textContent = runCoins;
  } else {
    updateDayNightTheme(0, false);
    runnerRig?.setState('run');
    runnerRig?.update(dt, timeSec, 0.85, false);
    world.updateWorld(dt, 14, Boolean(currentUser?.settings?.highQuality ?? true));
    camera.position.lerp(new THREE.Vector3(0, 4.6, 9.2), Math.min(1, dt * 6));
    camera.lookAt(0, 1.5, -18);
  }

  renderer?.render(scene, camera);
  requestAnimationFrame(animate);
}

(async function boot() {
  try {
    const data = await api('/api/me');
    currentUser = data.user;
    tabLeaseId = data.leaseId || '';
    if (byId('prof-display-name')) byId('prof-display-name').value = currentUser.displayName || currentUser.username;
    refreshAllUI();
    showScreen('menu-main');
    fetchLeaderboard();
  } catch {
    currentUser = null;
    showScreen(null);
  }
  requestAnimationFrame(animate);
})();