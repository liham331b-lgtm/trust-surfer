import * as THREE from 'three';
import { LANES } from './player.js';

export class CoinHazardManager {
  constructor(scene, storage) {
    this.scene = scene;
    this.storage = storage;
    this.coins = [];
    this.spawnTimer = 0.8;

    this.geometry = new THREE.CylinderGeometry(0.45, 0.45, 0.14, 20);
    this.geometry.rotateX(Math.PI / 2);
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffbe0b,
      emissive: 0xaa6600,
      emissiveIntensity: 0.6,
      metalness: 0.8,
      roughness: 0.2
    });
  }

  clear() {
    for (const c of this.coins) {
      this.scene.remove(c.mesh);
    }
    this.coins = [];
    this.spawnTimer = 0.9;
  }

  spawnCoinLine(speed) {
    const lane = Math.floor(Math.random() * 3);
    const count = 2 + Math.floor(Math.random() * 3);
    const highArc = Math.random() > 0.65;

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      const y = highArc ? 2.1 : 0.85;
      mesh.position.set(LANES[lane], y, -90 - i * 2.4);
      this.scene.add(mesh);
      this.coins.push({ mesh, y });
    }

    const slowBonus = this.storage.data.upgrades.coinSlow * 0.35;
    this.spawnTimer = Math.max(1.1, 24 / speed) + slowBonus;
  }

  update(dt, speed, playerBox) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnCoinLine(speed);
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.mesh.position.z += speed * dt;
      c.mesh.rotation.y += dt * 4.5;

      const x = c.mesh.position.x;
      const y = c.mesh.position.y;
      const z = c.mesh.position.z;

      const hitX = playerBox.maxX > x - 0.42 && playerBox.minX < x + 0.42;
      const hitY = playerBox.maxY > y - 0.42 && playerBox.minY < y + 0.42;
      const hitZ = playerBox.maxZ > z - 0.42 && playerBox.minZ < z + 0.42;

      if (hitX && hitY && hitZ) {
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
        return true; // Pièce touchée -> Perdu en mode No-Coin !
      }

      if (z > 12) {
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }
    return false;
  }
}