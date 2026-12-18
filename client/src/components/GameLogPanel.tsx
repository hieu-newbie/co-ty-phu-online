import { useEffect, useRef } from 'react';
import { ScrollText } from 'lucide-react';
import type { GameLogEntry, GameLogType } from '@shared/types';

interface GameLogPanelProps {
  logs: GameLogEntry[];
  variant?: 'center' | 'card';
  heightClass?: string;
}

function getLogBadge(type: GameLogType): { icon: string; toneCenter: string; toneCard: string } {
  switch (type) {
    case 'dice':
      return {
        icon: '🎲',
        toneCenter: 'text-amber-200',
        toneCard: 'text-amber-800 bg-amber-50 border-amber-200/80',
      };
    case 'buy':
      return {
        icon: '🏠',
        toneCenter: 'text-emerald-300',
        toneCard: 'text-emerald-800 bg-emerald-50 border-emerald-200/80',
      };
    case 'rent':
      return {
        icon: '💸',
        toneCenter: 'text-rose-300',
        toneCard: 'text-rose-800 bg-rose-50 border-rose-200/80',
      };
    case 'card':
      return {
        icon: '🃏',
        toneCenter: 'text-sky-300',
        toneCard: 'text-sky-800 bg-sky-50 border-sky-200/80',
      };
    case 'tax':
      return {
        icon: '🏛️',
        toneCenter: 'text-orange-300',
        toneCard: 'text-orange-800 bg-orange-50 border-orange-200/80',
      };
    case 'jail':
      return {
        icon: '⛓️',
        toneCenter: 'text-rose-200',
        toneCard: 'text-rose-900 bg-rose-50 border-rose-200/80',
      };
    case 'build':
      return {
        icon: '🏗️',
        toneCenter: 'text-emerald-300',
        toneCard: 'text-emerald-900 bg-emerald-50 border-emerald-200/80',
      };
    case 'mortgage':
      return {
        icon: '🏦',
        toneCenter: 'text-amber-300',
        toneCard: 'text-amber-900 bg-amber-50 border-amber-200/80',
      };
    case 'auction':
      return {
        icon: '🔨',
        toneCenter: 'text-yellow-300',
        toneCard: 'text-yellow-900 bg-yellow-50 border-yellow-200/80',
      };
    case 'trade':
      return {
        icon: '🤝',
        toneCenter: 'text-cyan-300',
        toneCard: 'text-cyan-900 bg-cyan-50 border-cyan-200/80',
      };
    case 'debt':
      return {
        icon: '⚠️',
        toneCenter: 'text-rose-300 font-semibold',
        toneCard: 'text-rose-900 bg-rose-50 border-rose-300 font-semibold',
      };
    case 'bankrupt':
      return {
        icon: '💥',
        toneCenter: 'text-rose-400 font-bold',
        toneCard: 'text-rose-900 bg-rose-100 border-rose-300 font-bold',
      };
    case 'turn':
      return {
        icon: '➡️',
        toneCenter: 'text-emerald-200/90',
        toneCard: 'text-slate-700 bg-slate-100/80 border-slate-200',
      };
    default:
      return {
        icon: '📍',
        toneCenter: 'text-slate-200',
        toneCard: 'text-slate-700 bg-white border-slate-200/80',
      };
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function GameLogPanel({
  logs,
  variant = 'center',
  heightClass = 'h-32',
}: GameLogPanelProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [logs.length]);

  if (variant === 'center') {
    return (
      <div className="w-full rounded-2xl bg-black/30 border border-emerald-400/20 overflow-hidden flex flex-col">
        <div className="px-3 py-1.5 bg-black/25 border-b border-emerald-400/15 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
            <ScrollText className="w-3.5 h-3.5 text-amber-300" />
            Lịch sử ván đấu
          </span>
          <span className="text-[10px] font-semibold text-emerald-200/70">
            {logs.length} sự kiện
          </span>
        </div>

        <div
          data-testid="game-log-feed"
          className={`${heightClass} overflow-y-auto custom-scrollbar px-3 py-2 space-y-1.5 text-left`}
        >
          {logs.map((entry) => {
            const badge = getLogBadge(entry.type);
            return (
              <div
                key={entry.id}
                className="flex items-start gap-1.5 text-[11px] sm:text-xs leading-snug"
              >
                <span className="shrink-0 leading-none mt-0.5">
                  {entry.playerIcon ?? badge.icon}
                </span>
                <span className={`flex-1 ${badge.toneCenter}`}>{entry.text}</span>
                <span className="shrink-0 text-[9px] text-emerald-200/45 font-mono-pin mt-0.5">
                  {formatTime(entry.timestamp)}
                </span>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white/95 backdrop-blur-md rounded-3xl shadow-xl border border-white/20 overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/80 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <ScrollText className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Lịch sử ván đấu</h3>
            <p className="text-[11px] text-slate-500">Đồng bộ thời gian thực</p>
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-500 bg-slate-200/70 px-2.5 py-0.5 rounded-full">
          {logs.length}
        </span>
      </div>

      <div
        className={`${heightClass} overflow-y-auto custom-scrollbar p-3 space-y-1.5 bg-slate-50/50`}
      >
        {logs.map((entry) => {
          const badge = getLogBadge(entry.type);
          return (
            <div
              key={entry.id}
              className={`flex items-start gap-2 rounded-xl border px-2.5 py-1.5 text-xs leading-snug ${badge.toneCard}`}
            >
              <span className="shrink-0 mt-0.5">
                {entry.playerIcon ?? badge.icon}
              </span>
              <span className="flex-1">{entry.text}</span>
              <span className="shrink-0 text-[10px] opacity-60 font-mono-pin">
                {formatTime(entry.timestamp)}
              </span>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
