import { io } from 'socket.io-client';

let socket = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;
const listeners = new Map();

const GHOST_NODE_URL = process.env.NEXT_PUBLIC_GHOST_NODE_URL || 'http://localhost:3001';

export function connectLiveData(onUpdate, onConnectionChange) {
  if (socket?.connected) {
    return () => {};
  }

  socket = io(GHOST_NODE_URL, {
    reconnectionAttempts: MAX_RECONNECT_ATTEMPTS,
    reconnectionDelay: 2000,
    timeout: 10000,
  });

  socket.on('connect', () => {
    reconnectAttempts = 0;
    if (onConnectionChange) {
      onConnectionChange(true);
    }
  });

  socket.on('disconnect', (reason) => {
    if (onConnectionChange) {
      onConnectionChange(false, reason);
    }
  });

  socket.on('radar-update', (payload) => {
    if (onUpdate) {
      onUpdate(payload);
    }
  });

  socket.on('connect_error', (error) => {
    reconnectAttempts++;
    console.warn(`[LiveData] Connection error ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}`);
    
    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      if (onConnectionChange) {
        onConnectionChange(false, 'max_reconnect_attempts');
      }
    }
  });

  return () => {
    if (socket) {
      socket.disconnect();
      socket = null;
    }
  };
}

export function subscribeToAsset(symbol, callback) {
  if (!listeners.has(symbol)) {
    listeners.set(symbol, new Set());
  }
  listeners.get(symbol).add(callback);

  return () => {
    const symbolListeners = listeners.get(symbol);
    if (symbolListeners) {
      symbolListeners.delete(callback);
    }
  };
}

export function requestAnalysis() {
  if (socket?.connected) {
    socket.emit('request-analysis');
  }
}

export function isConnected() {
  return socket?.connected || false;
}

export function disconnect() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export default {
  connectLiveData,
  subscribeToAsset,
  requestAnalysis,
  isConnected,
  disconnect
};
