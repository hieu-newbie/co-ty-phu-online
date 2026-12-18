import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { QUICK_CHAT_PRESETS } from '@shared/boardData';
import type { ChatMessage } from '@shared/types';

interface LobbyChatProps {
  messages: ChatMessage[];
  currentPlayerId: string;
  disabled?: boolean;
  onSendMessage: (text: string) => void;
  title?: string;
  heightClass?: string;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LobbyChat({
  messages,
  currentPlayerId,
  disabled = false,
  onSendMessage,
  title = 'Chat phòng chờ',
  heightClass = 'h-[360px] sm:h-[420px]',
}: LobbyChatProps) {
  const [text, setText] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSendMessage(trimmed);
    setText('');
  };

  return (
    <div className="bg-white/95 backdrop-blur-md rounded-3xl shadow-xl shadow-black/25 border border-white/20 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/80">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <MessageCircle className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            <p className="text-[11px] text-slate-500">
              Trao đổi nhanh với mọi người trong phòng
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-500 bg-slate-200/70 px-2.5 py-0.5 rounded-full">
          {messages.length}
        </span>
      </div>

      {/* Messages Feed */}
      <div
        className={`${heightClass} overflow-y-auto custom-scrollbar p-4 space-y-3 bg-slate-50/40`}
      >
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400">
            Chưa có tin nhắn nào. Hãy gửi lời chào!
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.type === 'system') {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span className="inline-block text-center text-xs font-medium text-emerald-900/80 bg-emerald-100/80 border border-emerald-200/70 rounded-full px-3 py-1">
                    {msg.text}
                  </span>
                </div>
              );
            }

            const isMe = msg.senderId === currentPlayerId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`flex items-center gap-1.5 mb-1 px-1 ${
                    isMe ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <span className="text-sm leading-none">{msg.senderIcon ?? '🎲'}</span>
                  <span
                    className="text-xs font-bold"
                    style={{ color: msg.senderColor ?? '#0f172a' }}
                  >
                    {isMe ? 'Bạn' : msg.senderName}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words shadow-sm ${
                    isMe
                      ? 'bg-emerald-600 text-white rounded-tr-sm'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-tl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Chat Chips */}
      <div className="px-3 pt-2.5 pb-1.5 border-t border-slate-200/70 bg-white flex gap-1.5 overflow-x-auto custom-scrollbar">
        {QUICK_CHAT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={disabled}
            onClick={() => onSendMessage(preset)}
            className="shrink-0 min-h-[38px] text-xs font-medium px-3 py-1.5 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 text-slate-700 border border-slate-200 transition cursor-pointer disabled:opacity-50"
          >
            {preset}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-white flex items-center gap-2"
      >
        <input
          type="text"
          maxLength={300}
          disabled={disabled}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nhập tin nhắn..."
          className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition"
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          aria-label="Gửi tin nhắn"
          className="shrink-0 min-w-[44px] min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center transition cursor-pointer shadow-sm"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
