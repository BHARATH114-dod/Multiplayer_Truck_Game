import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  createOffroadWorld,
  DEPOTS,
  MUD_ZONES,
  RACE_CHECKPOINTS,
  WORLD_SIZE,
  getTerrainHeight
} from './world/terrain.js';
import { LocalTruck, RemoteTruck } from './vehicle/truck.js';
import { DriveControls } from './ui/controls.js';
import { MultiplayerClient, getDefaultServerUrl } from './network/multiplayer.js';
import { OffroadAudio } from './audio/sound.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x88b4d8);
scene.fog = new THREE.FogExp2(0x88b4d8, 0.0042);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 420);

const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f4d36, 0.9);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
sunLight.position.set(80, 110, 50);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 320;
const d = 120;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);

const physicsWorld = new CANNON.World({
  gravity: new CANNON.Vec3(0, -14.5, 0)
});
physicsWorld.broadphase = new CANNON.SAPBroadphase(physicsWorld);
physicsWorld.defaultContactMaterial.friction = 0.35;

const groundMaterial = new CANNON.Material('ground');
const wheelMaterial = new CANNON.Material('wheel');
physicsWorld.addContactMaterial(
  new CANNON.ContactMaterial(wheelMaterial, groundMaterial, {
    friction: 0.35,
    restitution: 0.0,
    contactEquationStiffness: 1000
  })
);

const worldVisuals = createOffroadWorld(scene, physicsWorld, groundMaterial);

const PARTICLE_COUNT = 120;
const pPositions = new Float32Array(PARTICLE_COUNT * 3);
const pVelocities = [];
for (let i = 0; i < PARTICLE_COUNT; i++) {
  pPositions[i * 3 + 1] = -999;
  pVelocities.push({ x: 0, y: 0, z: 0, life: 0 });
}
const particleGeo = new THREE.BufferGeometry();
particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
const particleMat = new THREE.PointsMaterial({
  color: 0x8b6f47,
  size: 0.55,
  transparent: true,
  opacity: 0.65
});
const particles = new THREE.Points(particleGeo, particleMat);
scene.add(particles);
let particleCursor = 0;

function spawnTireDust(x, y, z, inMud) {
  const idx = particleCursor;
  particleCursor = (particleCursor + 1) % PARTICLE_COUNT;
  pPositions[idx * 3] = x + (Math.random() - 0.5) * 0.8;
  pPositions[idx * 3 + 1] = y + 0.15;
  pPositions[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.8;
  pVelocities[idx] = {
    x: (Math.random() - 0.5) * 1.5,
    y: 1.4 + Math.random() * 1.8,
    z: (Math.random() - 0.5) * 1.5,
    life: 0.65
  };
  particleMat.color.setHex(inMud ? 0x4a321e : 0xa38f6d);
}

const controls = new DriveControls();
const audio = new OffroadAudio();
const mp = new MultiplayerClient();

let localTruck = null;
const remoteTrucks = new Map();
let playersRoster = new Map();

let isPlaying = false;
let isSolo = true;
let roomCode = 'SOLO';
let gameMode = 'convoy';
let isHost = false;
let cash = 0;
let cameraMode = 0;
let currentContract = {
  from: DEPOTS[0],
  to: DEPOTS[1],
  cargo: 'Timber Logs',
  reward: 750
};
let raceCheckpoint = 0;
let raceFinished = false;
let soloStartTime = Date.now();

let selectedTruckType = 'pickup';
let selectedColor = '#e85d04';
let selectedMode = 'convoy';

const lobbyOverlay = document.getElementById('lobby-overlay');
const hud = document.getElementById('hud');
const serverUrlInput = document.getElementById('server-url');
const playerNameInput = document.getElementById('player-name');
const roomCodeInput = document.getElementById('room-code-input');
const lobbyStatus = document.getElementById('lobby-status');

const hudRoomCode = document.getElementById('hud-room-code');
const hudCash = document.getElementById('hud-cash');
const hudPlayers = document.getElementById('hud-players');
const btnSwitchMode = document.getElementById('btn-switch-mode');
const objTitle = document.getElementById('obj-title');
const objSub = document.getElementById('obj-sub');
const objDistance = document.getElementById('obj-distance');
const compassArrow = document.getElementById('compass-arrow');
const hudSpeed = document.getElementById('hud-speed');
const flag4wd = document.getElementById('flag-4wd');
const flagMud = document.getElementById('flag-mud');
const flagCargo = document.getElementById('flag-cargo');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');
const toastFeed = document.getElementById('toast-feed');

serverUrlInput.value = getDefaultServerUrl();

function addToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastFeed.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

document.querySelectorAll('.truck-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.truck-opt').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedTruckType = btn.dataset.truck;
  });
});

