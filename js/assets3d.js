import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();

export async function tryLoadGLB(url) {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return null;
    return await new Promise((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => resolve(gltf),
        undefined,
        () => resolve(null)
      );
    });
  } catch {
    return null;
  }
}

export const BLOCK_CHARACTERS = [
  { id: 'cyber', name: 'Cyber Surfer', price: 0, body: 0x0ea5e9, accent: 0xf97316, hair: 0x0f172a, shoe: 0xf8fafc, cssGrad: 'linear-gradient(135deg,#0ea5e9,#f97316)' },
  { id: 'volt', name: 'Volt Block', price: 120, body: 0xeab308, accent: 0x06b6d4, hair: 0x1e293b, shoe: 0x22d3ee, cssGrad: 'linear-gradient(135deg,#eab308,#06b6d4)' },
  { id: 'phantom', name: 'Phantom Vox', price: 240, body: 0x9333ea, accent: 0xf43f5e, hair: 0x090d16, shoe: 0xf43f5e, cssGrad: 'linear-gradient(135deg,#9333ea,#f43f5e)' },
  { id: 'blaze', name: 'Blaze Striker', price: 380, body: 0xdc2626, accent: 0xfacc15, hair: 0x1c1917, shoe: 0xfacc15, cssGrad: 'linear-gradient(135deg,#dc2626,#facc15)' }
];

export const COSMETIC_ITEMS = [
  { id: 'skin_cyber_classic', name: 'Pack Basique', price: 0, trail: 'none', colorHex: '#475569' },
  { id: 'trail_cyan', name: 'Sillage Cyan', price: 90, trail: 'cyan', colorHex: '#38bdf8' },
  { id: 'trail_gold', name: 'Sillage Or', price: 160, trail: 'gold', colorHex: '#facc15' },
  { id: 'trail_crimson', name: 'Sillage Rubis', price: 220, trail: 'crimson', colorHex: '#f43f5e' }
];

