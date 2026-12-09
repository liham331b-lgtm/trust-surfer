import * as THREE from 'three';

export const RAIL_LANES = [-3.6, 0, 3.6];

/**
 * Builds the 3-lane railway corridor, sleepers, ballast, station platforms,
 * arches/tunnels, city buildings, billboards, streetlamps, fences, and bridges.
 */
export function createRailwayWorld(scene) {
  const movingSegments = [];
  const staticProps = [];

  const ballastMat = new THREE.MeshStandardMaterial({
    color: 0x1e2430,
    roughness: 0.92,
    metalness: 0.05
  });
  const sleeperMat = new THREE.MeshStandardMaterial({
    color: 0x3b2f2f,
    roughness: 0.85
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.88
  });
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0b101d,
    roughness: 0.85
  });

  // Base ground & ballast bed
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 260), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.25, -90);
  ground.receiveShadow = true;
  scene.add(ground);

  const ballast = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.22, 240), ballastMat);
  ballast.position.set(0, -0.11, -95);
  ballast.receiveShadow = true;
  scene.add(ballast);

  // 3 tracks * 2 rails each = 6 continuous rails
  const railGeo = new THREE.BoxGeometry(0.11, 0.16, 240);
  RAIL_LANES.forEach((laneX) => {
    [-0.72, 0.72].forEach((offset) => {
      const r = new THREE.Mesh(railGeo, railMat);
      r.position.set(laneX + offset, 0.08, -95);
      r.receiveShadow = true;
      r.castShadow = true;
      scene.add(r);
    });
  });

  // Scrolling sleepers across all 3 tracks
  const sleeperGeo = new THREE.BoxGeometry(12.2, 0.12, 0.36);
  for (let z = 14; z >= -190; z -= 1.6) {
    const sleeper = new THREE.Mesh(sleeperGeo, sleeperMat);
    sleeper.position.set(0, 0.01, z);
    sleeper.receiveShadow = true;
    scene.add(sleeper);
    movingSegments.push({ mesh: sleeper, step: 192, wrapZ: 16 });
  }

  // Urban props: station canopies/platforms, tunnels/arches, buildings, billboards, lamps, fences, bridges
  const buildingMatA = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7, metalness: 0.2 });
  const buildingMatB = new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.65, metalness: 0.25 });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55
  });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 });
  const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.5
  });
  const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.4 });
  const billboardMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0x6366f1,
    emissiveIntensity: 0.45
  });

  for (let z = 8; z >= -185; z -= 24) {
    [-1, 1].forEach((side) => {
      // Urban building block
      const bHeight = 14 + ((Math.abs(z) * 7 + (side > 0 ? 5 : 0)) % 22);
      const bWidth = 9 + ((Math.abs(z) * 3) % 5);
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(bWidth, bHeight, 14),
        side > 0 ? buildingMatA : buildingMatB
      );
      building.position.set(side * (13 + bWidth / 2), bHeight / 2 - 0.2, z);
      building.castShadow = true;
      building.receiveShadow = true;
      scene.add(building);
      movingSegments.push({ mesh: building, step: 192, wrapZ: 18 });

      // Lit window strip on building
      const winStrip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, 9.5), windowGlowMat);
      winStrip.position.set(side * (13 - 0.05), bHeight * 0.55, z);
      scene.add(winStrip);
      movingSegments.push({ mesh: winStrip, step: 192, wrapZ: 18 });

      // Perimeter fence along track edge
      const fence = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 22), fenceMat);
      fence.position.set(side * 7.6, 1.0, z);
      scene.add(fence);
      movingSegments.push({ mesh: fence, step: 192, wrapZ: 18 });

      // Streetlamp
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.2, 10), lampPostMat);
      pole.position.set(side * 6.8, 3.5, z + 6);
      pole.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.45), lampBulbMat);
      bulb.position.set(side * 6.3, 7.05, z + 6);
      scene.add(pole, bulb);
      movingSegments.push(
        { mesh: pole, step: 192, wrapZ: 18 },
        { mesh: bulb, step: 192, wrapZ: 18 }
      );
    });

    // Overhead bridge / station arch / tunnel frame every 48m
    if (Math.abs(z) % 48 === 8) {
      const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(22, 1.1, 7.5), archMat);
      bridgeDeck.position.set(0, 7.8, z - 12);
      bridgeDeck.castShadow = true;
      bridgeDeck.receiveShadow = true;

      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.4, 0.3), billboardMat);
      signBoard.position.set(0, 8.9, z - 8.1);

      scene.add(bridgeDeck, signBoard);
      movingSegments.push(
        { mesh: bridgeDeck, step: 192, wrapZ: 18 },
        { mesh: signBoard, step: 192, wrapZ: 18 }
      );
    }
  }

  function updateWorld(dt, speed, highQuality) {
    for (let i = 0; i < movingSegments.length; i++) {
      const seg = movingSegments[i];
      seg.mesh.position.z += speed * dt;
      if (seg.mesh.position.z > seg.wrapZ) {
        seg.mesh.position.z -= seg.step;
      }
      if (i % 12 === 0 && seg.mesh.isMesh) {
        seg.mesh.castShadow = highQuality;
      }
    }
  }

  return { updateWorld, staticProps };
}