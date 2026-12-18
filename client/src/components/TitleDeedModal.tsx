import {
  Building2,
  Hammer,
  Home,
  Landmark,
  LockOpen,
  ShieldCheck,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  getHouseSellValue,
  getTokenOption,
  getUnmortgageCost,
  isBuyableTile,
} from '@shared/boardData';
import type {
  BoardTile,
  GameState,
  Player,
  PropertyOwnershipState,
} from '@shared/types';

export interface PropertyManagementCallbacks {
  onBuildHouse: (tileId: number) => void;
  onSellHouse: (tileId: number) => void;
  onMortgage: (tileId: number) => void;
  onUnmortgage: (tileId: number) => void;
}

interface TitleDeedModalProps {
  tile: BoardTile;
  ownership?: PropertyOwnershipState;
  owner?: Player;
  currentPlayer: Player | null;
  game: GameState;
  isMyTurn: boolean;
  isConnected: boolean;
  management: PropertyManagementCallbacks;
  onClose: () => void;
}

export function TitleDeedModal({
  tile,
  ownership,
  owner,
  currentPlayer,
  game,
  isMyTurn,
  isConnected,
  management,
  onClose,
}: TitleDeedModalProps) {
  const allProperties = game.properties;
  const ownerToken = owner ? getTokenOption(owner.tokenId) : null;
  const isOwnerMe = Boolean(currentPlayer && owner && owner.id === currentPlayer.id);
  const isDebtorMe = Boolean(
    currentPlayer &&
      game.turnPhase === 'DEBT_RESOLUTION' &&
      game.debt?.debtorId === currentPlayer.id
  );

  const canManageNormal =
    isOwnerMe &&
    isMyTurn &&
    isConnected &&
    (game.turnPhase === 'WAITING_ROLL' || game.turnPhase === 'END_TURN');
  const canLiquidate =
    isOwnerMe &&
    isConnected &&
    (canManageNormal ||
      isDebtorMe ||
      (isMyTurn && game.turnPhase === 'DECISION_BUY'));

  const groupTiles =
    tile.type === 'property' ? getColorGroupTiles(tile.colorGroup) : [];
  const ownsFullGroup =
    tile.type === 'property' && owner
      ? groupTiles.every((t) => allProperties[t.id]?.ownerId === owner.id)
      : false;
  const anyMortgagedInGroup =
    tile.type === 'property'
      ? groupTiles.some((t) => allProperties[t.id]?.isMortgaged)
      : false;
  const anyHouseInGroup =
    tile.type === 'property'
      ? groupTiles.some((t) => (allProperties[t.id]?.houses ?? 0) > 0)
      : false;

  const minHousesInGroup =
    tile.type === 'property' && ownsFullGroup
      ? Math.min(...groupTiles.map((t) => allProperties[t.id]?.houses ?? 0))
      : 0;
  const maxHousesInGroup =
    tile.type === 'property' && ownsFullGroup
      ? Math.max(...groupTiles.map((t) => allProperties[t.id]?.houses ?? 0))
      : 0;

  const currentHouses = ownership?.houses ?? 0;
  const canBuildHere =
    tile.type === 'property' &&
    canManageNormal &&
    ownsFullGroup &&
    !anyMortgagedInGroup &&
    currentHouses < 5 &&
    currentHouses === minHousesInGroup &&
    (currentPlayer?.money ?? 0) >= tile.houseCost;

  const buildDisabledReason =
    tile.type !== 'property'
      ? ''
      : !ownsFullGroup
        ? 'Cần sở hữu trọn bộ màu để xây nhà'
        : anyMortgagedInGroup
          ? 'Có ô trong nhóm đang thế chấp'
          : currentHouses >= 5
            ? 'Đã đạt cấp Khách sạn tối đa'
            : currentHouses > minHousesInGroup
              ? 'Luật xây đều: xây ô ít nhà hơn trước'
              : (currentPlayer?.money ?? 0) < tile.houseCost
                ? `Cần ${tile.houseCost}tr để xây`
                : !canManageNormal
                  ? 'Chỉ xây trong lượt của bạn'
                  : '';

  const canSellHere =
    tile.type === 'property' &&
    isOwnerMe &&
    isConnected &&
    (canManageNormal || isDebtorMe) &&
    currentHouses > 0 &&
    currentHouses === maxHousesInGroup;

  const canMortgageHere =
    isBuyableTile(tile) &&
    canLiquidate &&
    ownership &&
    !ownership.isMortgaged &&
    (tile.type !== 'property' || !anyHouseInGroup);

  const unmortgageCost = isBuyableTile(tile) ? getUnmortgageCost(tile) : 0;
  const canUnmortgageHere =
    isBuyableTile(tile) &&
    canManageNormal &&
    ownership?.isMortgaged &&
    (currentPlayer?.money ?? 0) >= unmortgageCost;

  const ownedStationsCount =
    tile.type === 'station' && owner
      ? [5, 15, 25, 35].filter(
          (id) =>
            allProperties[id]?.ownerId === owner.id &&
            !allProperties[id]?.isMortgaged
        ).length
      : 0;

  const ownedUtilitiesCount =
    tile.type === 'utility' && owner
      ? [12, 28].filter(
          (id) =>
            allProperties[id]?.ownerId === owner.id &&
            !allProperties[id]?.isMortgaged
        ).length
      : 0;

  const headerBg =
    tile.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].hex
      : tile.type === 'station'
        ? '#1E293B'
        : tile.type === 'utility'
          ? '#0284C7'
          : tile.type === 'chance'
            ? '#D97706'
            : tile.type === 'community_chest'
              ? '#0369A1'
              : tile.type === 'tax'
                ? '#BE123C'
                : '#065F46';

  const headerText =
    tile.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].textHex
      : '#FFFFFF';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Sổ đỏ ${tile.name}`}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white shadow-2xl border-2 border-amber-200/80 overflow-hidden animate-card-reveal my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Sổ Đỏ */}
        <div
          className="px-5 py-4 relative"
          style={{ backgroundColor: headerBg, color: headerText }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng sổ đỏ"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-black/15 hover:bg-black/25 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="text-[11px] font-bold uppercase tracking-widest opacity-85">
            {tile.type === 'property'
              ? `SỔ ĐỎ • NHÓM ${COLOR_GROUP_META[tile.colorGroup].name.toUpperCase()}`
              : tile.type === 'station'
                ? 'SỔ ĐỎ • BẾN XE LIÊN TỈNH'
                : tile.type === 'utility'
                  ? 'SỔ ĐỎ • CÔNG TY TIỆN ÍCH'
                  : `THÔNG TIN Ô #${tile.id}`}
          </div>
          <h3 className="text-xl font-extrabold mt-0.5 pr-8 leading-tight">
            {tile.name}
          </h3>
          <div className="text-xs opacity-90 mt-1 flex items-center gap-2 flex-wrap">
            <span>Ô #{tile.id}</span>
            {tile.region && (
              <>
                <span>•</span>
                <span>{tile.region}</span>
              </>
            )}
            {ownership && tile.type === 'property' && ownership.houses > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-black/20 text-[11px] font-bold">
                {ownership.houses === 5
                  ? '🏨 1 Khách sạn'
                  : `🏠 ${ownership.houses} Nhà`}
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5 max-h-[75dvh] overflow-y-auto custom-scrollbar">
          {/* Trạng thái sở hữu */}
          {isBuyableTile(tile) && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-slate-500">
                Chủ sở hữu
              </span>
              {owner && ownerToken ? (
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-sm border"
                    style={{
                      backgroundColor: ownerToken.bgSoft,
                      borderColor: ownerToken.color,
                    }}
                  >
                    {ownerToken.icon}
                  </span>
                  <span className="text-sm font-bold text-slate-900">
                    {owner.name}
                  </span>
                  {ownership?.isMortgaged && (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-300">
                      ĐÃ THẾ CHẤP
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">
                  Chưa có chủ — Có thể mua
                </span>
              )}
            </div>
          )}

          {/* Bảng thao tác trực tiếp cho chủ sở hữu (Đợt 3) */}
          {isOwnerMe && isBuyableTile(tile) && ownership && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                Quản lý tài sản của bạn
              </div>

              {tile.type === 'property' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canBuildHere}
                    onClick={() => management.onBuildHouse(tile.id)}
                    title={buildDisabledReason}
                    className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Hammer className="w-3.5 h-3.5 shrink-0" />
                    {currentHouses === 4
                      ? `Lên Khách sạn (${tile.houseCost}tr)`
                      : `Xây nhà (${tile.houseCost}tr)`}
                  </button>

                  <button
                    type="button"
                    disabled={!canSellHere}
                    onClick={() => management.onSellHouse(tile.id)}
                    className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-amber-950 bg-amber-300 hover:bg-amber-200 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                    {currentHouses === 5
                      ? `Bán K.Sạn (+${getHouseSellValue(tile)}tr)`
                      : `Bán nhà (+${getHouseSellValue(tile)}tr)`}
                  </button>
                </div>
              )}

              {tile.type === 'property' && buildDisabledReason && currentHouses < 5 && (
                <p className="text-[11px] text-slate-600">{buildDisabledReason}</p>
              )}

              {!ownership.isMortgaged ? (
                <button
                  type="button"
                  disabled={!canMortgageHere}
                  onClick={() => management.onMortgage(tile.id)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-rose-800 bg-rose-100 hover:bg-rose-200 border border-rose-300 disabled:opacity-45 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Landmark className="w-3.5 h-3.5" />
                  Thế chấp đất (+{tile.mortgageValue}tr — 50% giá mua)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canUnmortgageHere}
                  onClick={() => management.onUnmortgage(tile.id)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-white bg-sky-600 hover:bg-sky-500 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  Chuộc lại đất (-{unmortgageCost}tr — 55% giá mua)
                </button>
              )}
            </div>
          )}

          {/* Chi tiết Bất động sản */}
          {tile.type === 'property' && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-2">
                  <div className="text-[11px] font-medium text-amber-800">
                    Giá mua
                  </div>
                  <div className="text-sm font-extrabold text-amber-950">
                    {formatMoney(tile.price, true)}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-2">
                  <div className="text-[11px] font-medium text-emerald-800">
                    Xây mỗi nhà
                  </div>
                  <div className="text-sm font-extrabold text-emerald-950">
                    {formatMoney(tile.houseCost, true)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100 border border-slate-200 p-2">
                  <div className="text-[11px] font-medium text-slate-600">
                    Thế chấp / Chuộc
                  </div>
                  <div className="text-xs font-extrabold text-slate-900 mt-0.5">
                    {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-100 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-600 flex justify-between">
                  <span>Cấp độ công trình</span>
                  <span>Tiền thuê</span>
                </div>
                <div className="divide-y divide-slate-100 text-sm">
                  <div
                    className={`px-3.5 py-1.5 flex justify-between items-center ${
                      ownership &&
                      !ownership.isMortgaged &&
                      ownership.houses === 0 &&
                      !ownsFullGroup
                        ? 'bg-emerald-50 font-bold text-emerald-900'
                        : 'text-slate-700'
                    }`}
                  >
                    <span>Đất trống</span>
                    <span className="font-bold">{formatMoney(tile.rent[0])}</span>
                  </div>
                  <div
                    className={`px-3.5 py-1.5 flex justify-between items-center ${
                      ownership &&
                      !ownership.isMortgaged &&
                      ownership.houses === 0 &&
                      ownsFullGroup
                        ? 'bg-amber-50 font-bold text-amber-900'
                        : 'text-slate-700'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                      Đủ bộ màu (chưa xây nhà) ×2
                    </span>
                    <span className="font-bold text-amber-700">
                      {formatMoney(tile.rent[0] * 2)}
                    </span>
                  </div>
                  {[1, 2, 3, 4].map((houses) => (
                    <div
                      key={houses}
                      className={`px-3.5 py-1.5 flex justify-between items-center ${
                        ownership?.houses === houses
                          ? 'bg-emerald-50 font-bold text-emerald-900'
                          : 'text-slate-700'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Home className="w-3.5 h-3.5 text-emerald-600" />
                        Với {houses} nhà
                      </span>
                      <span className="font-bold">
                        {formatMoney(tile.rent[houses])}
                      </span>
                    </div>
                  ))}
                  <div
                    className={`px-3.5 py-2 flex justify-between items-center ${
                      ownership?.houses === 5
                        ? 'bg-rose-50 font-bold text-rose-900'
                        : 'text-slate-800 bg-slate-50/60'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Building2 className="w-4 h-4 text-rose-600" />
                      Khách sạn
                    </span>
                    <span className="font-extrabold text-rose-700">
                      {formatMoney(tile.rent[5])}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Chi tiết Bến Xe */}
          {tile.type === 'station' && (
            <>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-2.5">
                  <div className="text-[11px] font-medium text-amber-800">
                    Giá mua
                  </div>
                  <div className="text-sm font-extrabold text-amber-950">
                    {formatMoney(tile.price)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100 border border-slate-200 p-2.5">
                  <div className="text-[11px] font-medium text-slate-600">
                    Thế chấp / Chuộc
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-sm overflow-hidden">
                {tile.rentByOwned.map((rent, idx) => {
                  const count = idx + 1;
                  const isActive = ownedStationsCount === count;
                  return (
                    <div
                      key={count}
                      className={`px-3.5 py-2 flex justify-between ${
                        isActive
                          ? 'bg-emerald-50 font-bold text-emerald-900'
                          : 'text-slate-700'
                      }`}
                    >
                      <span>Sở hữu {count} Bến xe</span>
                      <span className="font-bold">{formatMoney(rent)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Chi tiết Công ty Điện / Nước */}
          {tile.type === 'utility' && (
            <>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-2.5">
                  <div className="text-[11px] font-medium text-amber-800">
                    Giá mua
                  </div>
                  <div className="text-sm font-extrabold text-amber-950">
                    {formatMoney(tile.price)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100 border border-slate-200 p-2.5">
                  <div className="text-[11px] font-medium text-slate-600">
                    Thế chấp / Chuộc
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-sm overflow-hidden">
                <div
                  className={`px-3.5 py-2 flex justify-between ${
                    ownedUtilitiesCount === 1
                      ? 'bg-emerald-50 font-bold text-emerald-900'
                      : 'text-slate-700'
                  }`}
                >
                  <span>Sở hữu 1 Công ty (Điện hoặc Nước)</span>
                  <span className="font-bold">4× điểm xúc xắc</span>
                </div>
                <div
                  className={`px-3.5 py-2 flex justify-between ${
                    ownedUtilitiesCount === 2
                      ? 'bg-emerald-50 font-bold text-emerald-900'
                      : 'text-slate-700'
                  }`}
                >
                  <span>Sở hữu cả 2 Công ty (Điện & Nước)</span>
                  <span className="font-bold">10× điểm xúc xắc</span>
                </div>
              </div>
            </>
          )}

          {/* Các ô đặc biệt khác */}
          {!isBuyableTile(tile) && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 leading-relaxed">
              {tile.description ?? 'Ô sự kiện đặc biệt trên bàn cờ Cờ Tỷ Phú.'}
              {tile.type === 'tax' && (
                <div className="mt-2 font-extrabold text-rose-700">
                  Mức thuế phải nộp: {formatMoney(tile.taxAmount)}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition cursor-pointer"
          >
            Đóng Sổ Đỏ
          </button>
        </div>
      </div>
    </div>
  );
}