document.querySelectorAll('.swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedColor = btn.dataset.color;
  });
});

document.querySelectorAll('.mode-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-opt').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.dataset.mode;
  });
});

controls.onToggle4wd = () => {
  if (!localTruck) return;
  localTruck.awd = !localTruck.awd;
  const btn = document.getElementById('btn-4wd');
  btn.textContent = localTruck.awd ? '4WD' : '2WD';
  btn.classList.toggle('active-4wd', localTruck.awd);
  flag4wd.textContent = localTruck.awd ? '4WD LOW' : '2WD HIGH';
  flag4wd.classList.toggle('on', localTruck.awd);
  addToast(localTruck.awd ? '4WD Low Gear Engaged (Max Mud Torque)' : '2WD High Gear (Top Speed)');
};

controls.onToggleLights = () => {
  if (!localTruck) return;
  localTruck.setLights(!localTruck.lightsOn);
  document.getElementById('btn-lights').classList.toggle('active', localTruck.lightsOn);
};

controls.onHorn = () => {
  audio.playHorn();
  if (!isSolo) mp.beepHorn();
};

controls.onRecover = () => {
  if (!localTruck) return;
  localTruck.recover();
  addToast('Truck recovered upright!');
};

controls.onCamera = () => {
  cameraMode = (cameraMode + 1) % 3;
  const names = ['Chase Cam', 'Convoy Wide Cam', 'Hood Sim Cam'];
  addToast(`Camera: ${names[cameraMode]}`);
};

document.getElementById('btn-tilt').addEventListener('click', (e) => {
  const next = !controls.tiltEnabled;
  controls.setTiltEnabled(next);
  e.target.textContent = next ? 'Tilt: ON' : 'Tilt: OFF';
});

document.getElementById('btn-mute').addEventListener('click', (e) => {
  const muted = audio.toggleMute();
  e.target.textContent = muted ? 'Muted' : 'Audio';
});

document.getElementById('btn-exit').addEventListener('click', () => {
  exitToLobby();
});

btnSwitchMode.addEventListener('click', () => {
  if (isSolo) {
    gameMode = gameMode === 'convoy' ? 'race' : 'convoy';
    raceCheckpoint = 0;
    raceFinished = false;
    soloStartTime = Date.now();
    localTruck?.setCargo(false);
    addToast(`Switched to ${gameMode === 'race' ? 'Trail Race' : 'Cargo Convoy'}`);
  } else if (isHost) {
    mp.switchMode(gameMode === 'convoy' ? 'race' : 'convoy');
  }
});

document.querySelectorAll('.chat-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    const msg = btn.dataset.msg;
    if (isSolo) {
      addToast(`You: ${msg}`);
    } else {
      mp.sendQuickChat(msg);
    }
  });
});

