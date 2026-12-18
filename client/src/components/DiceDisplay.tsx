import { useEffect, useState } from 'react';
import type { DiceRollResult } from '@shared/types';

interface DiceDisplayProps {
  lastDice: DiceRollResult | null;
  isRolling: boolean;
  compact?: boolean;
}

// Vị trí 9 chấm trong lưới 3x3 (index 0..8)
const PIP_POSITIONS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function SingleDie({
  value,
  rolling,
  compact,
}: {
  value: number;
  rolling: boolean;
  compact: boolean;
}) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  const isRedFace = value === 1 || value === 4;

  return (
    <div
      className={`${
        compact ? 'w-10 h-10 p-1.5 rounded-xl' : 'w-12 h-12 sm:w-14 sm:h-14 p-2 rounded-2xl'
      } bg-gradient-to-br from-white via-amber-50/40 to-slate-100 border-2 border-amber-200/90 shadow-lg shadow-black/30 grid grid-cols-3 grid-rows-3 gap-0.5 place-items-center select-none ${
        rolling ? 'animate-dice-shake' : 'transition-transform duration-200'
      }`}
      aria-label={`Xúc xắc ${value}`}
    >
      {Array.from({ length: 9 }).map((_, idx) => {
        const visible = pips.includes(idx);
        return (
          <span
            key={idx}
            className={`${
              compact ? 'w-1.5 h-1.5' : 'w-2 h-2 sm:w-2.5 sm:h-2.5'
            } rounded-full ${
              visible
                ? isRedFace
                  ? 'bg-rose-600 shadow-inner'
                  : 'bg-slate-800 shadow-inner'
                : 'opacity-0'
            }`}
          />
        );
      })}
    </div>
  );
}

export function DiceDisplay({
  lastDice,
  isRolling,
  compact = false,
}: DiceDisplayProps) {
  const [animFaces, setAnimFaces] = useState<[number, number]>([1, 6]);

  useEffect(() => {
    if (!isRolling) return;
    const interval = setInterval(() => {
      setAnimFaces([
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
      ]);
    }, 85);
    return () => clearInterval(interval);
  }, [isRolling]);

  const die1 = isRolling ? animFaces[0] : (lastDice?.die1 ?? 1);
  const die2 = isRolling ? animFaces[1] : (lastDice?.die2 ?? 6);
  const total = lastDice ? lastDice.total : null;

  return (
    <div className="flex items-center justify-center gap-2.5 sm:gap-3">
      <SingleDie value={die1} rolling={isRolling} compact={compact} />
      <SingleDie value={die2} rolling={isRolling} compact={compact} />

      {!isRolling && total !== null && (
        <div className="flex flex-col items-start pl-1">
          <span className="text-[10px] uppercase tracking-wider text-emerald-200/80 font-semibold">
            Tổng
          </span>
          <div className="flex items-center gap-1.5">
            <span
              data-testid="dice-total"
              className="font-mono-pin text-lg sm:text-xl font-extrabold text-amber-300 leading-none"
            >
              {total}
            </span>
            {lastDice?.isDouble && (
              <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-md bg-amber-400 text-emerald-950 shadow-sm">
                ĐÔI!
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
