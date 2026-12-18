import {
  Building2,
  Hammer,
  Home,
  Landmark,
  LockOpen,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  getHouseSellValue,
  getUnmortgageCost,
  isBuyableTile,
} from '@shared/boardData';
import type {
  GameState,
  Player,
  PropertyColorGroup,
} from '@shared/types';
import type { PropertyManagementCallbacks } from './TitleDeedModal';

interface AssetManagerContentProps {
  player: Player;
  game: GameState;
  isMyTurn: boolean;
  isConnected: boolean;
  management: PropertyManagementCallbacks;
  onInspectTile?: (tileId: number) => void;
}

interface AssetManagerModalProps extends AssetManagerContentProps {
  onClose: () => void;
}

const COLOR_ORDER: PropertyColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

export function AssetManagerContent({
  player,
  game,
  isMyTurn,
  isConnected,
  management,
  onInspectTile,
}: AssetManagerContentProps) {
  const isDebtor =
    game.turnPhase === 'DEBT_RESOLUTION' && game.debt?.debtorId === player.id;
  const canManageNormal =
    isMyTurn &&
    isConnected &&
    (game.turnPhase === 'WAITING_ROLL' || game.turnPhase === 'END_TURN');
  const canLiquidate =
    isConnected &&
    (canManageNormal ||
      isDebtor ||
      (isMyTurn && game.turnPhase === 'DECISION_BUY'));

  const myPropertyIds = Object.values(game.properties)
    .filter((p) => p.ownerId === player.id)
    .map((p) => p.tileId);

  const groupedProperties = COLOR_ORDER.map((group) => {
    const allInGroup = getColorGroupTiles(group);
    const ownedInGroup = allInGroup.filter(
      (t) => game.properties[t.id]?.ownerId === player.id
    );
    return { group, allInGroup, ownedInGroup };
  }).filter((g) => g.ownedInGroup.length > 0);

  const myStationsAndUtils = myPropertyIds
    .map((id) => BOARD_TILES[id])
    .filter(
      (t): t is Extract<(typeof BOARD_TILES)[number], { type: 'station' | 'utility' }> =>
        Boolean(t && (t.type === 'station' || t.type === 'utility'))
    );

  return (
    <div className="space-y-3.5">
      {!canManageNormal && !isDebtor && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 font-medium leading-relaxed">
          Bạn có thể xây/bán nhà, thế chấp hoặc chuộc đất trong lượt của mình (trước khi tung hoặc trước khi kết thúc lượt), hoặc bán/thế chấp khi đang xử lý nợ.
        </div>
      )}

      {myPropertyIds.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-sm text-slate-500">
          Bạn chưa sở hữu ô đất, bến xe hoặc công ty tiện ích nào. Hãy tung xúc xắc mua đất hoặc tham gia đấu giá!
        </div>
      ) : (
        <>
          {/* Nhóm Bất động sản theo màu */}
          {groupedProperties.map(({ group, allInGroup, ownedInGroup }) => {
            const meta = COLOR_GROUP_META[group];
            const ownsFull = ownedInGroup.length === allInGroup.length;
            const anyMortgaged = allInGroup.some(
              (t) => game.properties[t.id]?.isMortgaged
            );
            const anyHouses = allInGroup.some(
              (t) => (game.properties[t.id]?.houses ?? 0) > 0
            );
            const minHouses = ownsFull
              ? Math.min(
                  ...allInGroup.map((t) => game.properties[t.id]?.houses ?? 0)
                )
              : 0;
            const maxHouses = ownsFull
              ? Math.max(
                  ...allInGroup.map((t) => game.properties[t.id]?.houses ?? 0)
                )
              : 0;

            return (
              <div
                key={group}
                className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50/50"
              >
                <div
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs font-extrabold"
                  style={{ backgroundColor: meta.hex, color: meta.textHex }}
                >
                  <span>
                    Nhóm {meta.name} ({ownedInGroup.length}/{allInGroup.length})
                  </span>
                  <span>
                    {ownsFull
                      ? anyMortgaged
                        ? 'Đủ bộ • Có ô thế chấp'
                        : 'Đủ bộ màu • Xây đều ✓'
                      : 'Chưa đủ bộ màu'}
                  </span>
                </div>

                <div className="divide-y divide-slate-200/80">
                  {ownedInGroup.map((tile) => {
                    const prop = game.properties[tile.id]!;
                    const canBuild =
                      canManageNormal &&
                      ownsFull &&
                      !anyMortgaged &&
                      prop.houses < 5 &&
                      prop.houses === minHouses &&
                      player.money >= tile.houseCost;
                    const canSell =
                      (canManageNormal || isDebtor) &&
                      isConnected &&
                      prop.houses > 0 &&
                      prop.houses === maxHouses;
                    const canMortgage =
                      canLiquidate && !prop.isMortgaged && !anyHouses;
                    const unmortgageCost = getUnmortgageCost(tile);
                    const canUnmortgage =
                      canManageNormal &&
                      prop.isMortgaged &&
                      player.money >= unmortgageCost;

                    return (
                      <div
                        key={tile.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                      >
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onInspectTile?.(tile.id)}
                              className="font-bold text-sm text-slate-900 hover:text-emerald-700 underline-offset-2 hover:underline text-left cursor-pointer"
                            >
                              {tile.name}
                            </button>
                            {prop.isMortgaged && (
                              <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-300">
                                ĐÃ THẾ CHẤP
                              </span>
                            )}
                            {prop.houses > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  prop.houses === 5
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {prop.houses === 5 ? (
                                  <>
                                    <Building2 className="w-3 h-3" />
                                    Khách sạn
                                  </>
                                ) : (
                                  <>
                                    <Home className="w-3 h-3" />
                                    {prop.houses} nhà
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Xây: {tile.houseCost}tr • Bán: +{getHouseSellValue(tile)}
                            tr • Thế chấp: +{tile.mortgageValue}tr • Chuộc:{' '}
                            {unmortgageCost}tr
                          </div>
                        </div>

                        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!canBuild}
                            onClick={() => management.onBuildHouse(tile.id)}
                            className="min-h-[44px] sm:min-h-[38px] px-2.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <Hammer className="w-3.5 h-3.5 shrink-0" />
                            <span>{prop.houses === 4 ? 'K.Sạn' : '+Nhà'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={!canSell}
                            onClick={() => management.onSellHouse(tile.id)}
                            className="min-h-[44px] sm:min-h-[38px] px-2.5 py-2 rounded-xl text-xs font-bold text-amber-950 bg-amber-300 hover:bg-amber-200 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                            <span>Bán nhà</span>
                          </button>

                          {!prop.isMortgaged ? (
                            <button
                              type="button"
                              disabled={!canMortgage}
                              onClick={() => management.onMortgage(tile.id)}
                              className="min-h-[44px] sm:min-h-[38px] px-2.5 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                            >
                              <Landmark className="w-3.5 h-3.5 shrink-0" />
                              <span>Thế chấp</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!canUnmortgage}
                              onClick={() => management.onUnmortgage(tile.id)}
                              className="min-h-[44px] sm:min-h-[38px] px-2.5 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                            >
                              <LockOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>Chuộc ({unmortgageCost}tr)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Bến xe & Công ty Điện/Nước */}
          {myStationsAndUtils.length > 0 && (
            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
              <div className="px-3.5 py-2.5 bg-slate-800 text-white text-xs font-extrabold">
                Bến Xe & Công Ty Tiện Ích ({myStationsAndUtils.length})
              </div>
              <div className="divide-y divide-slate-200/80">
                {myStationsAndUtils.map((tile) => {
                  if (!isBuyableTile(tile)) return null;
                  const prop = game.properties[tile.id]!;
                  const unmortgageCost = getUnmortgageCost(tile);
                  const canMortgage = canLiquidate && !prop.isMortgaged;
                  const canUnmortgage =
                    canManageNormal &&
                    prop.isMortgaged &&
                    player.money >= unmortgageCost;

                  return (
                    <div
                      key={tile.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base">
                            {tile.type === 'station'
                              ? '🚌'
                              : tile.utilityKind === 'electric'
                                ? '⚡'
                                : '💧'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onInspectTile?.(tile.id)}
                            className="font-bold text-sm text-slate-900 hover:text-emerald-700 cursor-pointer"
                          >
                            {tile.name}
                          </button>
                          {prop.isMortgaged && (
                            <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-300">
                              ĐÃ THẾ CHẤP
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Thế chấp: +{tile.mortgageValue}tr • Chuộc:{' '}
                          {unmortgageCost}tr
                        </div>
                      </div>

                      <div className="shrink-0">
                        {!prop.isMortgaged ? (
                          <button
                            type="button"
                            disabled={!canMortgage}
                            onClick={() => management.onMortgage(tile.id)}
                            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <Landmark className="w-3.5 h-3.5" />
                            Thế chấp (+{tile.mortgageValue}tr)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canUnmortgage}
                            onClick={() => management.onUnmortgage(tile.id)}
                            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <LockOpen className="w-3.5 h-3.5" />
                            Chuộc ({unmortgageCost}tr)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AssetManagerModal({
  player,
  game,
  isMyTurn,
  isConnected,
  management,
  onInspectTile,
  onClose,
}: AssetManagerModalProps) {
  const myCount = Object.values(game.properties).filter(
    (p) => p.ownerId === player.id
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quản lý tài sản"
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88dvh] animate-card-reveal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Building2 className="w-5 h-5 text-amber-300" />
              Quản lý Tài sản — {player.name}
            </h2>
            <p className="text-xs text-emerald-100/85 mt-0.5">
              Số dư hiện tại:{' '}
              <strong
                className={
                  player.money < 0 ? 'text-rose-300' : 'text-amber-300'
                }
              >
                {formatMoney(player.money)}
              </strong>{' '}
              • Sở hữu {myCount} sổ đỏ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng quản lý tài sản"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto custom-scrollbar">
          <AssetManagerContent
            player={player}
            game={game}
            isMyTurn={isMyTurn}
            isConnected={isConnected}
            management={management}
            onInspectTile={(tid) => {
              onClose();
              onInspectTile?.(tid);
            }}
          />
        </div>
      </div>
    </div>
  );
}
