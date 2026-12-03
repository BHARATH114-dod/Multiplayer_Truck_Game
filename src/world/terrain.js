import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const WORLD_SIZE = 240;
export const GRID_SEGMENTS = 80;
export const ELEMENT_SIZE = WORLD_SIZE / GRID_SEGMENTS;
export const WATER_LEVEL = -1.1;

export const DEPOTS = [
  { id: 'timber', name: 'Timber Mill', x: -75, z: 75, reward: 600, color: 0xf59e0b },
  { id: 'river', name: 'River Outpost', x: 75, z: 55, reward: 750, color: 0x06b6d4 },
  { id: 'quarry', name: 'Quarry Camp', x: -65, z: -75, reward: 900, color: 0xf97316 },
  { id: 'summit', name: 'Summit Station', x: 85, z: -85, reward: 1200, color: 0x22c55e }
];

export const RACE_CHECKPOINTS = [
  { x: -45, z: 45, label: 'Mud Flats Entry' },
  { x: 0, z: 22, label: 'Timber Bridge' },
  { x: 55, z: 30, label: 'River Bend' },
  { x: 35, z: -30, label: 'Boulder Pass' },
  { x: -35, z: -55, label: 'Quarry Climb' },
  { x: 85, z: -85, label: 'Summit Finish' }
];

export const MUD_ZONES = [
  { x: -42, z: 44, r: 16 },
  { x: 36, z: 36, r: 15 },
  { x: -18, z: -18, r: 14 },
  { x: 18, z: -48, r: 13 }
];

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

export function getTerrainHeight(x, z) {
  const mountainSlope =
    smoothstep(70, -105, z) * 10.5 +
    smoothstep(-50, 105, x) * smoothstep(50, -100, z) * 7.5;

  const hills =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 2.8 +
    Math.sin(x * 0.11 + z * 0.08) * 1.1 +
    Math.cos(x * 0.025 - z * 0.03) * 2.1;

  let h = 1.8 + mountainSlope + hills;

  const riverCenterZ = 18 + Math.sin(x * 0.032) * 12;
  const distRiver = Math.abs(z - riverCenterZ);
  const canyonCarve = 1 - smoothstep(4, 22, distRiver);
  h -= canyonCarve * 4.6;

  for (const mud of MUD_ZONES) {
    const d = Math.hypot(x - mud.x, z - mud.z);
    if (d < mud.r * 1.35) {
      const blend = 1 - smoothstep(mud.r * 0.4, mud.r * 1.35, d);
      h = mix(h, Math.min(h, 0.45), blend * 0.7);
    }
  }

  const depotTargets = [
    { x: -75, z: 75, targetH: 2.0, r: 15 },
    { x: 75, z: 55, targetH: 2.5, r: 15 },
    { x: -65, z: -75, targetH: 9.2, r: 15 },
    { x: 85, z: -85, targetH: 17.0, r: 16 }
  ];

  for (const pad of depotTargets) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.r * 1.8) {
      const flatten = 1 - smoothstep(pad.r * 0.55, pad.r * 1.8, d);
      h = mix(h, pad.targetH, flatten);
    }
  }

  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > 106) {
    h += smoothstep(106, 120, edgeDist) * 8.0;
  }

  return h;
}

export function isInMud(x, z) {
  for (const mud of MUD_ZONES) {
    if (Math.hypot(x - mud.x, z - mud.z) < mud.r) {
      return true;
    }
  }
  return false;
}

