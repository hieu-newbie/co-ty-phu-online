// ============================================================================
// Cờ Tỷ Phú Online 40 Ô (Chủ đề Việt Nam) - Kiểu dữ liệu dùng chung (Shared)
// ============================================================================

export type TileType =
  | 'go'
  | 'property'
  | 'station'
  | 'utility'
  | 'chance'
  | 'community_chest'
  | 'tax'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export type PropertyColorGroup =
  | 'brown'
  | 'light_blue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'dark_blue';

export interface BaseTile {
  id: number; // 0..39 theo chiều kim đồng hồ chuẩn quốc tế
  name: string;
  shortName: string;
  region?: string;
  type: TileType;
  description?: string;
}

export interface CornerTile extends BaseTile {
  type: 'go' | 'jail' | 'free_parking' | 'go_to_jail';
  passBonus?: number; // Chỉ áp dụng cho ô BẮT ĐẦU (GO)
}

export interface PropertyTile extends BaseTile {
  type: 'property';
  colorGroup: PropertyColorGroup;
  price: number;
  /** Tiền thuê theo số công trình: [đất trống, 1 nhà, 2 nhà, 3 nhà, 4 nhà, khách sạn] */
  rent: [number, number, number, number, number, number];
  houseCost: number;
  mortgageValue: number;
}

export interface StationTile extends BaseTile {
  type: 'station';
  price: number;
  /** Tiền thuê theo số bến xe đang sở hữu: [1 bến, 2 bến, 3 bến, 4 bến] */
  rentByOwned: [number, number, number, number];
  mortgageValue: number;
}

export interface UtilityTile extends BaseTile {
  type: 'utility';
  utilityKind: 'electric' | 'water';
  price: number;
  /** Hệ số nhân với tổng điểm 2 xúc xắc: [sở hữu 1 công ty, sở hữu 2 công ty] */
  rentMultipliers: [number, number];
  mortgageValue: number;
}

export interface CardDrawTile extends BaseTile {
  type: 'chance' | 'community_chest';
}

export interface TaxTile extends BaseTile {
  type: 'tax';
  taxAmount: number;
}

export type BoardTile =
  | CornerTile
  | PropertyTile
  | StationTile
  | UtilityTile
  | CardDrawTile
  | TaxTile;

export type BuyableTile = PropertyTile | StationTile | UtilityTile;

// ============================================================================
// Thẻ bài Cơ Hội (Chance) & Khí Vận (Community Chest)
// ============================================================================

export type CardDeckType = 'chance' | 'community_chest';

export type CardEffect =
  | { kind: 'move_to'; tileId: number; collectGoIfPassed: boolean }
  | { kind: 'move_relative'; steps: number }
  | { kind: 'move_nearest'; targetType: 'station' | 'utility'; rentMultiplier?: number }
  | { kind: 'collect'; amount: number }
  | { kind: 'pay'; amount: number }
  | { kind: 'collect_from_all'; amountPerPlayer: number }
  | { kind: 'pay_all'; amountPerPlayer: number }
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'go_to_jail' }
  | { kind: 'get_out_of_jail_free' };

export interface GameCard {
  id: string;
  deck: CardDeckType;
  title: string;
  description: string;
  effect: CardEffect;
}

// ============================================================================
// Quân cờ & Màu sắc người chơi (6 lựa chọn)
// ============================================================================

export type PlayerTokenId =
  | 'xe-may'
  | 'non-la'
  | 'thuyen-rong'
  | 'vuong-mien'
  | 'den-long'
  | 'mu-ty-phu';

export interface PlayerTokenOption {
  id: PlayerTokenId;
  name: string;
  icon: string;
  color: string;
  colorName: string;
  bgSoft: string;
  borderColor: string;
}

// ============================================================================
// Trạng thái Người chơi, Phòng chơi & Máy trạng thái Ván đấu (Đợt 2 & 3)
// ============================================================================

export interface Player {
  id: string;
  name: string;
  tokenId: PlayerTokenId;
  color: string;
  isHost: boolean;
  isBot: boolean;
  isConnected: boolean;
  joinedAt: number;
  // Trạng thái bàn cờ
  money: number;
  position: number;
  inJail: boolean;
  jailTurns: number; // Số lượt đã thử tung đôi trong tù (0..3)
  getOutOfJailCards: number;
  isBankrupt: boolean;
}

