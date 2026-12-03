import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { getTerrainHeight, isInMud } from '../world/terrain.js';

export const TRUCK_SPECS = {
  pickup: {
    label: '4x4 Pickup',
    mass: 950,
    chassisSize: [1.85, 0.7, 4.1],
    wheelRadius: 0.48,
    wheelWidth: 0.34,
    restLength: 0.52,
    stiffness: 34,
    maxForce: 3400,
    maxSpeedKmh: 58,
    maxSteer: 0.52,
    cabHeight: 0.85,
    bedLength: 1.85
  },
  hauler: {
    label: 'Heavy Hauler',
    mass: 1450,
    chassisSize: [2.15, 0.85, 4.8],
    wheelRadius: 0.54,
    wheelWidth: 0.42,
    restLength: 0.55,
    stiffness: 44,
    maxForce: 4900,
    maxSpeedKmh: 48,
    maxSteer: 0.46,
    cabHeight: 1.15,
    bedLength: 2.45
  },
  crawler: {
    label: 'Rock Crawler',
    mass: 1050,
    chassisSize: [1.95, 0.65, 3.9],
    wheelRadius: 0.58,
    wheelWidth: 0.4,
    restLength: 0.72,
    stiffness: 30,
    maxForce: 4100,
    maxSpeedKmh: 50,
    maxSteer: 0.56,
    cabHeight: 0.8,
    bedLength: 1.5
  }
};

export function createTruckMesh(truckType, colorHex, playerName = '') {
  const spec = TRUCK_SPECS[truckType] || TRUCK_SPECS.pickup;
  const [w, h, l] = spec.chassisSize;

  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({
    color: colorHex || '#e85d04',
    roughness: 0.42,
    metalness: 0.22
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.15,
    metalness: 0.6,
    transparent: true,
    opacity: 0.78
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.35,
    metalness: 0.75
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.72, l), paintMat);
  body.position.y = 0.05;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.45, l * 0.3), paintMat);
  hood.position.set(0, h * 0.38, l * 0.32);
  hood.castShadow = true;
  root.add(hood);

  const cabZ = truckType === 'hauler' ? l * 0.22 : l * 0.05;
  const cabLen = truckType === 'hauler' ? l * 0.34 : l * 0.36;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, spec.cabHeight, cabLen), paintMat);
  cab.position.set(0, h * 0.35 + spec.cabHeight * 0.5, cabZ);
  cab.castShadow = true;
  root.add(cab);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.82, spec.cabHeight * 0.52, cabLen + 0.05),
    glassMat
  );
  windshield.position.set(0, h * 0.35 + spec.cabHeight * 0.58, cabZ);
  root.add(windshield);

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.32, 0.28), darkMat);
  bumper.position.set(0, -0.05, l * 0.52);
  bumper.castShadow = true;
  root.add(bumper);

  const bedZ = -l * 0.26;
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.14, spec.bedLength), darkMat);
  bedFloor.position.set(0, h * 0.36, bedZ);
  bedFloor.receiveShadow = true;
  root.add(bedFloor);

  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, spec.bedLength), paintMat);
    sideWall.position.set(side * (w * 0.44), h * 0.58, bedZ);
    sideWall.castShadow = true;
    root.add(sideWall);
  }

  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.14, 0.18), steelMat);
  lightBar.position.set(0, h * 0.35 + spec.cabHeight + 0.08, cabZ + cabLen * 0.25);
  root.add(lightBar);

  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headMat);
    hl.position.set(side * (w * 0.34), 0.16, l * 0.51);
    root.add(hl);
  }

  const tailMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), tailMat);
    tl.position.set(side * (w * 0.36), 0.18, -l * 0.51);
    root.add(tl);
  }

  const cargoGroup = new THREE.Group();
  cargoGroup.position.set(0, h * 0.55, bedZ);
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  for (let i = 0; i < 2; i++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, 0.58, spec.bedLength * 0.4), crateMat);
    crate.position.z = (i === 0 ? 1 : -1) * (spec.bedLength * 0.24);
    crate.position.y = 0.22;
    crate.castShadow = true;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.62, 0.12), strapMat);
    strap.position.copy(crate.position);
    cargoGroup.add(crate, strap);
  }
  cargoGroup.visible = false;
  root.add(cargoGroup);

  let nameSprite = null;
  if (playerName) {
    nameSprite = createNameSprite(playerName);
    nameSprite.position.set(0, h * 0.35 + spec.cabHeight + 1.15, 0);
    root.add(nameSprite);
  }

  return { root, headMat, tailMat, cargoGroup, nameSprite };
}

