import * as THREE from 'three';
import { CHARACTERS } from './shop.js';

export const LANES = [-2.6, 0, 2.6];

export class PlayerController {
  constructor(scene, storage, audio) {
    this.scene = scene;
    this.storage = storage;
    this.audio = audio;

    this.laneIndex = 1;
    this.targetX = 0;

    // Physique de saut & fast-fall sans délai
    this.y = 0;
    this.vy = 0;
    this.gravity = -46;
    this.jumpForce = 16.5;
    this.isGrounded = true;

    this.isSliding = false;
    this.slideTimer = 0;
    this.slideDuration = 0.55;

    this.runCycle = 0;
    this.mesh = new THREE.Group();
    this.scene.add(this.mesh);

    this.buildModel();
  }

  getCharacterConfig() {
    const id = this.storage.data.selectedCharacter;
    return CHARACTERS.find(c => c.id === id) || CHARACTERS[0];
  }

  buildModel() {
    while (this.mesh.children.length > 0) {
      this.mesh.remove(this.mesh.children[0]);
    }

    const cfg = this.getCharacterConfig();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: cfg.primary,
      roughness: 0.3,
      metalness: 0.4
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: cfg.accent,
      emissive: cfg.primary,
      emissiveIntensity: 0.35
    });

    this.rig = new THREE.Group();

    // Torse
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.5), bodyMat);
    this.torso.position.y = 1.45;
    this.torso.castShadow = true;
    this.rig.add(this.torso);

    // Tête + visière
    this.head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.58), accentMat);
    this.head.position.y = 2.38;
    this.head.castShadow = true;
    this.rig.add(this.head);

    // Jambes
    const legGeo = new THREE.BoxGeometry(0.32, 0.85, 0.35);
    this.leftLeg = new THREE.Mesh(legGeo, accentMat);
    this.leftLeg.position.set(-0.24, 0.45, 0);
    this.rig.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, accentMat);
    this.rightLeg.position.set(0.24, 0.45, 0);
    this.rig.add(this.rightLeg);

    this.mesh.add(this.rig);
  }

  reset() {
    this.laneIndex = 1;
    this.targetX = LANES[1];
    this.mesh.position.set(0, 0, 0);
    this.mesh.rotation.set(0, 0, 0);
    this.y = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.slideTimer = 0;
    this.rig.scale.set(1, 1, 1);
    this.buildModel();
  }

  moveLeft() {
    if (this.laneIndex > 0) {
      this.laneIndex--;
      this.targetX = LANES[this.laneIndex];
      this.audio.playLane();
    }
  }

  moveRight() {
    if (this.laneIndex < 2) {
      this.laneIndex++;
      this.targetX = LANES[this.laneIndex];
      this.audio.playLane();
    }
  }

  // Saut instantané : annule immédiatement la glissade et autorise le saut dès l'impact au sol (0 délai)
  jump() {
    if (this.isGrounded) {
      this.isSliding = false;
      this.slideTimer = 0;
      this.rig.scale.set(1, 1, 1);
      this.vy = this.jumpForce;
      this.isGrounded = false;
      this.audio.playJump();
    }
  }

  // Bas : Fast-fall immédiat si en l'air (sans aucun cooldown au sol) ou glissade au sol
  downAction() {
    if (!this.isGrounded) {
      this.vy = -38; // Descente ultra rapide
      this.audio.playSlam();
    } else {
      this.isSliding = true;
      this.slideTimer = this.slideDuration;
      this.audio.playSlam();
    }
  }

  update(dt, speed, isRunning) {
    // Déplacement latéral fluide
    const prevX = this.mesh.position.x;
    this.mesh.position.x = THREE.MathUtils.lerp(this.mesh.position.x, this.targetX, Math.min(1, dt * 16));
    const vx = (this.mesh.position.x - prevX) / Math.max(dt, 0.0001);
    this.mesh.rotation.z = THREE.MathUtils.clamp(-vx * 0.035, -0.28, 0.28);

    // Gravité & atterrissage instantané sans délai
    if (!this.isGrounded) {
      this.y += this.vy * dt;
      this.vy += this.gravity * dt;

      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.isGrounded = true; // Prêt à resauter à la frame exacte d'atterrissage !
      }
    }
    this.mesh.position.y = this.y;

    // Gestion glissade
    if (this.isSliding) {
      this.slideTimer -= dt;
      this.rig.scale.y = THREE.MathUtils.lerp(this.rig.scale.y, 0.45, Math.min(1, dt * 22));
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    } else {
      this.rig.scale.y = THREE.MathUtils.lerp(this.rig.scale.y, 1, Math.min(1, dt * 22));
    }

    // Animation de course
    if (isRunning && this.isGrounded && !this.isSliding) {
      this.runCycle += dt * speed * 0.75;
      this.leftLeg.rotation.x = Math.sin(this.runCycle) * 0.85;
      this.rightLeg.rotation.x = -Math.sin(this.runCycle) * 0.85;
      this.torso.position.y = 1.45 + Math.abs(Math.cos(this.runCycle)) * 0.1;
    } else {
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
    }
  }

  getHitbox() {
    const height = this.isSliding ? 1.0 : 2.3;
    const minY = this.y + 0.1;
    const maxY = this.y + height;
    const x = this.mesh.position.x;
    return {
      minX: x - 0.36,
      maxX: x + 0.36,
      minY,
      maxY,
      minZ: -0.35,
      maxZ: 0.35
    };
  }
}