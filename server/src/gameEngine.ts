import crypto from 'node:crypto';
import {
  BOARD_TILES,
  CHANCE_CARDS,
  COLOR_GROUP_META,
  COMMUNITY_CHEST_CARDS,
  GAME_CONFIG,
  getColorGroupTiles,
  getHouseSellValue,
  getTokenOption,
  getUnmortgageCost,
  isBuyableTile,
} from '../../shared/boardData';
import type {
  BoardTile,
  BuyableTile,
  CardDeckType,
  GameCard,
  GameLogEntry,
  GameLogType,
  GameRoom,
  GameState,
  Player,
  PropertyColorGroup,
  PropertyOwnershipState,
  ProposeTradePayload,
  SimpleActionResponse,
  TurnPhase,
} from '../../shared/types';

const MAX_GAME_LOGS = 100;
const MOVE_ANIMATION_MS = 720;
const RENT_DISPLAY_MS = 1300;

const CHANCE_MAP = new Map<string, GameCard>(CHANCE_CARDS.map((c) => [c.id, c]));
const CHEST_MAP = new Map<string, GameCard>(
  COMMUNITY_CHEST_CARDS.map((c) => [c.id, c])
);

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class GameEngine {
  private readonly phaseTimers = new Map<string, ReturnType<typeof setTimeout>>();

  public cancelRoomTimer(roomCode: string): void {
    const timer = this.phaseTimers.get(roomCode);
    if (timer) {
      clearTimeout(timer);
      this.phaseTimers.delete(roomCode);
    }
  }

  private scheduleRoomTimer(
    roomCode: string,
    delayMs: number,
    fn: () => void
  ): void {
    this.cancelRoomTimer(roomCode);
    const timer = setTimeout(() => {
      this.phaseTimers.delete(roomCode);
      fn();
    }, delayMs);
    this.phaseTimers.set(roomCode, timer);
  }

  public createInitialGameState(room: GameRoom): GameState {
    const turnOrder = shuffleArray(room.players.map((p) => p.id));
    const firstPlayer = room.players.find((p) => p.id === turnOrder[0]);

    const state: GameState = {
      startedAt: Date.now(),
      turnOrder,
      currentTurnIndex: 0,
      turnNumber: 1,
      turnPhase: 'WAITING_ROLL',
      doublesCount: 0,
      hasExtraTurn: false,
      lastDice: null,
      lastMove: null,
      pendingBuy: null,
      activeCard: null,
      lastRentPayment: null,
      auction: null,
      pendingTrade: null,
      debt: null,
      specialRentMultiplier: null,
      statusMessage: `Lượt #1: Đến lượt của ${firstPlayer?.name ?? 'Người chơi 1'}. Hãy tung xúc xắc!`,
      winnerId: null,
      properties: {},
      chanceDeck: shuffleArray(CHANCE_CARDS.map((c) => c.id)),
      communityChestDeck: shuffleArray(COMMUNITY_CHEST_CARDS.map((c) => c.id)),
      logs: [],
    };

    this.pushLog(
      state,
      'system',
      `Ván đấu bắt đầu! Mỗi người nhận ${GAME_CONFIG.STARTING_MONEY.toLocaleString('vi-VN')} triệu tiền vốn.`
    );
    if (firstPlayer) {
      this.pushLog(
        state,
        'turn',
        `Lượt #1: Đến lượt của ${firstPlayer.name}.`,
        firstPlayer
      );
    }

    return state;
  }

  public handlePlayerLeftMidGame(
    room: GameRoom,
    leftPlayerId: string,
    leftPlayerName: string
  ): void {
    const game = room.gameState;
    if (!game || room.status !== 'playing') return;

    this.cancelRoomTimer(room.code);

    // Hủy đề nghị giao dịch nếu liên quan tới người rời phòng
    if (
      game.pendingTrade &&
      (game.pendingTrade.fromPlayerId === leftPlayerId ||
        game.pendingTrade.toPlayerId === leftPlayerId)
    ) {
      game.pendingTrade = null;
    }

    // Trả toàn bộ đất của người rời phòng về ngân hàng
    for (const key of Object.keys(game.properties)) {
      const tileId = Number(key);
      if (game.properties[tileId]?.ownerId === leftPlayerId) {
        delete game.properties[tileId];
      }
    }

    const wasActive = game.turnOrder[game.currentTurnIndex] === leftPlayerId;
    const removedIdx = game.turnOrder.indexOf(leftPlayerId);
    if (removedIdx !== -1) {
      game.turnOrder.splice(removedIdx, 1);
      if (removedIdx < game.currentTurnIndex) {
        game.currentTurnIndex = Math.max(0, game.currentTurnIndex - 1);
      } else if (game.currentTurnIndex >= game.turnOrder.length) {
        game.currentTurnIndex = 0;
      }
    }

    this.pushLog(
      game,
      'system',
      `${leftPlayerName} đã rời khỏi ván đấu. Toàn bộ tài sản được trả về ngân hàng.`
    );

    const activePlayers = room.players.filter((p) => !p.isBankrupt);
    if (activePlayers.length <= 1) {
      this.finishGame(room, activePlayers[0] ?? null);
      return;
    }

    // Nếu đang đấu giá mà người rời là highestBidder -> hủy phiên đấu giá sạch sẽ
    if (game.turnPhase === 'AUCTION' && game.auction) {
      game.auction = null;
      game.turnPhase = 'END_TURN';
    }

    if (wasActive || game.debt?.debtorId === leftPlayerId) {
      game.doublesCount = 0;
      game.hasExtraTurn = false;
      game.pendingBuy = null;
      game.activeCard = null;
      game.lastRentPayment = null;
      game.auction = null;
      game.debt = null;
      game.specialRentMultiplier = null;
      game.turnPhase = 'WAITING_ROLL';
      const nextPlayer = this.getActivePlayer(room);
      if (nextPlayer) {
        game.turnNumber += 1;
        game.statusMessage = `Lượt #${game.turnNumber}: Đến lượt của ${nextPlayer.name}.`;
        this.pushLog(
          game,
          'turn',
          `Lượt #${game.turnNumber}: Đến lượt của ${nextPlayer.name}.`,
          nextPlayer
        );
      }
    }
  }

  private pushLog(
    game: GameState,
    type: GameLogType,
    text: string,
    player?: Player
  ): void {
    const token = player ? getTokenOption(player.tokenId) : undefined;
    const entry: GameLogEntry = {
      id: crypto.randomUUID(),
      type,
      text,
      playerId: player?.id,
      playerColor: player?.color,
      playerIcon: token?.icon,
      timestamp: Date.now(),
    };
    game.logs.push(entry);
    if (game.logs.length > MAX_GAME_LOGS) {
      game.logs.splice(0, game.logs.length - MAX_GAME_LOGS);
    }
  }

  private getActivePlayer(room: GameRoom): Player | null {
    const game = room.gameState;
    if (!game || game.turnOrder.length === 0) return null;
    const activeId = game.turnOrder[game.currentTurnIndex];
    return room.players.find((p) => p.id === activeId) ?? null;
  }

  private validateTurn(
    room: GameRoom | undefined,
    playerId: string,
    allowedPhases: TurnPhase[]
  ):
    | { ok: true; room: GameRoom; game: GameState; player: Player }
    | { ok: false; response: SimpleActionResponse } {
    if (!room) {
      return {
        ok: false,
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    if (room.status !== 'playing' || !room.gameState) {
      return {
        ok: false,
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu chưa bắt đầu hoặc đã kết thúc.',
        },
      };
    }

    const activePlayer = this.getActivePlayer(room);
    if (!activePlayer || activePlayer.id !== playerId) {
      return {
        ok: false,
        response: {
          ok: false,
          code: 'NOT_YOUR_TURN',
          message: 'Chưa đến lượt của bạn.',
        },
      };
    }

    if (activePlayer.isBankrupt) {
      return {
        ok: false,
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn đã phá sản và không thể thao tác.',
        },
      };
    }

    if (!allowedPhases.includes(room.gameState.turnPhase)) {
      return {
        ok: false,
        response: {
          ok: false,
          code: 'INVALID_PHASE',
          message: 'Hành động này không hợp lệ ở trạng thái lượt hiện tại.',
        },
      };
    }

    return { ok: true, room, game: room.gameState, player: activePlayer };
  }

  // ==========================================================================
  // ĐỢT 2: Ở tù, Tung xúc xắc, Di chuyển, Ô dừng chân, Thẻ bài, Kết thúc lượt
  // ==========================================================================

  public payJailBail(
    room: GameRoom | undefined,
    playerId: string
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['WAITING_ROLL']);
    if (!check.ok) return { response: check.response };

    const { game, player } = check;
    if (!player.inJail) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn hiện không ở trong tù.',
        },
      };
    }

    if (player.money < GAME_CONFIG.JAIL_BAIL_AMOUNT) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Bạn cần ít nhất ${GAME_CONFIG.JAIL_BAIL_AMOUNT} triệu để nộp phạt ra tù.`,
        },
      };
    }

    player.money -= GAME_CONFIG.JAIL_BAIL_AMOUNT;
    player.inJail = false;
    player.jailTurns = 0;

    game.statusMessage = `${player.name} đã nộp phạt ${GAME_CONFIG.JAIL_BAIL_AMOUNT} triệu và ra tù! Hãy tung xúc xắc.`;
    this.pushLog(
      game,
      'jail',
      `${player.name} nộp phạt ${GAME_CONFIG.JAIL_BAIL_AMOUNT} triệu để ra khỏi Nhà Tù ngay.`,
      player
    );

    return { response: { ok: true }, updated: true };
  }

  public useJailCard(
    room: GameRoom | undefined,
    playerId: string
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['WAITING_ROLL']);
    if (!check.ok) return { response: check.response };

    const { game, player } = check;
    if (!player.inJail) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn hiện không ở trong tù.',
        },
      };
    }

    if (player.getOutOfJailCards <= 0) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không có thẻ Ra Tù Miễn Phí.',
        },
      };
    }

    player.getOutOfJailCards -= 1;
    player.inJail = false;
    player.jailTurns = 0;

    if (!game.chanceDeck.includes('chance-16')) {
      game.chanceDeck.push('chance-16');
    } else if (!game.communityChestDeck.includes('chest-05')) {
      game.communityChestDeck.push('chest-05');
    }

    game.statusMessage = `${player.name} đã dùng Thẻ Ra Tù Miễn Phí! Hãy tung xúc xắc.`;
    this.pushLog(
      game,
      'jail',
      `${player.name} sử dụng Thẻ Ra Tù Miễn Phí và rời khỏi Nhà Tù!`,
      player
    );

    return { response: { ok: true }, updated: true };
  }

  public rollDice(
    room: GameRoom | undefined,
    playerId: string,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['WAITING_ROLL']);
    if (!check.ok) return { response: check.response };

    const { room: validRoom, game, player } = check;
    const die1 = crypto.randomInt(1, 7);
    const die2 = crypto.randomInt(1, 7);
    const total = die1 + die2;
    const isDouble = die1 === die2;

    game.lastDice = {
      die1,
      die2,
      total,
      isDouble,
      rollId: crypto.randomUUID(),
    };
    game.pendingBuy = null;
    game.activeCard = null;
    game.lastRentPayment = null;
    game.specialRentMultiplier = null;

    if (player.inJail) {
      if (isDouble) {
        player.inJail = false;
        player.jailTurns = 0;
        game.doublesCount = 0;
        game.hasExtraTurn = false;

        this.pushLog(
          game,
          'jail',
          `${player.name} tung được ĐÔI ${die1}-${die2} (${total} điểm) và thoát khỏi Nhà Tù!`,
          player
        );
        this.beginMove(validRoom, player, total, true, onAsyncUpdate);
        return { response: { ok: true }, updated: true };
      }

      player.jailTurns += 1;

      if (player.jailTurns < 3) {
        game.hasExtraTurn = false;
        game.turnPhase = 'END_TURN';
        game.statusMessage = `${player.name} tung ${die1}-${die2} (không phải đôi), tiếp tục ở tù (lượt ${player.jailTurns}/3).`;
        this.pushLog(
          game,
          'jail',
          `${player.name} tung ${die1}-${die2} (chưa ra đôi), tiếp tục ở tù (lượt ${player.jailTurns}/3).`,
          player
        );
        return { response: { ok: true }, updated: true };
      }

      player.inJail = false;
      player.jailTurns = 0;
      game.hasExtraTurn = false;
      this.pushLog(
        game,
        'jail',
        `${player.name} tung ${die1}-${die2} ở lượt thứ 3 — Tự động trừ ${GAME_CONFIG.JAIL_BAIL_AMOUNT} triệu tiền phạt và di chuyển ${total} ô.`,
        player
      );

      const paidImmediately = this.chargePlayer(
        validRoom,
        player,
        GAME_CONFIG.JAIL_BAIL_AMOUNT,
        null,
        'nộp phạt ra tù lượt thứ 3',
        { resumeAction: 'MOVE_AFTER_JAIL_BAIL', pendingDiceTotal: total }
      );
      if (!paidImmediately) {
        return { response: { ok: true }, updated: true };
      }

      this.beginMove(validRoom, player, total, true, onAsyncUpdate);
      return { response: { ok: true }, updated: true };
    }

    if (isDouble) {
      game.doublesCount += 1;
      if (game.doublesCount >= 3) {
        this.pushLog(
          game,
          'dice',
          `${player.name} tung được ĐÔI ${die1}-${die2} — Tung đôi 3 lần liên tiếp!`,
          player
        );
        this.sendPlayerToJail(validRoom, player, 'tung đôi 3 lần liên tiếp');
        return { response: { ok: true }, updated: true };
      }

      game.hasExtraTurn = true;
      this.pushLog(
        game,
        'dice',
        `${player.name} tung được ĐÔI ${die1}-${die2} (${total} điểm) — Được đi thêm lượt!`,
        player
      );
    } else {
      game.hasExtraTurn = false;
      this.pushLog(
        game,
        'dice',
        `${player.name} tung được ${die1} + ${die2} = ${total} điểm.`,
        player
      );
    }

    this.beginMove(validRoom, player, total, true, onAsyncUpdate);
    return { response: { ok: true }, updated: true };
  }

  private beginMove(
    room: GameRoom,
    player: Player,
    steps: number,
    collectGoIfPassed: boolean,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): void {
    const game = room.gameState;
    if (!game) return;

    const from = player.position;
    const boardSize = GAME_CONFIG.BOARD_SIZE;
    const to = (((from + steps) % boardSize) + boardSize) % boardSize;
    const passedGo = collectGoIfPassed && steps > 0 && from + steps >= boardSize;

    player.position = to;
    game.lastMove = {
      moveId: crypto.randomUUID(),
      playerId: player.id,
      from,
      to,
      steps,
      passedGo,
    };

    if (passedGo) {
      player.money += GAME_CONFIG.PASS_GO_BONUS;
      this.pushLog(
        game,
        'move',
        to === 0
          ? `${player.name} dừng tại ô BẮT ĐẦU và nhận +${GAME_CONFIG.PASS_GO_BONUS} triệu tiền lương!`
          : `${player.name} đi qua ô BẮT ĐẦU và nhận +${GAME_CONFIG.PASS_GO_BONUS} triệu tiền lương!`,
        player
      );
    }

    const destTile = BOARD_TILES[to];
    game.turnPhase = 'MOVING';
    game.statusMessage = `${player.name} đang di chuyển tới ô #${to} (${destTile.name})...`;

    this.scheduleRoomTimer(room.code, MOVE_ANIMATION_MS, () => {
      if (room.status !== 'playing' || !room.gameState) return;
      if (room.gameState.turnPhase !== 'MOVING') return;
      this.resolveLanding(room, player, onAsyncUpdate);
      onAsyncUpdate(room);
    });
  }

  private resolveLanding(
    room: GameRoom,
    player: Player,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): void {
    const game = room.gameState;
    if (!game) return;

    const tile = BOARD_TILES[player.position];

    if (isBuyableTile(tile)) {
      const ownership = game.properties[tile.id];

      if (!ownership) {
        game.specialRentMultiplier = null;
        game.turnPhase = 'DECISION_BUY';
        game.pendingBuy = { tileId: tile.id, price: tile.price };
        const canAfford = player.money >= tile.price;
        game.statusMessage = canAfford
          ? `${player.name} dừng tại ${tile.name} (giá ${tile.price}tr). Mua ngay hoặc đưa ra Đấu giá!`
          : `${player.name} không đủ ${tile.price}tr mua ${tile.name} — hãy đưa ra Đấu giá cho cả phòng!`;
        this.pushLog(
          game,
          'move',
          `${player.name} dừng tại ${tile.name} (vô chủ — giá ${tile.price} triệu).`,
          player
        );
        return;
      }

      if (ownership.ownerId === player.id) {
        game.specialRentMultiplier = null;
        game.turnPhase = 'END_TURN';
        game.statusMessage = `${player.name} ghé thăm ${tile.name} (tài sản của chính mình).`;
        this.pushLog(
          game,
          'move',
          `${player.name} dừng tại ${tile.name} (tài sản của mình).`,
          player
        );
        return;
      }

      if (ownership.isMortgaged) {
        game.specialRentMultiplier = null;
        game.turnPhase = 'END_TURN';
        game.statusMessage = `${player.name} dừng tại ${tile.name} (ĐÃ THẾ CHẤP — miễn tiền thuê).`;
        this.pushLog(
          game,
          'move',
          `${player.name} dừng tại ${tile.name} đang thế chấp nên miễn tiền thuê.`,
          player
        );
        return;
      }

      const owner = room.players.find((p) => p.id === ownership.ownerId);
      if (!owner || owner.isBankrupt) {
        game.specialRentMultiplier = null;
        game.turnPhase = 'END_TURN';
        return;
      }

      const { amount, detail } = this.calculateRent(game, tile, ownership);
      game.specialRentMultiplier = null;

      game.lastRentPayment = {
        fromPlayerId: player.id,
        toPlayerId: owner.id,
        tileId: tile.id,
        amount,
        detail,
      };

      const paidImmediately = this.chargePlayer(
        room,
        player,
        amount,
        owner,
        `trả tiền thuê tại ${tile.name} (${detail})`
      );

      if (!paidImmediately) {
        return;
      }

      this.pushLog(
        game,
        'rent',
        `${player.name} trả ${amount} triệu tiền thuê cho ${owner.name} tại ${tile.name} (${detail}).`,
        player
      );

      game.turnPhase = 'PAY_RENT';
      game.statusMessage = `${player.name} đã trả ${amount} triệu tiền thuê cho ${owner.name} (${detail}).`;

      this.scheduleRoomTimer(room.code, RENT_DISPLAY_MS, () => {
        if (room.status !== 'playing' || !room.gameState) return;
        if (room.gameState.turnPhase !== 'PAY_RENT') return;
        room.gameState.turnPhase = 'END_TURN';
        onAsyncUpdate(room);
      });
      return;
    }

    if (tile.type === 'chance' || tile.type === 'community_chest') {
      game.specialRentMultiplier = null;
      const card = this.drawCard(game, tile.type);
      game.turnPhase = 'CARD_EFFECT';
      game.activeCard = { card, drawnByPlayerId: player.id };
      const deckName = tile.type === 'chance' ? 'Cơ Hội' : 'Khí Vận';
      game.statusMessage = `${player.name} bốc thẻ ${deckName}: "${card.title}"`;
      this.pushLog(
        game,
        'card',
        `${player.name} bốc thẻ ${deckName}: "${card.title}" — ${card.description}`,
        player
      );
      return;
    }

    if (tile.type === 'tax') {
      game.specialRentMultiplier = null;
      const paidImmediately = this.chargePlayer(
        room,
        player,
        tile.taxAmount,
        null,
        `nộp ${tile.name}`
      );
      if (!paidImmediately) return;

      this.pushLog(
        game,
        'tax',
        `${player.name} dừng tại ${tile.name} và nộp ${tile.taxAmount} triệu tiền thuế.`,
        player
      );
      game.turnPhase = 'END_TURN';
      game.statusMessage = `${player.name} đã nộp ${tile.taxAmount} triệu tiền ${tile.name}.`;
      return;
    }

    if (tile.type === 'go_to_jail') {
      game.specialRentMultiplier = null;
      this.sendPlayerToJail(room, player, 'dừng tại ô VÀO TÙ');
      return;
    }

    game.specialRentMultiplier = null;
    game.turnPhase = 'END_TURN';
    if (tile.type === 'jail') {
      game.statusMessage = `${player.name} chỉ ghé thăm Nhà Tù (an toàn).`;
      this.pushLog(game, 'move', `${player.name} ghé thăm Nhà Tù.`, player);
    } else if (tile.type === 'free_parking') {
      game.statusMessage = `${player.name} nghỉ chân tại Đỗ Xe Miễn Phí.`;
      this.pushLog(game, 'move', `${player.name} dừng tại Đỗ Xe Miễn Phí.`, player);
    } else {
      game.statusMessage = `${player.name} đang ở ô BẮT ĐẦU.`;
    }
  }

  public buyProperty(
    room: GameRoom | undefined,
    playerId: string
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['DECISION_BUY']);
    if (!check.ok) return { response: check.response };

    const { game, player } = check;
    const pending = game.pendingBuy;
    if (!pending) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không có bất động sản nào đang chờ mua.',
        },
      };
    }

    const tile = BOARD_TILES[pending.tileId];
    if (!tile || !isBuyableTile(tile)) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô này không thể mua.',
        },
      };
    }

    if (game.properties[tile.id]) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô này đã có chủ sở hữu.',
        },
      };
    }

    if (player.money < tile.price) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Bạn không đủ ${tile.price} triệu để mua ${tile.name}. Hãy đưa ra Đấu giá!`,
        },
      };
    }

    player.money -= tile.price;
    game.properties[tile.id] = {
      tileId: tile.id,
      ownerId: player.id,
      houses: 0,
      isMortgaged: false,
    };
    game.pendingBuy = null;
    game.turnPhase = 'END_TURN';
    game.statusMessage = `${player.name} đã mua ${tile.name} với giá ${tile.price} triệu!`;

    this.pushLog(
      game,
      'buy',
      `${player.name} mua thành công ${tile.name} với giá ${tile.price} triệu.`,
      player
    );

    if (
      tile.type === 'property' &&
      this.ownsFullColorGroup(game, player.id, tile.colorGroup)
    ) {
      const groupMeta = COLOR_GROUP_META[tile.colorGroup];
      this.pushLog(
        game,
        'buy',
        `${player.name} sở hữu trọn bộ màu ${groupMeta.name} — Tiền thuê đất trống ×2 và có thể xây nhà!`,
        player
      );
    }

    return { response: { ok: true }, updated: true };
  }

  // ==========================================================================
  // ĐỢT 3.3: Không mua -> Mở phiên ĐẤU GIÁ THỜI GIAN THỰC cho cả phòng
  // ==========================================================================
  public skipProperty(
    room: GameRoom | undefined,
    playerId: string,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['DECISION_BUY']);
    if (!check.ok) return { response: check.response };

    const { room: validRoom, game, player } = check;
    const pending = game.pendingBuy;
    game.pendingBuy = null;

    const tile = pending ? BOARD_TILES[pending.tileId] : null;
    if (!tile || !isBuyableTile(tile)) {
      game.turnPhase = 'END_TURN';
      return { response: { ok: true }, updated: true };
    }

    this.pushLog(
      game,
      'auction',
      `${player.name} từ chối mua ${tile.name} — Mở phiên ĐẤU GIÁ cho cả phòng!`,
      player
    );

    this.startAuction(validRoom, tile, onAsyncUpdate);
    return { response: { ok: true }, updated: true };
  }

  private startAuction(
    room: GameRoom,
    tile: BuyableTile,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): void {
    const game = room.gameState;
    if (!game) return;

    const now = Date.now();
    game.turnPhase = 'AUCTION';
    game.auction = {
      auctionId: crypto.randomUUID(),
      tileId: tile.id,
      originalPrice: tile.price,
      startingBid: GAME_CONFIG.AUCTION_MIN_STEP,
      currentBid: 0,
      highestBidderId: null,
      passedPlayerIds: [],
      serverNow: now,
      durationMs: GAME_CONFIG.AUCTION_INITIAL_MS,
      endsAt: now + GAME_CONFIG.AUCTION_INITIAL_MS,
      bidHistory: [],
    };
    game.statusMessage = `🔨 Đang đấu giá ${tile.name} (giá gốc ${tile.price}tr)! Tất cả người chơi có thể trả giá.`;

    this.scheduleRoomTimer(room.code, GAME_CONFIG.AUCTION_INITIAL_MS, () => {
      this.finishAuction(room, onAsyncUpdate);
    });
  }

  public auctionBid(
    room: GameRoom | undefined,
    playerId: string,
    rawAmount: number,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || room.status !== 'playing' || !room.gameState) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu không ở trạng thái hoạt động.',
        },
      };
    }

    const game = room.gameState;
    if (game.turnPhase !== 'AUCTION' || !game.auction) {
      return {
        response: {
          ok: false,
          code: 'INVALID_PHASE',
          message: 'Hiện không có phiên đấu giá nào đang diễn ra.',
        },
      };
    }

    const bidder = room.players.find((p) => p.id === playerId && !p.isBankrupt);
    if (!bidder) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không đủ điều kiện tham gia đấu giá.',
        },
      };
    }

    const auction = game.auction;
    if (auction.passedPlayerIds.includes(bidder.id)) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn đã rút lui khỏi phiên đấu giá này.',
        },
      };
    }

    if (auction.highestBidderId === bidder.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn đang là người trả giá cao nhất!',
        },
      };
    }

    const amount = Math.floor(rawAmount);
    const minRequired =
      auction.currentBid === 0
        ? auction.startingBid
        : auction.currentBid + GAME_CONFIG.AUCTION_MIN_STEP;

    if (!Number.isFinite(amount) || amount < minRequired) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: `Giá trả phải tối thiểu ${minRequired} triệu.`,
        },
      };
    }

    if (bidder.money < amount) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Bạn chỉ còn ${bidder.money} triệu, không đủ trả giá ${amount} triệu.`,
        },
      };
    }

    const now = Date.now();
    auction.currentBid = amount;
    auction.highestBidderId = bidder.id;
    auction.serverNow = now;
    auction.durationMs = GAME_CONFIG.AUCTION_RESET_MS;
    auction.endsAt = now + GAME_CONFIG.AUCTION_RESET_MS;
    auction.bidHistory.push({
      playerId: bidder.id,
      playerName: bidder.name,
      amount,
      timestamp: now,
    });
    if (auction.bidHistory.length > 12) {
      auction.bidHistory.splice(0, auction.bidHistory.length - 12);
    }

    const tile = BOARD_TILES[auction.tileId];
    game.statusMessage = `🔨 ${bidder.name} trả giá ${amount} triệu cho ${tile.name}!`;
    this.pushLog(
      game,
      'auction',
      `${bidder.name} trả giá ${amount} triệu cho ${tile.name}.`,
      bidder
    );

    // Nếu mọi đối thủ khác đều đã rút lui -> kết thúc ngay lập tức
    const activeBidders = room.players.filter(
      (p) => !p.isBankrupt && !auction.passedPlayerIds.includes(p.id)
    );
    if (activeBidders.length <= 1) {
      this.finishAuction(room, onAsyncUpdate);
      return { response: { ok: true }, updated: false };
    }

    this.scheduleRoomTimer(room.code, GAME_CONFIG.AUCTION_RESET_MS, () => {
      this.finishAuction(room, onAsyncUpdate);
    });

    return { response: { ok: true }, updated: true };
  }

  public auctionPass(
    room: GameRoom | undefined,
    playerId: string,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || room.status !== 'playing' || !room.gameState) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu không ở trạng thái hoạt động.',
        },
      };
    }

    const game = room.gameState;
    if (game.turnPhase !== 'AUCTION' || !game.auction) {
      return {
        response: {
          ok: false,
          code: 'INVALID_PHASE',
          message: 'Hiện không có phiên đấu giá nào đang diễn ra.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId && !p.isBankrupt);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không tìm thấy người chơi hợp lệ.',
        },
      };
    }

    const auction = game.auction;
    if (auction.highestBidderId === player.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn đang dẫn đầu phiên đấu giá, không thể rút lui.',
        },
      };
    }

    if (!auction.passedPlayerIds.includes(player.id)) {
      auction.passedPlayerIds.push(player.id);
      const tile = BOARD_TILES[auction.tileId];
      this.pushLog(
        game,
        'auction',
        `${player.name} rút lui khỏi phiên đấu giá ${tile.name}.`,
        player
      );
    }

    const remaining = room.players.filter(
      (p) => !p.isBankrupt && !auction.passedPlayerIds.includes(p.id)
    );

    if (
      remaining.length === 0 ||
      (remaining.length === 1 && remaining[0].id === auction.highestBidderId)
    ) {
      this.finishAuction(room, onAsyncUpdate);
      return { response: { ok: true }, updated: false };
    }

    return { response: { ok: true }, updated: true };
  }

  private finishAuction(
    room: GameRoom,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): void {
    const game = room.gameState;
    if (!game || game.turnPhase !== 'AUCTION' || !game.auction) return;

    this.cancelRoomTimer(room.code);
    const auction = game.auction;
    const tile = BOARD_TILES[auction.tileId];
    const winner = auction.highestBidderId
      ? room.players.find(
          (p) => p.id === auction.highestBidderId && !p.isBankrupt
        )
      : null;

    if (winner && tile && isBuyableTile(tile) && winner.money >= auction.currentBid) {
      winner.money -= auction.currentBid;
      game.properties[tile.id] = {
        tileId: tile.id,
        ownerId: winner.id,
        houses: 0,
        isMortgaged: false,
      };
      game.statusMessage = `🏆 ${winner.name} thắng đấu giá ${tile.name} với giá ${auction.currentBid} triệu!`;
      this.pushLog(
        game,
        'auction',
        `${winner.name} thắng đấu giá ${tile.name} với giá ${auction.currentBid} triệu!`,
        winner
      );

      if (
        tile.type === 'property' &&
        this.ownsFullColorGroup(game, winner.id, tile.colorGroup)
      ) {
        const groupMeta = COLOR_GROUP_META[tile.colorGroup];
        this.pushLog(
          game,
          'buy',
          `${winner.name} sở hữu trọn bộ màu ${groupMeta.name} — Tiền thuê đất trống ×2 và có thể xây nhà!`,
          winner
        );
      }
    } else {
      game.statusMessage = `🔨 Phiên đấu giá ${tile?.name ?? ''} kết thúc — không có người mua.`;
      this.pushLog(
        game,
        'auction',
        `Phiên đấu giá ${tile?.name ?? ''} kết thúc không có người trả giá.`
      );
    }

    game.auction = null;
    game.turnPhase = 'END_TURN';
    onAsyncUpdate(room);
  }

  // ==========================================================================
  // ĐỢT 3.1: Xây nhà / Khách sạn & Bán lại (Luật xây đều & bán đều)
  // ==========================================================================
  public buildHouse(
    room: GameRoom | undefined,
    playerId: string,
    tileId: number
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['WAITING_ROLL', 'END_TURN']);
    if (!check.ok) return { response: check.response };

    const { game, player } = check;
    const tile = BOARD_TILES[tileId];
    if (!tile || tile.type !== 'property') {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Chỉ có thể xây nhà trên các ô bất động sản có nhóm màu.',
        },
      };
    }

    const prop = game.properties[tile.id];
    if (!prop || prop.ownerId !== player.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không sở hữu ô đất này.',
        },
      };
    }

    const groupTiles = getColorGroupTiles(tile.colorGroup);
    const ownsFullGroup = groupTiles.every(
      (t) => game.properties[t.id]?.ownerId === player.id
    );
    if (!ownsFullGroup) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: `Bạn cần sở hữu trọn bộ màu ${COLOR_GROUP_META[tile.colorGroup].name} mới được xây nhà.`,
        },
      };
    }

    const hasMortgagedInGroup = groupTiles.some(
      (t) => game.properties[t.id]?.isMortgaged
    );
    if (hasMortgagedInGroup) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không thể xây nhà khi còn ô trong nhóm màu đang bị thế chấp.',
        },
      };
    }

    if (prop.houses >= 5) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: `${tile.name} đã nâng cấp tối đa (Khách sạn).`,
        },
      };
    }

    // Quy tắc XÂY ĐỀU: chỉ được xây ở ô đang có số nhà thấp nhất trong nhóm
    const minHouses = Math.min(
      ...groupTiles.map((t) => game.properties[t.id]?.houses ?? 0)
    );
    if (prop.houses > minHouses) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message:
            'Theo luật xây đều, bạn phải xây ở các ô có ít nhà hơn trong cùng nhóm màu trước (chênh lệch tối đa 1 nhà).',
        },
      };
    }

    if (player.money < tile.houseCost) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Cần ${tile.houseCost} triệu để xây tại ${tile.name} (bạn còn ${player.money} triệu).`,
        },
      };
    }

    player.money -= tile.houseCost;
    prop.houses += 1;

    const isHotel = prop.houses === 5;
    game.statusMessage = isHotel
      ? `🏨 ${player.name} nâng cấp KHÁCH SẠN tại ${tile.name}!`
      : `🏠 ${player.name} xây nhà thứ ${prop.houses} tại ${tile.name}!`;

    this.pushLog(
      game,
      'build',
      isHotel
        ? `${player.name} nâng cấp KHÁCH SẠN tại ${tile.name} (-${tile.houseCost} triệu).`
        : `${player.name} xây nhà thứ ${prop.houses} tại ${tile.name} (-${tile.houseCost} triệu).`,
      player
    );

    return { response: { ok: true }, updated: true };
  }

  public sellHouse(
    room: GameRoom | undefined,
    playerId: string,
    tileId: number
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || room.status !== 'playing' || !room.gameState) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu không ở trạng thái hoạt động.',
        },
      };
    }

    const game = room.gameState;
    const isDebtor =
      game.turnPhase === 'DEBT_RESOLUTION' && game.debt?.debtorId === playerId;
    const activePlayer = this.getActivePlayer(room);
    const isActiveAllowed =
      activePlayer?.id === playerId &&
      (game.turnPhase === 'WAITING_ROLL' || game.turnPhase === 'END_TURN');

    if (!isDebtor && !isActiveAllowed) {
      return {
        response: {
          ok: false,
          code: 'INVALID_PHASE',
          message: 'Chỉ có thể bán nhà trong lượt của bạn hoặc khi đang xử lý nợ.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId && !p.isBankrupt);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không tìm thấy người chơi hợp lệ.',
        },
      };
    }

    const tile = BOARD_TILES[tileId];
    if (!tile || tile.type !== 'property') {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô này không có nhà để bán.',
        },
      };
    }

    const prop = game.properties[tile.id];
    if (!prop || prop.ownerId !== player.id || prop.houses <= 0) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô đất này chưa có nhà hoặc khách sạn để bán.',
        },
      };
    }

    // Quy tắc BÁN ĐỀU: chỉ được bán ở ô đang có số nhà cao nhất trong nhóm màu
    const groupTiles = getColorGroupTiles(tile.colorGroup);
    const maxHouses = Math.max(
      ...groupTiles.map((t) => game.properties[t.id]?.houses ?? 0)
    );
    if (prop.houses < maxHouses) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message:
            'Theo luật bán đều, bạn phải bán bớt công trình ở ô có nhiều nhà hơn trong cùng nhóm màu trước.',
        },
      };
    }

    const wasHotel = prop.houses === 5;
    const refund = getHouseSellValue(tile);
    prop.houses -= 1;
    player.money += refund;

    this.pushLog(
      game,
      'build',
      wasHotel
        ? `${player.name} bán Khách sạn tại ${tile.name} (còn 4 nhà), thu hồi +${refund} triệu.`
        : `${player.name} bán 1 nhà tại ${tile.name} (còn ${prop.houses} nhà), thu hồi +${refund} triệu.`,
      player
    );

    if (isDebtor) {
      game.statusMessage =
        player.money >= 0
          ? `${player.name} đã xoay xở đủ tiền (số dư ${player.money}tr) — nhấn Xác nhận trả nợ!`
          : `${player.name} thu hồi +${refund}tr (còn âm ${Math.abs(player.money)}tr).`;
    }

    return { response: { ok: true }, updated: true };
  }

  // ==========================================================================
  // ĐỢT 3.2: Thế chấp (50%) & Chuộc đất (55%)
  // ==========================================================================
  public mortgageProperty(
    room: GameRoom | undefined,
    playerId: string,
    tileId: number
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || room.status !== 'playing' || !room.gameState) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu không ở trạng thái hoạt động.',
        },
      };
    }

    const game = room.gameState;
    const isDebtor =
      game.turnPhase === 'DEBT_RESOLUTION' && game.debt?.debtorId === playerId;
    const activePlayer = this.getActivePlayer(room);
    const isActiveAllowed =
      activePlayer?.id === playerId &&
      (game.turnPhase === 'WAITING_ROLL' ||
        game.turnPhase === 'END_TURN' ||
        game.turnPhase === 'DECISION_BUY');

    if (!isDebtor && !isActiveAllowed) {
      return {
        response: {
          ok: false,
          code: 'INVALID_PHASE',
          message: 'Chỉ có thể thế chấp trong lượt của bạn hoặc khi đang xử lý nợ.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId && !p.isBankrupt);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không tìm thấy người chơi hợp lệ.',
        },
      };
    }

    const tile = BOARD_TILES[tileId];
    if (!tile || !isBuyableTile(tile)) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô này không thể thế chấp.',
        },
      };
    }

    const prop = game.properties[tile.id];
    if (!prop || prop.ownerId !== player.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không sở hữu ô đất này.',
        },
      };
    }

    if (prop.isMortgaged) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô đất này đã được thế chấp trước đó.',
        },
      };
    }

    if (tile.type === 'property') {
      const groupTiles = getColorGroupTiles(tile.colorGroup);
      const anyHouseInGroup = groupTiles.some(
        (t) => (game.properties[t.id]?.houses ?? 0) > 0
      );
      if (anyHouseInGroup) {
        return {
          response: {
            ok: false,
            code: 'INVALID_ACTION',
            message:
              'Phải bán hết nhà/khách sạn trên toàn bộ nhóm màu này trước khi thế chấp đất.',
          },
        };
      }
    }

    prop.isMortgaged = true;
    player.money += tile.mortgageValue;

    this.pushLog(
      game,
      'mortgage',
      `${player.name} thế chấp ${tile.name}, nhận ngay +${tile.mortgageValue} triệu (50% giá mua).`,
      player
    );

    if (isDebtor) {
      game.statusMessage =
        player.money >= 0
          ? `${player.name} đã xoay xở đủ tiền (số dư ${player.money}tr) — nhấn Xác nhận trả nợ!`
          : `${player.name} thế chấp ${tile.name} (+${tile.mortgageValue}tr), vẫn còn âm ${Math.abs(player.money)}tr.`;
    }

    return { response: { ok: true }, updated: true };
  }

  public unmortgageProperty(
    room: GameRoom | undefined,
    playerId: string,
    tileId: number
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['WAITING_ROLL', 'END_TURN']);
    if (!check.ok) return { response: check.response };

    const { game, player } = check;
    const tile = BOARD_TILES[tileId];
    if (!tile || !isBuyableTile(tile)) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô này không hợp lệ.',
        },
      };
    }

    const prop = game.properties[tile.id];
    if (!prop || prop.ownerId !== player.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không sở hữu ô đất này.',
        },
      };
    }

    if (!prop.isMortgaged) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ô đất này hiện không bị thế chấp.',
        },
      };
    }

    const cost = getUnmortgageCost(tile);
    if (player.money < cost) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Cần ${cost} triệu (55% giá mua) để chuộc lại ${tile.name}.`,
        },
      };
    }

    player.money -= cost;
    prop.isMortgaged = false;

    this.pushLog(
      game,
      'mortgage',
      `${player.name} chuộc lại ${tile.name} với giá ${cost} triệu (50% gốc + 10% lãi).`,
      player
    );

    return { response: { ok: true }, updated: true };
  }

  // ==========================================================================
  // ĐỢT 3.4: Giao dịch / Trao đổi tài sản giữa 2 người chơi
  // ==========================================================================
  private isTileTradeableBy(
    game: GameState,
    tileId: number,
    ownerId: string
  ): { ok: true } | { ok: false; reason: string } {
    const tile = BOARD_TILES[tileId];
    if (!tile || !isBuyableTile(tile)) {
      return { ok: false, reason: 'Ô đất không thể giao dịch.' };
    }
    const prop = game.properties[tile.id];
    if (!prop || prop.ownerId !== ownerId) {
      return { ok: false, reason: `Ô ${tile.name} không thuộc quyền sở hữu hợp lệ.` };
    }
    if (tile.type === 'property') {
      const groupTiles = getColorGroupTiles(tile.colorGroup);
      const hasHouses = groupTiles.some(
        (t) => (game.properties[t.id]?.houses ?? 0) > 0
      );
      if (hasHouses) {
        return {
          ok: false,
          reason: `Không thể giao dịch ${tile.name} khi nhóm màu ${COLOR_GROUP_META[tile.colorGroup].name} vẫn còn nhà/khách sạn.`,
        };
      }
    }
    return { ok: true };
  }

  public proposeTrade(
    room: GameRoom | undefined,
    payload: ProposeTradePayload
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || room.status !== 'playing' || !room.gameState) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu không ở trạng thái hoạt động.',
        },
      };
    }

    const game = room.gameState;
    if (game.turnPhase === 'MOVING' || game.turnPhase === 'AUCTION') {
      return {
        response: {
          ok: false,
          code: 'INVALID_PHASE',
          message: 'Không thể tạo giao dịch trong lúc đang di chuyển hoặc đấu giá.',
        },
      };
    }

    if (game.pendingTrade) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Đang có một đề nghị giao dịch khác chờ phản hồi trong phòng.',
        },
      };
    }

    const from = room.players.find(
      (p) => p.id === payload.playerId && !p.isBankrupt
    );
    const to = room.players.find(
      (p) => p.id === payload.toPlayerId && !p.isBankrupt
    );

    if (!from || !to || from.id === to.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Đối tác giao dịch không hợp lệ.',
        },
      };
    }

    const offeredTileIds = Array.from(new Set(payload.offeredTileIds ?? []));
    const requestedTileIds = Array.from(new Set(payload.requestedTileIds ?? []));
    const offeredMoney = Math.max(0, Math.floor(payload.offeredMoney ?? 0));
    const requestedMoney = Math.max(0, Math.floor(payload.requestedMoney ?? 0));
    const offeredJailCards = Math.max(
      0,
      Math.floor(payload.offeredJailCards ?? 0)
    );
    const requestedJailCards = Math.max(
      0,
      Math.floor(payload.requestedJailCards ?? 0)
    );

    const hasAnything =
      offeredTileIds.length > 0 ||
      requestedTileIds.length > 0 ||
      offeredMoney > 0 ||
      requestedMoney > 0 ||
      offeredJailCards > 0 ||
      requestedJailCards > 0;

    if (!hasAnything) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Vui lòng chọn ít nhất một tài sản hoặc số tiền để trao đổi.',
        },
      };
    }

    if (offeredMoney > Math.max(0, from.money)) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: 'Số tiền bạn đề nghị vượt quá số dư hiện có.',
        },
      };
    }

    if (requestedMoney > Math.max(0, to.money)) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Số tiền yêu cầu vượt quá số dư của ${to.name}.`,
        },
      };
    }

    if (offeredJailCards > from.getOutOfJailCards) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không đủ Thẻ Ra Tù để đề nghị.',
        },
      };
    }

    if (requestedJailCards > to.getOutOfJailCards) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: `${to.name} không có đủ Thẻ Ra Tù.`,
        },
      };
    }

    for (const tileId of offeredTileIds) {
      const valid = this.isTileTradeableBy(game, tileId, from.id);
      if (!valid.ok) {
        return {
          response: { ok: false, code: 'INVALID_ACTION', message: valid.reason },
        };
      }
    }

    for (const tileId of requestedTileIds) {
      const valid = this.isTileTradeableBy(game, tileId, to.id);
      if (!valid.ok) {
        return {
          response: { ok: false, code: 'INVALID_ACTION', message: valid.reason },
        };
      }
    }

    game.pendingTrade = {
      id: crypto.randomUUID(),
      fromPlayerId: from.id,
      toPlayerId: to.id,
      offeredTileIds,
      offeredMoney,
      offeredJailCards,
      requestedTileIds,
      requestedMoney,
      requestedJailCards,
      createdAt: Date.now(),
    };

    this.pushLog(
      game,
      'trade',
      `${from.name} gửi đề nghị giao dịch tài sản tới ${to.name}.`,
      from
    );

    return { response: { ok: true }, updated: true };
  }

  public respondTrade(
    room: GameRoom | undefined,
    playerId: string,
    tradeId: string,
    accept: boolean
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || room.status !== 'playing' || !room.gameState) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Ván đấu không hoạt động.',
        },
      };
    }

    const game = room.gameState;
    const trade = game.pendingTrade;
    if (!trade || trade.id !== tradeId) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Đề nghị giao dịch không còn tồn tại.',
        },
      };
    }

    if (trade.toPlayerId !== playerId) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Chỉ người nhận đề nghị mới có quyền Chấp nhận hoặc Từ chối.',
        },
      };
    }

    const from = room.players.find(
      (p) => p.id === trade.fromPlayerId && !p.isBankrupt
    );
    const to = room.players.find(
      (p) => p.id === trade.toPlayerId && !p.isBankrupt
    );

    if (!from || !to) {
      game.pendingTrade = null;
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Người chơi tham gia giao dịch không còn hợp lệ.',
        },
        updated: true,
      };
    }

    if (!accept) {
      game.pendingTrade = null;
      this.pushLog(
        game,
        'trade',
        `${to.name} đã từ chối đề nghị giao dịch của ${from.name}.`,
        to
      );
      return { response: { ok: true }, updated: true };
    }

    // Xác thực lại toàn bộ điều kiện trước khi hoán đổi tài sản
    if (
      trade.offeredMoney > Math.max(0, from.money) ||
      trade.requestedMoney > Math.max(0, to.money) ||
      trade.offeredJailCards > from.getOutOfJailCards ||
      trade.requestedJailCards > to.getOutOfJailCards
    ) {
      game.pendingTrade = null;
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: 'Số dư hoặc thẻ Ra Tù đã thay đổi, giao dịch tự động hủy.',
        },
        updated: true,
      };
    }

    for (const tid of trade.offeredTileIds) {
      const check = this.isTileTradeableBy(game, tid, from.id);
      if (!check.ok) {
        game.pendingTrade = null;
        return {
          response: { ok: false, code: 'INVALID_ACTION', message: check.reason },
          updated: true,
        };
      }
    }

    for (const tid of trade.requestedTileIds) {
      const check = this.isTileTradeableBy(game, tid, to.id);
      if (!check.ok) {
        game.pendingTrade = null;
        return {
          response: { ok: false, code: 'INVALID_ACTION', message: check.reason },
          updated: true,
        };
      }
    }

    // Thực thi hoán đổi tài sản nguyên tử (atomic)
    from.money = from.money - trade.offeredMoney + trade.requestedMoney;
    to.money = to.money - trade.requestedMoney + trade.offeredMoney;
    from.getOutOfJailCards =
      from.getOutOfJailCards - trade.offeredJailCards + trade.requestedJailCards;
    to.getOutOfJailCards =
      to.getOutOfJailCards - trade.requestedJailCards + trade.offeredJailCards;

    for (const tid of trade.offeredTileIds) {
      game.properties[tid].ownerId = to.id;
    }
    for (const tid of trade.requestedTileIds) {
      game.properties[tid].ownerId = from.id;
    }

    game.pendingTrade = null;

    const describeSide = (tiles: number[], money: number, jailCards: number) => {
      const parts: string[] = [];
      if (tiles.length > 0) {
        parts.push(tiles.map((id) => BOARD_TILES[id]?.shortName ?? `#${id}`).join(', '));
      }
      if (money > 0) parts.push(`${money}tr`);
      if (jailCards > 0) parts.push(`${jailCards} thẻ Ra Tù`);
      return parts.length > 0 ? parts.join(' + ') : 'không kèm gì';
    };

    const fromGave = describeSide(
      trade.offeredTileIds,
      trade.offeredMoney,
      trade.offeredJailCards
    );
    const toGave = describeSide(
      trade.requestedTileIds,
      trade.requestedMoney,
      trade.requestedJailCards
    );

    this.pushLog(
      game,
      'trade',
      `Giao dịch thành công! ${from.name} đưa (${fromGave}) ⇄ ${to.name} đưa (${toGave}).`,
      to
    );

    if (game.turnPhase === 'DEBT_RESOLUTION' && game.debt) {
      const debtor = room.players.find((p) => p.id === game.debt?.debtorId);
      if (debtor && debtor.money >= 0) {
        game.statusMessage = `${debtor.name} đã xoay xở đủ tiền (số dư ${debtor.money}tr) — nhấn Xác nhận trả nợ!`;
      }
    }

    return { response: { ok: true }, updated: true };
  }

  public cancelTrade(
    room: GameRoom | undefined,
    playerId: string
  ): { response: SimpleActionResponse; updated?: boolean } {
    if (!room || !room.gameState?.pendingTrade) {
      return { response: { ok: true } };
    }

    const trade = room.gameState.pendingTrade;
    if (trade.fromPlayerId !== playerId && trade.toPlayerId !== playerId) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn không thuộc giao dịch này.',
        },
      };
    }

    const actor = room.players.find((p) => p.id === playerId);
    room.gameState.pendingTrade = null;
    this.pushLog(
      room.gameState,
      'trade',
      `${actor?.name ?? 'Người chơi'} đã hủy đề nghị giao dịch.`,
      actor
    );

    return { response: { ok: true }, updated: true };
  }

  // ==========================================================================
  // ĐỢT 3.5: Xử lý Nợ (DEBT_RESOLUTION), Trả nợ & Phá sản
  // ==========================================================================
  private chargePlayer(
    room: GameRoom,
    player: Player,
    amount: number,
    creditor: Player | null,
    reason: string,
    options?: {
      resumeAction?: 'END_TURN' | 'MOVE_AFTER_JAIL_BAIL';
      pendingDiceTotal?: number;
      payAllRecipients?: { playerIds: string[]; amountPerPlayer: number };
    }
  ): boolean {
    const game = room.gameState;
    if (!game) return true;

    if (player.money >= amount) {
      player.money -= amount;
      if (options?.payAllRecipients) {
        for (const pid of options.payAllRecipients.playerIds) {
          const recipient = room.players.find((p) => p.id === pid && !p.isBankrupt);
          if (recipient) {
            recipient.money += options.payAllRecipients.amountPerPlayer;
          }
        }
      } else if (creditor) {
        creditor.money += amount;
      }
      return true;
    }

    // Số dư âm -> Chuyển vào trạng thái DEBT_RESOLUTION
    this.cancelRoomTimer(room.code);
    player.money -= amount;
    game.turnPhase = 'DEBT_RESOLUTION';
    game.debt = {
      debtorId: player.id,
      creditorId: creditor ? creditor.id : null,
      amountOwed: amount,
      reason,
      resumeAction: options?.resumeAction ?? 'END_TURN',
      pendingDiceTotal: options?.pendingDiceTotal,
      payAllRecipients: options?.payAllRecipients,
    };

    const creditorLabel = creditor ? creditor.name : 'Ngân hàng';
    game.statusMessage = `⚠️ ${player.name} đang âm ${Math.abs(player.money)} triệu (nợ ${creditorLabel})! Hãy bán nhà, thế chấp đất, giao dịch hoặc Tuyên bố Phá sản.`;
    this.pushLog(
      game,
      'debt',
      `${player.name} không đủ ${amount} triệu để ${reason} (số dư ${player.money}tr) — Chuyển sang trạng thái Xử lý Nợ.`,
      player
    );

    return false;
  }

  public settleDebt(
    room: GameRoom | undefined,
    playerId: string,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['DEBT_RESOLUTION']);
    if (!check.ok) return { response: check.response };

    const { room: validRoom, game, player } = check;
    const debt = game.debt;
    if (!debt || debt.debtorId !== player.id) {
      game.turnPhase = 'END_TURN';
      game.debt = null;
      return { response: { ok: true }, updated: true };
    }

    if (player.money < 0) {
      return {
        response: {
          ok: false,
          code: 'INSUFFICIENT_FUNDS',
          message: `Bạn vẫn đang âm ${Math.abs(player.money)} triệu! Hãy bán nhà, thế chấp đất hoặc giao dịch thêm.`,
        },
      };
    }

    // Chi trả khoản nợ đã giữ cho chủ nợ
    if (debt.payAllRecipients) {
      for (const pid of debt.payAllRecipients.playerIds) {
        const recipient = validRoom.players.find(
          (p) => p.id === pid && !p.isBankrupt
        );
        if (recipient) {
          recipient.money += debt.payAllRecipients.amountPerPlayer;
        }
      }
    } else if (debt.creditorId) {
      const creditor = validRoom.players.find((p) => p.id === debt.creditorId);
      if (creditor && !creditor.isBankrupt) {
        creditor.money += debt.amountOwed;
      }
    }

    game.debt = null;
    this.pushLog(
      game,
      'debt',
      `${player.name} đã thanh toán xong khoản nợ ${debt.amountOwed} triệu (số dư còn ${player.money}tr)!`,
      player
    );

    if (
      debt.resumeAction === 'MOVE_AFTER_JAIL_BAIL' &&
      debt.pendingDiceTotal
    ) {
      this.beginMove(validRoom, player, debt.pendingDiceTotal, true, onAsyncUpdate);
      return { response: { ok: true }, updated: true };
    }

    game.turnPhase = 'END_TURN';
    game.statusMessage = `${player.name} đã thoát nợ thành công! Có thể tiếp tục kết thúc lượt.`;
    return { response: { ok: true }, updated: true };
  }

  public declareBankruptcy(
    room: GameRoom | undefined,
    playerId: string
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['DEBT_RESOLUTION']);
    if (!check.ok) return { response: check.response };

    const { room: validRoom, game, player } = check;
    const debt = game.debt;
    if (!debt || debt.debtorId !== player.id) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn hiện không ở trạng thái xử lý nợ.',
        },
      };
    }

    this.cancelRoomTimer(validRoom.code);

    // Thanh lý toàn bộ nhà/khách sạn còn lại ở mức 50%
    let liquidatedHouseCash = 0;
    const ownedTileIds: number[] = [];
    for (const prop of Object.values(game.properties)) {
      if (prop.ownerId !== player.id) continue;
      ownedTileIds.push(prop.tileId);
      const tile = BOARD_TILES[prop.tileId];
      if (tile?.type === 'property' && prop.houses > 0) {
        liquidatedHouseCash += prop.houses * getHouseSellValue(tile);
        prop.houses = 0;
      }
    }

    const remainingCash = Math.max(0, player.money + debt.amountOwed);
    const totalLiquidatedCash = remainingCash + liquidatedHouseCash;

    const creditor = debt.creditorId
      ? validRoom.players.find(
          (p) => p.id === debt.creditorId && !p.isBankrupt
        )
      : null;

    if (creditor) {
      creditor.money += totalLiquidatedCash;
      creditor.getOutOfJailCards += player.getOutOfJailCards;
      for (const tid of ownedTileIds) {
        if (game.properties[tid]) {
          game.properties[tid].ownerId = creditor.id;
        }
      }
      this.pushLog(
        game,
        'bankrupt',
        `${player.name} tuyên bố PHÁ SẢN! Toàn bộ ${ownedTileIds.length} sổ đỏ và ${totalLiquidatedCash} triệu được chuyển cho ${creditor.name}.`,
        player
      );
    } else {
      // Nợ Ngân hàng (hoặc pay_all) -> trả toàn bộ sổ đỏ về vô chủ
      if (debt.payAllRecipients && totalLiquidatedCash > 0) {
        const aliveRecipients = debt.payAllRecipients.playerIds
          .map((id) => validRoom.players.find((p) => p.id === id && !p.isBankrupt))
          .filter((p): p is Player => Boolean(p));
        if (aliveRecipients.length > 0) {
          const share = Math.floor(totalLiquidatedCash / aliveRecipients.length);
          for (const rec of aliveRecipients) rec.money += share;
        }
      }

      for (const tid of ownedTileIds) {
        delete game.properties[tid];
      }
      this.pushLog(
        game,
        'bankrupt',
        `${player.name} tuyên bố PHÁ SẢN trước Ngân hàng! ${ownedTileIds.length} sổ đỏ được trả về vô chủ.`,
        player
      );
    }

    player.money = 0;
    player.isBankrupt = true;
    player.inJail = false;
    player.getOutOfJailCards = 0;

    game.debt = null;
    game.pendingTrade = null;
    game.pendingBuy = null;
    game.activeCard = null;
    game.lastRentPayment = null;
    game.doublesCount = 0;
    game.hasExtraTurn = false;

    const survivors = validRoom.players.filter((p) => !p.isBankrupt);
    if (survivors.length <= 1) {
      this.finishGame(validRoom, survivors[0] ?? null);
      return { response: { ok: true }, updated: true };
    }

    // Chuyển lượt sang người kế tiếp còn sống
    const totalOrder = game.turnOrder.length;
    for (let step = 1; step <= totalOrder; step += 1) {
      const idx = (game.currentTurnIndex + step) % totalOrder;
      const cand = validRoom.players.find((p) => p.id === game.turnOrder[idx]);
      if (cand && !cand.isBankrupt) {
        game.currentTurnIndex = idx;
        game.turnNumber += 1;
        game.turnPhase = 'WAITING_ROLL';
        game.statusMessage = `Lượt #${game.turnNumber}: Đến lượt của ${cand.name}.`;
        this.pushLog(
          game,
          'turn',
          `Lượt #${game.turnNumber}: Đến lượt của ${cand.name}.`,
          cand
        );
        break;
      }
    }

    return { response: { ok: true }, updated: true };
  }

  // ==========================================================================
  // Thẻ bài Cơ Hội / Khí Vận (CARD_EFFECT)
  // ==========================================================================
  public resolveCard(
    room: GameRoom | undefined,
    playerId: string,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['CARD_EFFECT']);
    if (!check.ok) return { response: check.response };

    const { room: validRoom, game, player } = check;
    const activeCard = game.activeCard;
    if (!activeCard) {
      game.turnPhase = 'END_TURN';
      return { response: { ok: true }, updated: true };
    }

    const { card } = activeCard;
    game.activeCard = null;
    const effect = card.effect;

    switch (effect.kind) {
      case 'collect': {
        player.money += effect.amount;
        game.turnPhase = 'END_TURN';
        game.statusMessage = `${player.name} nhận +${effect.amount} triệu từ thẻ "${card.title}".`;
        this.pushLog(
          game,
          'card',
          `${player.name} nhận +${effect.amount} triệu (${card.title}).`,
          player
        );
        break;
      }

      case 'pay': {
        const paidImmediately = this.chargePlayer(
          validRoom,
          player,
          effect.amount,
          null,
          card.title
        );
        if (paidImmediately) {
          this.pushLog(
            game,
            'card',
            `${player.name} trả ${effect.amount} triệu (${card.title}).`,
            player
          );
          game.turnPhase = 'END_TURN';
          game.statusMessage = `${player.name} đã trả ${effect.amount} triệu (${card.title}).`;
        }
        break;
      }

      case 'collect_from_all': {
        const others = validRoom.players.filter(
          (p) => p.id !== player.id && !p.isBankrupt
        );
        let totalCollected = 0;
        for (const other of others) {
          const paid = Math.min(Math.max(0, other.money), effect.amountPerPlayer);
          other.money -= paid;
          player.money += paid;
          totalCollected += paid;
        }
        game.turnPhase = 'END_TURN';
        game.statusMessage = `${player.name} thu tổng cộng +${totalCollected} triệu từ mọi người chơi!`;
        this.pushLog(
          game,
          'card',
          `${player.name} nhận tổng cộng +${totalCollected} triệu (${effect.amountPerPlayer}tr/người).`,
          player
        );
        break;
      }

      case 'pay_all': {
        const others = validRoom.players.filter(
          (p) => p.id !== player.id && !p.isBankrupt
        );
        const totalDue = others.length * effect.amountPerPlayer;
        if (totalDue === 0) {
          game.turnPhase = 'END_TURN';
          break;
        }
        const paidImmediately = this.chargePlayer(
          validRoom,
          player,
          totalDue,
          null,
          card.title,
          {
            payAllRecipients: {
              playerIds: others.map((o) => o.id),
              amountPerPlayer: effect.amountPerPlayer,
            },
          }
        );
        if (paidImmediately) {
          this.pushLog(
            game,
            'card',
            `${player.name} chi trả ${effect.amountPerPlayer} triệu cho mỗi người chơi khác (tổng ${totalDue} triệu).`,
            player
          );
          game.turnPhase = 'END_TURN';
          game.statusMessage = `${player.name} đã chi trả tổng cộng ${totalDue} triệu cho cả bàn.`;
        }
        break;
      }

      case 'repairs': {
        let houses = 0;
        let hotels = 0;
        for (const prop of Object.values(game.properties)) {
          if (prop.ownerId === player.id) {
            if (prop.houses === 5) hotels += 1;
            else houses += prop.houses;
          }
        }
        const totalCost = houses * effect.perHouse + hotels * effect.perHotel;
        if (totalCost > 0) {
          const paidImmediately = this.chargePlayer(
            validRoom,
            player,
            totalCost,
            null,
            `phí tu sửa (${houses} nhà, ${hotels} khách sạn)`
          );
          if (paidImmediately) {
            this.pushLog(
              game,
              'card',
              `${player.name} trả ${totalCost} triệu phí tu sửa (${houses} nhà, ${hotels} khách sạn).`,
              player
            );
            game.turnPhase = 'END_TURN';
            game.statusMessage = `${player.name} đã trả ${totalCost} triệu phí tu sửa.`;
          }
        } else {
          game.turnPhase = 'END_TURN';
          game.statusMessage = `${player.name} chưa xây nhà/khách sạn nào nên không mất phí tu sửa.`;
          this.pushLog(
            game,
            'card',
            `${player.name} không có nhà/khách sạn nào — miễn phí tu sửa (0 triệu).`,
            player
          );
        }
        break;
      }

      case 'get_out_of_jail_free': {
        player.getOutOfJailCards += 1;
        game.turnPhase = 'END_TURN';
        game.statusMessage = `${player.name} nhận được 1 Thẻ Ra Tù Miễn Phí!`;
        this.pushLog(
          game,
          'card',
          `${player.name} cất giữ Thẻ Ra Tù Miễn Phí (hiện có ${player.getOutOfJailCards} thẻ).`,
          player
        );
        break;
      }

      case 'go_to_jail': {
        this.sendPlayerToJail(validRoom, player, `thẻ "${card.title}"`);
        break;
      }

      case 'move_to': {
        const boardSize = GAME_CONFIG.BOARD_SIZE;
        const steps =
          effect.tileId === player.position
            ? 0
            : (effect.tileId - player.position + boardSize) % boardSize;
        if (steps === 0) {
          this.resolveLanding(validRoom, player, onAsyncUpdate);
        } else {
          this.beginMove(
            validRoom,
            player,
            steps,
            effect.collectGoIfPassed,
            onAsyncUpdate
          );
        }
        break;
      }

      case 'move_relative': {
        this.beginMove(
          validRoom,
          player,
          effect.steps,
          effect.steps > 0,
          onAsyncUpdate
        );
        break;
      }

      case 'move_nearest': {
        const targets =
          effect.targetType === 'station' ? [5, 15, 25, 35] : [12, 28];
        const boardSize = GAME_CONFIG.BOARD_SIZE;
        let bestSteps: number = boardSize;
        for (const targetId of targets) {
          const dist = (targetId - player.position + boardSize) % boardSize;
          if (dist > 0 && dist < bestSteps) {
            bestSteps = dist;
          }
        }
        game.specialRentMultiplier = effect.rentMultiplier ?? null;
        this.beginMove(validRoom, player, bestSteps, true, onAsyncUpdate);
        break;
      }
    }

    return { response: { ok: true }, updated: true };
  }

  public endTurn(
    room: GameRoom | undefined,
    playerId: string
  ): { response: SimpleActionResponse; updated?: boolean } {
    const check = this.validateTurn(room, playerId, ['END_TURN', 'PAY_RENT']);
    if (!check.ok) return { response: check.response };

    const { room: validRoom, game, player } = check;
    this.cancelRoomTimer(validRoom.code);

    game.pendingBuy = null;
    game.activeCard = null;
    game.lastRentPayment = null;
    game.specialRentMultiplier = null;

    if (game.hasExtraTurn && !player.inJail && !player.isBankrupt) {
      game.hasExtraTurn = false;
      game.turnPhase = 'WAITING_ROLL';
      game.statusMessage = `${player.name} tung được đôi! Hãy tung xúc xắc tiếp.`;
      this.pushLog(
        game,
        'turn',
        `${player.name} tiếp tục tung xúc xắc (lượt thưởng do tung đôi).`,
        player
      );
      return { response: { ok: true }, updated: true };
    }

    game.doublesCount = 0;
    game.hasExtraTurn = false;

    const totalOrder = game.turnOrder.length;
    let nextIndex = game.currentTurnIndex;
    let nextPlayer: Player | null = null;

    for (let step = 1; step <= totalOrder; step += 1) {
      const candidateIdx = (game.currentTurnIndex + step) % totalOrder;
      const candidateId = game.turnOrder[candidateIdx];
      const candidate = validRoom.players.find((p) => p.id === candidateId);
      if (candidate && !candidate.isBankrupt) {
        nextIndex = candidateIdx;
        nextPlayer = candidate;
        break;
      }
    }

    if (!nextPlayer) {
      this.finishGame(validRoom, null);
      return { response: { ok: true }, updated: true };
    }

    game.currentTurnIndex = nextIndex;
    game.turnNumber += 1;
    game.turnPhase = 'WAITING_ROLL';
    game.statusMessage = nextPlayer.inJail
      ? `Lượt #${game.turnNumber}: ${nextPlayer.name} đang ở Nhà Tù — chọn tung đôi, nộp phạt 50tr hoặc dùng thẻ Ra Tù.`
      : `Lượt #${game.turnNumber}: Đến lượt của ${nextPlayer.name}. Hãy tung xúc xắc!`;

    this.pushLog(
      game,
      'turn',
      `Lượt #${game.turnNumber}: Đến lượt của ${nextPlayer.name}.`,
      nextPlayer
    );

    return { response: { ok: true }, updated: true };
  }

  // ==========================================================================
  // Các hàm nghiệp vụ nội bộ
  // ==========================================================================
  private ownsFullColorGroup(
    game: GameState,
    ownerId: string,
    colorGroup: PropertyColorGroup
  ): boolean {
    const groupTiles = getColorGroupTiles(colorGroup);
    return groupTiles.every(
      (t) => game.properties[t.id]?.ownerId === ownerId
    );
  }

  private calculateRent(
    game: GameState,
    tile: Extract<BoardTile, { type: 'property' | 'station' | 'utility' }>,
    ownership: PropertyOwnershipState
  ): { amount: number; detail: string } {
    if (tile.type === 'property') {
      if (ownership.houses > 0) {
        const level = Math.min(ownership.houses, 5);
        return {
          amount: tile.rent[level],
          detail: level === 5 ? 'Khách sạn' : `${level} nhà`,
        };
      }

      if (this.ownsFullColorGroup(game, ownership.ownerId, tile.colorGroup)) {
        const groupName = COLOR_GROUP_META[tile.colorGroup].name;
        return {
          amount: tile.rent[0] * 2,
          detail: `Đủ bộ màu ${groupName} (×2 tiền thuê)`,
        };
      }

      return {
        amount: tile.rent[0],
        detail: 'Đất trống',
      };
    }

    if (tile.type === 'station') {
      const stationIds = [5, 15, 25, 35];
      const ownedCount = stationIds.filter(
        (id) =>
          game.properties[id]?.ownerId === ownership.ownerId &&
          !game.properties[id]?.isMortgaged
      ).length;
      const safeCount = Math.max(1, Math.min(ownedCount, 4));
      const baseRent = tile.rentByOwned[safeCount - 1];

      if (game.specialRentMultiplier && game.specialRentMultiplier > 1) {
        return {
          amount: baseRent * game.specialRentMultiplier,
          detail: `${safeCount} Bến xe × ${game.specialRentMultiplier} (Thẻ Cơ Hội)`,
        };
      }

      return {
        amount: baseRent,
        detail: `Sở hữu ${safeCount} Bến xe`,
      };
    }

    const utilityIds = [12, 28];
    const ownedUtilities = utilityIds.filter(
      (id) =>
        game.properties[id]?.ownerId === ownership.ownerId &&
        !game.properties[id]?.isMortgaged
    ).length;

    if (game.specialRentMultiplier && game.specialRentMultiplier >= 10) {
      const d1 = crypto.randomInt(1, 7);
      const d2 = crypto.randomInt(1, 7);
      const rollTotal = d1 + d2;
      game.lastDice = {
        die1: d1,
        die2: d2,
        total: rollTotal,
        isDouble: d1 === d2,
        rollId: crypto.randomUUID(),
      };
      return {
        amount: rollTotal * game.specialRentMultiplier,
        detail: `Thẻ Cơ Hội: tung ${d1}+${d2}=${rollTotal} × ${game.specialRentMultiplier}`,
      };
    }

    const safeCount = Math.max(1, Math.min(ownedUtilities, 2));
    const multiplier = tile.rentMultipliers[safeCount - 1];
    const diceTotal = game.lastDice?.total ?? 7;

    return {
      amount: diceTotal * multiplier,
      detail: `${safeCount} Công ty tiện ích (${diceTotal} điểm × ${multiplier})`,
    };
  }

  private drawCard(game: GameState, deckType: CardDeckType): GameCard {
    const isChance = deckType === 'chance';
    const deck = isChance ? game.chanceDeck : game.communityChestDeck;
    const sourceCards = isChance ? CHANCE_CARDS : COMMUNITY_CHEST_CARDS;
    const cardMap = isChance ? CHANCE_MAP : CHEST_MAP;

    if (deck.length === 0) {
      deck.push(...shuffleArray(sourceCards.map((c) => c.id)));
    }

    const cardId = deck.shift()!;
    const card = cardMap.get(cardId) ?? sourceCards[0];

    if (card.effect.kind !== 'get_out_of_jail_free') {
      deck.push(card.id);
    }

    return card;
  }

  private sendPlayerToJail(
    room: GameRoom,
    player: Player,
    reason: string
  ): void {
    const game = room.gameState;
    if (!game) return;

    const from = player.position;
    player.position = GAME_CONFIG.JAIL_TILE_ID;
    player.inJail = true;
    player.jailTurns = 0;

    game.doublesCount = 0;
    game.hasExtraTurn = false;
    game.pendingBuy = null;
    game.activeCard = null;
    game.lastMove = {
      moveId: crypto.randomUUID(),
      playerId: player.id,
      from,
      to: GAME_CONFIG.JAIL_TILE_ID,
      steps: 0,
      passedGo: false,
    };
    game.turnPhase = 'END_TURN';
    game.statusMessage = `${player.name} bị đưa thẳng vào Nhà Tù (${reason})!`;

    this.pushLog(
      game,
      'jail',
      `${player.name} bị đưa thẳng vào Nhà Tù do ${reason}.`,
      player
    );
  }

  private finishGame(room: GameRoom, winner: Player | null): void {
    this.cancelRoomTimer(room.code);
    room.status = 'finished';
    if (room.gameState) {
      room.gameState.winnerId = winner?.id ?? null;
      room.gameState.turnPhase = 'END_TURN';
      room.gameState.pendingBuy = null;
      room.gameState.activeCard = null;
      room.gameState.auction = null;
      room.gameState.pendingTrade = null;
      room.gameState.debt = null;
      room.gameState.statusMessage = winner
        ? `🏆 Chúc mừng ${winner.name} đã trở thành Tỷ Phú chiến thắng ván đấu!`
        : 'Ván đấu đã kết thúc.';
      this.pushLog(
        room.gameState,
        'system',
        room.gameState.statusMessage,
        winner ?? undefined
      );
    }
  }
}