function createWheelMesh(radius, width) {
  const group = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.7 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width + 0.02, 10), rimMat);
  rim.rotation.z = Math.PI / 2;

  const hub = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, radius * 0.22, radius * 0.75), rimMat);
  group.add(tire, rim, hub);
  return group;
}

function createNameSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 40, 12);
  ctx.fill();
  ctx.font = 'bold 24px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(text.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.4, 0.85, 1);
  return sprite;
}

export class LocalTruck {
  constructor(scene, physicsWorld, _wheelMaterial, truckType, colorHex, spawnPos) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.truckType = truckType;
    this.spec = TRUCK_SPECS[truckType] || TRUCK_SPECS.pickup;

    const [w, h, l] = this.spec.chassisSize;
    const chassisShape = new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, l / 2));
    this.chassisBody = new CANNON.Body({
      mass: this.spec.mass,
      linearDamping: 0.08,
      angularDamping: 0.28
    });
    this.chassisBody.addShape(chassisShape);

    const sx = spawnPos[0];
    const sz = spawnPos[2];
    const sy = Math.max(spawnPos[1], getTerrainHeight(sx, sz) + 2.4);
    this.chassisBody.position.set(sx, sy, sz);

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2
    });

    const wheelOptions = {
      radius: this.spec.wheelRadius,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: this.spec.stiffness,
      suspensionRestLength: this.spec.restLength,
      frictionSlip: 2.8,
      dampingRelaxation: 2.6,
      dampingCompression: 4.2,
      maxSuspensionForce: 100000,
      rollInfluence: 0.14,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(),
      maxSuspensionTravel: 0.45,
      customSlidingRotationalSpeed: -25,
      useCustomSlidingRotationalSpeed: true
    };

    const trackHalf = w * 0.52;
    const wheelBaseZ = l * 0.36;
    const connY = -0.08;

    const wheelPoints = [
      [trackHalf, connY, wheelBaseZ],
      [-trackHalf, connY, wheelBaseZ],
      [trackHalf, connY, -wheelBaseZ],
      [-trackHalf, connY, -wheelBaseZ]
    ];

    this.wheelMeshes = [];
    for (const [wx, wy, wz] of wheelPoints) {
      wheelOptions.chassisConnectionPointLocal.set(wx, wy, wz);
      this.vehicle.addWheel(wheelOptions);
      const wMesh = createWheelMesh(this.spec.wheelRadius, this.spec.wheelWidth);
      scene.add(wMesh);
      this.wheelMeshes.push(wMesh);
    }

    this.vehicle.addToWorld(physicsWorld);

    this.visuals = createTruckMesh(truckType, colorHex, '');
    scene.add(this.visuals.root);

    this.headlight = new THREE.SpotLight(0xfef3c7, 38, 55, Math.PI / 5, 0.45, 1.4);
    this.headlight.position.set(0, 0.5, l * 0.5);
    this.headlightTarget = new THREE.Object3D();
    this.headlightTarget.position.set(0, -1.2, l * 0.5 + 14);
    this.visuals.root.add(this.headlight, this.headlightTarget);
    this.headlight.target = this.headlightTarget;

    this.awd = true;
    this.lightsOn = true;
    this.hasCargo = false;
    this.cargoName = null;
    this.currentSteer = 0;
    this.inMud = false;
    this.braking = false;
  }

  setLights(on) {
    this.lightsOn = on;
    this.headlight.intensity = on ? 38 : 0;
    this.visuals.headMat.color.setHex(on ? 0xfef08a : 0x475569);
  }

  setCargo(hasCargo, cargoName = null) {
    this.hasCargo = hasCargo;
    this.cargoName = cargoName;
    this.visuals.cargoGroup.visible = hasCargo;
  }

  recover() {
    const pos = this.chassisBody.position;
    const groundY = getTerrainHeight(pos.x, pos.z);
    this.chassisBody.position.set(pos.x, Math.max(pos.y + 1.5, groundY + 2.4), pos.z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);

    const euler = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      ),
      'YXZ'
    );
    const upright = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, euler.y, 0, 'YXZ'));
    this.chassisBody.quaternion.set(upright.x, upright.y, upright.z, upright.w);
  }

  update(input, dt) {
    const pos = this.chassisBody.position;
    this.inMud = isInMud(pos.x, pos.z);

    const targetSteer = input.steer * this.spec.maxSteer;
    this.currentSteer += (targetSteer - this.currentSteer) * Math.min(1, dt * 8);
    this.vehicle.setSteeringValue(this.currentSteer, 0);
    this.vehicle.setSteeringValue(this.currentSteer, 1);

    const speedKmh = this.vehicle.currentVehicleSpeedKmHour;
    const absSpeed = Math.abs(speedKmh);

    const baseGrip = this.inMud ? (this.awd ? 2.15 : 1.1) : 2.95;
    for (let i = 0; i < 4; i++) {
      this.vehicle.wheelInfos[i].frictionSlip = baseGrip;
    }

    if (this.inMud) {
      const drag = this.awd ? 0.35 : 1.15;
      this.chassisBody.velocity.x *= Math.max(0, 1 - drag * dt);
      this.chassisBody.velocity.z *= Math.max(0, 1 - drag * dt);
    }

    const maxSpeed = this.awd ? this.spec.maxSpeedKmh * 0.78 : this.spec.maxSpeedKmh;
    const torque = this.spec.maxForce * (this.awd ? 1.25 : 0.95);

    let engineForce = 0;
    let brakeForce = 0;
    this.braking = false;

    if (input.handbrake) {
      brakeForce = 95;
      this.braking = true;
    } else if (input.throttle > 0) {
      if (speedKmh < -2.5) {
        brakeForce = 75;
        this.braking = true;
      } else if (speedKmh < maxSpeed) {
        engineForce = -torque * input.throttle;
      }
    } else if (input.brake > 0) {
      if (speedKmh > 2.5) {
        brakeForce = 80;
        this.braking = true;
      } else if (absSpeed < 22) {
        engineForce = torque * 0.72 * input.brake;
        this.braking = true;
      }
    }

    if (this.awd) {
      for (let i = 0; i < 4; i++) {
        this.vehicle.applyEngineForce(engineForce * 0.62, i);
      }
    } else {
      this.vehicle.applyEngineForce(0, 0);
      this.vehicle.applyEngineForce(0, 1);
      this.vehicle.applyEngineForce(engineForce, 2);
      this.vehicle.applyEngineForce(engineForce, 3);
    }

    for (let i = 0; i < 4; i++) {
      this.vehicle.setBrake(brakeForce, i);
    }

    if (Math.abs(pos.x) > 114 || Math.abs(pos.z) > 114) {
      pos.x = Math.max(-114, Math.min(114, pos.x));
      pos.z = Math.max(-114, Math.min(114, pos.z));
      this.chassisBody.velocity.x *= -0.3;
      this.chassisBody.velocity.z *= -0.3;
    }

    this.visuals.root.position.copy(this.chassisBody.position);
    this.visuals.root.quaternion.copy(this.chassisBody.quaternion);
    this.visuals.tailMat.color.setHex(this.braking ? 0xff2a2a : 0x7f1d1d);

    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      this.vehicle.updateWheelTransform(i);
      const t = this.vehicle.wheelInfos[i].worldTransform;
      this.wheelMeshes[i].position.copy(t.position);
      this.wheelMeshes[i].quaternion.copy(t.quaternion);
    }

    return speedKmh;
  }

  getNetworkState() {
    const p = this.chassisBody.position;
    const q = this.chassisBody.quaternion;
    return {
      pos: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
      quat: [
        Number(q.x.toFixed(3)),
        Number(q.y.toFixed(3)),
        Number(q.z.toFixed(3)),
        Number(q.w.toFixed(3))
      ],
      speed: Number(this.vehicle.currentVehicleSpeedKmHour.toFixed(1)),
      steer: Number(this.currentSteer.toFixed(2)),
      wheelAngle: Number((this.vehicle.wheelInfos[0]?.rotation || 0).toFixed(2)),
      lights: this.lightsOn,
      braking: this.braking,
      awd: this.awd,
      hasCargo: this.hasCargo,
      cargoName: this.cargoName
    };
  }

  destroy() {
    this.vehicle.removeFromWorld(this.physicsWorld);
    this.scene.remove(this.visuals.root);
    for (const w of this.wheelMeshes) {
      this.scene.remove(w);
    }
  }
}

