import { CHARACTERS, SHOP_ITEMS } from './config.js';

export function formatChrono(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export class UIManager {
  constructor({ getSave, persistSave, onBuyOrEquip, onResetSave, audio }) {
    this.getSave = getSave;
    this.persistSave = persistSave;
    this.onBuyOrEquip = onBuyOrEquip;
    this.onResetSave = onResetSave;
    this.audio = audio;

    this.hudEl = document.getElementById('hud');
    this.hudScoreEl = document.getElementById('hud-score');
    this.hudTimerEl = document.getElementById('hud-timer');
    this.hudDistanceEl = document.getElementById('hud-distance');
    this.hudZoneEl = document.getElementById('hud-zone');
    this.shieldBadgeEl = document.getElementById('shield-badge');
    this.airJumpEl = document.getElementById('airjump-indicator');

    this.overlays = {
      'menu-main': document.getElementById('menu-main'),
      'menu-shop': document.getElementById('menu-shop'),
      'menu-characters': document.getElementById('menu-characters'),
      'menu-settings': document.getElementById('menu-settings'),
      'menu-gameover': document.getElementById('menu-gameover')
    };

    this._bindStaticEvents();
  }

  _bindStaticEvents() {
    document.querySelectorAll('.btn-back').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-target') || 'menu-main';
        this.showScreen(target);
      });
    });

    document.getElementById('set-sound').addEventListener('change', (e) => {
      const save = this.getSave();
      save.settings.sound = e.target.checked;
      this.persistSave();
    });

    document.getElementById('set-quality').addEventListener('change', (e) => {
      const save = this.getSave();
      save.settings.highQuality = e.target.checked;
      this.persistSave();
    });

    document.getElementById('btn-reset-save').addEventListener('click', () => {
      this.onResetSave();
    });
  }

  bindRunButtons({ onStart, onMenu }) {
    document.getElementById('btn-play').addEventListener('click', onStart);
    document.getElementById('btn-replay').addEventListener('click', onStart);
    document.getElementById('btn-shop').addEventListener('click', () => this.showScreen('menu-shop'));
    document.getElementById('btn-characters').addEventListener('click', () => this.showScreen('menu-characters'));
    document.getElementById('btn-settings').addEventListener('click', () => this.showScreen('menu-settings'));
    document.getElementById('btn-go-menu').addEventListener('click', onMenu);
  }

  showScreen(screenId) {
    Object.values(this.overlays).forEach((el) => {
      el.classList.add('hidden');
      el.classList.remove('active');
    });
    if (screenId && this.overlays[screenId]) {
      this.overlays[screenId].classList.remove('hidden');
      this.overlays[screenId].classList.add('active');
      this.hudEl.classList.add('hidden');
    } else {
      this.hudEl.classList.remove('hidden');
    }
  }

  updateHud({ score, elapsedMs, distanceM, zoneLabel, airJumpsLeft, shieldActive }) {
    this.hudScoreEl.textContent = Math.floor(score);
    this.hudTimerEl.textContent = formatChrono(elapsedMs);
    this.hudDistanceEl.textContent = `${Math.floor(distanceM)} m`;
    this.hudZoneEl.textContent = zoneLabel;
    this.shieldBadgeEl.classList.toggle('hidden', !shieldActive);
    this.airJumpEl.classList.toggle('spent', airJumpsLeft <= 0);
  }

  showGameOver({ reason, score, elapsedMs, distanceM, reward, bestScore }) {
    document.getElementById('gameover-reason').textContent = reason;
    document.getElementById('go-score').textContent = Math.floor(score);
    document.getElementById('go-time').textContent = formatChrono(elapsedMs);
    document.getElementById('go-distance').textContent = `${Math.floor(distanceM)} m`;
    document.getElementById('go-reward').textContent = `+${reward} 🪙`;
    document.getElementById('go-best').textContent = Math.floor(bestScore);
    this.showScreen('menu-gameover');
  }

  refreshAll() {
    const save = this.getSave();
    document.getElementById('menu-best-score').textContent = Math.floor(save.bestScore);
    document.getElementById('menu-best-time').textContent = formatChrono(save.bestTimeMs);
    document.getElementById('menu-coins').textContent = Math.floor(save.coins);
    document.getElementById('shop-coins').textContent = Math.floor(save.coins);
    document.getElementById('char-coins').textContent = Math.floor(save.coins);
    document.getElementById('set-sound').checked = Boolean(save.settings.sound);
    document.getElementById('set-quality').checked = Boolean(save.settings.highQuality);

    this.renderShop();
    this.renderCharacters();
  }

  renderShop() {
    const save = this.getSave();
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
              this.audio.playCoinPickup();
              this.persistSave();
              this.onBuyOrEquip();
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
              this.audio.playCoinPickup();
              this.persistSave();
              this.onBuyOrEquip();
            }
          });
        }
      }

      card.append(title, desc, btn);
      container.appendChild(card);
    });
  }

  renderCharacters() {
    const save = this.getSave();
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
          this.audio.playLaneSwitch();
          this.persistSave();
          this.onBuyOrEquip();
        });
      } else {
        btn.textContent = `DÉBLOQUER (${char.price} 🪙)`;
        btn.addEventListener('click', () => {
          if (save.coins >= char.price) {
            save.coins -= char.price;
            save.ownedChars.push(char.id);
            save.selectedChar = char.id;
            this.audio.playCoinPickup();
            this.persistSave();
            this.onBuyOrEquip();
          }
        });
      }

      card.append(title, desc, btn);
      container.appendChild(card);
    });
  }
}