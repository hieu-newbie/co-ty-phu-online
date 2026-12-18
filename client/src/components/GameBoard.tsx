import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  Coins,
  Crown,
  Dices,
  Flag,
  Gavel,
  Handshake,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageCircle,
  ScrollText,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  GAME_CONFIG,
  formatMoney,
  getTokenOption,
} from '@shared/boardData';
import type { BoardTile, GameRoom, Player, TurnPhase } from '@shared/types';
import { soundEngine } from '../lib/sound';
import { AssetManagerContent, AssetManagerModal } from './AssetManagerModal';
import { AuctionModal } from './AuctionModal';
import { DiceDisplay } from './DiceDisplay';
import { GameLogPanel } from './GameLogPanel';
import { LobbyChat } from './LobbyChat';
import {
  TitleDeedModal,
  type PropertyManagementCallbacks,
} from './TitleDeedModal';
import {
  TradeCreateModal,
  TradeIncomingModal,
  type TradeDraftPayload,
} from './TradeModal';
import { VictoryModal } from './VictoryModal';

export interface GameActions extends PropertyManagementCallbacks {
  onRollDice: () => void;
  onPayJailBail: () => void;
  onUseJailCard: () => void;
  onBuyProperty: () => void;
  onSkipProperty: () => void;
  onResolveCard: () => void;
  onEndTurn: () => void;
  onAuctionBid: (amount: number) => void;
  onAuctionPass: () => void;
  onProposeTrade: (draft: TradeDraftPayload) => void;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
  onCancelTrade: () => void;
  onSettleDebt: () => void;
  onDeclareBankruptcy: () => void;
  onPlayAgain: () => void;
}

interface GameBoardProps {
  room: GameRoom;
  currentPlayerId: string;
  isConnected: boolean;
  soundEnabled: boolean;
  errorMessage: string | null;
  actions: GameActions;
  onToggleSound: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
}

type MobileNavTab = 'board' | 'assets' | 'trade' | 'social';

function getTileGridPosition(tileId: number): {
  row: number;
  col: number;
  side: 'corner' | 'bottom' | 'left' | 'top' | 'right';
} {
  if (tileId === 0) return { row: 11, col: 11, side: 'corner' };
  if (tileId > 0 && tileId < 10) return { row: 11, col: 11 - tileId, side: 'bottom' };
  if (tileId === 10) return { row: 11, col: 1, side: 'corner' };
  if (tileId > 10 && tileId < 20) return { row: 11 - (tileId - 10), col: 1, side: 'left' };
  if (tileId === 20) return { row: 1, col: 1, side: 'corner' };
  if (tileId > 20 && tileId < 30) return { row: 1, col: tileId - 20 + 1, side: 'top' };
  if (tileId === 30) return { row: 1, col: 11, side: 'corner' };
  return { row: tileId - 30 + 1, col: 11, side: 'right' };
}

function getTileIcon(tile: BoardTile): string {
  switch (tile.type) {
    case 'go':
      return '🏁';
    case 'jail':
      return '⛓️';
    case 'free_parking':
      return '🅿️';
    case 'go_to_jail':
      return '🚓';
    case 'station':
      return '🚌';
    case 'utility':
      return tile.utilityKind === 'electric' ? '⚡' : '💧';
    case 'chance':
      return '❓';
    case 'community_chest':
      return '🎁';
    case 'tax':
      return '💸';
    default:
      return '';
  }
}

function getPhaseLabel(phase: TurnPhase): string {
  switch (phase) {
    case 'WAITING_ROLL':
      return 'Chờ tung xúc xắc';
    case 'MOVING':
      return 'Đang di chuyển';
    case 'DECISION_BUY':
      return 'Quyết định mua đất';
    case 'AUCTION':
      return 'Đang đấu giá trực tiếp';
    case 'CARD_EFFECT':
      return 'Rút thẻ sự kiện';
    case 'PAY_RENT':
      return 'Thanh toán tiền thuê';
    case 'DEBT_RESOLUTION':
      return 'Đang xử lý nợ';
    case 'END_TURN':
      return 'Kết thúc lượt';
  }
}

