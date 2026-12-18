import crypto from 'node:crypto';
import {
  GAME_CONFIG,
  PLAYER_TOKENS,
  getTokenOption,
} from '../../shared/boardData';
import type {
  ChatMessage,
  GameRoom,
  Player,
  PlayerTokenId,
  RoomActionResponse,
  SimpleActionResponse,
} from '../../shared/types';
import { GameEngine } from './gameEngine';

const PIN_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PIN_LENGTH = 6;
const MAX_CHAT_HISTORY = 100;
const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000; // 10 phút sau khi tất cả người chơi thật mất kết nối
const BOT_NAME_POOL = [
  'Bot Tỷ Phú',
  'Bot Đại Gia',
  'Bot Địa Ốc',
  'Bot Thần Tài',
  'Bot Triệu Phú',
  'Bot Đầu Tư',
];

function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizePlayerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function isValidTokenId(tokenId: string): tokenId is PlayerTokenId {
  return PLAYER_TOKENS.some((t) => t.id === tokenId);
}

interface SocketBinding {
  roomCode: string;
  playerId: string;
}

export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly socketBindings = new Map<string, SocketBinding>();
  private readonly playerSocketIds = new Map<string, string>();
  private readonly roomCleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();
  public readonly gameEngine = new GameEngine();

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoom(roomCode: string): GameRoom | undefined {
    return this.rooms.get(normalizeRoomCode(roomCode));
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < PIN_LENGTH; i += 1) {
        code += PIN_ALPHABET[crypto.randomInt(0, PIN_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Không thể tạo mã phòng duy nhất');
  }

  private pickAvailableToken(room: GameRoom, preferred: PlayerTokenId): {
    tokenId: PlayerTokenId;
    reassigned: boolean;
  } {
    const taken = new Set(room.players.map((p) => p.tokenId));
    if (!taken.has(preferred)) {
      return { tokenId: preferred, reassigned: false };
    }
    const fallback = PLAYER_TOKENS.find((t) => !taken.has(t.id));
    return {
      tokenId: fallback ? fallback.id : preferred,
      reassigned: true,
    };
  }

  private createSystemMessage(roomCode: string, text: string): ChatMessage {
    return {
      id: crypto.randomUUID(),
      roomCode,
      senderId: null,
      senderName: 'Hệ thống',
      text,
      type: 'system',
      timestamp: Date.now(),
    };
  }

  private appendChatMessage(room: GameRoom, message: ChatMessage): void {
    room.chatMessages.push(message);
    if (room.chatMessages.length > MAX_CHAT_HISTORY) {
      room.chatMessages.splice(0, room.chatMessages.length - MAX_CHAT_HISTORY);
    }
  }

  private cancelRoomCleanup(roomCode: string): void {
    const timer = this.roomCleanupTimers.get(roomCode);
    if (timer) {
      clearTimeout(timer);
      this.roomCleanupTimers.delete(roomCode);
    }
  }

  private scheduleRoomCleanupIfAllOffline(room: GameRoom): void {
    const hasOnlineHuman = room.players.some((p) => !p.isBot && p.isConnected);
    if (hasOnlineHuman) {
      this.cancelRoomCleanup(room.code);
      return;
    }

    this.cancelRoomCleanup(room.code);
    const timer = setTimeout(() => {
      const latest = this.rooms.get(room.code);
      if (latest && !latest.players.some((p) => !p.isBot && p.isConnected)) {
        this.gameEngine.cancelRoomTimer(room.code);
        for (const p of latest.players) {
          this.playerSocketIds.delete(p.id);
        }
        this.rooms.delete(room.code);
      }
      this.roomCleanupTimers.delete(room.code);
    }, EMPTY_ROOM_TTL_MS);

    this.roomCleanupTimers.set(room.code, timer);
  }

  private bindSocket(socketId: string, roomCode: string, playerId: string): void {
    const prevSocketId = this.playerSocketIds.get(playerId);
    if (prevSocketId && prevSocketId !== socketId) {
      this.socketBindings.delete(prevSocketId);
    }
    this.socketBindings.set(socketId, { roomCode, playerId });
    this.playerSocketIds.set(playerId, socketId);
  }

  private unbindPlayer(playerId: string): void {
    const socketId = this.playerSocketIds.get(playerId);
    if (socketId) {
      this.socketBindings.delete(socketId);
      this.playerSocketIds.delete(playerId);
    }
  }

  public createRoom(
    socketId: string,
    rawName: string,
    tokenId: PlayerTokenId
  ): { response: RoomActionResponse; systemMessage?: ChatMessage } {
    const name = normalizePlayerName(rawName);
    if (name.length < 2 || name.length > 20) {
      return {
        response: {
          ok: false,
          code: 'INVALID_NAME',
          message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
        },
      };
    }

    const safeTokenId: PlayerTokenId = isValidTokenId(tokenId)
      ? tokenId
      : PLAYER_TOKENS[0].id;
    const tokenOption = getTokenOption(safeTokenId);
    const roomCode = this.generateUniqueRoomCode();
    const playerId = crypto.randomUUID();
    const now = Date.now();

    const hostPlayer: Player = {
      id: playerId,
      name,
      tokenId: tokenOption.id,
      color: tokenOption.color,
      isHost: true,
      isBot: false,
      isConnected: true,
      joinedAt: now,
      money: GAME_CONFIG.STARTING_MONEY,
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
    };

    const room: GameRoom = {
      code: roomCode,
      status: 'waiting',
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
      minPlayers: GAME_CONFIG.MIN_PLAYERS,
      createdAt: now,
      players: [hostPlayer],
      chatMessages: [],
      gameState: null,
    };

    const systemMessage = this.createSystemMessage(
      roomCode,
      `${name} đã tạo phòng ${roomCode}. Mời bạn bè cùng tham gia!`
    );
    this.appendChatMessage(room, systemMessage);

    this.rooms.set(roomCode, room);
    this.bindSocket(socketId, roomCode, playerId);

    return {
      response: {
        ok: true,
        room,
        playerId,
      },
      systemMessage,
    };
  }

  public joinRoom(
    socketId: string,
    rawRoomCode: string,
    rawName: string,
    preferredTokenId: PlayerTokenId
  ): { response: RoomActionResponse; systemMessage?: ChatMessage } {
    const name = normalizePlayerName(rawName);
    if (name.length < 2 || name.length > 20) {
      return {
        response: {
          ok: false,
          code: 'INVALID_NAME',
          message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
        },
      };
    }

    const roomCode = normalizeRoomCode(rawRoomCode);
    if (roomCode.length !== PIN_LENGTH) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ROOM_CODE',
          message: 'Mã PIN phòng phải gồm đúng 6 ký tự.',
        },
      };
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: `Không tìm thấy phòng "${roomCode}". Vui lòng kiểm tra lại mã PIN.`,
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Ván đấu đã bắt đầu, không thể tham gia thêm người chơi.',
        },
      };
    }

    if (room.players.length >= room.maxPlayers) {
      return {
        response: {
          ok: false,
          code: 'ROOM_FULL',
          message: `Phòng đã đầy (tối đa ${room.maxPlayers} người chơi).`,
        },
      };
    }

    const safePreferred: PlayerTokenId = isValidTokenId(preferredTokenId)
      ? preferredTokenId
      : PLAYER_TOKENS[0].id;
    const { tokenId, reassigned } = this.pickAvailableToken(room, safePreferred);
    const tokenOption = getTokenOption(tokenId);
    const playerId = crypto.randomUUID();

    const newPlayer: Player = {
      id: playerId,
      name,
      tokenId: tokenOption.id,
      color: tokenOption.color,
      isHost: false,
      isBot: false,
      isConnected: true,
      joinedAt: Date.now(),
      money: GAME_CONFIG.STARTING_MONEY,
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
    };

    room.players.push(newPlayer);
    this.cancelRoomCleanup(room.code);
    this.bindSocket(socketId, room.code, playerId);

    const systemMessage = this.createSystemMessage(
      room.code,
      `${name} (${tokenOption.icon} ${tokenOption.name}) đã tham gia phòng.`
    );
    this.appendChatMessage(room, systemMessage);

    return {
      response: {
        ok: true,
        room,
        playerId,
        notice: reassigned
          ? `Quân cờ bạn chọn đã có người sử dụng, hệ thống tạm gán quân ${tokenOption.icon} ${tokenOption.name} cho bạn.`
          : undefined,
      },
      systemMessage,
    };
  }

  public reconnectPlayer(
    socketId: string,
    rawRoomCode: string,
    playerId: string
  ): { response: RoomActionResponse; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Phòng chơi trước đó không còn tồn tại.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Phiên chơi của bạn trong phòng đã hết hạn.',
        },
      };
    }

    const wasOffline = !player.isConnected;
    player.isConnected = true;
    this.cancelRoomCleanup(room.code);
    this.bindSocket(socketId, room.code, player.id);

    let systemMessage: ChatMessage | undefined;
    if (wasOffline) {
      systemMessage = this.createSystemMessage(
        room.code,
        `${player.name} đã kết nối lại vào phòng.`
      );
      this.appendChatMessage(room, systemMessage);
    }

    return {
      response: {
        ok: true,
        room,
        playerId: player.id,
        notice: 'Đã tự động khôi phục kết nối vào phòng!',
      },
      systemMessage,
    };
  }

  public handleDisconnect(
    socketId: string
  ): { room: GameRoom; systemMessage?: ChatMessage } | null {
    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return null;
    }

    this.socketBindings.delete(socketId);

    // Nếu người chơi đã mở socket mới (ví dụ F5 nhanh), bỏ qua sự kiện disconnect của socket cũ
    if (this.playerSocketIds.get(binding.playerId) !== socketId) {
      return null;
    }

    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      this.playerSocketIds.delete(binding.playerId);
      return null;
    }

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) {
      this.playerSocketIds.delete(binding.playerId);
      return null;
    }

    player.isConnected = false;
    const systemMessage = this.createSystemMessage(
      room.code,
      `${player.name} tạm mất kết nối...`
    );
    this.appendChatMessage(room, systemMessage);
    this.scheduleRoomCleanupIfAllOffline(room);

    return { room, systemMessage };
  }

  public leaveRoom(
    rawRoomCode: string,
    playerId: string
  ): {
    response: SimpleActionResponse;
    room?: GameRoom;
    roomDeleted?: boolean;
    systemMessages?: ChatMessage[];
  } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { response: { ok: true } };
    }

    const index = room.players.findIndex((p) => p.id === playerId);
    if (index === -1) {
      return { response: { ok: true } };
    }

    const [removed] = room.players.splice(index, 1);
    this.unbindPlayer(playerId);

    const hasRemainingHumans = room.players.some((p) => !p.isBot);
    if (room.players.length === 0 || !hasRemainingHumans) {
      this.cancelRoomCleanup(room.code);
      this.gameEngine.cancelRoomTimer(room.code);
      this.rooms.delete(room.code);
      return { response: { ok: true }, roomDeleted: true };
    }

    if (room.status === 'playing') {
      this.gameEngine.handlePlayerLeftMidGame(room, removed.id, removed.name);
    }

    const systemMessages: ChatMessage[] = [];
    const leaveMsg = this.createSystemMessage(room.code, `${removed.name} đã rời phòng.`);
    this.appendChatMessage(room, leaveMsg);
    systemMessages.push(leaveMsg);

    // Chuyển quyền chủ phòng cho người chơi thật tiếp theo nếu chủ phòng cũ rời đi
    if (removed.isHost) {
      const nextHost =
        room.players.find((p) => !p.isBot && p.isConnected) ??
        room.players.find((p) => !p.isBot);
      if (nextHost) {
        nextHost.isHost = true;
        const hostMsg = this.createSystemMessage(
          room.code,
          `${nextHost.name} trở thành chủ phòng mới.`
        );
        this.appendChatMessage(room, hostMsg);
        systemMessages.push(hostMsg);
      }
    }

    this.scheduleRoomCleanupIfAllOffline(room);
    return { response: { ok: true }, room, systemMessages };
  }

  public selectToken(
    rawRoomCode: string,
    playerId: string,
    tokenId: PlayerTokenId
  ): { response: SimpleActionResponse; room?: GameRoom } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể đổi quân cờ khi ván đấu đã bắt đầu.',
        },
      };
    }

    if (!isValidTokenId(tokenId)) {
      return {
        response: {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Quân cờ không hợp lệ.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Không tìm thấy người chơi trong phòng.',
        },
      };
    }

    const takenByOther = room.players.some(
      (p) => p.id !== playerId && p.tokenId === tokenId
    );
    if (takenByOther) {
      return {
        response: {
          ok: false,
          code: 'TOKEN_TAKEN',
          message: 'Quân cờ này đã được người chơi khác chọn.',
        },
      };
    }

    const tokenOption = getTokenOption(tokenId);
    player.tokenId = tokenOption.id;
    player.color = tokenOption.color;

    return { response: { ok: true }, room };
  }

  public addChatMessage(
    rawRoomCode: string,
    playerId: string,
    rawText: string
  ): { response: SimpleActionResponse; message?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Bạn không thuộc phòng chơi này.',
        },
      };
    }

    const text = rawText.trim().slice(0, 300);
    if (!text) {
      return {
        response: {
          ok: false,
          code: 'INVALID_MESSAGE',
          message: 'Nội dung tin nhắn không được để trống.',
        },
      };
    }

    const tokenOption = getTokenOption(player.tokenId);
    const message: ChatMessage = {
      id: crypto.randomUUID(),
      roomCode: room.code,
      senderId: player.id,
      senderName: player.name,
      senderColor: player.color,
      senderIcon: tokenOption.icon,
      text,
      type: 'user',
      timestamp: Date.now(),
    };

    this.appendChatMessage(room, message);
    return { response: { ok: true }, message };
  }

  public startGame(
    rawRoomCode: string,
    playerId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === playerId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền bắt đầu ván đấu.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Ván đấu đã bắt đầu trước đó.',
        },
      };
    }

    const connectedPlayers = room.players.filter((p) => p.isConnected);
    if (room.players.length < room.minPlayers || connectedPlayers.length < room.minPlayers) {
      return {
        response: {
          ok: false,
          code: 'NOT_ENOUGH_PLAYERS',
          message: `Cần ít nhất ${room.minPlayers} người chơi đang trực tuyến để bắt đầu.`,
        },
      };
    }

    for (const player of room.players) {
      player.money = GAME_CONFIG.STARTING_MONEY;
      player.position = 0;
      player.inJail = false;
      player.jailTurns = 0;
      player.getOutOfJailCards = 0;
      player.isBankrupt = false;
    }

    room.status = 'playing';
    room.gameState = this.gameEngine.createInitialGameState(room);

    const firstPlayer = room.players.find(
      (p) => p.id === room.gameState?.turnOrder[0]
    );
    const systemMessage = this.createSystemMessage(
      room.code,
      `Ván đấu đã bắt đầu! Lượt đi đầu tiên thuộc về ${firstPlayer?.name ?? 'người chơi 1'}.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public resetToLobby(
    rawRoomCode: string,
    playerId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === playerId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền mở lại phòng chờ.',
        },
      };
    }

    this.gameEngine.cancelRoomTimer(room.code);
    room.status = 'waiting';
    room.gameState = null;

    for (const player of room.players) {
      player.money = GAME_CONFIG.STARTING_MONEY;
      player.position = 0;
      player.inJail = false;
      player.jailTurns = 0;
      player.getOutOfJailCards = 0;
      player.isBankrupt = false;
    }

    const systemMessage = this.createSystemMessage(
      room.code,
      `${caller.name} đã đưa cả phòng quay lại sảnh chờ để chuẩn bị ván mới!`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public addBot(
    rawRoomCode: string,
    requesterId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền thêm Bot.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể thêm Bot khi ván đấu đã bắt đầu.',
        },
      };
    }

    if (room.players.length >= room.maxPlayers) {
      return {
        response: {
          ok: false,
          code: 'ROOM_FULL',
          message: `Phòng đã đủ tối đa ${room.maxPlayers} người chơi.`,
        },
      };
    }

    const takenTokens = new Set(room.players.map((p) => p.tokenId));
    const availableToken =
      PLAYER_TOKENS.find((t) => !takenTokens.has(t.id)) ?? PLAYER_TOKENS[0];

    const existingNames = new Set(room.players.map((p) => p.name));
    let botName = 'Bot Tỷ Phú 1';
    for (let idx = 0; idx < 20; idx += 1) {
      const base = BOT_NAME_POOL[idx % BOT_NAME_POOL.length];
      const candidate = `${base} ${idx + 1}`;
      if (!existingNames.has(candidate)) {
        botName = candidate;
        break;
      }
    }

    const botPlayer: Player = {
      id: `bot-${crypto.randomUUID()}`,
      name: botName,
      tokenId: availableToken.id,
      color: availableToken.color,
      isHost: false,
      isBot: true,
      isConnected: true,
      joinedAt: Date.now(),
      money: GAME_CONFIG.STARTING_MONEY,
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
    };

    room.players.push(botPlayer);

    const systemMessage = this.createSystemMessage(
      room.code,
      `🤖 ${botPlayer.name} (${availableToken.icon} ${availableToken.name}) đã tham gia phòng.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public removeBot(
    rawRoomCode: string,
    requesterId: string,
    botId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền xóa Bot.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể xóa Bot khi ván đấu đã bắt đầu.',
        },
      };
    }

    const idx = room.players.findIndex((p) => p.id === botId && p.isBot);
    if (idx === -1) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không tìm thấy Bot này trong phòng.',
        },
      };
    }

    const [removedBot] = room.players.splice(idx, 1);
    const systemMessage = this.createSystemMessage(
      room.code,
      `🤖 Chủ phòng đã xóa ${removedBot.name} khỏi phòng.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }
}
