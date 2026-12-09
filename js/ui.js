import { CHARACTERS, UPGRADES } from './shop.js';

export function formatTime(seconds) {
  const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  const ms = Math.floor((seconds % 1) * 100).toString().padStart(2, '0');
  return `${mins}:${secs}.${ms}`;
}

export class UIManager {
  constructor(storage, audio, callbacks) {
    this.storage = storage;
    this.audio = audio;
    this.callbacks = callbacks;

    this.overlays = {
      main: document.getElementById('menu-main'),
      shop: document.getElementById('menu-shop'),
      characters: document.getElementById('menu-characters'),
      settings: document.getElementById('menu-settings'),
      gameover: document.getElementById('menu-gameover')
    };

    this.hud = document.getElementById('hud');
    this.bindEvents();
    this.refreshAll();
  }

  bindEvents() {
    document.getElementById('btn-play').onclick = () => this.callbacks.onStartGame();
    document.getElementById('btn-replay').onclick = () => this.callbacks.onStartGame();
    document.getElementById('btn-go-menu').onclick = () => this.showScreen('main');

    document.getElementById('btn-shop').onclick = () => {
      this.renderShop();
      this.showScreen('shop');
    };

    document.getElementById('btn-characters').onclick = () => {
      this.renderCharacters();
      this.showScreen('characters');
    };

    document.getElementById('btn-settings').onclick = () => this.showScreen('settings');

    document.querySelectorAll('.btn-back').forEach(btn => {
      btn.onclick = () => this.showScreen('main');
    });

    const soundToggle = document.getElementById('set-sound');
    soundToggle.checked = this.storage.data.settings.sound;
    soundToggle.onchange = () => {
      this.storage.data.settings.sound = soundToggle.checked;
      this.storage.save();
    };

    const qualityToggle = document.getElementById('set-quality');
    qualityToggle.checked = this.storage.data.settings.highQuality;
    qualityToggle.onchange = () => {
      this.storage.data.settings.highQuality = qualityToggle.checked;
      this.storage.save();
      this.callbacks.onQualityChange(qualityToggle.checked);
    };

    document.getElementById('btn-reset-save').onclick = () => {
      this.storage.reset();
      this.refreshAll();
      this.callbacks.onCharacterChanged();
    };
  }

  showScreen(name) {
    Object.values(this.overlays).forEach(el => el.classList.add('hidden'));
    this.hud.classList.add('hidden');

    if (name === 'hud') {
      this.hud.classList.remove('hidden');
    } else if (this.overlays[name]) {
      this.overlays[name].classList.remove('hidden');
      this.refreshAll();
    }
  }

  refreshAll() {
    const d = this.storage.data;
    document.getElementById('menu-coins').textContent = d.coins;
    document.getElementById('shop-coins').textContent = d.coins;
    document.getElementById('char-coins').textContent = d.coins;
    document.getElementById('menu-best-score').textContent = Math.floor(d.bestScore);
    document.getElementById('menu-best-time').textContent = formatTime(d.bestTime);
  }

  animateCoinCounter() {
    const pill = document.getElementById('coin-counter-box');
    pill.classList.add('coin-bump');
    setTimeout(() => pill.classList.remove('coin-bump'), 200);
  }

  renderShop() {
    const container = document.getElementById('shop-items');
    container.innerHTML = '';

    for (const upg of UPGRADES) {
      const level = this.storage.data.upgrades[upg.id] || 0;
      const isMax = level >= upg.maxLevel;
      const price = upg.basePrice * (level + 1);

      const card = document.createElement('div');
      card.className = 'card-item';
      card.innerHTML = `
        <div>
          <div class="card-title">${upg.name}</div>
          <div class="card-desc">${upg.desc}</div>
          <div class="card-desc" style="margin-top:6px;color:#00f0ff;">Niveau : ${level} / ${upg.maxLevel}</div>
        </div>
        <button class="card-btn ${isMax ? 'active' : 'buy'}" ${isMax || this.storage.data.coins < price ? 'disabled' : ''}>
          ${isMax ? 'MAX ATTEINT' : `AMÉLIORER (${price} 🪙)`}
        </button>
      `;

      const btn = card.querySelector('button');
      if (!isMax) {
        btn.onclick = () => {
          if (this.storage.data.coins >= price) {
            this.storage.data.coins -= price;
            this.storage.data.upgrades[upg.id] = level + 1;
            this.storage.save();
            this.audio.playBuy();
            this.refreshAll();
            this.renderShop();
          }
        };
      }

      container.appendChild(card);
    }
  }

  renderCharacters() {
    const container = document.getElementById('character-items');
    container.innerHTML = '';

    for (const char of CHARACTERS) {
      const unlocked = this.storage.data.unlockedCharacters.includes(char.id);
      const selected = this.storage.data.selectedCharacter === char.id;

      const card = document.createElement('div');
      card.className = `card-item ${selected ? 'selected' : ''}`;
      card.innerHTML = `
        <div>
          <div class="color-preview" style="background:${char.cssColor}"></div>
          <div class="card-title" style="margin-top:10px;">${char.name}</div>
          <div class="card-desc">${char.desc}</div>
        </div>
        <button class="card-btn ${selected ? 'active' : unlocked ? 'select' : 'buy'}"
          ${!unlocked && this.storage.data.coins < char.price ? 'disabled' : ''}>
          ${selected ? '✓ SÉLECTIONNÉ' : unlocked ? 'SÉLECTIONNER' : `ACHETER (${char.price} 🪙)`}
        </button>
      `;

      const btn = card.querySelector('button');
      btn.onclick = () => {
        if (unlocked) {
          this.storage.data.selectedCharacter = char.id;
          this.storage.save();
          this.audio.playLane();
          this.callbacks.onCharacterChanged();
          this.renderCharacters();
        } else if (this.storage.data.coins >= char.price) {
          this.storage.data.coins -= char.price;
          this.storage.data.unlockedCharacters.push(char.id);
          this.storage.data.selectedCharacter = char.id;
          this.storage.save();
          this.audio.playBuy();
          this.callbacks.onCharacterChanged();
          this.refreshAll();
          this.renderCharacters();
        }
      };

      container.appendChild(card);
    }
  }

  updateHUD(score, timer, distance, shieldCount) {
    document.getElementById('hud-score').textContent = Math.floor(score);
    document.getElementById('hud-timer').textContent = formatTime(timer);
    document.getElementById('hud-distance').textContent = `${Math.floor(distance)} m`;

    const badge = document.getElementById('shield-badge');
    if (shieldCount > 0) {
      badge.classList.remove('hidden');
      badge.textContent = `🛡️ BOUCLIER ACTIF (${shieldCount})`;
    } else {
      badge.classList.add('hidden');
    }
  }

  showGameOver({ reason, score, time, distance, reward, bestScore }) {
    document.getElementById('gameover-reason').textContent = reason;
    document.getElementById('go-score').textContent = Math.floor(score);
    document.getElementById('go-time').textContent = formatTime(time);
    document.getElementById('go-distance').textContent = `${Math.floor(distance)} m`;
    document.getElementById('go-reward').textContent = `+${reward} 🪙`;
    document.getElementById('go-best').textContent = Math.floor(bestScore);
    this.showScreen('gameover');
    this.animateCoinCounter();
  }
}