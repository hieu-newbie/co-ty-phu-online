import { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Handshake, X } from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  getTokenOption,
  isBuyableTile,
} from '@shared/boardData';
import type { GameState, Player, TradeOffer } from '@shared/types';

export interface TradeDraftPayload {
  toPlayerId: string;
  offeredTileIds: number[];
  offeredMoney: number;
  offeredJailCards: number;
  requestedTileIds: number[];
  requestedMoney: number;
  requestedJailCards: number;
}

interface TradeCreateModalProps {
  me: Player;
  players: Player[];
  game: GameState;
  isConnected: boolean;
  initialPartnerId?: string;
  onSubmitTrade: (draft: TradeDraftPayload) => void;
  onClose: () => void;
}

function isTileHouseFree(game: GameState, tileId: number): boolean {
  const tile = BOARD_TILES[tileId];
  if (!tile || !isBuyableTile(tile)) return false;
  if (tile.type !== 'property') return true;
  return getColorGroupTiles(tile.colorGroup).every(
    (t) => (game.properties[t.id]?.houses ?? 0) === 0
  );
}

export function TradeCreateModal({
  me,
  players,
  game,
  isConnected,
  initialPartnerId,
  onSubmitTrade,
  onClose,
}: TradeCreateModalProps) {
  const partners = useMemo(
    () => players.filter((p) => p.id !== me.id && !p.isBankrupt),
    [players, me.id]
  );

  const [partnerId, setPartnerId] = useState<string>(
    initialPartnerId && partners.some((p) => p.id === initialPartnerId)
      ? initialPartnerId
      : (partners[0]?.id ?? '')
  );
  const [offeredTiles, setOfferedTiles] = useState<number[]>([]);
  const [requestedTiles, setRequestedTiles] = useState<number[]>([]);
  const [offeredMoney, setOfferedMoney] = useState<number>(0);
  const [requestedMoney, setRequestedMoney] = useState<number>(0);
  const [offeredJailCards, setOfferedJailCards] = useState<number>(0);
  const [requestedJailCards, setRequestedJailCards] = useState<number>(0);

  const partner = partners.find((p) => p.id === partnerId) ?? partners[0] ?? null;

  const myTradeableTiles = useMemo(
    () =>
      Object.values(game.properties)
        .filter((p) => p.ownerId === me.id && isTileHouseFree(game, p.tileId))
        .map((p) => p.tileId),
    [game, me.id]
  );

  const partnerTradeableTiles = useMemo(
    () =>
      partner
        ? Object.values(game.properties)
            .filter(
              (p) => p.ownerId === partner.id && isTileHouseFree(game, p.tileId)
            )
            .map((p) => p.tileId)
        : [],
    [game, partner]
  );

  const toggleItem = (list: number[], id: number, setter: (v: number[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSelectPartner = (id: string) => {
    setPartnerId(id);
    setRequestedTiles([]);
    setRequestedMoney(0);
    setRequestedJailCards(0);
  };

  const maxMyCash = Math.max(0, me.money);
  const maxPartnerCash = Math.max(0, partner?.money ?? 0);

  const hasContent =
    offeredTiles.length > 0 ||
    requestedTiles.length > 0 ||
    offeredMoney > 0 ||
    requestedMoney > 0 ||
    offeredJailCards > 0 ||
    requestedJailCards > 0;

  const handleSubmit = () => {
    if (!partner || !hasContent) return;
    onSubmitTrade({
      toPlayerId: partner.id,
      offeredTileIds: offeredTiles,
      offeredMoney: Math.min(maxMyCash, Math.max(0, offeredMoney)),
      offeredJailCards: Math.min(me.getOutOfJailCards, Math.max(0, offeredJailCards)),
      requestedTileIds: requestedTiles,
      requestedMoney: Math.min(maxPartnerCash, Math.max(0, requestedMoney)),
      requestedJailCards: Math.min(
        partner.getOutOfJailCards,
        Math.max(0, requestedJailCards)
      ),
    });
    onClose();
  };

  const renderTileButton = (
    tileId: number,
    selected: boolean,
    onClick: () => void
  ) => {
    const tile = BOARD_TILES[tileId];
    const prop = game.properties[tileId];
    if (!tile) return null;
    const dotColor =
      tile.type === 'property'
        ? COLOR_GROUP_META[tile.colorGroup].hex
        : tile.type === 'station'
          ? '#334155'
          : '#0284C7';
    return (
      <button
        key={tileId}
        type="button"
        onClick={onClick}
        className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl border text-left text-xs font-semibold transition cursor-pointer ${
          selected
            ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm'
            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: dotColor }}
          />
          <span className="truncate">{tile.name}</span>
          {prop?.isMortgaged && (
            <span className="text-[9px] font-extrabold px-1 rounded bg-rose-100 text-rose-700 shrink-0">
              THẾ CHẤP
            </span>
          )}
        </span>
        {selected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
      </button>
    );
  };

  return (
    <div
      data-testid="trade-create-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tạo đề nghị giao dịch"
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh] animate-card-reveal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-cyan-800 to-emerald-800 text-white flex items-center justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Handshake className="w-5 h-5 text-amber-300" />
              Giao dịch & Trao đổi Tài sản
            </h2>
            <p className="text-xs text-cyan-100/85">
              Chỉ được trao đổi các ô đất chưa xây nhà trên toàn nhóm màu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng giao dịch"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto custom-scrollbar space-y-4">
          {/* Chọn đối tác */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Chọn người chơi muốn giao dịch
            </label>
            <div className="flex flex-wrap gap-2">
              {partners.map((p) => {
                const token = getTokenOption(p.tokenId);
                const active = p.id === partner?.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPartner(p.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border-2 text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span>{token.icon}</span>
                    <span>{p.name}</span>
                    {p.isBot && (
                      <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-purple-600 text-white">
                        BOT
                      </span>
                    )}
                    <span className="font-mono-pin text-emerald-700">
                      ({formatMoney(p.money, true)})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {partner && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Cột Bạn đưa */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-emerald-950">
                    Bạn đưa ({me.name})
                  </span>
                  <span className="text-xs font-mono-pin font-bold text-emerald-700">
                    Có: {formatMoney(maxMyCash, true)}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tiền mặt (triệu)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={maxMyCash}
                    step={10}
                    value={offeredMoney}
                    onChange={(e) =>
                      setOfferedMoney(
                        Math.min(maxMyCash, Math.max(0, Number(e.target.value) || 0))
                      )
                    }
                    data-testid="trade-offer-money"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono-pin font-bold text-slate-900"
                  />
                </div>

                {me.getOutOfJailCards > 0 && (
                  <div className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-xl border border-slate-200">
                    <span className="font-semibold">
                      🎫 Thẻ Ra Tù (có {me.getOutOfJailCards})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={me.getOutOfJailCards}
                      value={offeredJailCards}
                      onChange={(e) =>
                        setOfferedJailCards(
                          Math.min(
                            me.getOutOfJailCards,
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        )
                      }
                      className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold"
                    />
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                    Sổ đỏ của bạn ({myTradeableTiles.length} ô khả dụng)
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                    {myTradeableTiles.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">
                        Không có ô đất nào khả dụng
                      </p>
                    ) : (
                      myTradeableTiles.map((tid) =>
                        renderTileButton(tid, offeredTiles.includes(tid), () =>
                          toggleItem(offeredTiles, tid, setOfferedTiles)
                        )
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Cột Bạn nhận */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-amber-950">
                    Bạn yêu cầu ({partner.name})
                  </span>
                  <span className="text-xs font-mono-pin font-bold text-amber-800">
                    Có: {formatMoney(maxPartnerCash, true)}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tiền mặt (triệu)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={maxPartnerCash}
                    step={10}
                    value={requestedMoney}
                    onChange={(e) =>
                      setRequestedMoney(
                        Math.min(
                          maxPartnerCash,
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      )
                    }
                    data-testid="trade-request-money"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono-pin font-bold text-slate-900"
                  />
                </div>

                {partner.getOutOfJailCards > 0 && (
                  <div className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-xl border border-slate-200">
                    <span className="font-semibold">
                      🎫 Thẻ Ra Tù (có {partner.getOutOfJailCards})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={partner.getOutOfJailCards}
                      value={requestedJailCards}
                      onChange={(e) =>
                        setRequestedJailCards(
                          Math.min(
                            partner.getOutOfJailCards,
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        )
                      }
                      className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold"
                    />
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                    Sổ đỏ của {partner.name} ({partnerTradeableTiles.length} ô)
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                    {partnerTradeableTiles.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">
                        Đối phương chưa có ô đất khả dụng
                      </p>
                    ) : (
                      partnerTradeableTiles.map((tid) =>
                        renderTileButton(tid, requestedTiles.includes(tid), () =>
                          toggleItem(requestedTiles, tid, setRequestedTiles)
                        )
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              data-testid="trade-send-btn"
              disabled={!isConnected || !partner || !hasContent}
              onClick={handleSubmit}
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-extrabold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed shadow transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Gửi đề nghị giao dịch
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface TradeIncomingModalProps {
  trade: TradeOffer;
  fromPlayer: Player;
  toPlayer: Player;
  isConnected: boolean;
  onRespond: (tradeId: string, accept: boolean) => void;
}

export function TradeIncomingModal({
  trade,
  fromPlayer,
  toPlayer,
  isConnected,
  onRespond,
}: TradeIncomingModalProps) {
  const fromToken = getTokenOption(fromPlayer.tokenId);

  const renderAssetSummary = (
    tileIds: number[],
    money: number,
    jailCards: number
  ) => {
    const isEmpty = tileIds.length === 0 && money === 0 && jailCards === 0;
    if (isEmpty) {
      return <p className="text-xs text-slate-400 italic">Không có tài sản</p>;
    }
    return (
      <div className="space-y-1.5">
        {money > 0 && (
          <div className="text-sm font-extrabold text-emerald-700 font-mono-pin">
            💵 {formatMoney(money)}
          </div>
        )}
        {jailCards > 0 && (
          <div className="text-xs font-bold text-sky-700">
            🎫 {jailCards} Thẻ Ra Tù Miễn Phí
          </div>
        )}
        {tileIds.map((tid) => {
          const tile = BOARD_TILES[tid];
          if (!tile) return null;
          const dotColor =
            tile.type === 'property'
              ? COLOR_GROUP_META[tile.colorGroup].hex
              : tile.type === 'station'
                ? '#334155'
                : '#0284C7';
          return (
            <div
              key={tid}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-800 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
              />
              <span>{tile.name}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      data-testid="trade-incoming-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Đề nghị giao dịch"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border-2 border-cyan-300 overflow-hidden animate-card-reveal">
        <div className="px-5 py-4 bg-gradient-to-r from-cyan-700 to-emerald-700 text-white">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest opacity-90">
            <Handshake className="w-4 h-4 text-amber-300" />
            ĐỀ NGHỊ GIAO DỊCH MỚI
          </div>
          <h2 className="text-lg font-extrabold mt-0.5">
            {fromToken.icon} {fromPlayer.name} muốn trao đổi với {toPlayer.name}
          </h2>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                Bạn sẽ NHẬN ĐƯỢC
              </div>
              {renderAssetSummary(
                trade.offeredTileIds,
                trade.offeredMoney,
                trade.offeredJailCards
              )}
            </div>

            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-rose-800">
                Bạn sẽ ĐƯA ĐI
              </div>
              {renderAssetSummary(
                trade.requestedTileIds,
                trade.requestedMoney,
                trade.requestedJailCards
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              data-testid="trade-accept-btn"
              disabled={!isConnected}
              onClick={() => onRespond(trade.id, true)}
              className="min-h-[44px] py-3 px-4 rounded-2xl font-extrabold text-sm text-white bg-emerald-600 hover:bg-emerald-500 shadow transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              Chấp nhận
            </button>
            <button
              type="button"
              data-testid="trade-reject-btn"
              disabled={!isConnected}
              onClick={() => onRespond(trade.id, false)}
              className="min-h-[44px] py-3 px-4 rounded-2xl font-extrabold text-sm text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              Từ chối
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
