import { io } from 'socket.io-client';

const rawSocketUrl = (import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '');
const SOCKET_SERVER_URL = rawSocketUrl
  ? rawSocketUrl.replace(/\/api$/i, '')
  : 'http://localhost:5000';

let socket = null;

export const getSocket = () => {
  const token = localStorage.getItem('canteen_token');

  if (!socket || !socket.connected) {
    socket = io(SOCKET_SERVER_URL, {
      auth: {
        token: token || ''
      },
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000
    });

    socket.on('connect', () => {
      // Connected to Socket.IO server
    });

    socket.on('connect_error', (err) => {
      console.warn('Socket connection error:', err.message);
    });
  }

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