function startSession({ solo, roomData = null, selfId = null }) {
  audio.init();
  cleanupTrucks();

  isSolo = solo;
  isPlaying = true;
  cash = 0;
  raceCheckpoint = 0;
  raceFinished = false;
  soloStartTime = Date.now();

  if (solo) {
    roomCode = 'SOLO';
    gameMode = selectedMode;
    isHost = true;
    currentContract = {
      from: DEPOTS[0],
      to: DEPOTS[1],
      cargo: 'Timber Logs',
      reward: DEPOTS[1].reward
    };
    playersRoster.clear();
    playersRoster.set('local', {
      id: 'local',
      name: playerNameInput.value.trim() || 'Driver',
      cash: 0,
      checkpoint: 0
    });
    localTruck = new LocalTruck(
      scene,
      physicsWorld,
      wheelMaterial,
      selectedTruckType,
      selectedColor,
      [-75, 5, 62]
    );
  } else {
    roomCode = roomData.code;
    gameMode = roomData.mode;
    isHost = roomData.hostId === selfId;
    currentContract = roomData.contract;
    playersRoster.clear();

    let spawnPos = [-75, 5, 62];
    for (const p of roomData.players) {
      playersRoster.set(p.id, p);
      if (p.id === selfId) {
        spawnPos = p.pos;
      } else {
        remoteTrucks.set(p.id, new RemoteTruck(scene, p));
      }
    }

    localTruck = new LocalTruck(
      scene,
      physicsWorld,
      wheelMaterial,
      selectedTruckType,
      selectedColor,
      spawnPos
    );
  }

  lobbyOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  hudRoomCode.textContent = isSolo ? 'SOLO' : `ROOM ${roomCode}`;
  btnSwitchMode.classList.toggle('hidden', !isSolo && !isHost);
  updatePlayersListUI();
  addToast(isSolo ? 'Solo Practice Started — Haul cargo or explore!' : `Joined Room ${roomCode}!`);
}

function cleanupTrucks() {
  if (localTruck) {
    localTruck.destroy();
    localTruck = null;
  }
  for (const rt of remoteTrucks.values()) {
    rt.destroy();
  }
  remoteTrucks.clear();
}

function exitToLobby() {
  isPlaying = false;
  cleanupTrucks();
  if (mp.socket) {
    mp.socket.disconnect();
    mp.socket = null;
  }
  hud.classList.add('hidden');
  lobbyOverlay.classList.remove('hidden');
}

function updatePlayersListUI() {
  hudCash.textContent = `$${cash}`;
  const lines = [];
  for (const p of playersRoster.values()) {
    if (gameMode === 'race') {
      const status = p.finishedAt ? `🏁 ${(p.finishedAt / 1000).toFixed(1)}s` : `CP ${p.checkpoint || 0}/${RACE_CHECKPOINTS.length}`;
      lines.push(`<div>• <b>${p.name}</b> — ${status}</div>`);
    } else {
      lines.push(`<div>• <b>${p.name}</b> — $${p.cash || 0}</div>`);
    }
  }
  hudPlayers.innerHTML = lines.join('');
}

document.getElementById('btn-solo').addEventListener('click', () => {
  startSession({ solo: true });
});

document.getElementById('btn-create-room').addEventListener('click', async () => {
  lobbyStatus.textContent = 'Connecting to multiplayer server...';
  try {
    await mp.connect(serverUrlInput.value);
    const res = await mp.createRoom({
      name: playerNameInput.value.trim() || 'Driver',
      truckType: selectedTruckType,
      color: selectedColor,
      mode: selectedMode
    });
    lobbyStatus.textContent = '';
    startSession({ solo: false, roomData: res.room, selfId: res.selfId });
  } catch (err) {
    lobbyStatus.textContent = `Error: ${err.message}. Check Server URL or use Solo mode.`;
  }
});

document.getElementById('btn-join-room').addEventListener('click', async () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!code) {
    lobbyStatus.textContent = 'Enter a 4-letter room code first.';
    return;
  }
  lobbyStatus.textContent = `Joining room ${code}...`;
  try {
    await mp.connect(serverUrlInput.value);
    const res = await mp.joinRoom({
      code,
      name: playerNameInput.value.trim() || 'Driver',
      truckType: selectedTruckType,
      color: selectedColor
    });
    lobbyStatus.textContent = '';
    startSession({ solo: false, roomData: res.room, selfId: res.selfId });
  } catch (err) {
    lobbyStatus.textContent = `Error: ${err.message}`;
  }
});

mp.on('player:joined', (player) => {
  playersRoster.set(player.id, player);
  if (!remoteTrucks.has(player.id)) {
    remoteTrucks.set(player.id, new RemoteTruck(scene, player));
  }
  updatePlayersListUI();
  addToast(`${player.name} joined the trail!`);
});

