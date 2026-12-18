import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  KeyRound,
  PlusCircle,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BOARD_TILES, GAME_CONFIG, PLAYER_TOKENS } from '@shared/boardData';
import type { PlayerTokenId } from '@shared/types';

interface HomeScreenProps {
  playerName: string;
  tokenId: PlayerTokenId;
  initialRoomCode: string;
  isConnected: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onPlayerNameChange: (name: string) => void;
  onTokenChange: (tokenId: PlayerTokenId) => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomCode: string) => void;
  onClearError: () => void;
}

export function HomeScreen({
  playerName,
  tokenId,
  initialRoomCode,
  isConnected,
  isSubmitting,
  errorMessage,
  onPlayerNameChange,
  onTokenChange,
  onCreateRoom,
  onJoinRoom,
  onClearError,
}: HomeScreenProps) {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [roomCode, setRoomCode] = useState(initialRoomCode);

  const selectedToken =
    PLAYER_TOKENS.find((t) => t.id === tokenId) ?? PLAYER_TOKENS[0];

  const handleRoomCodeChange = (value: string) => {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setRoomCode(cleaned);
    if (errorMessage) onClearError();
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    onJoinRoom(roomCode);
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    onCreateRoom();
  };

  return (
    <div className="min-h-dvh px-4 py-6 sm:px-6 sm:py-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-4xl">
        {/* Top Hero Header */}
        <header className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-900/80 border border-emerald-500/30 text-emerald-100 text-xs sm:text-sm font-medium mb-4 shadow-sm backdrop-blur-sm">
            {isConnected ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                <span>Máy chủ trực tuyến</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                <span>Đang kết nối máy chủ...</span>
              </>
            )}
            <span className="text-emerald-500">•</span>
            <span>{BOARD_TILES.length} ô Việt Nam</span>
            <span className="text-emerald-500">•</span>
            <span>
              {GAME_CONFIG.MIN_PLAYERS}–{GAME_CONFIG.MAX_PLAYERS} người
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-sm">
            CỜ TỶ PHÚ{' '}
            <span className="bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 bg-clip-text text-transparent">
              VIỆT NAM
            </span>
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-emerald-100/80 max-w-xl mx-auto">
            Chinh phục 40 địa danh dọc miền đất nước cùng bạn bè theo thời gian thực.
            Tạo phòng với mã PIN 6 ký tự hoặc tham gia ngay!
          </p>
        </header>

        {/* Main Card */}
        <div className="bg-white/95 backdrop-blur-md rounded-3xl shadow-2xl shadow-black/35 border border-white/20 overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Column: Player Identity & Token Picker */}
            <section className="lg:col-span-7 p-5 sm:p-7 border-b lg:border-b-0 lg:border-r border-slate-200/80">
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shadow-sm border"
                    style={{
                      backgroundColor: selectedToken.bgSoft,
                      borderColor: selectedToken.borderColor,
                    }}
                  >
                    {selectedToken.icon}
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Hồ sơ người chơi
                    </h2>
                    <p className="text-xs text-slate-500">
                      Chọn tên hiển thị và quân cờ đại diện
                    </p>
                  </div>
                </div>
                <span
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                  style={{
                    backgroundColor: selectedToken.bgSoft,
                    color: selectedToken.color,
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: selectedToken.color }}
                  />
                  {selectedToken.name}
                </span>
              </div>

              {/* Player Name Input */}
              <div className="mb-5">
                <label
                  htmlFor="player-name-input"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Tên hiển thị
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => {
                    onPlayerNameChange(e.target.value);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="Nhập tên của bạn (2–20 ký tự)..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-4 py-3 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-emerald-500/15 transition"
                />
              </div>

              {/* 6 Token & Color Choices */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-slate-700">
                    Màu & Biểu tượng quân cờ
                  </span>
                  <span className="text-xs text-slate-500">6 lựa chọn</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PLAYER_TOKENS.map((option) => {
                    const isSelected = option.id === tokenId;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onTokenChange(option.id)}
                        className={`relative flex items-center gap-2.5 p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                          isSelected
                            ? 'shadow-md scale-[1.01]'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                        style={
                          isSelected
                            ? {
                                borderColor: option.color,
                                backgroundColor: option.bgSoft,
                              }
                            : undefined
                        }
                      >
                        <div
                          className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-xl shadow-sm"
                          style={{
                            backgroundColor: isSelected ? '#FFFFFF' : option.bgSoft,
                            border: `1.5px solid ${option.borderColor}`,
                          }}
                        >
                          {option.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {option.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: option.color }}
                            />
                            <span className="truncate">{option.colorName}</span>
                          </div>
                        </div>

                        {isSelected && (
                          <span
                            className="absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center text-white shadow-sm"
                            style={{ backgroundColor: option.color }}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Right Column: Create or Join Room */}
            <section className="lg:col-span-5 p-5 sm:p-7 bg-slate-50/75 flex flex-col justify-between">
              <div>
                {/* Segmented Switch */}
                <div
                  className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/80 mb-5"
                  role="tablist"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'create'}
                    onClick={() => {
                      setActiveTab('create');
                      if (errorMessage) onClearError();
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-sm font-bold transition cursor-pointer ${
                      activeTab === 'create'
                        ? 'bg-white text-emerald-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <PlusCircle className="w-4 h-4" />
                    Tạo phòng
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'join'}
                    onClick={() => {
                      setActiveTab('join');
                      if (errorMessage) onClearError();
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-sm font-bold transition cursor-pointer ${
                      activeTab === 'join'
                        ? 'bg-white text-emerald-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                    Vào phòng
                  </button>
                </div>

                {/* Error Alert */}
                {errorMessage && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span className="font-medium leading-snug">{errorMessage}</span>
                  </div>
                )}

                {activeTab === 'create' ? (
                  <form onSubmit={handleCreateSubmit} className="space-y-4">
                    <div className="rounded-2xl bg-emerald-50/90 border border-emerald-200/80 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        <span>Phòng chơi riêng tư với mã PIN</span>
                      </div>
                      <ul className="text-xs sm:text-sm text-emerald-900/80 space-y-1.5">
                        <li>• Tự động tạo mã PIN 6 ký tự dễ chia sẻ</li>
                        <li>• Hỗ trợ từ 2 đến 6 người chơi trực tuyến</li>
                        <li>• Tự động kết nối lại nếu tải lại trang (F5)</li>
                      </ul>
                    </div>

                    <button
                      type="submit"
                      disabled={!isConnected || isSubmitting}
                      className="w-full min-h-[48px] py-3.5 px-5 rounded-2xl font-bold text-base text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-900/20 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <PlusCircle className="w-5 h-5" />
                      {isSubmitting ? 'Đang tạo phòng...' : 'Tạo phòng ngay'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleJoinSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="room-pin-input"
                        className="block text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        Nhập mã PIN 6 ký tự
                      </label>
                      <input
                        id="room-pin-input"
                        type="text"
                        inputMode="text"
                        autoComplete="off"
                        maxLength={6}
                        value={roomCode}
                        onChange={(e) => handleRoomCodeChange(e.target.value)}
                        placeholder="VD: VN2026"
                        className="w-full font-mono-pin tracking-[0.35em] text-center uppercase text-2xl font-extrabold rounded-2xl border-2 border-slate-300 bg-white px-4 py-3.5 text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-4 focus:ring-amber-500/15 transition"
                      />
                      <p className="mt-1.5 text-xs text-slate-500 text-center">
                        Xin mã PIN 6 ký tự từ chủ phòng để tham gia
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={!isConnected || isSubmitting || roomCode.length < 6}
                      className="w-full min-h-[48px] py-3.5 px-5 rounded-2xl font-bold text-base text-slate-950 bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-amber-900/15 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Users className="w-5 h-5" />
                      {isSubmitting ? 'Đang vào phòng...' : 'Tham gia phòng'}
                    </button>
                  </form>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
                <span>Vốn khởi điểm: 1.500 triệu</span>
                <span>Qua BẮT ĐẦU: +200 triệu</span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
