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

function createFabricTexture(baseHex, stripeHex) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle weave / seam lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 128; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }

  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 56, 128, 16);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLimb(radiusTop, radiusBottom, length, material, radialSegs = 18) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radialSegs);
  return new THREE.Mesh(geo, material);
}

/**
 * Detailed humanoid character with sculpted face, hair, shoulders, jacket,
 * arms/hands, legs/knees/sneakers, and responsive AnimationMixer clips.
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
      setState(stateName) {
        if (actions[stateName]) {
          Object.values(actions).forEach((a) => (a.weight = 0));
          actions[stateName].weight = 1;
        }
      },
      triggerImpulse() {},
      update(dt, timeSec, speedFactor, hasShield, isCrouching) {
        mixer.update(dt * speedFactor);
        model.scale.y = isCrouching ? 0.56 : 1.0;
      },
      applyTheme() {}
    };
  }

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const hexColor = '#' + charConfig.color.toString(16).padStart(6, '0');
  const hexAccent = '#' + charConfig.accent.toString(16).padStart(6, '0');
  const jacketTex = createFabricTexture(hexColor, hexAccent);
  const pantsTex = createFabricTexture('#1e293b', '#334155');

  const jacketMat = new THREE.MeshStandardMaterial({
    map: jacketTex,
    roughness: 0.42,
    metalness: 0.16
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: charConfig.accent,
    roughness: 0.3,
    metalness: 0.35
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsTex,
    roughness: 0.62,
    metalness: 0.08
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf2c39d,
    roughness: 0.52
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.56,
    metalness: 0.1
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.34
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: charConfig.accent,
    roughness: 0.38,
    metalness: 0.25
  });

  // Hips / Pelvis
  const hipsPivot = new THREE.Group();
  hipsPivot.position.set(0, 0.96, 0);
  rig.add(hipsPivot);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.14, 10, 18), pantsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(1.05, 1, 0.78);
  hipsPivot.add(pelvis);

  // Torso & Shoulders
  const chestPivot = new THREE.Group();
  chestPivot.position.set(0, 0.08, 0);
  hipsPivot.add(chestPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.44, 12, 22), jacketMat);
  torso.position.set(0, 0.28, 0);
  torso.scale.set(1.16, 1, 0.76);
  chestPivot.add(torso);

  const shoulderBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.44, 8, 16), jacketMat);
  shoulderBar.rotation.z = Math.PI / 2;
  shoulderBar.position.set(0, 0.49, 0);
  shoulderBar.scale.set(1, 1, 0.82);
  chestPivot.add(shoulderBar);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 10, 20), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.58, 0.01);
  chestPivot.add(collar);

  // Neck & Head with face details
  const neck = makeLimb(0.082, 0.095, 0.14, skinMat, 16);
  neck.position.set(0, 0.58, 0.01);
  chestPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.66, 0.02);
  chestPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 22, 22), skinMat);
  head.position.set(0, 0.19, 0.02);
  head.scale.set(0.92, 1.06, 1.02);
  headPivot.add(head);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.042, 10, 10);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.18, 0.19, 0.015);
  leftEar.scale.set(0.55, 1.1, 0.8);
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.18, 0.19, 0.015);
  rightEar.scale.set(0.55, 1.1, 0.8);
  headPivot.add(leftEar, rightEar);

  // Styled hair cap + front fringe
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 0.215, 0.005);
  hair.rotation.x = -0.2;
  hair.scale.set(0.96, 1.06, 1.06);
  headPivot.add(hair);

  const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.12), hairMat);
  fringe.position.set(0.02, 0.31, 0.175);
  fringe.rotation.x = 0.25;
  headPivot.add(fringe);

  // Eyes, eyebrows & nose
  const eyeGeo = new THREE.SphereGeometry(0.024, 12, 12);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.18 });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.064, 0.195, 0.188);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.064, 0.195, 0.188);

  const browGeo = new THREE.BoxGeometry(0.065, 0.02, 0.03);
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.064, 0.232, 0.186);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.064, 0.232, 0.186);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.065, 10), skinMat);
  nose.rotation.x = Math.PI / 2.3;
  nose.position.set(0, 0.175, 0.205);

  headPivot.add(leftEye, rightEye, leftBrow, rightBrow, nose);

  // Arms & Hands
  function buildArm(sideSign) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.3, 0.48, 0);
    chestPivot.add(shoulder);

    const upperArm = makeLimb(0.076, 0.066, 0.28, jacketMat, 16);
    upperArm.position.set(0, -0.14, 0);
    shoulder.add(upperArm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 16), trimMat);
    cuff.position.set(0, -0.26, 0);
    shoulder.add(cuff);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const forearm = makeLimb(0.062, 0.052, 0.26, skinMat, 16);
    forearm.position.set(0, -0.13, 0);
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 14), skinMat);
    hand.position.set(0, -0.27, 0.01);
    hand.scale.set(0.85, 1.12, 0.96);
    elbow.add(hand);

    return { shoulder, elbow };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs, Knees & Sneakers
  function buildLeg(sideSign) {
    const hip = new THREE.Group();
    hip.position.set(sideSign * 0.125, -0.04, 0);
    hipsPivot.add(hip);

    const thigh = makeLimb(0.106, 0.086, 0.42, pantsMat, 18);
    thigh.position.set(0, -0.21, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = makeLimb(0.082, 0.064, 0.4, pantsMat, 18);
    shin.position.set(0, -0.2, 0);
    knee.add(shin);

    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.42, 0.05);
    knee.add(shoeGroup);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.048, 0.32), soleMat);
    sole.position.set(0, -0.04, 0.03);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.16, 10, 16), shoeMat);
    upper.rotation.x = Math.PI / 2;
    upper.position.set(0, 0.006, 0.03);
    upper.scale.set(1.06, 1, 0.72);
    const laceBand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.12), trimMat);
    laceBand.position.set(0, 0.052, 0.05);

    shoeGroup.add(sole, upper, laceBand);

    return { hip, knee };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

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

  const mixer = new THREE.AnimationMixer(rig);

  function makeRunClip() {
    const times = [0, 0.14, 0.28, 0.42, 0.56];
    return new THREE.AnimationClip('run', 0.56, [
      new THREE.NumberKeyframeTrack('.position[y]', times, [0.96, 1.045, 0.95, 1.045, 0.96]),
      new THREE.NumberKeyframeTrack(`${chestPivot.name}.rotation[x]`, times, [0.16, 0.24, 0.16, 0.24, 0.16]),
      new THREE.NumberKeyframeTrack(`${leftLeg.hip.name}.rotation[x]`, times, [-0.95, -0.1, 0.92, 0.22, -0.95]),
      new THREE.NumberKeyframeTrack(`${rightLeg.hip.name}.rotation[x]`, times, [0.92, 0.22, -0.95, -0.1, 0.92]),
      new THREE.NumberKeyframeTrack(`${leftLeg.knee.name}.rotation[x]`, times, [-0.2, -1.25, -0.15, -0.55, -0.2]),
      new THREE.NumberKeyframeTrack(`${rightLeg.knee.name}.rotation[x]`, times, [-0.15, -0.55, -0.2, -1.25, -0.15]),
      new THREE.NumberKeyframeTrack(`${leftArm.shoulder.name}.rotation[x]`, times, [0.82, 0.1, -0.78, -0.15, 0.82]),
      new THREE.NumberKeyframeTrack(`${rightArm.shoulder.name}.rotation[x]`, times, [-0.78, -0.15, 0.82, 0.1, -0.78]),
      new THREE.NumberKeyframeTrack(`${leftArm.elbow.name}.rotation[x]`, times, [-0.92, -1.12, -0.55, -0.95, -0.92]),
      new THREE.NumberKeyframeTrack(`${rightArm.elbow.name}.rotation[x]`, times, [-0.55, -0.95, -0.92, -1.12, -0.55])
    ]);
  }

  function makeJumpClip() {
    const times = [0, 0.18, 0.42];
    return new THREE.AnimationClip('jump', 0.42, [
      new THREE.NumberKeyframeTrack(`${leftLeg.hip.name}.rotation[x]`, times, [-0.55, -1.08, -0.45]),
      new THREE.NumberKeyframeTrack(`${rightLeg.hip.name}.rotation[x]`, times, [0.45, 0.22, 0.35]),
      new THREE.NumberKeyframeTrack(`${leftLeg.knee.name}.rotation[x]`, times, [-0.65, -1.18, -0.5]),
      new THREE.NumberKeyframeTrack(`${rightLeg.knee.name}.rotation[x]`, times, [-0.35, -0.82, -0.4]),
      new THREE.NumberKeyframeTrack(`${leftArm.shoulder.name}.rotation[x]`, times, [-0.45, -1.32, -0.55]),
      new THREE.NumberKeyframeTrack(`${rightArm.shoulder.name}.rotation[x]`, times, [-0.45, -1.32, -0.55])
    ]);
  }

  function makeSlideClip() {
    const times = [0, 0.14];
    return new THREE.AnimationClip('slide', 0.14, [
      new THREE.NumberKeyframeTrack('.position[y]', times, [0.4, 0.34]),
      new THREE.NumberKeyframeTrack(`${chestPivot.name}.rotation[x]`, times, [-0.62, -0.72]),
      new THREE.NumberKeyframeTrack(`${leftLeg.hip.name}.rotation[x]`, times, [-1.42, -1.5]),
      new THREE.NumberKeyframeTrack(`${rightLeg.hip.name}.rotation[x]`, times, [-0.35, -0.45]),
      new THREE.NumberKeyframeTrack(`${leftLeg.knee.name}.rotation[x]`, times, [-0.12, -0.08]),
      new THREE.NumberKeyframeTrack(`${rightLeg.knee.name}.rotation[x]`, times, [-1.2, -1.3])
    ]);
  }

  function makeCrashClip() {
    const times = [0, 0.22];
    return new THREE.AnimationClip('crash', 0.22, [
      new THREE.NumberKeyframeTrack(`${chestPivot.name}.rotation[x]`, times, [0.1, -0.95]),
      new THREE.NumberKeyframeTrack(`${leftArm.shoulder.name}.rotation[x]`, times, [0, -1.4]),
      new THREE.NumberKeyframeTrack(`${rightArm.shoulder.name}.rotation[x]`, times, [0, -1.4])
    ]);
  }

  const runAction = mixer.clipAction(makeRunClip());
  const jumpAction = mixer.clipAction(makeJumpClip());
  const slideAction = mixer.clipAction(makeSlideClip());
  const crashAction = mixer.clipAction(makeCrashClip());

  jumpAction.setLoop(THREE.LoopOnce, 1);
  jumpAction.clampWhenFinished = true;
  slideAction.setLoop(THREE.LoopOnce, 1);
  slideAction.clampWhenFinished = true;
  crashAction.setLoop(THREE.LoopOnce, 1);
  crashAction.clampWhenFinished = true;

  let activeState = 'run';
  let impulseTimer = 0;
  let impulseStrength = 0.14;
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

  function triggerImpulse(strength = 0.14) {
    impulseTimer = 0.16;
    impulseStrength = strength;
  }

  function update(dt, timeSec, speedFactor, hasShield, isCrouching) {
    shieldMesh.visible = Boolean(hasShield);
    if (hasShield) {
      shieldMesh.rotation.y += dt * 1.8;
    }

    if (impulseTimer > 0) {
      impulseTimer = Math.max(0, impulseTimer - dt);
      rig.position.y = Math.sin((impulseTimer / 0.16) * Math.PI) * impulseStrength;
    } else {
      rig.position.y = 0;
    }

    // Keep head visually stabilized while torso & limbs move
    const targetRoll = isCrouching ? 0.08 : Math.sin(timeSec * 12) * 0.025;
    rig.rotation.z += (targetRoll - rig.rotation.z) * Math.min(1, dt * 18);

    if (activeState === 'run') {
      mixer.update(dt * Math.max(0.95, speedFactor * 1.18));
      headPivot.rotation.x = -chestPivot.rotation.x * 0.65;
      headPivot.rotation.y = Math.sin(timeSec * 8) * 0.04;
    } else {
      mixer.update(dt * 1.4);
      headPivot.rotation.x = -chestPivot.rotation.x * 0.5;
    }
  }

  function applyTheme(cfg) {
    jacketMat.color.setHex(cfg.color);
    trimMat.color.setHex(cfg.accent);
    soleMat.color.setHex(cfg.accent);
  }

  return { root, mixer, setState, triggerImpulse, update, applyTheme };
}

/**
 * Multi-car detailed 3D trains with sloped entry ramps and walkable roof decks.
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
    roughness: 0.28,
    metalness: 0.58
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: isPassenger ? 0x0284c7 : 0xea580c,
    roughness: 0.26,
    metalness: 0.42
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: isPassenger ? 0x94a3b8 : 0x1e293b,
    roughness: 0.38,
    metalness: 0.65
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.48,
    metalness: 0.8
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: isPassenger ? 0x38bdf8 : 0xf59e0b,
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.9
  });
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xb45309,
    emissiveIntensity: 0.36,
    roughness: 0.3,
    metalness: 0.72
  });

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 18);
  wheelGeo.rotateZ(Math.PI / 2);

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

    for (const offsetZ of [-4.2, -1.4, 1.4, 4.2]) {
      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 1.35), glassMat);
        win.position.set(side * (width / 2 + 0.02), 2.48, centerZ + offsetZ);
        group.add(win);
      }
    }

    for (const bOff of [-4.5, 4.5]) {
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.3, 2.4), darkMetalMat);
      bogie.position.set(0, 0.42, centerZ + bOff);
      group.add(bogie);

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

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.55
  });
  for (const dir of [-1, 1]) {
    for (const lx of [-0.85, 0.85]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 1.15, dir * (totalLength / 2 - 0.15));
      group.add(lamp);
    }
  }

  const ramps = [];
  const rampLength = 6.5;
  const rampWidth = width - 0.16;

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
 * Upright standing metallic gold coin: cylinder axis lies horizontally along X so
 * its circular face stands vertically facing Z/X, and spinning around Y reveals
 * both the face and the thick metallic rim.
 */
export function createCoinMesh() {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd700,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.68,
    metalness: 0.92,
    roughness: 0.14
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.55,
    metalness: 0.95,
    roughness: 0.12
  });

  const coinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.18, 32), goldMat);
  coinBody.rotation.z = Math.PI / 2; // Disc stands upright vertically

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 12, 32), rimMat);
  outerRim.rotation.y = Math.PI / 2;

  const innerEmbossedRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 12, 28), rimMat);
  innerEmbossedRing.rotation.y = Math.PI / 2;

  group.add(coinBody, outerRim, innerEmbossedRing);
  group.castShadow = true;
  return group;
}