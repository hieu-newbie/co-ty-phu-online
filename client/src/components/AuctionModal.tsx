import { useEffect, useState } from 'react';
import { Clock, Crown, Flag, Gavel } from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
  getTokenOption,
} from '@shared/boardData';
import type { AuctionState, Player } from '@shared/types';

interface AuctionModalProps {
  auction: AuctionState;
  players: Player[];
  currentPlayerId: string;
  isConnected: boolean;
  onBid: (amount: number) => void;
  onPass: () => void;
}

export function AuctionModal({
  auction,
  players,
  currentPlayerId,
  isConnected,
  onBid,
  onPass,
}: AuctionModalProps) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, auction.endsAt - auction.serverNow)
  );

  // Đồng bộ đồng hồ theo serverNow để tránh lệch giờ giữa các thiết bị
  useEffect(() => {
    const clockOffset = Date.now() - auction.serverNow;
    const update = () => {
      const serverEstimatedNow = Date.now() - clockOffset;
      setRemainingMs(Math.max(0, auction.endsAt - serverEstimatedNow));
    };
    update();
    const interval = setInterval(update, 150);
    return () => clearInterval(interval);
  }, [auction.auctionId, auction.endsAt, auction.serverNow]);

  const tile = BOARD_TILES[auction.tileId];
  const me = players.find((p) => p.id === currentPlayerId);
  const highestBidder = auction.highestBidderId
    ? players.find((p) => p.id === auction.highestBidderId)
    : null;

  const hasPassed = auction.passedPlayerIds.includes(currentPlayerId);
  const isHighestBidder = auction.highestBidderId === currentPlayerId;
  const isBankrupt = Boolean(me?.isBankrupt);
  const canInteract = isConnected && !hasPassed && !isBankrupt && remainingMs > 0;

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const progressPct = Math.min(
    100,
    Math.max(0, (remainingMs / Math.max(1000, auction.durationMs)) * 100)
  );

  const headerBg =
    tile?.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].hex
      : tile?.type === 'station'
        ? '#1E293B'
        : '#0284C7';
  const headerText =
    tile?.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].textHex
      : '#FFFFFF';

  const quickIncrements = [10, 50, 100];

  return (
    <div
      data-testid="auction-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Phiên đấu giá trực tiếp"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border-2 border-amber-300 overflow-hidden animate-card-reveal">
        {/* Header */}
        <div
          className="px-5 py-4 flex items-center justify-between gap-3"
          style={{ backgroundColor: headerBg, color: headerText }}
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest opacity-90">
              <Gavel className="w-3.5 h-3.5" />
              ĐẤU GIÁ THỜI GIAN THỰC
            </div>
            <h2 className="text-xl font-extrabold leading-tight mt-0.5">
              {tile?.name ?? `Ô #${auction.tileId}`}
            </h2>
            <p className="text-xs opacity-90">
              Giá niêm yết gốc: <strong>{formatMoney(auction.originalPrice)}</strong>
            </p>
          </div>

          {/* Đồng hồ đếm ngược */}
          <div
            data-testid="auction-timer"
            className={`shrink-0 w-16 h-16 rounded-2xl flex flex-col items-center justify-center border-2 shadow-lg ${
              secondsLeft <= 3
                ? 'bg-rose-600 text-white border-rose-200 animate-pulse'
                : 'bg-black/25 text-white border-white/40'
            }`}
          >
            <Clock className="w-3.5 h-3.5 opacity-85" />
            <span className="font-mono-pin text-2xl font-extrabold leading-none mt-0.5">
              {secondsLeft}s
            </span>
          </div>
        </div>

        {/* Thanh tiến độ đếm ngược */}
        <div className="h-2 w-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              secondsLeft <= 3
                ? 'bg-rose-500'
                : secondsLeft <= 6
                  ? 'bg-amber-400'
                  : 'bg-emerald-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-5 space-y-4">
          {/* Giá cao nhất hiện tại */}
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 p-4 text-center">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Giá cao nhất hiện tại
            </div>
            <div
              data-testid="auction-current-bid"
              className="font-mono-pin text-3xl sm:text-4xl font-extrabold text-emerald-950 mt-1"
            >
              {auction.currentBid > 0
                ? formatMoney(auction.currentBid)
                : 'Chưa có giá'}
            </div>
            {highestBidder ? (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-amber-300 text-xs font-bold text-slate-900 shadow-sm">
                <Crown className="w-3.5 h-3.5 text-amber-500" />
                <span>{getTokenOption(highestBidder.tokenId).icon}</span>
                <span>{highestBidder.name}</span>
                {isHighestBidder && (
                  <span className="text-emerald-700">(Bạn)</span>
                )}
              </div>
            ) : (
              <p className="mt-1 text-xs text-amber-800/80">
                Giá khởi điểm tối thiểu {auction.startingBid} triệu
              </p>
            )}
          </div>

          {/* Trạng thái các người chơi tham gia */}
          <div className="flex flex-wrap gap-1.5 justify-center">
            {players
              .filter((p) => !p.isBankrupt)
              .map((p) => {
                const passed = auction.passedPlayerIds.includes(p.id);
                const leading = auction.highestBidderId === p.id;
                return (
                  <span
                    key={p.id}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                      leading
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                        : passed
                          ? 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                          : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <span>{getTokenOption(p.tokenId).icon}</span>
                    <span>{p.name}</span>
                    {p.isBot && (
                      <span className="text-[9px] font-extrabold px-1 rounded bg-purple-600 text-white">
                        BOT
                      </span>
                    )}
                    {leading && <span>👑</span>}
                  </span>
                );
              })}
          </div>

          {/* Lịch sử trả giá gần nhất */}
          {auction.bidHistory.length > 0 && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 max-h-24 overflow-y-auto custom-scrollbar space-y-1">
              {[...auction.bidHistory].reverse().map((bid, i) => (
                <div
                  key={`${bid.playerId}-${bid.amount}-${i}`}
                  className="flex justify-between text-xs text-slate-700"
                >
                  <span className="font-semibold">{bid.playerName}</span>
                  <span className="font-mono-pin font-bold text-emerald-700">
                    {formatMoney(bid.amount, true)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Điều khiển trả giá */}
          {me && !me.isBankrupt && (
            <div className="space-y-2.5 pt-1 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Số dư của bạn:{' '}
                  <strong className="text-emerald-700">
                    {formatMoney(me.money)}
                  </strong>
                </span>
                {hasPassed && (
                  <span className="font-bold text-rose-600">
                    Bạn đã rút lui khỏi phiên này
                  </span>
                )}
                {isHighestBidder && (
                  <span className="font-bold text-emerald-700">
                    Bạn đang dẫn đầu!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {quickIncrements.map((inc) => {
                  const targetAmount = auction.currentBid + inc;
                  const canBidThis =
                    canInteract && !isHighestBidder && me.money >= targetAmount;
                  return (
                    <button
                      key={inc}
                      type="button"
                      data-testid={`auction-bid-${inc}`}
                      disabled={!canBidThis}
                      onClick={() => onBid(targetAmount)}
                      className="min-h-[48px] py-2.5 px-2 rounded-2xl font-extrabold text-xs sm:text-sm bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed shadow transition flex flex-col items-center justify-center cursor-pointer"
                    >
                      <span>+{inc}tr</span>
                      <span className="text-[10px] opacity-90 font-mono-pin">
                        ({targetAmount}tr)
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="auction-pass-btn"
                disabled={!canInteract || isHighestBidder}
                onClick={onPass}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl font-bold text-sm text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-45 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                {isHighestBidder
                  ? 'Đang dẫn đầu (không thể rút lui)'
                  : hasPassed
                    ? 'Đã rút lui'
                    : 'Rút lui khỏi đấu giá'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
