import { io, Socket } from 'socket.io-client';
import { getToken } from '../utils/storage';
import { ENV_CONFIG_ERROR, SOCKET_URL } from '../config/env';

let socket: Socket | null = null;

export const initSocket = async () => {
  if (ENV_CONFIG_ERROR) {
    return null;
  }

  if (socket) {
    return socket;
  }

  const token = await getToken();
  if (!token) {
    return null;
  }

  socket = io(SOCKET_URL, {
    auth: {
      token,
    },
    transports: ['polling', 'websocket'],
    secure: SOCKET_URL.startsWith('https://'),
    timeout: 20000,
  });

  return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