export interface ChatMessage {
  id: string;
  roomCode: string;
  senderId: string | null; // null = thông báo hệ thống
  senderName: string;
  senderColor?: string;
  senderIcon?: string;
  text: string;
  type: 'user' | 'system';
  timestamp: number;
}

export interface PropertyOwnershipState {
  tileId: number;
  ownerId: string;
  houses: number; // 0..4 là nhà, 5 là khách sạn
  isMortgaged: boolean;
}

export type TurnPhase =
  | 'WAITING_ROLL'
  | 'MOVING'
  | 'DECISION_BUY'
  | 'AUCTION'
  | 'CARD_EFFECT'
  | 'PAY_RENT'
  | 'DEBT_RESOLUTION'
  | 'END_TURN';

export type GameLogType =
  | 'turn'
  | 'dice'
  | 'move'
  | 'buy'
  | 'rent'
  | 'card'
  | 'tax'
  | 'jail'
  | 'build'
  | 'mortgage'
  | 'auction'
  | 'trade'
  | 'debt'
  | 'bankrupt'
  | 'system';

export interface GameLogEntry {
  id: string;
  type: GameLogType;
  text: string;
  playerId?: string;
  playerColor?: string;
  playerIcon?: string;
  timestamp: number;
}

export interface DiceRollResult {
  die1: number;
  die2: number;
  total: number;
  isDouble: boolean;
  rollId: string;
}

export interface MoveInfo {
  moveId: string;
  playerId: string;
  from: number;
  to: number;
  steps: number; // dương = tiến, âm = lùi
  passedGo: boolean;
}

export interface PendingBuyInfo {
  tileId: number;
  price: number;
}

export interface ActiveCardInfo {
  card: GameCard;
  drawnByPlayerId: string;
}

export interface RentPaymentInfo {
  fromPlayerId: string;
  toPlayerId: string;
  tileId: number;
  amount: number;
  detail: string;
}

// Đợt 3: Đấu giá thời gian thực
export interface AuctionBidEntry {
  playerId: string;
  playerName: string;
  amount: number;
  timestamp: number;
}

export interface AuctionState {
  auctionId: string;
  tileId: number;
  originalPrice: number;
  startingBid: number;
  currentBid: number;
  highestBidderId: string | null;
  passedPlayerIds: string[];
  endsAt: number;
  serverNow: number;
  durationMs: number;
  bidHistory: AuctionBidEntry[];
}

// Đợt 3: Giao dịch / Trao đổi tài sản giữa 2 người chơi
export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offeredTileIds: number[];
  offeredMoney: number;
  offeredJailCards: number;
  requestedTileIds: number[];
  requestedMoney: number;
  requestedJailCards: number;
  createdAt: number;
}

// Đợt 3: Xử lý nợ khi số dư âm
export interface DebtState {
  debtorId: string;
  creditorId: string | null; // null = Ngân hàng
  amountOwed: number;
  reason: string;
  resumeAction: 'END_TURN' | 'MOVE_AFTER_JAIL_BAIL';
  pendingDiceTotal?: number;
  payAllRecipients?: { playerIds: string[]; amountPerPlayer: number };
}

export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface GameState {
  startedAt: number;
  turnOrder: string[];
  currentTurnIndex: number;
  turnNumber: number;
  turnPhase: TurnPhase;
  doublesCount: number; // Số lần tung đôi liên tiếp trong lượt hiện tại (0..3)
  hasExtraTurn: boolean; // Có được tung thêm lượt do tung đôi không
  lastDice: DiceRollResult | null;
  lastMove: MoveInfo | null;
  pendingBuy: PendingBuyInfo | null;
  activeCard: ActiveCardInfo | null;
  lastRentPayment: RentPaymentInfo | null;
  auction: AuctionState | null;
  pendingTrade: TradeOffer | null;
  debt: DebtState | null;
  /** Hệ số thuê đặc biệt khi dịch chuyển bằng thẻ Cơ Hội (VD: 2x bến xe, 10x điện/nước) */
  specialRentMultiplier: number | null;
  statusMessage: string;
  winnerId: string | null;
  properties: Record<number, PropertyOwnershipState>;
  chanceDeck: string[];
  communityChestDeck: string[];
  logs: GameLogEntry[];
}