export class RemoteTruck {
  constructor(scene, player) {
    this.scene = scene;
    this.id = player.id;
    this.name = player.name;
    this.color = player.color || '#2563eb';
    this.spec = TRUCK_SPECS[player.truckType] || TRUCK_SPECS.pickup;

    this.visuals = createTruckMesh(player.truckType, this.color, player.name);
    this.visuals.root.position.set(...(player.pos || [-75, 5, 65]));
    scene.add(this.visuals.root);

    const [w, , l] = this.spec.chassisSize;
    const trackHalf = w * 0.52;
    const wheelBaseZ = l * 0.36;
    const wheelOffsets = [
      [trackHalf, -0.4, wheelBaseZ],
      [-trackHalf, -0.4, wheelBaseZ],
      [trackHalf, -0.4, -wheelBaseZ],
      [-trackHalf, -0.4, -wheelBaseZ]
    ];

    this.wheels = wheelOffsets.map(([wx, wy, wz]) => {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy, wz);
      const mesh = createWheelMesh(this.spec.wheelRadius, this.spec.wheelWidth);
      pivot.add(mesh);
      this.visuals.root.add(pivot);
      return { pivot, mesh };
    });

    this.targetPos = new THREE.Vector3(...(player.pos || [-75, 5, 65]));
    this.targetQuat = new THREE.Quaternion(...(player.quat || [0, 0, 0, 1]));
    this.targetSteer = 0;
    this.wheelSpin = 0;
    this.speed = 0;
  }

  applyNetworkState(state) {
    if (Array.isArray(state.pos)) {
      this.targetPos.set(state.pos[0], state.pos[1], state.pos[2]);
    }
    if (Array.isArray(state.quat)) {
      this.targetQuat.set(state.quat[0], state.quat[1], state.quat[2], state.quat[3]);
    }
    this.targetSteer = state.steer || 0;
    this.speed = state.speed || 0;
    this.visuals.headMat.color.setHex(state.lights ? 0xfef08a : 0x475569);
    this.visuals.tailMat.color.setHex(state.braking ? 0xff2a2a : 0x7f1d1d);
    this.visuals.cargoGroup.visible = Boolean(state.hasCargo);
  }

  update(dt) {
    const alpha = Math.min(1, dt * 12);
    this.visuals.root.position.lerp(this.targetPos, alpha);
    this.visuals.root.quaternion.slerp(this.targetQuat, alpha);

    this.wheelSpin += (this.speed / 3.6) * dt * 1.8;
    this.wheels.forEach((w, idx) => {
      if (idx < 2) w.pivot.rotation.y = this.targetSteer;
      w.mesh.rotation.x = this.wheelSpin;
    });
  }

  destroy() {
    this.scene.remove(this.visuals.root);
  }
}
