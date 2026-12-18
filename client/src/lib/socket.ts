import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@shared/types';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const rawServerUrl = import.meta.env.VITE_SERVER_URL?.trim();
const SERVER_URL = rawServerUrl ? rawServerUrl.replace(/\/+$/, '') : undefined;

export const socket: GameSocket = io(SERVER_URL, {
  autoConnect: true,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 700,
  reconnectionDelayMax: 4000,
});
