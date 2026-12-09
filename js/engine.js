import * as THREE from 'three';
import { PlayerController } from './player.js';
import { ObstacleManager } from './obstacles.js';
import { CoinHazardManager } from './coins.js';

export class GameEngine {
  constructor(canvas, storage, audio, ui) {
    this.canvas = canvas;
    this.storage = storage;
    this.audio = audio;
    this.ui = ui;

    this.state = 'MENU'; // MENU | PLAYING | GAMEOVER
    this.speed = 24;
    this.score = 0;
    this.distance = 0;
    this.survivalTimer = 0;
    this.shields = 0;

    this.initScene();
    this.player = new PlayerController(this.scene, this.storage, this.audio);
    this.obstacles = new ObstacleManager(this.scene);
    this.coins = new CoinHazardManager(this.scene, this.storage);

    this.bindInputs();
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070d1c);
    this.scene.fog = new THREE.FogExp2(0x070d1c, 0.014);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 140);
    this.camera.position.set(0, 4.6, 7.2);
    this.camera.lookAt(0, 1.4, -10);

    const ambient = new THREE.AmbientLight(0x8ab4f8, 0.9);
    this.scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(8, 18, 10);
    this.scene.add(dirLight);

    // Piste 3 voies
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 220),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.z = -90;
    this.scene.add(road);

    // Lignes néon de séparation des voies
    for (const x of [-1.3, 1.3, -4.4, 4.4]) {
      const line = new THREE.Mesh(
        new THREE.PlaneGeometry(0.12, 220),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff })
      );
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.02, -90);
      this.scene.add(line);
    }

    // Immeubles latéraux urbains
    this.buildings = [];
    const bMat = new THREE.MeshStandardMaterial({ color: 0x111c36, roughness: 0.5 });
    for (let i = 0; i < 24; i++) {
      const h = 8 + Math.random() * 18;
      const b = new THREE.Mesh(new THREE.BoxGeometry(5, h, 8), bMat);
      const side = i % 2 === 0 ? -9.5 : 9.5;
      b.position.set(side, h / 2, -i * 12);
      this.scene.add(b);
      this.buildings.push(b);
    }

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  setQuality(high) {
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 2) : 1);
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'PLAYING') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.player.moveLeft();
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.player.moveRight();
      if (e.code === 'ArrowUp' || e.code === 'Space' || e.code === 'KeyW') {
        e.preventDefault();
        this.player.jump();
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.player.downAction();
      }
    });

    // Contrôles tactiles mobile (Swipe)
    let startX = 0;
    let startY = 0;
    window.addEventListener('touchstart', (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });

    window.addEventListener('touchend', (e) => {
      if (this.state !== 'PLAYING') return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;

      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) this.player.moveLeft();
        else this.player.moveRight();
      } else {
        if (dy < 0) this.player.jump();
        else this.player.downAction();
      }
    }, { passive: true });
  }

  startRun() {
    this.audio.ensureContext();
    this.state = 'PLAYING';
    this.speed = 24;
    this.score = 0;
    this.distance = 0;
    this.survivalTimer = 0;
    this.shields = this.storage.data.upgrades.shield || 0;

    this.player.reset();
    this.obstacles.clear();
    this.coins.clear();
    this.ui.showScreen('hud');
  }

  triggerGameOver(reason) {
    this.state = 'GAMEOVER';
    this.audio.playCrash();

    // Prime de survie pour pouvoir acheter dans la boutique sans toucher les pièces en piste !
    const reward = Math.max(10, Math.floor(this.survivalTimer * 4));
    this.storage.data.coins += reward;

    if (this.score > this.storage.data.bestScore) {
      this.storage.data.bestScore = Math.floor(this.score);
    }
    if (this.survivalTimer > this.storage.data.bestTime) {
      this.storage.data.bestTime = this.survivalTimer;
    }
    this.storage.save();

    this.ui.showGameOver({
      reason,
      score: this.score,
      time: this.survivalTimer,
      distance: this.distance,
      reward,
      bestScore: this.storage.data.bestScore
    });
  }

  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.state === 'MENU') {
      // Caméra vitrine autour du personnage dans le menu
      this.player.mesh.rotation.y += dt * 0.9;
      this.camera.position.set(0, 3.2, 5.4);
      this.camera.lookAt(0, 1.4, 0);
    } else if (this.state === 'PLAYING') {
      this.camera.position.lerp(new THREE.Vector3(this.player.mesh.position.x * 0.35, 4.6, 7.2), dt * 8);
      this.camera.lookAt(this.player.mesh.position.x * 0.25, 1.4, -10);

      // Chrono en direct & accélération progressive
      this.survivalTimer += dt;
      this.speed = Math.min(54, 24 + this.survivalTimer * 0.55);
      this.distance += this.speed * dt;

      const mult = 1 + (this.storage.data.upgrades.multiplier || 0) * 0.25;
      this.score += this.speed * dt * 2.5 * mult;

      // Défilement décor
      for (const b of this.buildings) {
        b.position.z += this.speed * dt;
        if (b.position.z > 20) b.position.z -= 288;
      }

      this.player.update(dt, this.speed, true);
      const hitbox = this.player.getHitbox();

      const hitObstacle = this.obstacles.update(dt, this.speed, hitbox);
      const hitCoin = this.coins.update(dt, this.speed, hitbox);

      if (hitCoin) {
        if (this.shields > 0) {
          this.shields--;
          this.audio.playShield();
        } else {
          this.triggerGameOver('🪙 PIÈCE TOUCHÉE ! DÉFAITE NO-COIN');
        }
      } else if (hitObstacle) {
        if (this.shields > 0) {
          this.shields--;
          this.audio.playShield();
        } else {
          this.triggerGameOver('💥 COLLISION AVEC UN OBSTACLE !');
        }
      }

      this.ui.updateHUD(this.score, this.survivalTimer, this.distance, this.shields);
    }

    this.renderer.render(this.scene, this.camera);
  }
}