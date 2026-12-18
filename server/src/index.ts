import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { BOARD_TILES, CHANCE_CARDS, COMMUNITY_CHEST_CARDS } from '../../shared/boardData';
import type {
  ClientToServerEvents,
  GameRoom,
  ServerToClientEvents,
} from '../../shared/types';
import { BotController } from './botController';
import { RoomManager } from './roomManager';

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_URL_RAW = (process.env.CLIENT_URL ?? '').trim();

const allowedOrigins =
  CLIENT_URL_RAW && CLIENT_URL_RAW !== '*'
    ? CLIENT_URL_RAW.split(',')
        .map((url) => url.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    : null;

const corsOriginOption: cors.CorsOptions['origin'] = (origin, callback) => {
  // Cho phép request không có Origin (healthcheck, curl) hoặc khi chưa giới hạn CLIENT_URL
  if (!origin || !allowedOrigins) {
    callback(null, true);
    return;
  }
  const normalized = origin.replace(/\/+$/, '');
  if (allowedOrigins.includes(normalized)) {
    callback(null, true);
    return;
  }
  callback(new Error(`Origin không được phép bởi CORS: ${origin}`));
};

const app = express();
app.use(cors({ origin: corsOriginOption, credentials: true }));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: corsOriginOption,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 10000,
  pingTimeout: 20000,
});

const roomManager = new RoomManager();
const botController = new BotController(roomManager.gameEngine);

function broadcastRoom(room: GameRoom): void {
  io.to(room.code).emit('room:updated', room);
  botController.scheduleNextAction(room, broadcastRoom);
}

app.get('/', (_req, res) => {
  res.json({
    service: 'Cờ Tỷ Phú Việt Nam Online Server',
    status: 'ok',
    health: '/api/health',
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    activeRooms: roomManager.getRoomCount(),
    boardTiles: BOARD_TILES.length,
    chanceCards: CHANCE_CARDS.length,
    communityChestCards: COMMUNITY_CHEST_CARDS.length,
    timestamp: Date.now(),
  });
});