export function GameBoard({
  room,
  currentPlayerId,
  isConnected,
  soundEnabled,
  errorMessage,
  actions,
  onToggleSound,
  onSendChat,
  onLeaveRoom,
}: GameBoardProps) {
  const game = room.gameState!;
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
  const [showAssetManager, setShowAssetManager] = useState(false);
  const [tradeModalPartnerId, setTradeModalPartnerId] = useState<string | null>(null);
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);

  // Điều hướng Bottom Navigation 4 tab cho Mobile (< lg)
  const [mobileNav, setMobileNav] = useState<MobileNavTab>('board');
  const [mobileSocialSubTab, setMobileSocialSubTab] = useState<'log' | 'chat'>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const [isRollingAnim, setIsRollingAnim] = useState(false);
  const [animPosition, setAnimPosition] = useState<{
    playerId: string;
    tileId: number;
    stepTick: number;
  } | null>(null);

  // Theo dõi tin nhắn chat mới để hiện chấm đỏ trên tab "Nhật ký & Chat" ở mobile
  const lastSeenChatCountRef = useRef<number>(room.chatMessages.length);
  useEffect(() => {
    const currentLen = room.chatMessages.length;
    if (currentLen > lastSeenChatCountRef.current) {
      const added = room.chatMessages.slice(lastSeenChatCountRef.current);
      const newFromOthers = added.filter(
        (m) => m.type === 'user' && m.senderId !== currentPlayerId
      );
      if (newFromOthers.length > 0 && !(mobileNav === 'social' && mobileSocialSubTab === 'chat')) {
        setUnreadChatCount((prev) => prev + newFromOthers.length);
      }
    }
    lastSeenChatCountRef.current = currentLen;
  }, [room.chatMessages, currentPlayerId, mobileNav, mobileSocialSubTab]);

  // Xóa chấm đỏ khi mở tab Nhật ký -> Chat
  useEffect(() => {
    if (mobileNav === 'social' && mobileSocialSubTab === 'chat') {
      setUnreadChatCount(0);
    }
  }, [mobileNav, mobileSocialSubTab]);

  useEffect(() => {
    if (game.turnPhase !== 'DEBT_RESOLUTION') {
      setConfirmBankrupt(false);
    }
  }, [game.turnPhase]);

  // Hoạt ảnh bước nhảy từng ô + âm thanh bước đi Web Audio
  const lastAnimatedMoveIdRef = useRef<string | null>(game.lastMove?.moveId ?? null);
  useEffect(() => {
    const move = game.lastMove;
    if (!move || move.moveId === lastAnimatedMoveIdRef.current) return;
    lastAnimatedMoveIdRef.current = move.moveId;

    const totalSteps = Math.abs(move.steps);
    if (totalSteps === 0) {
      setAnimPosition(null);
      return;
    }

    const direction = move.steps > 0 ? 1 : -1;
    const stepDelay = Math.max(46, Math.min(88, Math.floor(600 / totalSteps)));
    let currentStep = 0;

    setAnimPosition({ playerId: move.playerId, tileId: move.from, stepTick: 0 });

    const interval = setInterval(() => {
      currentStep += 1;
      const nextPos =
        (((move.from + direction * currentStep) % GAME_CONFIG.BOARD_SIZE) +
          GAME_CONFIG.BOARD_SIZE) %
        GAME_CONFIG.BOARD_SIZE;
      setAnimPosition({
        playerId: move.playerId,
        tileId: nextPos,
        stepTick: currentStep,
      });
      soundEngine.playStep(currentStep);

      if (currentStep >= totalSteps) {
        clearInterval(interval);
        setTimeout(() => setAnimPosition(null), 160);
      }
    }, stepDelay);

    return () => clearInterval(interval);
  }, [game.lastMove]);

  // Hoạt ảnh lắc xúc xắc + âm thanh xúc xắc
  const lastRollIdRef = useRef<string | null>(game.lastDice?.rollId ?? null);
  useEffect(() => {
    const rollId = game.lastDice?.rollId ?? null;
    if (!rollId || rollId === lastRollIdRef.current) return;
    lastRollIdRef.current = rollId;
    soundEngine.playDiceRoll();
    setIsRollingAnim(true);
    const timer = setTimeout(() => setIsRollingAnim(false), 520);
    return () => clearTimeout(timer);
  }, [game.lastDice?.rollId]);

  // Kích hoạt âm thanh theo từng sự kiện mới trong Game Log
  const lastSoundLogIdRef = useRef<string | null>(
    game.logs[game.logs.length - 1]?.id ?? null
  );
  useEffect(() => {
    if (game.logs.length === 0) return;
    const latest = game.logs[game.logs.length - 1];
    if (latest.id === lastSoundLogIdRef.current) return;
    lastSoundLogIdRef.current = latest.id;

    switch (latest.type) {
      case 'buy':
      case 'build':
      case 'trade':
      case 'mortgage':
        soundEngine.playCashDing();
        break;
      case 'card':
        soundEngine.playCardDraw();
        break;
      case 'jail':
      case 'debt':
      case 'bankrupt':
        soundEngine.playJail();
        break;
      case 'rent':
      case 'tax':
        soundEngine.playPayMoney();
        break;
      case 'auction':
        if (latest.text.includes('thắng đấu giá')) {
          soundEngine.playCashDing();
        } else if (latest.text.includes('trả giá')) {
          soundEngine.playAuctionBid();
        }
        break;
      default:
        break;
    }
  }, [game.logs]);

  // Âm thanh chiến thắng khi kết thúc ván
  const prevStatusRef = useRef(room.status);
  useEffect(() => {
    if (prevStatusRef.current !== 'finished' && room.status === 'finished') {
      soundEngine.playVictory();
    }
    prevStatusRef.current = room.status;
  }, [room.status]);

  const activePlayerId = game.turnOrder[game.currentTurnIndex] ?? room.players[0]?.id;
  const activePlayer = room.players.find((p) => p.id === activePlayerId) ?? null;
  const me = room.players.find((p) => p.id === currentPlayerId) ?? null;
  const isMyTurn =
    room.status === 'playing' &&
    activePlayer?.id === currentPlayerId &&
    !me?.isBankrupt;
  const isDebtorMe = Boolean(
    me &&
      game.turnPhase === 'DEBT_RESOLUTION' &&
      game.debt?.debtorId === me.id
  );
  const canOpenTrade =
    room.status === 'playing' &&
    Boolean(me && !me.isBankrupt) &&
    game.turnPhase !== 'MOVING' &&
    game.turnPhase !== 'AUCTION' &&
    !game.pendingTrade &&
    room.players.filter((p) => !p.isBankrupt && p.id !== me?.id).length > 0;

  const myOwnedCount = useMemo(
    () =>
      Object.values(game.properties).filter((p) => p.ownerId === currentPlayerId)
        .length,
    [game.properties, currentPlayerId]
  );

  const playersById = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  const getVisualPosition = (player: Player): number => {
    if (animPosition && animPosition.playerId === player.id) {
      return animPosition.tileId;
    }
    return player.position;
  };

  const selectedTile =
    selectedTileId !== null ? BOARD_TILES[selectedTileId] ?? null : null;
  const selectedOwnership =
    selectedTileId !== null ? game.properties[selectedTileId] : undefined;
  const selectedOwner = selectedOwnership
    ? playersById.get(selectedOwnership.ownerId)
    : undefined;

  const pendingBuyTile = game.pendingBuy
    ? BOARD_TILES[game.pendingBuy.tileId] ?? null
    : null;
  const canAffordPendingBuy = Boolean(
    me && game.pendingBuy && me.money >= game.pendingBuy.price
  );

  const incomingTrade =
    game.pendingTrade && game.pendingTrade.toPlayerId === currentPlayerId
      ? game.pendingTrade
      : null;
  const outgoingTrade =
    game.pendingTrade && game.pendingTrade.fromPlayerId === currentPlayerId
      ? game.pendingTrade
      : null;

  const latestLog = game.logs[game.logs.length - 1] ?? null;

  const openTradeWith = (partnerId?: string) => {
    setTradeModalPartnerId(partnerId ?? null);
    setShowTradeModal(true);
  };

  const managementCallbacks: PropertyManagementCallbacks = {
    onBuildHouse: actions.onBuildHouse,
    onSellHouse: actions.onSellHouse,
    onMortgage: actions.onMortgage,
    onUnmortgage: actions.onUnmortgage,
  };

  // Bảng hành động theo trạng thái (tất cả nút >= 44px trên mobile)
  const renderActionPanel = (isMobileDock: boolean) => {
    if (room.status === 'finished') {
      const winner = game.winnerId ? playersById.get(game.winnerId) : null;
      return (
        <div className="rounded-2xl bg-amber-400/20 border border-amber-300/60 p-3 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-amber-300 font-extrabold text-sm sm:text-base">
            <Trophy className="w-5 h-5" />
            {winner ? `${winner.name} chiến thắng!` : 'Ván đấu kết thúc'}
          </div>
          <p className="text-xs text-amber-100/85">
            Ván đấu đã hoàn tất — xem bảng tổng kết tài sản.
          </p>
        </div>
      );
    }

    // DEBT_RESOLUTION
    if (game.turnPhase === 'DEBT_RESOLUTION' && game.debt) {
      const debtor = playersById.get(game.debt.debtorId);
      const creditor = game.debt.creditorId
        ? playersById.get(game.debt.creditorId)
        : null;
      const canSettleNow = Boolean(debtor && debtor.money >= 0);

      return (
        <div
          data-testid="debt-resolution-panel"
          className="rounded-2xl bg-rose-500/20 border-2 border-rose-400/80 p-3 space-y-2.5 animate-card-reveal"
        >
          <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold text-rose-100">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {debtor?.name} nợ {creditor ? creditor.name : 'Ngân hàng'} (
              {formatMoney(game.debt.amountOwed, true)})
            </span>
          </div>
          <div className="text-center text-xs text-rose-100/90">
            Số dư hiện tại:{' '}
            <strong
              className={`font-mono-pin text-sm ${
                (debtor?.money ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {formatMoney(debtor?.money ?? 0)}
            </strong>
          </div>

          {isDebtorMe ? (
            <div className="space-y-2">
              {canSettleNow ? (
                <button
                  type="button"
                  data-testid="settle-debt-btn"
                  disabled={!isConnected}
                  onClick={actions.onSettleDebt}
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-emerald-950 bg-gradient-to-r from-emerald-300 to-teal-300 hover:from-emerald-200 hover:to-teal-200 shadow transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Đã đủ tiền — Xác nhận trả nợ!
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      isMobileDock
                        ? setMobileNav('assets')
                        : setShowAssetManager(true)
                    }
                    className="min-h-[44px] py-2 px-2.5 rounded-xl font-bold text-xs text-emerald-950 bg-amber-300 hover:bg-amber-200 transition inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    Bán nhà / Thế chấp
                  </button>
                  <button
                    type="button"
                    disabled={!canOpenTrade}
                    onClick={() => openTradeWith()}
                    className="min-h-[44px] py-2 px-2.5 rounded-xl font-bold text-xs text-white bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 transition inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Handshake className="w-4 h-4 shrink-0" />
                    Giao dịch cứu nợ
                  </button>
                </div>
              )}

              <button
                type="button"
                data-testid="declare-bankruptcy-btn"
                disabled={!isConnected}
                onClick={() => {
                  if (!confirmBankrupt) {
                    setConfirmBankrupt(true);
                  } else {
                    actions.onDeclareBankruptcy();
                  }
                }}
                className={`w-full min-h-[44px] py-2 px-3 rounded-xl font-extrabold text-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  confirmBankrupt
                    ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                    : 'bg-rose-950/70 hover:bg-rose-900/90 text-rose-200 border border-rose-400/50'
                }`}
              >
                <Flag className="w-4 h-4" />
                {confirmBankrupt
                  ? 'Bấm lần nữa để XÁC NHẬN PHÁ SẢN'
                  : 'Tuyên bố Phá sản'}
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-center text-rose-100/80">
              Đang chờ <strong>{debtor?.name}</strong> xoay xở trả nợ hoặc tuyên bố phá sản...
            </p>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'AUCTION' && game.auction) {
      const tile = BOARD_TILES[game.auction.tileId];
      return (
        <div className="rounded-2xl bg-amber-400/20 border border-amber-300/50 px-3 py-2.5 text-center text-xs sm:text-sm font-bold text-amber-100">
          🔨 Đang mở phiên đấu giá {tile?.name}...
        </div>
      );
    }

    if (game.turnPhase === 'CARD_EFFECT' && game.activeCard) {
      const { card } = game.activeCard;
      const isChance = card.deck === 'chance';
      return (
        <div
          data-testid="active-card-panel"
          className={`rounded-2xl border-2 p-3 text-center space-y-2 shadow-xl animate-card-reveal ${
            isChance
              ? 'bg-gradient-to-br from-amber-500/25 to-orange-600/25 border-amber-300/80'
              : 'bg-gradient-to-br from-sky-500/25 to-indigo-600/25 border-sky-300/80'
          }`}
        >
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-black/25 text-white">
            <span>{isChance ? '❓' : '🎁'}</span>
            <span>{isChance ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận'}</span>
          </div>
          <div className="text-sm sm:text-base font-extrabold text-white leading-tight">
            {card.title}
          </div>
          <p className="text-xs text-white/90 leading-snug">{card.description}</p>

          {isMyTurn ? (
            <button
              type="button"
              disabled={!isConnected}
              onClick={actions.onResolveCard}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm bg-amber-400 hover:bg-amber-300 text-emerald-950 shadow-md transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              Áp dụng thẻ bài
            </button>
          ) : (
            <div className="text-[11px] text-white/75 font-medium">
              Đang chờ {activePlayer?.name} áp dụng thẻ...
            </div>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'DECISION_BUY' && pendingBuyTile && game.pendingBuy) {
      const colorHex =
        pendingBuyTile.type === 'property'
          ? COLOR_GROUP_META[pendingBuyTile.colorGroup].hex
          : pendingBuyTile.type === 'station'
            ? '#334155'
            : '#0284C7';

      return (
        <div
          data-testid="decision-buy-panel"
          className="rounded-2xl bg-white/12 border border-emerald-300/35 p-3 space-y-2.5 animate-card-reveal"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-3.5 h-8 rounded-md shrink-0 border border-white/40"
                style={{ backgroundColor: colorHex }}
              />
              <div className="text-left min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                  {pendingBuyTile.name}
                </div>
                <div className="text-[11px] text-emerald-200/85">
                  Ô #{pendingBuyTile.id} • Giá mua:{' '}
                  <strong className="text-amber-300">
                    {formatMoney(game.pendingBuy.price)}
                  </strong>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTileId(pendingBuyTile.id)}
              className="shrink-0 min-h-[36px] text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            >
              Sổ Đỏ
            </button>
          </div>

          {isMyTurn ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="buy-property-btn"
                disabled={!isConnected || !canAffordPendingBuy}
                onClick={actions.onBuyProperty}
                className="min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-emerald-950 bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-200 hover:to-yellow-300 disabled:opacity-45 disabled:cursor-not-allowed shadow-md transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" />
                {canAffordPendingBuy
                  ? `Mua (${game.pendingBuy.price}tr)`
                  : 'Không đủ tiền'}
              </button>
              <button
                type="button"
                data-testid="auction-trigger-btn"
                disabled={!isConnected}
                onClick={actions.onSkipProperty}
                className="min-h-[44px] py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-amber-600/85 hover:bg-amber-500 border border-amber-300/40 transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Gavel className="w-4 h-4 shrink-0" />
                Không mua / Đấu giá
              </button>
            </div>
          ) : (
            <div className="text-xs text-emerald-100/80 text-center">
              Đang chờ <strong>{activePlayer?.name}</strong> quyết định mua hoặc đấu giá...
            </div>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'PAY_RENT' && game.lastRentPayment) {
      const payer = playersById.get(game.lastRentPayment.fromPlayerId);
      const owner = playersById.get(game.lastRentPayment.toPlayerId);
      const tile = BOARD_TILES[game.lastRentPayment.tileId];
      return (
        <div
          data-testid="pay-rent-panel"
          className="rounded-2xl bg-rose-500/20 border border-rose-300/60 p-3 text-center space-y-2 animate-card-reveal"
        >
          <div className="text-xs sm:text-sm font-extrabold text-rose-100">
            💸 {payer?.name} trả{' '}
            <span className="text-amber-300">
              {formatMoney(game.lastRentPayment.amount)}
            </span>{' '}
            cho {owner?.name}
          </div>
          <div className="text-[11px] text-rose-100/85">
            {tile?.name} • {game.lastRentPayment.detail}
          </div>
          {isMyTurn && (
            <button
              type="button"
              disabled={!isConnected}
              onClick={actions.onEndTurn}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-white/20 hover:bg-white/30 text-white transition cursor-pointer"
            >
              {game.hasExtraTurn ? 'Tung tiếp (Được đôi!)' : 'Kết thúc lượt'}
            </button>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'WAITING_ROLL') {
      if (!isMyTurn) {
        return (
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3 py-3 text-center text-xs sm:text-sm text-emerald-100/90">
            Đang chờ <strong>{activePlayer?.name}</strong> tung xúc xắc...
          </div>
        );
      }

      if (me?.inJail) {
        const canBail = me.money >= GAME_CONFIG.JAIL_BAIL_AMOUNT;
        const hasJailCard = me.getOutOfJailCards > 0;
        return (
          <div
            data-testid="jail-options-panel"
            className="rounded-2xl bg-rose-500/15 border border-rose-300/45 p-3 space-y-2"
          >
            <div className="text-xs font-extrabold text-rose-200 text-center">
              ⛓️ Bạn đang ở Nhà Tù (Lượt thử {me.jailTurns + 1}/3)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!isConnected}
                onClick={actions.onRollDice}
                className="min-h-[44px] py-2.5 px-2.5 rounded-xl font-bold text-xs bg-amber-400 hover:bg-amber-300 text-emerald-950 shadow transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Dices className="w-4 h-4 shrink-0" />
                Tung đôi ra tù
              </button>
              <button
                type="button"
                disabled={!isConnected || !canBail}
                onClick={actions.onPayJailBail}
                className="min-h-[44px] py-2.5 px-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-white shadow transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Coins className="w-4 h-4 shrink-0" />
                Nộp phạt 50tr
              </button>
              <button
                type="button"
                disabled={!isConnected || !hasJailCard}
                onClick={actions.onUseJailCard}
                className="min-h-[44px] py-2.5 px-2.5 rounded-xl font-bold text-xs bg-sky-500 hover:bg-sky-400 text-white shadow transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                Thẻ Ra Tù ({me.getOutOfJailCards})
              </button>
            </div>
          </div>
        );
      }

      return (
        <button
          type="button"
          data-testid="roll-dice-btn"
          disabled={!isConnected}
          onClick={actions.onRollDice}
          className="w-full min-h-[48px] py-3 px-5 rounded-2xl font-extrabold text-sm sm:text-base text-emerald-950 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:from-amber-200 hover:to-yellow-300 active:scale-[0.98] disabled:opacity-50 shadow-lg shadow-amber-950/35 transition inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Dices className="w-5 h-5" />
          Tung Xúc Xắc
        </button>
      );
    }

    if (game.turnPhase === 'MOVING') {
      return (
        <div className="rounded-2xl bg-emerald-500/20 border border-emerald-300/35 px-3 py-3 text-center text-xs sm:text-sm font-semibold text-emerald-100">
          🎲 {activePlayer?.name} đang di chuyển quân cờ...
        </div>
      );
    }

    return isMyTurn ? (
      <button
        type="button"
        data-testid="end-turn-btn"
        disabled={!isConnected}
        onClick={actions.onEndTurn}
        className={`w-full min-h-[48px] py-3 px-5 rounded-2xl font-extrabold text-sm sm:text-base shadow-lg transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
          game.hasExtraTurn && !me?.inJail
            ? 'bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-200 hover:to-yellow-300 text-emerald-950'
            : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white'
        }`}
      >
        {game.hasExtraTurn && !me?.inJail ? (
          <>
            <Dices className="w-5 h-5" />
            Tung tiếp (Được Đôi!)
          </>
        ) : (
          <>
            <CheckCircle2 className="w-5 h-5" />
            Kết thúc lượt
          </>
        )}
      </button>
    ) : (
      <div className="rounded-2xl bg-white/10 border border-white/15 px-3 py-3 text-center text-xs sm:text-sm text-emerald-100/85">
        Đang chờ <strong>{activePlayer?.name}</strong> kết thúc lượt...
      </div>
    );
  };

  // Danh sách người chơi & tài sản (dùng cho cột phải desktop & Tab 3 mobile)
  const renderPlayersSection = (showQuickTradePerPlayer: boolean) => (
    <section className="bg-white/95 backdrop-blur-md rounded-3xl shadow-xl border border-white/20 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
            Người chơi & Tài sản
          </h2>
          <p className="text-[11px] text-slate-500">
            {Object.keys(game.properties).length}/28 ô đã có chủ • Chạm thẻ đất để xem Sổ Đỏ
          </p>
        </div>
        {showQuickTradePerPlayer && me && !me.isBankrupt && (
          <button
            type="button"
            disabled={!canOpenTrade}
            onClick={() => openTradeWith()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold bg-cyan-600 hover:bg-cyan-500 text-white disabled:bg-slate-200 disabled:text-slate-400 inline-flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
          >
            <Handshake className="w-4 h-4" />
            Tạo giao dịch
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {game.turnOrder.map((pid, idx) => {
          const player = playersById.get(pid);
          if (!player) return null;
          const token = getTokenOption(player.tokenId);
          const isTurn = room.status === 'playing' && pid === activePlayer?.id;
          const isMe = pid === currentPlayerId;
          const ownedProps = Object.values(game.properties).filter(
            (prop) => prop.ownerId === player.id
          );

          return (
            <div
              key={player.id}
              data-testid={`player-wallet-${player.id}`}
              className={`p-3 rounded-2xl border-2 transition ${
                player.isBankrupt
                  ? 'bg-slate-100 border-slate-200 opacity-55'
                  : isTurn
                    ? 'bg-amber-50/90 border-amber-400 shadow-sm'
                    : 'bg-slate-50/70 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-extrabold text-slate-400 w-4">
                    #{idx + 1}
                  </span>
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 shadow-sm"
                    style={{
                      backgroundColor: token.bgSoft,
                      border: `2px solid ${token.color}`,
                    }}
                  >
                    {token.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {player.name}
                      </span>
                      {isMe && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                          Bạn
                        </span>
                      )}
                      {player.isBot && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-600 text-white">
                          <Bot className="w-2.5 h-2.5" />
                          BOT
                        </span>
                      )}
                      {player.isHost && (
                        <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      )}
                      {player.inJail && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                          Ở Tù
                        </span>
                      )}
                      {player.isBankrupt && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-white">
                          Phá sản
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Ô #{player.position}:{' '}
                      {BOARD_TILES[player.position]?.shortName}
                      {player.getOutOfJailCards > 0 &&
                        ` • 🎫 ${player.getOutOfJailCards} thẻ Ra Tù`}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div
                    className={`text-sm sm:text-base font-extrabold font-mono-pin ${
                      player.money < 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(player.money, true)}
                  </div>
                  <div
                    className={`text-[10px] font-semibold ${
                      player.isBot
                        ? 'text-purple-600'
                        : player.isConnected
                          ? 'text-emerald-600'
                          : 'text-amber-600'
                    }`}
                  >
                    {player.isBot
                      ? 'AI sẵn sàng'
                      : player.isConnected
                        ? 'Trực tuyến'
                        : 'Mất kết nối'}
                  </div>
                </div>
              </div>

              {ownedProps.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200/70 flex flex-wrap gap-1.5">
                  {ownedProps.map((prop) => {
                    const tile = BOARD_TILES[prop.tileId];
                    if (!tile) return null;
                    const dotColor =
                      tile.type === 'property'
                        ? COLOR_GROUP_META[tile.colorGroup].hex
                        : tile.type === 'station'
                          ? '#334155'
                          : '#0284C7';
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => setSelectedTileId(tile.id)}
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border transition cursor-pointer ${
                          prop.isMortgaged
                            ? 'bg-rose-50 border-rose-300 text-rose-700 line-through'
                            : 'bg-white border-slate-200 hover:border-slate-400 text-slate-700'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span>{tile.shortName}</span>
                        {prop.houses === 5 && <span>🏨</span>}
                        {prop.houses > 0 && prop.houses < 5 && (
                          <span className="text-emerald-700 font-extrabold">
                            ×{prop.houses}🏠
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Nút mời giao dịch nhanh cho từng đối thủ trên mobile */}
              {showQuickTradePerPlayer && !isMe && !player.isBankrupt && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/60">
                  <button
                    type="button"
                    disabled={!canOpenTrade}
                    onClick={() => openTradeWith(player.id)}
                    className="w-full min-h-[44px] rounded-xl text-xs font-bold text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 disabled:opacity-45 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Handshake className="w-4 h-4" />
                    Gửi đề nghị trao đổi với {player.name}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className="min-h-dvh px-2 py-2.5 pb-24 sm:px-5 sm:py-4 lg:pb-5">
      <div className="max-w-[1440px] mx-auto space-y-2.5 sm:space-y-4">
        {/* Top Header */}
        <header className="bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-white/20 px-3 py-2 sm:px-5 sm:py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="font-mono-pin text-xs sm:text-base font-extrabold tracking-widest px-2 py-1 sm:px-2.5 rounded-xl bg-amber-100 text-emerald-950 border border-amber-300 shrink-0">
              {room.code}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-xs sm:text-base font-extrabold text-slate-900 truncate">
                  Cờ Tỷ Phú VN
                </h1>
                <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                  Lượt #{game.turnNumber}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                    isConnected ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {isConnected ? (
                    <Wifi className="w-3.5 h-3.5" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 animate-pulse" />
                  )}
                  <span className="hidden md:inline">
                    {isConnected ? 'Trực tuyến' : 'Kết nối lại...'}
                  </span>
                </span>
              </div>
              {me && (
                <div className="lg:hidden text-[11px] font-bold text-emerald-700 font-mono-pin">
                  Ví bạn: {formatMoney(me.money, true)} • {myOwnedCount} sổ đỏ
                </div>
              )}
              <p className="text-[11px] text-slate-500 hidden lg:block">
                Bấm từng ô để xem Sổ Đỏ, xây nhà, thế chấp hoặc giao dịch tài sản
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop quick buttons (trên mobile đã có Bottom Navigation 4 tab) */}
            {me && !me.isBankrupt && room.status === 'playing' && (
              <div className="hidden lg:flex items-center gap-2">
                <button
                  type="button"
                  data-testid="open-assets-btn"
                  onClick={() => setShowAssetManager(true)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition cursor-pointer"
                >
                  <Building2 className="w-4 h-4" />
                  <span>Tài sản</span>
                </button>

                <button
                  type="button"
                  data-testid="open-trade-btn"
                  disabled={!canOpenTrade}
                  onClick={() => openTradeWith()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold bg-cyan-600 hover:bg-cyan-500 text-white disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed shadow-sm transition cursor-pointer"
                >
                  <Handshake className="w-4 h-4" />
                  <span>Giao dịch</span>
                </button>
              </div>
            )}

            {/* Nút Bật/Tắt Âm thanh Web Audio */}
            <button
              type="button"
              data-testid="sound-toggle-btn"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              title={soundEnabled ? 'Đang bật âm thanh (nhấn để tắt)' : 'Đang tắt âm thanh (nhấn để bật)'}
              className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                soundEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              <span className="hidden xl:inline">
                {soundEnabled ? 'Âm thanh' : 'Tắt tiếng'}
              </span>
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              aria-label="Rời phòng"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Rời phòng</span>
            </button>
          </div>
        </header>

        {/* Banner đang chờ đối phương phản hồi đề nghị giao dịch */}
        {outgoingTrade && (
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-cyan-300 bg-cyan-50/95 px-3.5 py-2.5 text-xs sm:text-sm text-cyan-950 shadow">
            <span className="font-semibold">
              🤝 Đang chờ{' '}
              <strong>
                {playersById.get(outgoingTrade.toPlayerId)?.name ?? 'đối phương'}
              </strong>{' '}
              phản hồi giao dịch...
            </span>
            <button
              type="button"
              onClick={actions.onCancelTrade}
              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-cyan-300 hover:bg-cyan-100 text-cyan-900 font-bold text-xs cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              Hủy
            </button>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50/95 px-4 py-2.5 text-xs sm:text-sm text-rose-800 shadow"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span className="font-medium">{errorMessage}</span>
          </div>
        )}

        {/* MAIN LAYOUT: Desktop 12-col Grid / Mobile 4-Tab Views */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-start">
          {/* TAB 1 (Mobile) & LEFT MAIN (Desktop): BÀN CỜ & HÀNH ĐỘNG */}
          <div
            className={`${
              mobileNav === 'board' ? 'block' : 'hidden lg:block'
            } lg:col-span-8 space-y-2.5 sm:space-y-3`}
          >
            {/* Board container: tự scale vừa khít màn hình mobile 375px không tràn ngang */}
            <div className="bg-emerald-900/75 backdrop-blur-md rounded-2xl sm:rounded-3xl p-1 sm:p-2.5 border border-emerald-500/25 shadow-2xl">
              <div
                data-testid="monopoly-board-grid"
                className="w-full max-w-[780px] mx-auto aspect-square grid gap-[1.5px] sm:gap-[3px] bg-emerald-950 p-[3px] sm:p-1.5 rounded-xl sm:rounded-2xl border border-emerald-700/60"
                style={{
                  gridTemplateColumns: '1.4fr repeat(9, minmax(0, 1fr)) 1.4fr',
                  gridTemplateRows: '1.4fr repeat(9, minmax(0, 1fr)) 1.4fr',
                }}
              >
                {BOARD_TILES.map((tile) => {
                  const { row, col, side } = getTileGridPosition(tile.id);
                  const isCorner = side === 'corner';
                  const ownership = game.properties[tile.id];
                  const owner = ownership ? playersById.get(ownership.ownerId) : undefined;
                  const playersHere = room.players.filter(
                    (p) => !p.isBankrupt && getVisualPosition(p) === tile.id
                  );

                  const colorHex =
                    tile.type === 'property'
                      ? COLOR_GROUP_META[tile.colorGroup].hex
                      : null;

                  const priceLabel =
                    tile.type === 'property' ||
                    tile.type === 'station' ||
                    tile.type === 'utility'
                      ? `${tile.price}tr`
                      : tile.type === 'tax'
                        ? `-${tile.taxAmount}tr`
                        : null;

                  const isHighlighted =
                    game.pendingBuy?.tileId === tile.id ||
                    game.auction?.tileId === tile.id ||
                    (game.turnPhase === 'PAY_RENT' &&
                      game.lastRentPayment?.tileId === tile.id);

                  const isVerticalBar = side === 'left' || side === 'right';
                  const barPositionClass =
                    side === 'bottom'
                      ? 'top-0 inset-x-0 h-[6px] sm:h-[12px] flex-row'
                      : side === 'top'
                        ? 'bottom-0 inset-x-0 h-[6px] sm:h-[12px] flex-row'
                        : side === 'left'
                          ? 'right-0 inset-y-0 w-[6px] sm:w-[12px] flex-col'
                          : 'left-0 inset-y-0 w-[6px] sm:w-[12px] flex-col';

                  const contentPaddingClass = colorHex
                    ? side === 'bottom'
                      ? 'pt-[7px] sm:pt-[13px]'
                      : side === 'top'
                        ? 'pb-[7px] sm:pb-[13px]'
                        : side === 'left'
                          ? 'pr-[7px] sm:pr-[13px]'
                          : 'pl-[7px] sm:pl-[13px]'
                    : '';

                  const houses = ownership?.houses ?? 0;

                  return (
                    <button
                      key={tile.id}
                      type="button"
                      data-testid={`board-tile-${tile.id}`}
                      onClick={() => setSelectedTileId(tile.id)}
                      style={{
                        gridRow: row,
                        gridColumn: col,
                        boxShadow: owner
                          ? `inset 0 0 0 2px ${owner.color}`
                          : undefined,
                      }}
                      className={`relative flex flex-col justify-between items-center overflow-hidden rounded-[3px] sm:rounded-[6px] border text-center transition hover:z-20 hover:scale-[1.06] hover:shadow-lg cursor-pointer ${
                        isCorner
                          ? 'bg-gradient-to-br from-amber-50 to-amber-100/90 border-amber-300 p-[1px] sm:p-1'
                          : ownership?.isMortgaged
                            ? 'bg-slate-200/90 border-rose-400/70 p-[1px] sm:p-0.5'
                            : 'bg-[#f6fbf7] border-emerald-900/20 p-[1px] sm:p-0.5'
                      } ${isHighlighted ? 'ring-2 ring-amber-400 z-10' : ''}`}
                      title={`#${tile.id} ${tile.name}${owner ? ` (Chủ: ${owner.name})` : ''}${ownership?.isMortgaged ? ' [ĐÃ THẾ CHẤP]' : ''}`}
                    >
                      {colorHex && (
                        <div
                          className={`absolute ${barPositionClass} flex items-center justify-center gap-[1px] sm:gap-[2px] px-[1px]`}
                          style={{ backgroundColor: colorHex }}
                        >
                          {houses === 5 ? (
                            <span
                              data-testid={`hotel-${tile.id}`}
                              className="w-1.5 h-1.5 sm:w-3 sm:h-3 rounded-[2px] bg-rose-600 border border-white shadow-sm flex items-center justify-center text-[5px] sm:text-[8px] font-black text-white leading-none"
                              title="Khách sạn"
                            >
                              H
                            </span>
                          ) : houses > 0 ? (
                            Array.from({ length: houses }).map((_, idx) => (
                              <span
                                key={idx}
                                data-testid={`house-${tile.id}-${idx + 1}`}
                                className={`${
                                  isVerticalBar
                                    ? 'w-1 h-1 sm:w-2.5 sm:h-2'
                                    : 'w-1 h-1 sm:w-2 sm:h-2.5'
                                } rounded-[1px] bg-emerald-400 border border-white shadow-sm`}
                                title={`${houses} nhà`}
                              />
                            ))
                          ) : null}
                        </div>
                      )}

                      {owner && (
                        <span
                          className="absolute top-[1px] right-[1px] sm:top-0.5 sm:right-0.5 w-1.5 h-1.5 sm:w-2.5 sm:h-2.5 rounded-full border border-white shadow-sm z-10"
                          style={{ backgroundColor: owner.color }}
                        />
                      )}

                      <div
                        className={`w-full h-full flex flex-col items-center justify-between ${contentPaddingClass} ${
                          ownership?.isMortgaged ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex-1 flex flex-col items-center justify-center w-full px-[1px] leading-none">
                          {getTileIcon(tile) && (
                            <span className="text-[9px] sm:text-base leading-none mb-[1px]">
                              {getTileIcon(tile)}
                            </span>
                          )}
                          <span className="text-[5.5px] sm:text-[9px] font-extrabold text-slate-900 leading-[1.08] line-clamp-2 break-words">
                            {tile.shortName}
                          </span>
                        </div>

                        {priceLabel && (
                          <span className="text-[5px] sm:text-[8px] font-bold text-emerald-800 leading-none pb-[1px]">
                            {priceLabel}
                          </span>
                        )}
                      </div>

                      {ownership?.isMortgaged && (
                        <div
                          data-testid={`mortgaged-badge-${tile.id}`}
                          className="absolute inset-x-0 bottom-[1px] sm:bottom-1 z-10 flex justify-center pointer-events-none"
                        >
                          <span className="text-[4.5px] sm:text-[7px] font-black uppercase tracking-tight px-0.5 sm:px-1 py-[0.5px] rounded bg-rose-600 text-white shadow">
                            THẾ CHẤP
                          </span>
                        </div>
                      )}

                      {playersHere.length > 0 && (
                        <div className="absolute inset-0 flex flex-wrap items-center justify-center content-center gap-[1px] sm:gap-0.5 p-[1px] pointer-events-none z-10">
                          {playersHere.map((p) => {
                            const token = getTokenOption(p.tokenId);
                            const isMovingThis = animPosition?.playerId === p.id;
                            const isTurnPlayer = p.id === activePlayer?.id;
                            const hopKey = isMovingThis
                              ? `${p.id}-hop-${animPosition?.stepTick ?? 0}`
                              : p.id;
                            return (
                              <span
                                key={hopKey}
                                data-testid={`token-${p.id}`}
                                className={`w-3.5 h-3.5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[8px] sm:text-xs shadow-md border border-white sm:border-[1.5px] ${
                                  isMovingThis ? 'animate-token-hop' : ''
                                } ${isTurnPlayer ? 'ring-2 ring-amber-300' : ''}`}
                                style={{ backgroundColor: token.color }}
                              >
                                {token.icon}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </button>
                  );
                })}

                {/* CENTER ARENA (9x9) */}
                <div
                  style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
                  className="rounded-lg sm:rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-950 to-teal-950 border border-emerald-500/30 p-2 sm:p-4 flex flex-col justify-between text-white overflow-hidden relative"
                >
                  {/* Turn Header Banner */}
                  <div className="flex items-center justify-between gap-1.5 bg-black/25 border border-emerald-400/20 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:px-3.5 sm:py-2">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      {activePlayer && (
                        <span
                          className="w-6 h-6 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center text-xs sm:text-lg border border-white/40 shrink-0 shadow"
                          style={{ backgroundColor: activePlayer.color }}
                        >
                          {getTokenOption(activePlayer.tokenId).icon}
                        </span>
                      )}
                      <div className="min-w-0 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] sm:text-sm font-extrabold text-white truncate">
                            {activePlayer?.name ?? '...'}
                          </span>
                          {activePlayer?.isBot && (
                            <span className="text-[8px] sm:text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-purple-500 text-white shrink-0">
                              BOT
                            </span>
                          )}
                          {isMyTurn && (
                            <span className="text-[8px] sm:text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-emerald-950 shrink-0">
                              Lượt bạn
                            </span>
                          )}
                        </div>
                        <div className="text-[9px] sm:text-xs text-emerald-200/80 truncate">
                          {getPhaseLabel(game.turnPhase)}
                        </div>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/25">
                        ❓ {game.chanceDeck.length}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-200 border border-sky-400/25">
                        🎁 {game.communityChestDeck.length}
                      </span>
                    </div>
                  </div>

                  {/* Middle: Dice + Status + Desktop Actions */}
                  <div className="flex-1 flex flex-col items-center justify-center gap-1.5 sm:gap-3 py-1 sm:py-2 min-h-0">
                    <DiceDisplay
                      lastDice={game.lastDice}
                      isRolling={isRollingAnim || game.turnPhase === 'MOVING'}
                      compact={false}
                    />

                    <p
                      data-testid="turn-status-message"
                      className="text-[10px] sm:text-xs text-emerald-100/90 text-center font-medium max-w-md line-clamp-2 px-1"
                    >
                      {game.statusMessage}
                    </p>

                    <div className="hidden sm:block w-full max-w-md">
                      {renderActionPanel(false)}
                    </div>
                  </div>

                  {/* Desktop Center Game Log */}
                  <div className="hidden sm:block">
                    <GameLogPanel
                      logs={game.logs}
                      variant="center"
                      heightClass="h-28 md:h-36"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile Thumb-Friendly Action Dock (< sm) */}
            <div className="sm:hidden bg-emerald-950/90 backdrop-blur-md rounded-2xl border border-emerald-500/30 p-3 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs text-emerald-200">
                <span>
                  Lượt của <strong className="text-white">{activePlayer?.name}</strong>
                </span>
                <span className="font-semibold text-amber-300">
                  {getPhaseLabel(game.turnPhase)}
                </span>
              </div>
              {renderActionPanel(true)}

              {/* Dòng tóm tắt sự kiện mới nhất ngay trên Tab Bàn cờ */}
              {latestLog && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNav('social');
                    setMobileSocialSubTab('log');
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-black/25 border border-emerald-400/20 px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-emerald-100/90 cursor-pointer"
                >
                  <span className="truncate">
                    📜 {latestLog.text}
                  </span>
                  <span className="shrink-0 text-[10px] font-bold text-amber-300">
                    Xem log
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* TAB 2 (Mobile Inline): TÀI SẢN CỦA TÔI */}
          {me && (
            <div
              data-testid="mobile-assets-view"
              className={`${
                mobileNav === 'assets' ? 'block' : 'hidden'
              } lg:hidden bg-white/95 backdrop-blur-md rounded-3xl shadow-xl border border-white/20 p-4 space-y-3`}
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-emerald-600" />
                    Tài sản của tôi
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Số dư:{' '}
                    <strong
                      className={
                        me.money < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }
                    >
                      {formatMoney(me.money)}
                    </strong>{' '}
                    • {myOwnedCount} sổ đỏ
                  </p>
                </div>
                {isDebtorMe && (
                  <button
                    type="button"
                    onClick={() => setMobileNav('board')}
                    className="min-h-[44px] px-3 rounded-xl bg-rose-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Về trả nợ
                  </button>
                )}
              </div>

              <AssetManagerContent
                player={me}
                game={game}
                isMyTurn={isMyTurn}
                isConnected={isConnected}
                management={managementCallbacks}
                onInspectTile={(tid) => setSelectedTileId(tid)}
              />
            </div>
          )}

          {/* TAB 3 (Mobile): GIAO DỊCH & NGƯỜI CHƠI */}
          <div
            data-testid="mobile-trade-view"
            className={`${mobileNav === 'trade' ? 'block' : 'hidden'} lg:hidden`}
          >
            {renderPlayersSection(true)}
          </div>

          {/* TAB 4 (Mobile): LỊCH SỬ & CHAT */}
          <div
            data-testid="mobile-social-view"
            className={`${
              mobileNav === 'social' ? 'block' : 'hidden'
            } lg:hidden space-y-3`}
          >
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-emerald-950/80 border border-emerald-500/30">
              <button
                type="button"
                onClick={() => setMobileSocialSubTab('log')}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mobileSocialSubTab === 'log'
                    ? 'bg-white text-emerald-950 shadow'
                    : 'text-emerald-100/85'
                }`}
              >
                <ScrollText className="w-4 h-4" />
                Lịch sử ({game.logs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSocialSubTab('chat');
                  setUnreadChatCount(0);
                }}
                className={`relative min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mobileSocialSubTab === 'chat'
                    ? 'bg-white text-emerald-950 shadow'
                    : 'text-emerald-100/85'
                }`}
              >
                <MessageCircle className="w-4 h-4" />
                Chat ({room.chatMessages.length})
                {unreadChatCount > 0 && (
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                )}
              </button>
            </div>

            {mobileSocialSubTab === 'log' ? (
              <GameLogPanel
                logs={game.logs}
                variant="card"
                heightClass="h-[420px]"
              />
            ) : (
              <LobbyChat
                messages={room.chatMessages}
                currentPlayerId={currentPlayerId}
                disabled={!isConnected}
                onSendMessage={onSendChat}
                title="Chat trong ván"
                heightClass="h-[360px]"
              />
            )}
          </div>

          {/* RIGHT SIDEBAR (Desktop lg+): Players & Chat */}
          <div className="hidden lg:block lg:col-span-4 space-y-3.5">
            {renderPlayersSection(false)}

            <LobbyChat
              messages={room.chatMessages}
              currentPlayerId={currentPlayerId}
              disabled={!isConnected}
              onSendMessage={onSendChat}
              title="Chat trong ván"
              heightClass="h-[260px]"
            />
          </div>
        </div>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (4 Khu vực, chiều cao >= 56px, nút >= 44px) */}
      <nav
        data-testid="mobile-bottom-nav"
        aria-label="Điều hướng chính trên điện thoại"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-emerald-950/95 backdrop-blur-lg border-t border-emerald-500/35 px-2 pt-1.5 pb-safe shadow-2xl"
      >
        <div className="grid grid-cols-4 gap-1 max-w-lg mx-auto">
          <button
            type="button"
            data-testid="nav-tab-board"
            onClick={() => setMobileNav('board')}
            className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'board'
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>Bàn cờ</span>
          </button>

          <button
            type="button"
            data-testid="nav-tab-assets"
            onClick={() => setMobileNav('assets')}
            className={`relative min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'assets'
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
            }`}
          >
            <Building2 className="w-5 h-5" />
            <span>Tài sản</span>
            {isDebtorMe ? (
              <span className="absolute top-1.5 right-3 w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
            ) : myOwnedCount > 0 ? (
              <span
                className={`absolute top-1 right-2.5 text-[9px] font-extrabold px-1.5 rounded-full ${
                  mobileNav === 'assets'
                    ? 'bg-emerald-950 text-amber-300'
                    : 'bg-emerald-500 text-white'
                }`}
              >
                {myOwnedCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            data-testid="nav-tab-trade"
            onClick={() => setMobileNav('trade')}
            className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'trade'
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
            }`}
          >
            <Handshake className="w-5 h-5" />
            <span>Giao dịch</span>
          </button>

          <button
            type="button"
            data-testid="nav-tab-social"
            onClick={() => {
              setMobileNav('social');
              if (unreadChatCount > 0) {
                setMobileSocialSubTab('chat');
                setUnreadChatCount(0);
              }
            }}
            className={`relative min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'social'
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
            <span>Nhật ký</span>
            {unreadChatCount > 0 && (
              <span
                data-testid="unread-chat-dot"
                aria-label={`${unreadChatCount} tin nhắn mới`}
                className="absolute top-1.5 right-3 w-3 h-3 rounded-full bg-rose-500 ring-2 ring-emerald-950"
              />
            )}
          </button>
        </div>
      </nav>

      {/* Modal Sổ Đỏ */}
      {selectedTile && (
        <TitleDeedModal
          tile={selectedTile}
          ownership={selectedOwnership}
          owner={selectedOwner}
          currentPlayer={me}
          game={game}
          isMyTurn={isMyTurn}
          isConnected={isConnected}
          management={managementCallbacks}
          onClose={() => setSelectedTileId(null)}
        />
      )}

      {/* Modal Quản lý Tài sản (Desktop) */}
      {showAssetManager && me && (
        <AssetManagerModal
          player={me}
          game={game}
          isMyTurn={isMyTurn}
          isConnected={isConnected}
          management={managementCallbacks}
          onInspectTile={(tid) => setSelectedTileId(tid)}
          onClose={() => setShowAssetManager(false)}
        />
      )}

      {/* Modal Đấu giá thời gian thực */}
      {room.status === 'playing' &&
        game.turnPhase === 'AUCTION' &&
        game.auction && (
          <AuctionModal
            auction={game.auction}
            players={room.players}
            currentPlayerId={currentPlayerId}
            isConnected={isConnected}
            onBid={actions.onAuctionBid}
            onPass={actions.onAuctionPass}
          />
        )}

      {/* Modal Tạo đề nghị Giao dịch */}
      {showTradeModal && me && (
        <TradeCreateModal
          me={me}
          players={room.players}
          game={game}
          isConnected={isConnected}
          initialPartnerId={tradeModalPartnerId ?? undefined}
          onSubmitTrade={actions.onProposeTrade}
          onClose={() => {
            setShowTradeModal(false);
            setTradeModalPartnerId(null);
          }}
        />
      )}

      {/* Popup Nhận đề nghị Giao dịch */}
      {incomingTrade &&
        playersById.get(incomingTrade.fromPlayerId) &&
        me && (
          <TradeIncomingModal
            trade={incomingTrade}
            fromPlayer={playersById.get(incomingTrade.fromPlayerId)!}
            toPlayer={me}
            isConnected={isConnected}
            onRespond={actions.onRespondTrade}
          />
        )}

      {/* Màn hình Chiến thắng & Tổng kết tài sản */}
      {room.status === 'finished' && (
        <VictoryModal
          room={room}
          currentPlayerId={currentPlayerId}
          onPlayAgain={actions.onPlayAgain}
          onLeaveRoom={onLeaveRoom}
        />
      )}
    </div>
  );
}
