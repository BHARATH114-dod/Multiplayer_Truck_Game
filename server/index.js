import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true, game: 'TrailHaul 4x4', rooms: rooms.size });
});

const distPath = path.resolve(__dirname, '../dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling']
});

const DEPOTS = [
  { id: 'timber', name: 'Timber Mill', x: -75, z: 75, reward: 600 },
  { id: 'river', name: 'River Outpost', x: 75, z: 55, reward: 750 },
  { id: 'quarry', name: 'Quarry Camp', x: -65, z: -75, reward: 900 },
  { id: 'summit', name: 'Summit Station', x: 85, z: -85, reward: 1200 }
];

const CARGO_TYPES = ['Timber Logs', 'Fuel Barrels', 'Steel Beams', 'Supply Crates'];

const RACE_CHECKPOINTS = [
  { x: -45, z: 45, label: 'Mud Flats Entry' },
  { x: 0, z: 22, label: 'Timber Bridge' },
  { x: 55, z: 30, label: 'River Bend' },
  { x: 35, z: -30, label: 'Boulder Pass' },
  { x: -35, z: -55, label: 'Quarry Climb' },
  { x: 85, z: -85, label: 'Summit Finish' }
];

const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function createContract(prevToId = null) {
  let fromIndex = prevToId
    ? DEPOTS.findIndex((d) => d.id === prevToId)
    : 0;
  if (fromIndex < 0) fromIndex = 0;

  let toIndex = (fromIndex + 1 + Math.floor(Math.random() * (DEPOTS.length - 1))) % DEPOTS.length;
  const from = DEPOTS[fromIndex];
  const to = DEPOTS[toIndex];
  const cargo = CARGO_TYPES[Math.floor(Math.random() * CARGO_TYPES.length)];

  return {
    id: Date.now(),
    from,
    to,
    cargo,
    reward: to.reward
  };
}

function serializeRoom(room) {
  return {
    code: room.code,
    mode: room.mode,
    hostId: room.hostId,
    teamScore: room.teamScore,
    deliveriesDone: room.deliveriesDone,
    contract: room.contract,
    raceState: room.raceState,
    players: Array.from(room.players.values())
  };
}