mp.on('player:left', ({ id, hostId }) => {
  const p = playersRoster.get(id);
  if (p) addToast(`${p.name} left.`);
  playersRoster.delete(id);
  const rt = remoteTrucks.get(id);
  if (rt) {
    rt.destroy();
    remoteTrucks.delete(id);
  }
  if (hostId && hostId === mp.selfId) {
    isHost = true;
    btnSwitchMode.classList.remove('hidden');
    addToast('You are now Room Host.');
  }
  updatePlayersListUI();
});

mp.on('player:state', (state) => {
  const rt = remoteTrucks.get(state.id);
  if (rt) rt.applyNetworkState(state);
});

mp.on('convoy:event', (ev) => {
  if (ev.type === 'pickup') {
    addToast(`📦 ${ev.playerName} loaded ${ev.cargo}!`);
  }
});

mp.on('convoy:delivered', (data) => {
  audio.playSuccess();
  currentContract = data.nextContract;
  for (const p of data.players) {
    playersRoster.set(p.id, p);
    if (p.id === mp.selfId) cash = p.cash;
  }
  updatePlayersListUI();
  addToast(`✅ ${data.playerName} delivered ${data.completedCargo} (+$${data.reward})!`);
});

mp.on('race:progress', (data) => {
  for (const p of data.players) {
    playersRoster.set(p.id, p);
    if (p.id === mp.selfId) cash = p.cash;
  }
  updatePlayersListUI();
  if (data.finishedAt) {
    audio.playSuccess();
    addToast(`🏁 ${data.playerName} finished in ${(data.finishedAt / 1000).toFixed(1)}s!`);
  }
});

mp.on('room:modeChanged', (room) => {
  gameMode = room.mode;
  currentContract = room.contract;
  raceCheckpoint = 0;
  raceFinished = false;
  localTruck?.setCargo(false);
  playersRoster.clear();
  for (const p of room.players) {
    playersRoster.set(p.id, p);
  }
  updatePlayersListUI();
  addToast(`Mode switched to ${gameMode === 'race' ? 'Trail Race' : 'Cargo Convoy'}!`);
});

mp.on('horn:beep', () => {
  audio.playHorn();
});

mp.on('chat:quick', ({ playerName, message }) => {
  addToast(`📻 ${playerName}: ${message}`);
});

function getActiveTarget() {
  if (gameMode === 'race') {
    const idx = Math.min(raceCheckpoint, RACE_CHECKPOINTS.length - 1);
    const cp = RACE_CHECKPOINTS[idx];
    return {
      x: cp.x,
      z: cp.z,
      title: raceFinished
        ? 'RACE FINISHED!'
        : `CHECKPOINT ${raceCheckpoint + 1} / ${RACE_CHECKPOINTS.length}`,
      sub: raceFinished ? 'Waiting / Free Roam' : cp.label,
      color: 0x22c55e
    };
  }

  if (localTruck?.hasCargo) {
    return {
      x: currentContract.to.x,
      z: currentContract.to.z,
      title: `DELIVER: ${currentContract.cargo.toUpperCase()}`,
      sub: `To ${currentContract.to.name} ($${currentContract.reward})`,
      color: 0x22c55e
    };
  }

  return {
    x: currentContract.from.x,
    z: currentContract.from.z,
    title: `PICKUP: ${currentContract.cargo.toUpperCase()}`,
    sub: `Drive to ${currentContract.from.name}`,
    color: 0xfacc15
  };
}

