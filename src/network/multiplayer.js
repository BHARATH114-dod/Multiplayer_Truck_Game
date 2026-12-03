import { io } from 'socket.io-client';

export function getDefaultServerUrl() {
  const host = window.location.hostname || 'localhost';
  if (window.location.port === '3000') {
    return window.location.origin;
  }
  return `http://${host}:3000`;
}

export class MultiplayerClient {
  constructor() {
    this.socket = null;
    this.eventHandlers = new Map();
  }

  get selfId() {
    return this.socket?.id || null;
  }

  connect(url) {
    const targetUrl = (url || getDefaultServerUrl()).trim().replace(/\/$/, '');
    if (this.socket && this.socket.connected) {
      return Promise.resolve();
    }
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    return new Promise((resolve, reject) => {
      const socket = io(targetUrl, {
        transports: ['websocket', 'polling'],
        timeout: 6000
      });
      this.socket = socket;

      for (const [event, cb] of this.eventHandlers.entries()) {
        socket.on(event, cb);
      }

      const onConnect = () => {
        socket.off('connect_error', onError);
        resolve();
      };
      const onError = (err) => {
        socket.off('connect', onConnect);
        reject(new Error(err?.message || 'Unable to reach multiplayer server'));
      };

      socket.once('connect', onConnect);
      socket.once('connect_error', onError);
    });
  }

  on(event, callback) {
    this.eventHandlers.set(event, callback);
    if (this.socket) {
      this.socket.on(event, callback);
    }
  }

  _emitAck(event, payload) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        reject(new Error('Not connected to server'));
        return;
      }
      this.socket.emit(event, payload, (res) => {
        if (res?.ok) {
          resolve(res);
        } else {
          reject(new Error(res?.error || `Request ${event} failed`));
        }
      });
    });
  }

  createRoom(payload) {
    return this._emitAck('room:create', payload);
  }

  joinRoom(payload) {
    return this._emitAck('room:join', payload);
  }

  sendUpdate(state) {
    this.socket?.emit('player:update', state);
  }

  pickupCargo() {
    this.socket?.emit('cargo:pickup');
  }

  deliverCargo() {
    this.socket?.emit('cargo:deliver');
  }

  reachCheckpoint(cpIndex) {
    this.socket?.emit('race:checkpoint', cpIndex);
  }

  switchMode(newMode) {
    this.socket?.emit('room:switchMode', newMode);
  }

  beepHorn() {
    this.socket?.emit('horn:beep');
  }

  sendQuickChat(message) {
    this.socket?.emit('chat:quick', message);
  }
}
