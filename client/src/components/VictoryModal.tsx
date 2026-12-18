import { Crown, LogOut, RotateCcw, Trophy } from 'lucide-react';
import {
  calculatePlayerNetWorth,
  formatMoney,
  getTokenOption,
} from '@shared/boardData';
import type { GameRoom } from '@shared/types';

interface VictoryModalProps {
  room: GameRoom;
  currentPlayerId: string;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

export function VictoryModal({
  room,
  currentPlayerId,
  onPlayAgain,
  onLeaveRoom,
}: VictoryModalProps) {
  const game = room.gameState;
  if (!game) return null;

  const me = room.players.find((p) => p.id === currentPlayerId);
  const winner = game.winnerId
    ? room.players.find((p) => p.id === game.winnerId) ?? null
    : null;
  const winnerToken = winner ? getTokenOption(winner.tokenId) : null;

  const rankings = [...room.players]
    .map((player) => ({
      player,
      stats: calculatePlayerNetWorth(player, game.properties),
    }))
    .sort((a, b) => {
      if (a.player.id === game.winnerId) return -1;
      if (b.player.id === game.winnerId) return 1;
      if (a.player.isBankrupt !== b.player.isBankrupt) {
        return a.player.isBankrupt ? 1 : -1;
      }
      return b.stats.totalNetWorth - a.stats.totalNetWorth;
    });

  return (
    <div
      data-testid="victory-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Tổng kết chiến thắng"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border-2 border-amber-300 overflow-hidden animate-card-reveal my-auto">
        {/* Hero Banner */}
        <div className="px-6 py-6 bg-gradient-to-br from-emerald-900 via-teal-900 to-emerald-950 text-white text-center relative overflow-hidden">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-300 text-xs font-extrabold uppercase tracking-wider mb-3">
            <Trophy className="w-4 h-4" />
            VÁN ĐẤU KẾT THÚC • LƯỢT #{game.turnNumber}
          </div>

          {winner && winnerToken ? (
            <>
              <div
                className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center text-4xl shadow-xl border-2 border-amber-300 mb-3"
                style={{ backgroundColor: winnerToken.color }}
              >
                {winnerToken.icon}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-amber-300">
                🏆 {winner.name} là Tân Tỷ Phú!
              </h2>
              <p className="text-sm text-emerald-100/85 mt-1">
                Tổng giá trị tài sản ròng:{' '}
                <strong className="text-white">
                  {formatMoney(
                    calculatePlayerNetWorth(winner, game.properties).totalNetWorth
                  )}
                </strong>
              </p>
            </>
          ) : (
            <h2 className="text-2xl font-extrabold">Ván đấu đã kết thúc</h2>
          )}
        </div>

        {/* Bảng Tổng kết tài sản */}
        <div className="p-5 space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Bảng Tổng Kết Tài Sản Toàn Phòng
          </h3>

          <div className="space-y-2">
            {rankings.map(({ player, stats }, index) => {
              const token = getTokenOption(player.tokenId);
              const isWinner = player.id === game.winnerId;
              return (
                <div
                  key={player.id}
                  className={`p-3.5 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isWinner
                      ? 'bg-amber-50/90 border-amber-400'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-pin text-sm font-extrabold text-slate-500 w-6">
                      #{index + 1}
                    </span>
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-xl border-2 shrink-0"
                      style={{
                        backgroundColor: token.bgSoft,
                        borderColor: token.color,
                      }}
                    >
                      {token.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-slate-900">
                          {player.name}
                        </span>
                        {player.isBot && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-purple-600 text-white">
                            BOT
                          </span>
                        )}
                        {isWinner && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400 text-emerald-950">
                            <Crown className="w-3 h-3" />
                            Vô địch
                          </span>
                        )}
                        {player.isBankrupt && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                            Phá sản
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Tiền mặt: <strong>{formatMoney(stats.cash, true)}</strong> •{' '}
                        {stats.propertyCount} sổ đỏ • {stats.housesCount} nhà /{' '}
                        {stats.hotelsCount} khách sạn
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase font-bold text-slate-400">
                      Tổng tài sản
                    </div>
                    <div className="font-mono-pin text-base font-extrabold text-emerald-700">
                      {formatMoney(stats.totalNetWorth)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-slate-200">
            {me?.isHost ? (
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex-1 py-3 px-5 rounded-2xl font-extrabold text-sm text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow transition inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Quay lại phòng chờ (Chơi ván mới)
              </button>
            ) : (
              <div className="flex-1 py-3 px-4 rounded-2xl bg-slate-100 text-slate-600 text-xs sm:text-sm font-medium text-center">
                Chờ chủ phòng mở ván mới hoặc nhấn Rời phòng
              </div>
            )}

            <button
              type="button"
              onClick={onLeaveRoom}
              className="py-3 px-5 rounded-2xl font-bold text-sm text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Rời phòng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