function checkObjectives() {
  if (!localTruck) return;
  const pos = localTruck.chassisBody.position;
  const target = getActiveTarget();
  const dist = Math.hypot(pos.x - target.x, pos.z - target.z);

  const beaconY = getTerrainHeight(target.x, target.z);
  worldVisuals.beaconGroup.group.position.set(target.x, beaconY, target.z);
  worldVisuals.beaconGroup.ring.material.color.setHex(target.color);
  worldVisuals.beaconGroup.beam.material.color.setHex(target.color);

  objTitle.textContent = target.title;
  objSub.textContent = target.sub;
  objDistance.textContent = `${Math.round(dist)} m`;

  const truckForward = new THREE.Vector3(0, 0, 1).applyQuaternion(localTruck.visuals.root.quaternion);
  const truckYaw = Math.atan2(truckForward.x, truckForward.z);
  const targetAngle = Math.atan2(target.x - pos.x, target.z - pos.z);
  const relDeg = THREE.MathUtils.radToDeg(truckYaw - targetAngle);
  compassArrow.style.transform = `rotate(${relDeg}deg)`;

  if (gameMode === 'race') {
    if (!raceFinished && dist < 9.5) {
      raceCheckpoint += 1;
      if (raceCheckpoint >= RACE_CHECKPOINTS.length) {
        raceFinished = true;
        audio.playSuccess();
        if (isSolo) {
          cash += 1000;
          const t = ((Date.now() - soloStartTime) / 1000).toFixed(1);
          const self = playersRoster.get('local');
          if (self) {
            self.checkpoint = raceCheckpoint;
            self.finishedAt = Date.now() - soloStartTime;
          }
          updatePlayersListUI();
          addToast(`🏁 Summit Finish in ${t}s! +$1000`);
        } else {
          mp.reachCheckpoint(raceCheckpoint);
        }
      } else {
        addToast(`Checkpoint ${raceCheckpoint} cleared!`);
        if (isSolo) {
          const self = playersRoster.get('local');
          if (self) self.checkpoint = raceCheckpoint;
          updatePlayersListUI();
        } else {
          mp.reachCheckpoint(raceCheckpoint);
        }
      }
    }
  } else {
    if (!localTruck.hasCargo && dist < 8.5) {
      localTruck.setCargo(true, currentContract.cargo);
      flagCargo.classList.remove('hidden');
      audio.playSuccess();
      if (isSolo) {
        addToast(`📦 Loaded ${currentContract.cargo}! Deliver to ${currentContract.to.name}.`);
      } else {
        mp.pickupCargo();
      }
    } else if (localTruck.hasCargo && dist < 8.5) {
      localTruck.setCargo(false, null);
      flagCargo.classList.add('hidden');
      if (isSolo) {
        const earned = currentContract.reward;
        cash += earned;
        audio.playSuccess();
        const self = playersRoster.get('local');
        if (self) self.cash = cash;
        const from = currentContract.to;
        const candidates = DEPOTS.filter((d) => d.id !== from.id);
        const to = candidates[Math.floor(Math.random() * candidates.length)];
        const cargos = ['Timber Logs', 'Fuel Barrels', 'Steel Beams', 'Supply Crates'];
        currentContract = {
          from,
          to,
          cargo: cargos[Math.floor(Math.random() * cargos.length)],
          reward: to.reward
        };
        updatePlayersListUI();
        addToast(`✅ Delivered! Earned $${earned}. Next: ${currentContract.from.name}`);
      } else {
        mp.deliverCargo();
      }
    }
  }

  return target;
}