io.on('connection', (socket) => {
  let currentRoomCode = null;

  socket.on('room:create', (payload = {}, callback) => {
    const code = generateRoomCode();
    const mode = payload.mode === 'race' ? 'race' : 'convoy';
    const room = {
      code,
      mode,
      hostId: socket.id,
      teamScore: 0,
      deliveriesDone: 0,
      contract: createContract(),
      raceState: {
        active: mode === 'race',
        startedAt: Date.now(),
        checkpoints: RACE_CHECKPOINTS
      },
      players: new Map()
    };

    const player = createPlayerRecord(socket.id, payload, 0);
    room.players.set(socket.id, player);
    rooms.set(code, room);
    currentRoomCode = code;
    socket.join(code);

    const response = { ok: true, room: serializeRoom(room), selfId: socket.id };
    if (typeof callback === 'function') callback(response);
  });

  socket.on('room:join', (payload = {}, callback) => {
    const code = String(payload.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: `Room "${code}" not found.` });
      }
      return;
    }
    if (room.players.size >= 8) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Room is full (max 8 trucks).' });
      }
      return;
    }

    const slot = room.players.size;
    const player = createPlayerRecord(socket.id, payload, slot);
    room.players.set(socket.id, player);
    currentRoomCode = code;
    socket.join(code);

    socket.to(code).emit('player:joined', player);
    if (typeof callback === 'function') {
      callback({ ok: true, room: serializeRoom(room), selfId: socket.id });
    }
  });

  socket.on('player:update', (state) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    player.pos = state.pos;
    player.quat = state.quat;
    player.speed = state.speed;
    player.steer = state.steer;
    player.wheelAngle = state.wheelAngle;
    player.lights = Boolean(state.lights);
    player.braking = Boolean(state.braking);
    player.awd = Boolean(state.awd);
    player.hasCargo = Boolean(state.hasCargo);
    player.cargoName = state.cargoName || null;

    socket.to(currentRoomCode).emit('player:state', {
      id: socket.id,
      ...state
    });
  });

  socket.on('cargo:pickup', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    player.hasCargo = true;
    player.cargoName = room.contract.cargo;
    io.to(currentRoomCode).emit('convoy:event', {
      type: 'pickup',
      playerId: socket.id,
      playerName: player.name,
      cargo: room.contract.cargo,
      to: room.contract.to
    });
  });

  socket.on('cargo:deliver', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player || !player.hasCargo) return;

    const reward = room.contract.reward;
    player.hasCargo = false;
    player.cargoName = null;
    player.cash += reward;
    player.deliveries += 1;
    room.teamScore += reward;
    room.deliveriesDone += 1;

    const completedCargo = room.contract.cargo;
    const deliveredTo = room.contract.to.name;
    room.contract = createContract(room.contract.to.id);

    io.to(currentRoomCode).emit('convoy:delivered', {
      playerId: socket.id,
      playerName: player.name,
      reward,
      completedCargo,
      deliveredTo,
      teamScore: room.teamScore,
      deliveriesDone: room.deliveriesDone,
      nextContract: room.contract,
      players: Array.from(room.players.values())
    });
  });

  socket.on('race:checkpoint', (cpIndex) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    player.checkpoint = cpIndex;
    const total = RACE_CHECKPOINTS.length;
    if (cpIndex >= total) {
      player.finishedAt = Date.now() - room.raceState.startedAt;
      player.cash += 1000;
    }

    io.to(currentRoomCode).emit('race:progress', {
      playerId: socket.id,
      playerName: player.name,
      checkpoint: cpIndex,
      finishedAt: player.finishedAt,
      players: Array.from(room.players.values())
    });
  });

  socket.on('room:switchMode', (newMode) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== socket.id) return;

    room.mode = newMode === 'race' ? 'race' : 'convoy';
    room.raceState.active = room.mode === 'race';
    room.raceState.startedAt = Date.now();

    for (const p of room.players.values()) {
      p.checkpoint = 0;
      p.finishedAt = null;
      p.hasCargo = false;
      p.cargoName = null;
    }

    io.to(currentRoomCode).emit('room:modeChanged', serializeRoom(room));
  });

  socket.on('horn:beep', () => {
    if (!currentRoomCode) return;
    socket.to(currentRoomCode).emit('horn:beep', { playerId: socket.id });
  });

  socket.on('chat:quick', (message) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;
    io.to(currentRoomCode).emit('chat:quick', {
      playerId: socket.id,
      playerName: player.name,
      message: String(message || '').slice(0, 80)
    });
  });

  socket.on('disconnect', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;

    room.players.delete(socket.id);
    if (room.players.size === 0) {
      rooms.delete(currentRoomCode);
      return;
    }

    if (room.hostId === socket.id) {
      const nextHost = room.players.keys().next().value;
      room.hostId = nextHost;
    }

    io.to(currentRoomCode).emit('player:left', {
      id: socket.id,
      hostId: room.hostId
    });
  });
});

function createPlayerRecord(id, payload, slot) {
  const spawnOffset = (slot % 4) * 5 - 7.5;
  const spawnRow = Math.floor(slot / 4) * 8;
  return {
    id,
    name: String(payload.name || `Driver ${slot + 1}`).slice(0, 16),
    truckType: ['pickup', 'hauler', 'crawler'].includes(payload.truckType)
      ? payload.truckType
      : 'pickup',
    color: payload.color || '#e85d04',
    pos: [-75 + spawnOffset, 5, 62 + spawnRow],
    quat: [0, 0, 0, 1],
    speed: 0,
    steer: 0,
    wheelAngle: 0,
    lights: true,
    braking: false,
    awd: true,
    hasCargo: false,
    cargoName: null,
    cash: 0,
    deliveries: 0,
    checkpoint: 0,
    finishedAt: null
  };
}

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚚 TrailHaul 4x4 Multiplayer Server running on port ${PORT}`);
  console.log(`   Local PC:   http://localhost:${PORT}`);
  const ips = getLocalIPs();
  for (const ip of ips) {
    console.log(`   Wi-Fi/APK:  http://${ip}:${PORT}`);
  }
  console.log('');
});
