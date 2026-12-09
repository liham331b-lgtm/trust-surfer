import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();

/**
 * Attempts to load a GLB/GLTF model if present, returning null cleanly when absent.
 */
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

function makeLimb(radiusTop, radiusBottom, length, material, radialSegs = 16) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radialSegs);
  const mesh = new THREE.Mesh(geo, material);
  return mesh;
}

/**
 * Builds an articulated humanoid runner with realistic proportions, jacket, trousers,
 * sneakers, head, visor/eyes/hair, and a Three.js AnimationMixer with dedicated clips
 * for 'run', 'jump', 'slide', and 'crash' (while also supporting external GLB rigs).
 */
export function createHumanoidRunner(charConfig, externalGltf = null) {
  if (externalGltf && externalGltf.scene) {
    const root = new THREE.Group();
    const model = externalGltf.scene.clone(true);
    root.add(model);
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    if (Array.isArray(externalGltf.animations) && externalGltf.animations.length > 0) {
      externalGltf.animations.forEach((clip, idx) => {
        const key = idx === 0 ? 'run' : clip.name.toLowerCase();
        const act = mixer.clipAction(clip);
        act.play();
        actions[key] = act;
      });
    }
    return {
      root,
      mixer,
      actions,
      setState(stateName) {
        if (actions[stateName]) {
          Object.values(actions).forEach((a) => (a.weight = 0));
          actions[stateName].weight = 1;
        }
      },
      update(dt, timeSec, speedFactor) {
        mixer.update(dt * speedFactor);
      },
      applyTheme() {}
    };
  }

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: charConfig.color,
    roughness: 0.42,
    metalness: 0.12
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: charConfig.accent,
    roughness: 0.35,
    metalness: 0.25
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.08
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf1c29b,
    roughness: 0.55
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.6
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: charConfig.accent,
    roughness: 0.4
  });

  // Pelvis / Hips pivot at y = 0.96
  const hipsPivot = new THREE.Group();
  hipsPivot.position.set(0, 0.96, 0);
  rig.add(hipsPivot);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.14, 10, 16), pantsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(1, 1, 0.78);
  hipsPivot.add(pelvis);

  // Torso / Jacket
  const chestPivot = new THREE.Group();
  chestPivot.position.set(0, 0.08, 0);
  hipsPivot.add(chestPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.44, 12, 20), jacketMat);
  torso.position.set(0, 0.28, 0);
  torso.scale.set(1.12, 1, 0.74);
  chestPivot.add(torso);

  // Jacket stripe & collar
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.252, 0.11, 20, 1, true), trimMat);
  stripe.position.set(0, 0.36, 0);
  stripe.scale.set(1.12, 1, 0.75);
  chestPivot.add(stripe);

  // Neck & Head with sculpted face features
  const neck = makeLimb(0.085, 0.095, 0.14, skinMat, 14);
  neck.position.set(0, 0.58, 0.01);
  chestPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.66, 0.02);
  chestPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 20), skinMat);
  head.position.set(0, 0.19, 0.02);
  head.scale.set(0.92, 1.06, 1.02);
  headPivot.add(head);

  // Hair cap
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.202, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 0.21, 0.005);
  hair.rotation.x = -0.18;
  hair.scale.set(0.95, 1.05, 1.04);
  headPivot.add(hair);

  // Eyes & Brow ridge
  const eyeGeo = new THREE.SphereGeometry(0.024, 10, 10);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.062, 0.195, 0.185);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.062, 0.195, 0.185);
  headPivot.add(leftEye, rightEye);

  // Arms (Shoulder -> Elbow pivot -> Forearm + Hand)
  function buildArm(sideSign) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.29, 0.48, 0);
    chestPivot.add(shoulder);

    const upperArm = makeLimb(0.075, 0.065, 0.28, jacketMat, 14);
    upperArm.position.set(0, -0.14, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const forearm = makeLimb(0.062, 0.052, 0.26, skinMat, 14);
    forearm.position.set(0, -0.13, 0);
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 12), skinMat);
    hand.position.set(0, -0.27, 0.01);
    hand.scale.set(0.85, 1.1, 0.95);
    elbow.add(hand);

    return { shoulder, elbow };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs (Hip -> Knee pivot -> Shin + Detailed Sneaker)
  function buildLeg(sideSign) {
    const hip = new THREE.Group();
    hip.position.set(sideSign * 0.125, -0.04, 0);
    hipsPivot.add(hip);

    const thigh = makeLimb(0.105, 0.085, 0.42, pantsMat, 16);
    thigh.position.set(0, -0.21, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = makeLimb(0.082, 0.064, 0.4, pantsMat, 16);
    shin.position.set(0, -0.2, 0);
    knee.add(shin);

    // Sneaker (sole + upper + accent stripe)
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.42, 0.05);
    knee.add(shoeGroup);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.045, 0.31), soleMat);
    sole.position.set(0, -0.04, 0.03);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.15, 8, 14), shoeMat);
    upper.rotation.x = Math.PI / 2;
    upper.position.set(0, 0.005, 0.03);
    upper.scale.set(1.05, 1, 0.72);
    shoeGroup.add(sole, upper);

    return { hip, knee, shoeGroup };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Shadow shield aura when active
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 22, 22),
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.25,
      wireframe: true
    })
  );
  shieldMesh.position.set(0, 1.05, 0);
  shieldMesh.visible = false;
  root.add(shieldMesh);

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // --- THREE.JS ANIMATION MIXER & KEYFRAME CLIPS ---
  const mixer = new THREE.AnimationMixer(rig);

  function buildRunClip() {
    const times = [0, 0.15, 0.3, 0.45, 0.6];
    const hipY = new THREE.NumberKeyframeTrack('.position[y]', times, [0.96, 1.03, 0.95, 1.03, 0.96]);
    const chestPitch = new THREE.NumberKeyframeTrack(
      `${chestPivot.name}.rotation[x]`,
      times,
      [0.16, 0.22, 0.16, 0.22, 0.16]
    );
    const lHipX = new THREE.NumberKeyframeTrack(
      `${leftLeg.hip.name}.rotation[x]`,
      times,
      [-0.85, -0.1, 0.85, 0.2, -0.85]
    );
    const rHipX = new THREE.NumberKeyframeTrack(
      `${rightLeg.hip.name}.rotation[x]`,
      times,
      [0.85, 0.2, -0.85, -0.1, 0.85]
    );
    const lKneeX = new THREE.NumberKeyframeTrack(
      `${leftLeg.knee.name}.rotation[x]`,
      times,
      [-0.25, -1.15, -0.15, -0.55, -0.25]
    );
    const rKneeX = new THREE.NumberKeyframeTrack(
      `${rightLeg.knee.name}.rotation[x]`,
      times,
      [-0.15, -0.55, -0.25, -1.15, -0.15]
    );
    const lShoulderX = new THREE.NumberKeyframeTrack(
      `${leftArm.shoulder.name}.rotation[x]`,
      times,
      [0.75, 0.1, -0.7, -0.15, 0.75]
    );
    const rShoulderX = new THREE.NumberKeyframeTrack(
      `${rightArm.shoulder.name}.rotation[x]`,
      times,
      [-0.7, -0.15, 0.75, 0.1, -0.7]
    );
    const lElbowX = new THREE.NumberKeyframeTrack(
      `${leftArm.elbow.name}.rotation[x]`,
      times,
      [-0.85, -1.05, -0.55, -0.95, -0.85]
    );
    const rElbowX = new THREE.NumberKeyframeTrack(
      `${rightArm.elbow.name}.rotation[x]`,
      times,
      [-0.55, -0.95, -0.85, -1.05, -0.55]
    );

    return new THREE.AnimationClip('run', 0.6, [
      hipY,
      chestPitch,
      lHipX,
      rHipX,
      lKneeX,
      rKneeX,
      lShoulderX,
      rShoulderX,
      lElbowX,
      rElbowX
    ]);
  }

  function buildJumpClip() {
    const times = [0, 0.25, 0.5];
    const lHipX = new THREE.NumberKeyframeTrack(`${leftLeg.hip.name}.rotation[x]`, times, [-0.55, -0.95, -0.45]);
    const rHipX = new THREE.NumberKeyframeTrack(`${rightLeg.hip.name}.rotation[x]`, times, [0.45, 0.25, 0.35]);
    const lKneeX = new THREE.NumberKeyframeTrack(`${leftLeg.knee.name}.rotation[x]`, times, [-0.6, -1.1, -0.5]);
    const rKneeX = new THREE.NumberKeyframeTrack(`${rightLeg.knee.name}.rotation[x]`, times, [-0.35, -0.75, -0.4]);
    const lShX = new THREE.NumberKeyframeTrack(`${leftArm.shoulder.name}.rotation[x]`, times, [-0.4, -1.25, -0.5]);
    const rShX = new THREE.NumberKeyframeTrack(`${rightArm.shoulder.name}.rotation[x]`, times, [-0.4, -1.25, -0.5]);
    return new THREE.AnimationClip('jump', 0.5, [lHipX, rHipX, lKneeX, rKneeX, lShX, rShX]);
  }

  function buildSlideClip() {
    const times = [0, 0.25];
    const hipY = new THREE.NumberKeyframeTrack('.position[y]', times, [0.42, 0.38]);
    const chestPitch = new THREE.NumberKeyframeTrack(`${chestPivot.name}.rotation[x]`, times, [-0.58, -0.65]);
    const lHipX = new THREE.NumberKeyframeTrack(`${leftLeg.hip.name}.rotation[x]`, times, [-1.35, -1.42]);
    const rHipX = new THREE.NumberKeyframeTrack(`${rightLeg.hip.name}.rotation[x]`, times, [-0.35, -0.45]);
    const lKneeX = new THREE.NumberKeyframeTrack(`${leftLeg.knee.name}.rotation[x]`, times, [-0.15, -0.1]);
    const rKneeX = new THREE.NumberKeyframeTrack(`${rightLeg.knee.name}.rotation[x]`, times, [-1.15, -1.25]);
    return new THREE.AnimationClip('slide', 0.25, [hipY, chestPitch, lHipX, rHipX, lKneeX, rKneeX]);
  }

  function buildCrashClip() {
    const times = [0, 0.25];
    const chestPitch = new THREE.NumberKeyframeTrack(`${chestPivot.name}.rotation[x]`, times, [0.1, -0.95]);
    const lShX = new THREE.NumberKeyframeTrack(`${leftArm.shoulder.name}.rotation[x]`, times, [0, -1.4]);
    const rShX = new THREE.NumberKeyframeTrack(`${rightArm.shoulder.name}.rotation[x]`, times, [0, -1.4]);
    return new THREE.AnimationClip('crash', 0.25, [chestPitch, lShX, rShX]);
  }

  const runAction = mixer.clipAction(buildRunClip());
  const jumpAction = mixer.clipAction(buildJumpClip());
  const slideAction = mixer.clipAction(buildSlideClip());
  const crashAction = mixer.clipAction(buildCrashClip());

  jumpAction.setLoop(THREE.LoopOnce, 1);
  jumpAction.clampWhenFinished = true;
  slideAction.setLoop(THREE.LoopOnce, 1);
  slideAction.clampWhenFinished = true;
  crashAction.setLoop(THREE.LoopOnce, 1);
  crashAction.clampWhenFinished = true;

  let activeState = 'run';
  runAction.play();

  function setState(nextState) {
    if (activeState === nextState) return;
    activeState = nextState;
    runAction.stop();
    jumpAction.stop();
    slideAction.stop();
    crashAction.stop();

    if (nextState === 'jump') {
      jumpAction.reset().play();
    } else if (nextState === 'slide') {
      slideAction.reset().play();
    } else if (nextState === 'crash') {
      crashAction.reset().play();
    } else {
      runAction.reset().play();
    }
  }

  function update(dt, timeSec, speedFactor, hasShield) {
    shieldMesh.visible = Boolean(hasShield);
    if (hasShield) {
      shieldMesh.rotation.y += dt * 1.8;
    }

    if (activeState === 'run') {
      mixer.update(dt * Math.max(0.8, speedFactor));
      // Subtle natural head & torso sway
      headPivot.rotation.y = Math.sin(timeSec * 8) * 0.06;
    } else {
      mixer.update(dt);
    }
  }

  function applyTheme(cfg) {
    jacketMat.color.setHex(cfg.color);
    trimMat.color.setHex(cfg.accent);
    soleMat.color.setHex(cfg.accent);
  }

  return { root, mixer, setState, update, applyTheme };
}

