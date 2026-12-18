import { useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Play,
  Plus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { PLAYER_TOKENS, getTokenOption } from '@shared/boardData';
import type { GameRoom, PlayerTokenId } from '@shared/types';
import { LobbyChat } from './LobbyChat';

interface LobbyScreenProps {
  room: GameRoom;
  currentPlayerId: string;
  isConnected: boolean;
  isStarting: boolean;
  errorMessage: string | null;
  onSelectToken: (tokenId: PlayerTokenId) => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onSendChat: (text: string) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function LobbyScreen({
  room,
  currentPlayerId,
  isConnected,
  isStarting,
  errorMessage,
  onSelectToken,
  onAddBot,
  onRemoveBot,
  onSendChat,
  onStartGame,
  onLeaveRoom,
}: LobbyScreenProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const me = room.players.find((p) => p.id === currentPlayerId);
  const host = room.players.find((p) => p.isHost);
  const connectedCount = room.players.filter((p) => p.isConnected).length;
  const canStart =
    Boolean(me?.isHost) &&
    isConnected &&
    room.players.length >= room.minPlayers &&
    connectedCount >= room.minPlayers;

  const emptySlotsCount = Math.max(0, room.maxPlayers - room.players.length);

  const handleCopyCode = async () => {
    const ok = await copyText(room.code);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyInviteLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    const ok = await copyText(url);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="min-h-dvh px-3 py-4 sm:px-6 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5">
        {/* Top Room Header Bar */}
        <header className="bg-white/95 backdrop-blur-md rounded-3xl shadow-xl shadow-black/25 border border-white/20 p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  <span>Phòng chờ Cờ Tỷ Phú</span>
                  <span>•</span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      isConnected ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {isConnected ? (
                      <>
                        <Wifi className="w-3.5 h-3.5" />
                        Trực tuyến
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5 animate-pulse" />
                        Đang kết nối lại...
                      </>
                    )}
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <span className="text-xs sm:text-sm font-semibold text-slate-500">
                    MÃ PHÒNG:
                  </span>
                  <span
                    data-testid="room-code-display"
                    className="font-mono-pin text-2xl sm:text-3xl font-extrabold tracking-[0.2em] text-emerald-950 bg-amber-100/90 border border-amber-300 px-3.5 py-1 rounded-xl"
                  >
                    {room.code}
                  </span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-4 h-4" />
                    Đã sao chép!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy mã phòng
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    Đã copy link
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" />
                    Link mời
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onLeaveRoom}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Rời phòng</span>
              </button>
            </div>
          </div>
        </header>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-2xl border border-rose-300 bg-rose-50/95 px-4 py-3 text-sm text-rose-800 shadow-lg"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span className="font-medium">{errorMessage}</span>
          </div>
        )}

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Left: Players & Token Switcher & Start Button */}
          <div className="lg:col-span-7 space-y-4">
            {/* Players List Card */}
            <section className="bg-white/95 backdrop-blur-md rounded-3xl shadow-xl shadow-black/25 border border-white/20 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Người chơi trong phòng
                    </h2>
                    <p className="text-xs text-slate-500">
                      {connectedCount}/{room.players.length} sẵn sàng • Tối đa{' '}
                      {room.maxPlayers} người
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {me?.isHost && emptySlotsCount > 0 && (
                    <button
                      type="button"
                      data-testid="add-bot-header-btn"
                      disabled={!isConnected}
                      onClick={onAddBot}
                      className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-sm disabled:opacity-45 transition cursor-pointer"
                    >
                      <Bot className="w-4 h-4" />
                      <span>+ Thêm Bot</span>
                    </button>
                  )}
                  <span className="text-sm font-extrabold text-emerald-800 bg-emerald-100 px-3 py-1 rounded-full">
                    {room.players.length}/{room.maxPlayers}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {room.players.map((player) => {
                  const token = getTokenOption(player.tokenId);
                  const isMe = player.id === currentPlayerId;
                  return (
                    <div
                      key={player.id}
                      data-testid={player.isBot ? 'bot-player-card' : 'player-card'}
                      className={`flex items-center gap-3 p-3 rounded-2xl border-2 transition ${
                        isMe
                          ? 'bg-emerald-50/70 border-emerald-400 shadow-sm'
                          : player.isBot
                            ? 'bg-purple-50/60 border-purple-200'
                            : 'bg-white border-slate-200'
                      } ${!player.isConnected ? 'opacity-65' : ''}`}
                    >
                      <div
                        className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center text-2xl shadow-sm"
                        style={{
                          backgroundColor: token.bgSoft,
                          border: `2px solid ${token.color}`,
                        }}
                      >
                        {token.icon}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 truncate">
                            {player.name}
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-600 text-white shrink-0">
                              Bạn
                            </span>
                          )}
                          {player.isBot && (
                            <span
                              data-testid="bot-badge"
                              className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-purple-600 text-white shrink-0"
                            >
                              <Bot className="w-3 h-3" />
                              BOT
                            </span>
                          )}
                          {player.isHost && (
                            <span
                              title="Chủ phòng"
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 shrink-0"
                            >
                              <Crown className="w-3 h-3" />
                              Chủ phòng
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-xs">
                          <span
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: token.color }}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: token.color }}
                            />
                            {token.name}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              player.isBot
                                ? 'text-purple-700'
                                : player.isConnected
                                  ? 'text-emerald-600'
                                  : 'text-amber-600'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                player.isBot
                                  ? 'bg-purple-500'
                                  : player.isConnected
                                    ? 'bg-emerald-500'
                                    : 'bg-amber-500 animate-pulse'
                              }`}
                            />
                            {player.isBot
                              ? 'Sẵn sàng'
                              : player.isConnected
                                ? 'Trực tuyến'
                                : 'Mất kết nối'}
                          </span>
                        </div>
                      </div>

                      {/* Nút X xóa Bot dành riêng cho Chủ phòng */}
                      {player.isBot && me?.isHost && (
                        <button
                          type="button"
                          data-testid="remove-bot-btn"
                          disabled={!isConnected}
                          onClick={() => onRemoveBot(player.id)}
                          aria-label={`Xóa ${player.name}`}
                          title="Xóa Bot khỏi phòng"
                          className="min-w-[36px] min-h-[36px] shrink-0 rounded-xl bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 hover:border-rose-300 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {Array.from({ length: emptySlotsCount }).map((_, idx) =>
                  me?.isHost ? (
                    <button
                      key={`empty-${idx}`}
                      type="button"
                      data-testid={`empty-slot-add-bot-${idx}`}
                      disabled={!isConnected}
                      onClick={onAddBot}
                      className="min-h-[68px] flex items-center justify-between gap-2 p-3 rounded-2xl border-2 border-dashed border-slate-300 hover:border-purple-400 bg-slate-50/70 hover:bg-purple-50/60 text-slate-500 hover:text-purple-800 transition cursor-pointer disabled:opacity-45 group text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 shrink-0 rounded-2xl border border-dashed border-slate-300 group-hover:border-purple-400 group-hover:bg-purple-100/70 flex items-center justify-center transition">
                          <Plus className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-purple-700 flex items-center gap-1">
                            <Bot className="w-3.5 h-3.5 shrink-0" />
                            <span>+ Thêm Bot</span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            Hoặc chờ bạn bè vào bằng mã PIN
                          </div>
                        </div>
                      </div>
                    </button>
                  ) : (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[68px] flex items-center gap-3 p-3 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 text-slate-400"
                    >
                      <div className="w-11 h-11 rounded-2xl border border-dashed border-slate-300 flex items-center justify-center text-sm font-bold">
                        +
                      </div>
                      <div className="text-xs sm:text-sm font-medium">
                        Đang chờ người chơi...
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Token Switcher inside Lobby */}
              <div className="mt-5 pt-4 border-t border-slate-200/80">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Đổi quân cờ của bạn
                  </span>
                  <span className="text-xs text-slate-400">
                    Mỗi người một màu riêng
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PLAYER_TOKENS.map((option) => {
                    const owner = room.players.find((p) => p.tokenId === option.id);
                    const isMine = owner?.id === currentPlayerId;
                    const isTakenByOther = Boolean(owner && !isMine);

                    return (
                      <button
                        key={option.id}
                        type="button"
                        disabled={isTakenByOther || !isConnected}
                        onClick={() => onSelectToken(option.id)}
                        title={
                          isTakenByOther
                            ? `Đã được ${owner?.name} chọn`
                            : `${option.name} (${option.colorName})`
                        }
                        className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border-2 transition ${
                          isMine
                            ? 'shadow-sm cursor-default'
                            : isTakenByOther
                              ? 'opacity-40 bg-slate-100 border-slate-200 cursor-not-allowed'
                              : 'bg-white border-slate-200 hover:border-slate-400 cursor-pointer'
                        }`}
                        style={
                          isMine
                            ? {
                                borderColor: option.color,
                                backgroundColor: option.bgSoft,
                              }
                            : undefined
                        }
                      >
                        <span className="text-xl leading-none">{option.icon}</span>
                        <span className="mt-1 text-[11px] font-semibold text-slate-700 truncate max-w-full">
                          {isTakenByOther ? owner?.name : option.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Start Game Control Card */}
            <section className="bg-white/95 backdrop-blur-md rounded-3xl shadow-xl shadow-black/25 border border-white/20 p-4 sm:p-5">
              {me?.isHost ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      Sẵn sàng bắt đầu ván đấu?
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500">
                      {canStart
                        ? `Đã đủ ${connectedCount} người chơi trực tuyến. Bạn có thể bắt đầu ngay!`
                        : `Cần ít nhất ${room.minPlayers} người chơi trực tuyến để bật nút bắt đầu.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canStart || isStarting}
                    onClick={onStartGame}
                    className="w-full sm:w-auto min-h-[48px] shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl font-extrabold text-sm sm:text-base text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.99] disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed shadow-lg shadow-emerald-900/20 transition cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    {isStarting ? 'Đang khởi tạo...' : 'Bắt đầu ván đấu'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                      <Crown className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        Đang chờ chủ phòng bắt đầu
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500">
                        Chủ phòng{' '}
                        <span className="font-bold text-slate-800">
                          {host?.name ?? '...'}
                        </span>{' '}
                        sẽ nhấn bắt đầu khi mọi người đã sẵn sàng.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right: Live Quick Chat */}
          <div className="lg:col-span-5">
            <LobbyChat
              messages={room.chatMessages}
              currentPlayerId={currentPlayerId}
              disabled={!isConnected}
              onSendMessage={onSendChat}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
