import * as THREE from 'three';
import { LANES } from './player.js';

export class ObstacleManager {
  constructor(scene) {
    this.scene = scene;
    this.obstacles = [];
    this.spawnTimer = 0;
  }

  clear() {
    for (const obs of this.obstacles) {
      this.scene.remove(obs.mesh);
    }
    this.obstacles = [];
    this.spawnTimer = 1.0;
  }

  spawnRow(speed) {
    const freeLane = Math.floor(Math.random() * 3);

    for (let lane = 0; lane < 3; lane++) {
      if (lane === freeLane && Math.random() < 0.75) continue;
      if (lane !== freeLane && Math.random() < 0.35) continue;

      const roll = Math.random();
      let type = 'low'; // Sauter par-dessus
      if (roll > 0.66) type = 'high'; // Glisser dessous
      else if (roll > 0.33) type = 'block'; // Changer de voie

      this.createObstacle(lane, type, -95);
    }

    this.spawnTimer = Math.max(0.65, 19 / speed);
  }

  createObstacle(lane, type, z) {
    const group = new THREE.Group();
    let minY = 0;
    let maxY = 1.1;
    let depth = 1.0;

    if (type === 'low') {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 1.05, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xff2a6d, emissive: 0x550018 })
      );
      bar.position.y = 0.55;
      group.add(bar);
      minY = 0;
      maxY = 1.05;
      depth = 0.7;
    } else if (type === 'high') {
      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 1.3, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xff9e00, emissive: 0x442200 })
      );
      topBar.position.y = 1.95;
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.3), new THREE.MeshStandardMaterial({ color: 0x334155 }));
      p1.position.set(-0.95, 1.3, 0);
      const p2 = p1.clone();
      p2.position.x = 0.95;
      group.add(topBar, p1, p2);
      minY = 1.25;
      maxY = 2.6;
      depth = 0.7;
    } else {
      const train = new THREE.Mesh(
        new THREE.BoxGeometry(2.15, 2.7, 5.5),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 })
      );
      train.position.y = 1.35;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.28, 5.55),
        new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x007799 })
      );
      stripe.position.y = 1.8;
      group.add(train, stripe);
      minY = 0;
      maxY = 2.7;
      depth = 5.5;
    }

    group.position.set(LANES[lane], 0, z);
    this.scene.add(group);

    this.obstacles.push({
      mesh: group,
      lane,
      type,
      minY,
      maxY,
      depth
    });
  }

  update(dt, speed, playerBox) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnRow(speed);
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.mesh.position.z += speed * dt;

      const halfD = obs.depth * 0.5;
      const minZ = obs.mesh.position.z - halfD;
      const maxZ = obs.mesh.position.z + halfD;
      const minX = obs.mesh.position.x - 0.95;
      const maxX = obs.mesh.position.x + 0.95;

      const hitX = playerBox.maxX > minX && playerBox.minX < maxX;
      const hitY = playerBox.maxY > obs.minY && playerBox.minY < obs.maxY;
      const hitZ = playerBox.maxZ > minZ && playerBox.minZ < maxZ;

      if (hitX && hitY && hitZ) {
        this.scene.remove(obs.mesh);
        this.obstacles.splice(i, 1);
        return true; // Collision !
      }

      if (obs.mesh.position.z > 12) {
        this.scene.remove(obs.mesh);
        this.obstacles.splice(i, 1);
      }
    }
    return false;
  }
}