io.on('connection', (socket) => {
  console.log(`[Socket] Client kết nối: ${socket.id}`);

  // ========================================================================
  // ĐỢT 1: Phòng chơi & Lobby
  // ========================================================================

  socket.on('room:create', (payload, callback) => {
    const { response } = roomManager.createRoom(
      socket.id,
      payload?.playerName ?? '',
      payload?.tokenId ?? 'xe-may'
    );

    if (response.ok) {
      socket.join(response.room.code);
      console.log(
        `[Room] Tạo phòng ${response.room.code} bởi ${payload.playerName} (${response.playerId})`
      );
    }

    callback(response);
  });

  socket.on('room:join', (payload, callback) => {
    const { response, systemMessage } = roomManager.joinRoom(
      socket.id,
      payload?.roomCode ?? '',
      payload?.playerName ?? '',
      payload?.tokenId ?? 'xe-may'
    );

    if (response.ok) {
      socket.join(response.room.code);
      socket.to(response.room.code).emit('room:updated', response.room);
      if (systemMessage) {
        socket.to(response.room.code).emit('room:chatMessage', systemMessage);
      }
      console.log(
        `[Room] ${payload.playerName} tham gia phòng ${response.room.code} (${response.room.players.length}/${response.room.maxPlayers})`
      );
    }

    callback(response);
  });

  socket.on('room:reconnect', (payload, callback) => {
    const { response, systemMessage } = roomManager.reconnectPlayer(
      socket.id,
      payload?.roomCode ?? '',
      payload?.playerId ?? ''
    );

    if (response.ok) {
      socket.join(response.room.code);
      socket.to(response.room.code).emit('room:updated', response.room);
      if (systemMessage) {
        socket.to(response.room.code).emit('room:chatMessage', systemMessage);
      }
      console.log(
        `[Room] Người chơi ${response.playerId} kết nối lại vào phòng ${response.room.code}`
      );
    }

    callback(response);
  });

  socket.on('room:leave', (payload, callback) => {
    const { response, room, roomDeleted, systemMessages } = roomManager.leaveRoom(
      payload?.roomCode ?? '',
      payload?.playerId ?? ''
    );

    if (payload?.roomCode) {
      const normalized = payload.roomCode.trim().toUpperCase();
      socket.leave(normalized);
      if (roomDeleted) {
        botController.cancelRoomBot(normalized);
      }
    }

    if (room && !roomDeleted) {
      broadcastRoom(room);
      for (const msg of systemMessages ?? []) {
        io.to(room.code).emit('room:chatMessage', msg);
      }
    }

    callback?.(response);
  });

  socket.on('room:selectToken', (payload, callback) => {
    const { response, room } = roomManager.selectToken(
      payload?.roomCode ?? '',
      payload?.playerId ?? '',
      payload?.tokenId
    );

    if (response.ok && room) {
      broadcastRoom(room);
    }

    callback?.(response);
  });

  socket.on('room:chat', (payload, callback) => {
    const { response, message } = roomManager.addChatMessage(
      payload?.roomCode ?? '',
      payload?.playerId ?? '',
      payload?.text ?? ''
    );

    if (response.ok && message) {
      io.to(message.roomCode).emit('room:chatMessage', message);
    }

    callback?.(response);
  });

  socket.on('room:start', (payload, callback) => {
    const { response, room, systemMessage } = roomManager.startGame(
      payload?.roomCode ?? '',
      payload?.playerId ?? ''
    );

    if (response.ok && room) {
      broadcastRoom(room);
      if (systemMessage) {
        io.to(room.code).emit('room:chatMessage', systemMessage);
      }
      io.to(room.code).emit('game:started', room);
      console.log(
        `[Game] Phòng ${room.code} đã bắt đầu ván đấu với ${room.players.length} người chơi`
      );
    }

    callback(response);
  });

  socket.on('room:playAgain', (payload, callback) => {
    const { response, room, systemMessage } = roomManager.resetToLobby(
      payload?.roomCode ?? '',
      payload?.playerId ?? ''
    );
    if (response.ok && room) {
      botController.cancelRoomBot(room.code);
      broadcastRoom(room);
      if (systemMessage) {
        io.to(room.code).emit('room:chatMessage', systemMessage);
      }
    }
    callback?.(response);
  });

  socket.on('room:addBot', (payload, callback) => {
    const { response, room, systemMessage } = roomManager.addBot(
      payload?.roomCode ?? '',
      payload?.playerId ?? ''
    );
    if (response.ok && room) {
      broadcastRoom(room);
      if (systemMessage) {
        io.to(room.code).emit('room:chatMessage', systemMessage);
      }
      console.log(`[Room] Đã thêm Bot vào phòng ${room.code} (${room.players.length}/${room.maxPlayers})`);
    }
    callback?.(response);
  });

  socket.on('room:removeBot', (payload, callback) => {
    const { response, room, systemMessage } = roomManager.removeBot(
      payload?.roomCode ?? '',
      payload?.playerId ?? '',
      payload?.botId ?? ''
    );
    if (response.ok && room) {
      broadcastRoom(room);
      if (systemMessage) {
        io.to(room.code).emit('room:chatMessage', systemMessage);
      }
      console.log(`[Room] Đã xóa Bot khỏi phòng ${room.code} (${room.players.length}/${room.maxPlayers})`);
    }
    callback?.(response);
  });

  // ========================================================================
  // ĐỢT 2: Core Game Engine Events
  // ========================================================================

  socket.on('game:rollDice', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.rollDice(
      room,
      payload?.playerId ?? '',
      broadcastRoom
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  socket.on('game:payJailBail', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.payJailBail(
      room,
      payload?.playerId ?? ''
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  socket.on('game:useJailCard', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.useJailCard(
      room,
      payload?.playerId ?? ''
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  socket.on('game:buyProperty', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.buyProperty(
      room,
      payload?.playerId ?? ''
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  socket.on('game:skipProperty', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.skipProperty(
      room,
      payload?.playerId ?? '',
      broadcastRoom
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  socket.on('game:resolveCard', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.resolveCard(
      room,
      payload?.playerId ?? '',
      broadcastRoom
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  socket.on('game:endTurn', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.endTurn(
      room,
      payload?.playerId ?? ''
    );
    if (updated && room) {
      broadcastRoom(room);
    }
    callback?.(response);
  });

  // ========================================================================
  // ĐỢT 3: Xây/Bán nhà, Thế chấp, Đấu giá, Giao dịch, Nợ & Phá sản
  // ========================================================================

  socket.on('game:buildHouse', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.buildHouse(
      room,
      payload?.playerId ?? '',
      payload?.tileId
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:sellHouse', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.sellHouse(
      room,
      payload?.playerId ?? '',
      payload?.tileId
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:mortgageProperty', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.mortgageProperty(
      room,
      payload?.playerId ?? '',
      payload?.tileId
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:unmortgageProperty', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.unmortgageProperty(
      room,
      payload?.playerId ?? '',
      payload?.tileId
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:auctionBid', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.auctionBid(
      room,
      payload?.playerId ?? '',
      payload?.amount,
      broadcastRoom
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:auctionPass', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.auctionPass(
      room,
      payload?.playerId ?? '',
      broadcastRoom
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:proposeTrade', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.proposeTrade(
      room,
      payload
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:respondTrade', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.respondTrade(
      room,
      payload?.playerId ?? '',
      payload?.tradeId ?? '',
      Boolean(payload?.accept)
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:cancelTrade', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.cancelTrade(
      room,
      payload?.playerId ?? ''
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:settleDebt', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.settleDebt(
      room,
      payload?.playerId ?? '',
      broadcastRoom
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('game:declareBankruptcy', (payload, callback) => {
    const room = roomManager.getRoom(payload?.roomCode ?? '');
    const { response, updated } = roomManager.gameEngine.declareBankruptcy(
      room,
      payload?.playerId ?? ''
    );
    if (updated && room) broadcastRoom(room);
    callback?.(response);
  });

  socket.on('disconnect', (reason) => {
    const result = roomManager.handleDisconnect(socket.id);
    if (result) {
      broadcastRoom(result.room);
      if (result.systemMessage) {
        io.to(result.room.code).emit('room:chatMessage', result.systemMessage);
      }
    }
    console.log(`[Socket] Client ngắt kết nối (${reason}): ${socket.id}`);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Cờ Tỷ Phú Server đang chạy tại http://localhost:${PORT}`);
  console.log(
    `🎲 Dữ liệu sẵn sàng: ${BOARD_TILES.length} ô cờ | ${CHANCE_CARDS.length} thẻ Cơ Hội | ${COMMUNITY_CHEST_CARDS.length} thẻ Khí Vận`
  );
});