export interface GameRoom {
  code: string;
  status: RoomStatus;
  maxPlayers: number;
  minPlayers: number;
  createdAt: number;
  players: Player[];
  chatMessages: ChatMessage[];
  gameState: GameState | null;
}

// ============================================================================
// Hợp đồng sự kiện Socket.IO (Client <-> Server)
// ============================================================================

export type RoomErrorCode =
  | 'INVALID_NAME'
  | 'INVALID_ROOM_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'SESSION_EXPIRED'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'TOKEN_TAKEN'
  | 'INVALID_MESSAGE'
  | 'NOT_YOUR_TURN'
  | 'INVALID_PHASE'
  | 'INSUFFICIENT_FUNDS'
  | 'INVALID_ACTION'
  | 'UNKNOWN_ERROR';

export interface RoomActionError {
  ok: false;
  code: RoomErrorCode;
  message: string;
}

export interface RoomActionSuccess {
  ok: true;
  room: GameRoom;
  playerId: string;
  notice?: string;
}

export type RoomActionResponse = RoomActionSuccess | RoomActionError;

export interface SimpleActionResponse {
  ok: boolean;
  code?: RoomErrorCode;
  message?: string;
}

export interface CreateRoomPayload {
  playerName: string;
  tokenId: PlayerTokenId;
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
  tokenId: PlayerTokenId;
}

export interface ReconnectRoomPayload {
  roomCode: string;
  playerId: string;
}

export interface SelectTokenPayload {
  roomCode: string;
  playerId: string;
  tokenId: PlayerTokenId;
}

export interface SendChatPayload {
  roomCode: string;
  playerId: string;
  text: string;
}

export interface RoomControlPayload {
  roomCode: string;
  playerId: string;
}

export interface RemoveBotPayload extends RoomControlPayload {
  botId: string;
}

export interface PropertyActionPayload extends RoomControlPayload {
  tileId: number;
}

export interface AuctionBidPayload extends RoomControlPayload {
  amount: number;
}

export interface ProposeTradePayload extends RoomControlPayload {
  toPlayerId: string;
  offeredTileIds: number[];
  offeredMoney: number;
  offeredJailCards: number;
  requestedTileIds: number[];
  requestedMoney: number;
  requestedJailCards: number;
}

export interface RespondTradePayload extends RoomControlPayload {
  tradeId: string;
  accept: boolean;
}

export interface ClientToServerEvents {
  // Đợt 1: Phòng chơi & Lobby
  'room:create': (
    payload: CreateRoomPayload,
    callback: (response: RoomActionResponse) => void
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    callback: (response: RoomActionResponse) => void
  ) => void;
  'room:reconnect': (
    payload: ReconnectRoomPayload,
    callback: (response: RoomActionResponse) => void
  ) => void;
  'room:leave': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'room:selectToken': (
    payload: SelectTokenPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'room:chat': (
    payload: SendChatPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'room:start': (
    payload: RoomControlPayload,
    callback: (response: SimpleActionResponse) => void
  ) => void;
  'room:playAgain': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'room:addBot': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'room:removeBot': (
    payload: RemoveBotPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;

  // Đợt 2: Core Game Engine
  'game:rollDice': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:payJailBail': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:useJailCard': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:buyProperty': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:skipProperty': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:resolveCard': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:endTurn': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;

  // Đợt 3: Luật nâng cao & Tương tác tài sản
  'game:buildHouse': (
    payload: PropertyActionPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:sellHouse': (
    payload: PropertyActionPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:mortgageProperty': (
    payload: PropertyActionPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:unmortgageProperty': (
    payload: PropertyActionPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:auctionBid': (
    payload: AuctionBidPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:auctionPass': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:proposeTrade': (
    payload: ProposeTradePayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:respondTrade': (
    payload: RespondTradePayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:cancelTrade': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:settleDebt': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
  'game:declareBankruptcy': (
    payload: RoomControlPayload,
    callback?: (response: SimpleActionResponse) => void
  ) => void;
}

export interface ServerToClientEvents {
  'room:updated': (room: GameRoom) => void;
  'room:chatMessage': (message: ChatMessage) => void;
  'game:started': (room: GameRoom) => void;
}
