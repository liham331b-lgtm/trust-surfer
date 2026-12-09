import { StorageManager } from './storage.js';
import { AudioManager } from './audio.js';
import { UIManager } from './ui.js';
import { GameEngine } from './engine.js';

window.addEventListener('DOMContentLoaded', () => {
  const storage = new StorageManager();
  const audio = new AudioManager(storage);
  const canvas = document.getElementById('game-canvas');

  let engine;

  const ui = new UIManager(storage, audio, {
    onStartGame: () => engine.startRun(),
    onCharacterChanged: () => engine.player.buildModel(),
    onQualityChange: (high) => engine.setQuality(high)
  });

  engine = new GameEngine(canvas, storage, audio, ui);
  engine.setQuality(storage.data.settings.highQuality);
});