/**
 * Builds detailed 3D trains: 'passenger' (windows, doors, AC units, bogies, wheels)
 * or 'freight' (industrial locomotive + ribbed cargo containers, bogies, wheels).
 */
export function createDetailedTrain(kind = 'passenger', length = 24) {
  const group = new THREE.Group();
  const isPassenger = kind === 'passenger';

  const bodyColor = isPassenger ? 0xe2e8f0 : 0x334155;
  const stripeColor = isPassenger ? 0x0284c7 : 0xea580c;
  const roofColor = isPassenger ? 0x94a3b8 : 0x1e293b;
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: isPassenger ? 0x38bdf8 : 0xf59e0b,
    emissiveIntensity: 0.22,
    roughness: 0.15,
    metalness: 0.85
  });

  const hullMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.35,
    metalness: 0.45
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: stripeColor,
    roughness: 0.3,
    metalness: 0.3
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColor,
    roughness: 0.5,
    metalness: 0.5
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.6,
    metalness: 0.7
  });

  const width = 2.65;
  const height = isPassenger ? 3.55 : 3.75;

  // Chassis base
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, 0.35, length), darkMetalMat);
  chassis.position.set(0, 0.62, 0);
  group.add(chassis);

  // Main body hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(width, height - 0.5, length - 0.3), hullMat);
  hull.position.set(0, 0.8 + (height - 0.5) / 2, 0);
  group.add(hull);

  // Horizontal livery band
  const band = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.42, length - 0.25), bandMat);
  band.position.set(0, 1.75, 0);
  group.add(band);

  // Roof + HVAC units / cargo ribs
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, 0.22, length - 0.4), roofMat);
  roof.position.set(0, 0.8 + height - 0.35, 0);
  group.add(roof);

  for (let z = -length / 2 + 4.5; z <= length / 2 - 4.5; z += 9) {
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 2.1), darkMetalMat);
    hvac.position.set(0, 0.8 + height - 0.15, z);
    group.add(hvac);
  }

  // Side windows & passenger doors
  const winSpacing = 3.2;
  for (let z = -length / 2 + 2.8; z <= length / 2 - 2.8; z += winSpacing) {
    if (isPassenger && Math.abs(z % 9.6) < 1.2) {
      // Passenger double doors
      for (const side of [-1, 1]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.05, 1.35), darkMetalMat);
        door.position.set(side * (width / 2 + 0.02), 1.85, z);
        group.add(door);
      }
    } else {
      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 1.45), glassMat);
        win.position.set(side * (width / 2 + 0.02), 2.55, z);
        group.add(win);
      }
    }
  }

  // Front & rear windshields + headlights
  for (const dir of [-1, 1]) {
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(width - 0.45, 1.05, 0.08), glassMat);
    frontGlass.position.set(0, 2.55, dir * (length / 2 - 0.12));
    group.add(frontGlass);

    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.4
    });
    for (const lx of [-0.85, 0.85]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 1.15, dir * (length / 2 - 0.1));
      group.add(lamp);
    }
  }

  // Bogies & rotating wheels
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 18);
  wheelGeo.rotateZ(Math.PI / 2);

  const bogieOffsets = [-length / 2 + 3.2, length / 2 - 3.2];
  bogieOffsets.forEach((bz) => {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.32, 2.6), darkMetalMat);
    bogie.position.set(0, 0.42, bz);
    group.add(bogie);

    [-0.85, 0.85].forEach((wz) => {
      [-width / 2 + 0.15, width / 2 - 0.15].forEach((wx) => {
        const wheel = new THREE.Mesh(wheelGeo, darkMetalMat);
        wheel.position.set(wx, 0.42, bz + wz);
        group.add(wheel);
        wheels.push(wheel);
      });
    });
  });

  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    group,
    wheels,
    width,
    height: 0.8 + height - 0.2,
    length
  };
}

/**
 * Builds a glowing spinning 3D coin (No-Coin hazard).
 */
export function createCoinMesh() {
  const group = new THREE.Group();
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.75,
    metalness: 0.75,
    roughness: 0.2
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.5,
    metalness: 0.8,
    roughness: 0.25
  });

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.18, 24), outerMat);
  disc.rotation.z = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.06, 10, 24), innerMat);
  ring.rotation.y = Math.PI / 2;

  group.add(disc, ring);
  group.castShadow = true;
  return group;
}