function createPixelBlockTexture(baseHex, accentHex, mode = 'torso') {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 64, 64);

  // Subtle voxel pixel grid & bevels
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      if ((x + y) % 16 === 0) ctx.fillRect(x, y, 8, 8);
    }
  }

  ctx.fillStyle = accentHex;
  if (mode === 'torso') {
    ctx.fillRect(0, 26, 64, 12);
    ctx.fillRect(28, 0, 8, 64);
  } else if (mode === 'leg') {
    ctx.fillRect(0, 46, 64, 10);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Stylized blocky humanoid character with prominent animated legs, knees, arms & torso.
 */
export function createHumanoidRunner(charConfig, externalGltf = null) {
  if (externalGltf && externalGltf.scene) {
    const root = new THREE.Group();
    const model = externalGltf.scene.clone(true);
    root.add(model);
    const mixer = new THREE.AnimationMixer(model);
    return {
      root,
      mixer,
      setState() {},
      triggerImpulse() {},
      update(dt, timeSec, speedFactor, isCrouching) {
        mixer.update(dt * speedFactor);
        model.scale.y = isCrouching ? 0.56 : 1.0;
      }
    };
  }

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const bodyHex = '#' + charConfig.body.toString(16).padStart(6, '0');
  const accHex = '#' + charConfig.accent.toString(16).padStart(6, '0');

  const torsoTex = createPixelBlockTexture(bodyHex, accHex, 'torso');
  const legTex = createPixelBlockTexture('#1e293b', accHex, 'leg');

  const bodyMat = new THREE.MeshStandardMaterial({ map: torsoTex, roughness: 0.45, metalness: 0.15 });
  const accentMat = new THREE.MeshStandardMaterial({ color: charConfig.accent, roughness: 0.35, metalness: 0.3 });
  const legMat = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.55, metalness: 0.1 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf3c69f, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: charConfig.hair, roughness: 0.6, metalness: 0.12 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: charConfig.shoe, roughness: 0.35 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  const hipsPivot = new THREE.Group();
  hipsPivot.position.set(0, 0.92, 0);
  rig.add(hipsPivot);

  const pelvisBlock = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.34), legMat);
  hipsPivot.add(pelvisBlock);

  const chestPivot = new THREE.Group();
  chestPivot.position.set(0, 0.1, 0);
  hipsPivot.add(chestPivot);

  const torsoBlock = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.36), bodyMat);
  torsoBlock.position.set(0, 0.34, 0);
  chestPivot.add(torsoBlock);

  // Backpack accessory
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.2), accentMat);
  backpack.position.set(0, 0.38, -0.26);
  chestPivot.add(backpack);

  // Blocky Head + eyes + hair cap
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.7, 0);
  chestPivot.add(headPivot);

  const headBlock = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.54), skinMat);
  headBlock.position.set(0, 0.27, 0);
  headPivot.add(headBlock);

  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.58), hairMat);
  hairTop.position.set(0, 0.52, -0.01);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.14), hairMat);
  hairBack.position.set(0, 0.31, -0.23);
  headPivot.add(hairTop, hairBack);

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.04), eyeWhiteMat);
  eyeL.position.set(-0.13, 0.28, 0.275);
  const pupilL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.05), pupilMat);
  pupilL.position.set(-0.115, 0.28, 0.28);

  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.04), eyeWhiteMat);
  eyeR.position.set(0.13, 0.28, 0.275);
  const pupilR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.05), pupilMat);
  pupilR.position.set(0.115, 0.28, 0.28);
  headPivot.add(eyeL, pupilL, eyeR, pupilR);

  // Arms & hands
  function buildBlockArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.43, 0.6, 0);
    chestPivot.add(shoulder);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.24), bodyMat);
    upper.position.set(0, -0.15, 0);
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.22), skinMat);
    forearm.position.set(0, -0.14, 0);
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.16, 0.2), accentMat);
    hand.position.set(0, -0.3, 0.02);
    elbow.add(hand);

    return { shoulder, elbow };
  }

  const leftArm = buildBlockArm(-1);
  const rightArm = buildBlockArm(1);

  // Legs with upper leg, knee hinge, lower leg & blocky sneakers for strong run cycle
  function buildBlockLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.16, -0.06, 0);
    hipsPivot.add(hip);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.26), legMat);
    thigh.position.set(0, -0.2, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.24), legMat);
    shin.position.set(0, -0.19, 0);
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.38), shoeMat);
    shoe.position.set(0, -0.41, 0.06);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.4), accentMat);
    sole.position.set(0, -0.47, 0.06);
    knee.add(shoe, sole);

    return { hip, knee };
  }

  const leftLeg = buildBlockLeg(-1);
  const rightLeg = buildBlockLeg(1);

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  let state = 'run';
  let runPhase = 0;
  let impulseTimer = 0;
  let impulseStrength = 0.15;

  function setState(nextState) {
    state = nextState;
  }

  function triggerImpulse(strength = 0.15) {
    impulseTimer = 0.16;
    impulseStrength = strength;
  }

  function update(dt, timeSec, speedFactor, isCrouching) {
    if (impulseTimer > 0) {
      impulseTimer = Math.max(0, impulseTimer - dt);
      rig.position.y = Math.sin((impulseTimer / 0.16) * Math.PI) * impulseStrength;
    } else {
      rig.position.y = 0;
    }

    if (state === 'run') {
      runPhase += dt * Math.max(8, 12.5 * speedFactor);
      const s = Math.sin(runPhase);
      const c = Math.cos(runPhase);

      // Pronounced leg & knee stride
      hipsPivot.position.y = 0.92 + Math.abs(c) * 0.085;
      leftLeg.hip.rotation.x = s * 1.05;
      rightLeg.hip.rotation.x = -s * 1.05;
      leftLeg.knee.rotation.x = Math.max(0, -c) * -1.25 - 0.15;
      rightLeg.knee.rotation.x = Math.max(0, c) * -1.25 - 0.15;

      // Counter-swinging arms
      leftArm.shoulder.rotation.x = -s * 0.92;
      rightArm.shoulder.rotation.x = s * 0.92;
      leftArm.elbow.rotation.x = -0.65 - Math.max(0, c) * 0.45;
      rightArm.elbow.rotation.x = -0.65 - Math.max(0, -c) * 0.45;

      // Forward sprint lean & stabilized head
      chestPivot.rotation.x = 0.18 + Math.abs(s) * 0.05;
      chestPivot.rotation.y = s * 0.09;
      headPivot.rotation.x = -chestPivot.rotation.x * 0.75;
      headPivot.rotation.y = -s * 0.05;
    } else if (state === 'jump') {
      hipsPivot.position.y = 0.96;
      chestPivot.rotation.x = -0.1;
      chestPivot.rotation.y = 0;
      leftLeg.hip.rotation.x = -0.78;
      rightLeg.hip.rotation.x = 0.35;
      leftLeg.knee.rotation.x = -0.85;
      rightLeg.knee.rotation.x = -0.45;
      leftArm.shoulder.rotation.x = -1.15;
      rightArm.shoulder.rotation.x = -1.15;
      leftArm.elbow.rotation.x = -0.45;
      rightArm.elbow.rotation.x = -0.45;
      headPivot.rotation.x = 0.1;
    } else if (state === 'slide' || isCrouching) {
      hipsPivot.position.y = 0.42;
      chestPivot.rotation.x = -0.68;
      chestPivot.rotation.y = 0;
      leftLeg.hip.rotation.x = -1.45;
      rightLeg.hip.rotation.x = -0.35;
      leftLeg.knee.rotation.x = -0.08;
      rightLeg.knee.rotation.x = -1.15;
      leftArm.shoulder.rotation.x = 0.45;
      rightArm.shoulder.rotation.x = -0.55;
      leftArm.elbow.rotation.x = -0.5;
      rightArm.elbow.rotation.x = -0.5;
      headPivot.rotation.x = 0.48;
    } else if (state === 'crash') {
      hipsPivot.position.y = 0.65;
      chestPivot.rotation.x = -0.9;
      leftLeg.hip.rotation.x = -0.4;
      rightLeg.hip.rotation.x = 0.3;
      leftArm.shoulder.rotation.x = -1.3;
      rightArm.shoulder.rotation.x = -1.3;
    }
  }

  return { root, setState, triggerImpulse, update };
}