function drawMinimap(target) {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.fillStyle = '#0f172a';
  minimapCtx.fillRect(0, 0, w, h);

  const toMap = (wx, wz) => [
    ((wx + WORLD_SIZE / 2) / WORLD_SIZE) * w,
    ((wz + WORLD_SIZE / 2) / WORLD_SIZE) * h
  ];

  minimapCtx.strokeStyle = '#1d7091';
  minimapCtx.lineWidth = 6;
  minimapCtx.beginPath();
  for (let x = -120; x <= 120; x += 15) {
    const z = 18 + Math.sin(x * 0.032) * 12;
    const [mx, my] = toMap(x, z);
    if (x === -120) minimapCtx.moveTo(mx, my);
    else minimapCtx.lineTo(mx, my);
  }
  minimapCtx.stroke();

  minimapCtx.fillStyle = 'rgba(120, 72, 36, 0.75)';
  for (const mud of MUD_ZONES) {
    const [mx, my] = toMap(mud.x, mud.z);
    minimapCtx.beginPath();
    minimapCtx.arc(mx, my, (mud.r / WORLD_SIZE) * w, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  minimapCtx.fillStyle = '#94a3b8';
  for (const d of DEPOTS) {
    const [mx, my] = toMap(d.x, d.z);
    minimapCtx.fillRect(mx - 2.5, my - 2.5, 5, 5);
  }

  if (target) {
    const [tx, ty] = toMap(target.x, target.z);
    minimapCtx.strokeStyle = '#facc15';
    minimapCtx.lineWidth = 2;
    minimapCtx.beginPath();
    minimapCtx.arc(tx, ty, 6, 0, Math.PI * 2);
    minimapCtx.stroke();
  }

  for (const rt of remoteTrucks.values()) {
    const [rx, ry] = toMap(rt.visuals.root.position.x, rt.visuals.root.position.z);
    minimapCtx.fillStyle = rt.color || '#38bdf8';
    minimapCtx.beginPath();
    minimapCtx.arc(rx, ry, 3.5, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  if (localTruck) {
    const p = localTruck.chassisBody.position;
    const [lx, ly] = toMap(p.x, p.z);
    minimapCtx.fillStyle = '#f97316';
    minimapCtx.beginPath();
    minimapCtx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    minimapCtx.fill();
    minimapCtx.strokeStyle = '#ffffff';
    minimapCtx.lineWidth = 1.5;
    minimapCtx.stroke();
  }
}

let lastTime = performance.now();
let netSyncTimer = 0;
const camPosTarget = new THREE.Vector3();
const camLookTarget = new THREE.Vector3();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  worldVisuals.beaconGroup.crate.rotation.y += dt * 1.4;
  worldVisuals.beaconGroup.crate.position.y = 3.2 + Math.sin(now * 0.003) * 0.45;

  if (!isPlaying) {
    const angle = now * 0.00018;
    camera.position.set(Math.cos(angle) * 95, 42, Math.sin(angle) * 95);
    camera.lookAt(0, 5, 0);
    renderer.render(scene, camera);
    return;
  }

  physicsWorld.step(1 / 60, dt, 3);

  const input = controls.getInput();
  const speedKmh = localTruck.update(input, dt);

  if (Math.abs(speedKmh) > 8 && Math.random() < 0.65) {
    const rp = localTruck.wheelMeshes[2].position;
    const lp = localTruck.wheelMeshes[3].position;
    spawnTireDust(rp.x, rp.y - 0.3, rp.z, localTruck.inMud);
    spawnTireDust(lp.x, lp.y - 0.3, lp.z, localTruck.inMud);
  }

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const v = pVelocities[i];
    if (v.life > 0) {
      v.life -= dt;
      pPositions[i * 3] += v.x * dt;
      pPositions[i * 3 + 1] += v.y * dt;
      pPositions[i * 3 + 2] += v.z * dt;
      if (v.life <= 0) pPositions[i * 3 + 1] = -999;
    }
  }
  particleGeo.attributes.position.needsUpdate = true;

  audio.updateEngine(speedKmh, input.throttle > 0 || input.brake > 0, localTruck.awd);
  hudSpeed.textContent = Math.round(Math.abs(speedKmh));
  flagMud.classList.toggle('hidden', !localTruck.inMud);

  for (const rt of remoteTrucks.values()) {
    rt.update(dt);
  }

  if (!isSolo) {
    netSyncTimer += dt;
    if (netSyncTimer >= 0.05) {
      netSyncTimer = 0;
      mp.sendUpdate(localTruck.getNetworkState());
    }
  }

  const target = checkObjectives();
  drawMinimap(target);

  const truckRoot = localTruck.visuals.root;
  if (cameraMode === 2) {
    camPosTarget.set(0, 1.35, 1.1).applyMatrix4(truckRoot.matrixWorld);
    camLookTarget.set(0, 0.9, 14).applyMatrix4(truckRoot.matrixWorld);
    camera.position.lerp(camPosTarget, Math.min(1, dt * 18));
    camera.lookAt(camLookTarget);
  } else {
    const offset =
      cameraMode === 1 ? new THREE.Vector3(0, 7.8, -14.5) : new THREE.Vector3(0, 4.6, -9.2);
    camPosTarget.copy(offset).applyMatrix4(truckRoot.matrixWorld);
    const camGround = getTerrainHeight(camPosTarget.x, camPosTarget.z);
    camPosTarget.y = Math.max(camPosTarget.y, camGround + 1.8);

    camLookTarget.set(0, 1.4, 4.5).applyMatrix4(truckRoot.matrixWorld);
    camera.position.lerp(camPosTarget, Math.min(1, dt * 6.5));
    camera.lookAt(camLookTarget);
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);