export function createOffroadWorld(scene, physicsWorld, groundMaterial) {
  const half = WORLD_SIZE / 2;
  const count = GRID_SEGMENTS + 1;
  const matrix = [];

  for (let xi = 0; xi < count; xi++) {
    const col = [];
    const wx = -half + xi * ELEMENT_SIZE;
    for (let yi = 0; yi < count; yi++) {
      const wz = half - yi * ELEMENT_SIZE;
      col.push(getTerrainHeight(wx, wz));
    }
    matrix.push(col);
  }

  const hfShape = new CANNON.Heightfield(matrix, { elementSize: ELEMENT_SIZE });
  const terrainBody = new CANNON.Body({ mass: 0, material: groundMaterial });
  terrainBody.addShape(hfShape);
  terrainBody.position.set(-half, 0, half);
  terrainBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  physicsWorld.addBody(terrainBody);

  const positions = [];
  const colors = [];
  const indices = [];
  const cTmp = new THREE.Color();

  for (let yi = 0; yi < count; yi++) {
    const wz = half - yi * ELEMENT_SIZE;
    for (let xi = 0; xi < count; xi++) {
      const wx = -half + xi * ELEMENT_SIZE;
      const wy = matrix[xi][yi];
      positions.push(wx, wy, wz);

      const inMud = isInMud(wx, wz);
      const slopeApprox =
        Math.abs(getTerrainHeight(wx + 2, wz) - wy) +
        Math.abs(getTerrainHeight(wx, wz + 2) - wy);

      if (inMud) {
        cTmp.setHex(0x4a3321);
      } else if (wy < WATER_LEVEL + 0.35) {
        cTmp.setHex(0x7c6852);
      } else if (wy > 15.2) {
        cTmp.setHex(0x9ca3af);
      } else if (slopeApprox > 1.35) {
        cTmp.setHex(0x6b6661);
      } else if (wy > 7.5) {
        cTmp.setHex(0x556b3f);
      } else {
        cTmp.setHex(0x4e7436);
      }

      const shade = 0.94 + Math.sin(wx * 0.35) * Math.cos(wz * 0.35) * 0.06;
      colors.push(cTmp.r * shade, cTmp.g * shade, cTmp.b * shade);
    }
  }

  for (let yi = 0; yi < GRID_SEGMENTS; yi++) {
    for (let xi = 0; xi < GRID_SEGMENTS; xi++) {
      const a = yi * count + xi;
      const b = a + 1;
      const c = (yi + 1) * count + xi;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeo.setIndex(indices);
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
    flatShading: true
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d7091,
    roughness: 0.2,
    metalness: 0.35,
    transparent: true,
    opacity: 0.78
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = WATER_LEVEL;
  scene.add(waterMesh);

  buildTimberBridge(scene, physicsWorld, groundMaterial);
  populateObstacles(scene, physicsWorld, groundMaterial);
  const depotMarkers = createDepotVisuals(scene);
  const beaconGroup = createObjectiveBeacon(scene);

  return { depotMarkers, beaconGroup, waterMesh };
}

function buildTimberBridge(scene, physicsWorld, groundMaterial) {
  const bridgeX = 0;
  const bridgeZ = 18;
  const bridgeY = 0.9;
  const width = 8.8;
  const length = 30;
  const thickness = 0.7;

  const deckBody = new CANNON.Body({ mass: 0, material: groundMaterial });
  deckBody.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, thickness / 2, length / 2)));
  deckBody.position.set(bridgeX, bridgeY, bridgeZ);
  physicsWorld.addBody(deckBody);

  const rampAngles = [
    { z: bridgeZ + length / 2 + 2.8, rx: 0.24 },
    { z: bridgeZ - length / 2 - 2.8, rx: -0.24 }
  ];
  for (const r of rampAngles) {
    const rampBody = new CANNON.Body({ mass: 0, material: groundMaterial });
    rampBody.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, 0.35, 3.6)));
    rampBody.position.set(bridgeX, bridgeY - 0.7, r.z);
    rampBody.quaternion.setFromEuler(r.rx, 0, 0);
    physicsWorld.addBody(rampBody);

    const rampMesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.7, 7.2),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 })
    );
    rampMesh.position.copy(rampBody.position);
    rampMesh.quaternion.copy(rampBody.quaternion);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    scene.add(rampMesh);
  }

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4f2b, roughness: 0.85 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x4f3018, roughness: 0.9 });

  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(width, thickness, length), woodMat);
  deckMesh.position.set(bridgeX, bridgeY, bridgeZ);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  scene.add(deckMesh);

  for (let side of [-1, 1]) {
    const railX = bridgeX + side * (width / 2 - 0.25);

    const railBody = new CANNON.Body({ mass: 0, material: groundMaterial });
    railBody.addShape(new CANNON.Box(new CANNON.Vec3(0.25, 0.55, length / 2)));
    railBody.position.set(railX, bridgeY + 0.8, bridgeZ);
    physicsWorld.addBody(railBody);

    const railMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, length), railMat);
    railMesh.position.set(railX, bridgeY + 0.95, bridgeZ);
    railMesh.castShadow = true;
    scene.add(railMesh);

    for (let pz = -12; pz <= 12; pz += 6) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.8, 0.55), railMat);
      post.position.set(railX, bridgeY - 0.5, bridgeZ + pz);
      post.castShadow = true;
      scene.add(post);
    }
  }
}