/**
 * Blocky multi-car trains with doors, windows, wheels, sloped ramps, and clean roof decks.
 */
export function createDetailedTrain(kind = 'passenger', wagons = 2, options = {}) {
  const group = new THREE.Group();
  const isPassenger = kind === 'passenger';
  const carLength = 15;
  const totalLength = wagons * carLength;
  const width = 2.68;
  const bodyHeight = isPassenger ? 3.35 : 3.55;
  const roofY = 0.8 + bodyHeight - 0.25;

  const hullMat = new THREE.MeshStandardMaterial({
    color: isPassenger ? 0xe2e8f0 : 0x334155,
    roughness: 0.35,
    metalness: 0.45
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: isPassenger ? 0x0284c7 : 0xea580c,
    roughness: 0.32,
    metalness: 0.35
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: isPassenger ? 0x0f172a : 0x1e293b,
    roughness: 0.4,
    metalness: 0.6
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: isPassenger ? 0x64748b : 0x1e293b,
    roughness: 0.48,
    metalness: 0.55
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.5,
    metalness: 0.78
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: isPassenger ? 0x38bdf8 : 0xf59e0b,
    emissiveIntensity: 0.3,
    roughness: 0.15,
    metalness: 0.85
  });
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xb45309,
    emissiveIntensity: 0.32,
    roughness: 0.35,
    metalness: 0.65
  });

  const wheels = [];
  const wheelGeo = new THREE.BoxGeometry(0.28, 0.78, 0.78);

  for (let wIdx = 0; wIdx < wagons; wIdx++) {
    const centerZ = -totalLength / 2 + carLength / 2 + wIdx * carLength;

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, 0.35, carLength - 0.35), darkMetalMat);
    chassis.position.set(0, 0.62, centerZ);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(width, bodyHeight - 0.5, carLength - 0.55), hullMat);
    hull.position.set(0, 0.8 + (bodyHeight - 0.5) / 2, centerZ);

    const band = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.4, carLength - 0.5), bandMat);
    band.position.set(0, 1.72, centerZ);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.22, carLength - 0.6), roofMat);
    roof.position.set(0, roofY, centerZ);

    const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.28, 2.0), darkMetalMat);
    hvac.position.set(0, roofY + 0.22, centerZ);

    group.add(chassis, hull, band, roof, hvac);

    // Doors on each wagon side
    for (const doorZ of [-3.2, 3.2]) {
      for (const side of [-1, 1]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.85, 1.15), doorMat);
        door.position.set(side * (width / 2 + 0.02), 1.75, centerZ + doorZ);
        group.add(door);
      }
    }

    for (const offsetZ of [-5.2, -1.2, 1.2, 5.2]) {
      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 1.25), glassMat);
        win.position.set(side * (width / 2 + 0.02), 2.52, centerZ + offsetZ);
        group.add(win);
      }
    }

    for (const bOff of [-4.5, 4.5]) {
      for (const wOff of [-0.85, 0.85]) {
        for (const wx of [-width / 2 + 0.15, width / 2 - 0.15]) {
          const wheel = new THREE.Mesh(wheelGeo, darkMetalMat);
          wheel.position.set(wx, 0.42, centerZ + bOff + wOff);
          group.add(wheel);
          wheels.push(wheel);
        }
      }
    }
  }

  const ramps = [];
  const rampLength = 6.5;
  const rampWidth = width - 0.14;

  const addRampAtEnd = (endSign) => {
    const slopeAngle = Math.atan2(roofY, rampLength);
    const diagLen = Math.hypot(roofY, rampLength);
    const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(rampWidth, 0.24, diagLen), rampMat);
    rampMesh.position.set(0, roofY / 2, endSign * (totalLength / 2 + rampLength / 2));
    rampMesh.rotation.x = endSign * slopeAngle;
    group.add(rampMesh);

    const zStart = endSign > 0 ? totalLength / 2 + rampLength : totalLength / 2;
    const zEnd = endSign > 0 ? totalLength / 2 : -(totalLength / 2 + rampLength);
    ramps.push({
      zNear: Math.max(zStart, zEnd),
      zFar: Math.min(zStart, zEnd),
      endSign,
      length: rampLength,
      roofY
    });
  };

  if (options.hasRearRamp) addRampAtEnd(1);
  if (options.hasFrontRamp) addRampAtEnd(-1);

  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    group,
    wheels,
    ramps,
    width,
    roofY,
    height: roofY + 0.35,
    length: totalLength
  };
}

/**
 * Upright metallic gold coin rotating 360° around its vertical Y axis.
 */
export function createCoinMesh() {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd700,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    metalness: 0.9,
    roughness: 0.16
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.5,
    metalness: 0.94,
    roughness: 0.14
  });

  const coinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.18, 28), goldMat);
  coinBody.rotation.z = Math.PI / 2;

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 10, 28), rimMat);
  outerRim.rotation.y = Math.PI / 2;

  group.add(coinBody, outerRim);
  group.castShadow = true;
  return group;
}