const STORAGE_KEY = 'trust_surfer_save_v1';

const DEFAULT_DATA = {
  coins: 150,
  bestScore: 0,
  bestTime: 0,
  selectedCharacter: 'neo',
  unlockedCharacters: ['neo'],
  upgrades: {
    shield: 0,
    multiplier: 0,
    coinSlow: 0
  },
  settings: {
    sound: true,
    highQuality: true
  }
};

export class StorageManager {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_DATA);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_DATA),
        ...parsed,
        upgrades: { ...DEFAULT_DATA.upgrades, ...(parsed.upgrades || {}) },
        settings: { ...DEFAULT_DATA.settings, ...(parsed.settings || {}) }
      };
    } catch {
      return structuredClone(DEFAULT_DATA);
    }
  }

  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
  }

  reset() {
    this.data = structuredClone(DEFAULT_DATA);
    this.save();
  }
}