function populateObstacles(scene, physicsWorld, groundMaterial) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a321f, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x234f2a,
    roughness: 0.8,
    flatShading: true
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x6c7075,
    roughness: 0.9,
    flatShading: true
  });

  let seed = 421337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const isClearZone = (x, z) => {
    if (Math.abs(x) < 12 && z > -5 && z < 42) return false;
    for (const d of DEPOTS) {
      if (Math.hypot(x - d.x, z - d.z) < 20) return false;
    }
    for (const cp of RACE_CHECKPOINTS) {
      if (Math.hypot(x - cp.x, z - cp.z) < 12) return false;
    }
    return true;
  };

  for (let i = 0; i < 85; i++) {
    const x = (rand() - 0.5) * 206;
    const z = (rand() - 0.5) * 206;
    if (!isClearZone(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.5 || y > 15.5) continue;

    const scale = 0.85 + rand() * 0.7;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 2.6, 6), trunkMat);
    trunk.position.y = 1.3;
    trunk.castShadow = true;

    const cone1 = new THREE.Mesh(new THREE.ConeGeometry(2.1, 3.6, 7), leafMat);
    cone1.position.y = 3.6;
    cone1.castShadow = true;

    const cone2 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.0, 7), leafMat);
    cone2.position.y = 5.4;
    cone2.castShadow = true;

    tree.add(trunk, cone1, cone2);
    tree.position.set(x, y - 0.2, z);
    tree.scale.setScalar(scale);
    scene.add(tree);

    const treeBody = new CANNON.Body({ mass: 0, material: groundMaterial });
    treeBody.addShape(new CANNON.Cylinder(0.45 * scale, 0.55 * scale, 4, 6));
    treeBody.position.set(x, y + 1.8, z);
    physicsWorld.addBody(treeBody);
  }

  for (let i = 0; i < 36; i++) {
    const x = (rand() - 0.5) * 195;
    const z = (rand() - 0.5) * 195;
    if (!isClearZone(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL - 0.2) continue;

    const r = 0.9 + rand() * 1.1;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
    rock.position.set(x, y + r * 0.45, z);
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);

    const rockBody = new CANNON.Body({ mass: 0, material: groundMaterial });
    rockBody.addShape(new CANNON.Sphere(r * 0.85));
    rockBody.position.set(x, y + r * 0.45, z);
    physicsWorld.addBody(rockBody);
  }
}

function createDepotVisuals(scene) {
  const markers = {};

  for (const d of DEPOTS) {
    const y = getTerrainHeight(d.x, d.z);
    const group = new THREE.Group();
    group.position.set(d.x, y, d.z);

    const shedMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.5 });

    const shed = new THREE.Mesh(new THREE.BoxGeometry(6, 3.6, 4.5), shedMat);
    shed.position.set(-7.5, 1.8, -5.5);
    shed.castShadow = true;
    shed.receiveShadow = true;

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.5, 5.1), roofMat);
    roof.position.set(-7.5, 3.85, -5.5);
    roof.castShadow = true;

    const pad = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.2, 32),
      new THREE.MeshBasicMaterial({
        color: d.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.12;

    group.add(shed, roof, pad);
    scene.add(group);
    markers[d.id] = group;
  }

  return markers;
}

function createObjectiveBeacon(scene) {
  const group = new THREE.Group();

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(4.8, 0.25, 10, 32),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.35;

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 3.2, 26, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  beam.position.y = 13;

  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.6, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x78350f, roughness: 0.4 })
  );
  crate.position.y = 3.2;

  group.add(ring, beam, crate);
  scene.add(group);
  return { group, ring, beam, crate };
}
