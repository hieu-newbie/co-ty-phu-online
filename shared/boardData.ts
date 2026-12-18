import type {
  BoardTile,
  BuyableTile,
  GameCard,
  Player,
  PlayerTokenId,
  PlayerTokenOption,
  PropertyColorGroup,
  PropertyOwnershipState,
  PropertyTile,
} from './types';

// ============================================================================
// Hằng số cấu hình luật chơi chuẩn quốc tế (đơn vị: triệu đồng)
// ============================================================================

export const GAME_CONFIG = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 6,
  BOARD_SIZE: 40,
  STARTING_MONEY: 1500, // 1.500 triệu (1,5 tỷ)
  PASS_GO_BONUS: 200, // +200 triệu khi đi qua ô BẮT ĐẦU
  JAIL_TILE_ID: 10,
  GO_TO_JAIL_TILE_ID: 30,
  JAIL_BAIL_AMOUNT: 50,
  AUCTION_INITIAL_MS: 15000, // 15 giây mở phiên đấu giá
  AUCTION_RESET_MS: 8000, // Reset về 8 giây mỗi khi có người trả giá cao hơn
  AUCTION_MIN_STEP: 10, // Bước giá tối thiểu 10 triệu
  CURRENCY_UNIT: 'tr',
  CURRENCY_FULL_UNIT: 'triệu',
} as const;

export function formatMoney(amount: number, compact = false): string {
  const formatted = amount.toLocaleString('vi-VN');
  return compact ? `${formatted}tr` : `${formatted} triệu`;
}

export function isBuyableTile(tile: BoardTile): tile is BuyableTile {
  return (
    tile.type === 'property' ||
    tile.type === 'station' ||
    tile.type === 'utility'
  );
}

/** Giá chuộc đất = 55% giá mua (50% gốc thế chấp + 10% lãi) */
export function getUnmortgageCost(tile: BuyableTile): number {
  return Math.ceil((tile.mortgageValue * 11) / 10);
}

/** Giá bán lại 1 nhà / khách sạn = 50% giá xây */
export function getHouseSellValue(tile: PropertyTile): number {
  return Math.floor(tile.houseCost / 2);
}

/** Lấy danh sách tất cả ô thuộc cùng 1 nhóm màu */
export function getColorGroupTiles(group: PropertyColorGroup): PropertyTile[] {
  return BOARD_TILES.filter(
    (t): t is PropertyTile => t.type === 'property' && t.colorGroup === group
  );
}

/** Tính tổng giá trị tài sản ròng của người chơi (tiền mặt + sổ đỏ + nhà/khách sạn) */
export function calculatePlayerNetWorth(
  player: Player,
  properties: Record<number, PropertyOwnershipState>
): {
  cash: number;
  propertyValue: number;
  buildingsValue: number;
  totalNetWorth: number;
  propertyCount: number;
  housesCount: number;
  hotelsCount: number;
} {
  let propertyValue = 0;
  let buildingsValue = 0;
  let propertyCount = 0;
  let housesCount = 0;
  let hotelsCount = 0;

  for (const prop of Object.values(properties)) {
    if (prop.ownerId !== player.id) continue;
    const tile = BOARD_TILES[prop.tileId];
    if (!tile || !isBuyableTile(tile)) continue;

    propertyCount += 1;
    propertyValue += prop.isMortgaged ? tile.mortgageValue : tile.price;

    if (tile.type === 'property' && prop.houses > 0) {
      if (prop.houses === 5) {
        hotelsCount += 1;
        buildingsValue += tile.houseCost * 5;
      } else {
        housesCount += prop.houses;
        buildingsValue += tile.houseCost * prop.houses;
      }
    }
  }

  const cash = player.isBankrupt ? 0 : player.money;
  return {
    cash,
    propertyValue,
    buildingsValue,
    totalNetWorth: cash + propertyValue + buildingsValue,
    propertyCount,
    housesCount,
    hotelsCount,
  };
}

// ============================================================================
// Bảng màu 8 nhóm bất động sản
// ============================================================================

export const COLOR_GROUP_META: Record<
  PropertyColorGroup,
  { name: string; hex: string; textHex: string; count: number }
> = {
  brown: { name: 'Nâu', hex: '#8B4513', textHex: '#FFFFFF', count: 2 },
  light_blue: { name: 'Xanh Nhạt', hex: '#38BDF8', textHex: '#0F172A', count: 3 },
  pink: { name: 'Hồng', hex: '#EC4899', textHex: '#FFFFFF', count: 3 },
  orange: { name: 'Cam', hex: '#F97316', textHex: '#FFFFFF', count: 3 },
  red: { name: 'Đỏ', hex: '#EF4444', textHex: '#FFFFFF', count: 3 },
  yellow: { name: 'Vàng', hex: '#EAB308', textHex: '#0F172A', count: 3 },
  green: { name: 'Xanh Lá', hex: '#16A34A', textHex: '#FFFFFF', count: 3 },
  dark_blue: { name: 'Xanh Dương Đậm', hex: '#1D4ED8', textHex: '#FFFFFF', count: 2 },
};

// ============================================================================
// 6 lựa chọn Màu & Biểu tượng quân cờ
// ============================================================================

export const PLAYER_TOKENS: PlayerTokenOption[] = [
  {
    id: 'xe-may',
    name: 'Xe Máy',
    icon: '🛵',
    color: '#E11D48',
    colorName: 'Đỏ Son',
    bgSoft: '#FFE4E6',
    borderColor: '#FB7185',
  },
  {
    id: 'thuyen-rong',
    name: 'Thuyền Rồng',
    icon: '⛵',
    color: '#2563EB',
    colorName: 'Xanh Biển',
    bgSoft: '#DBEAFE',
    borderColor: '#60A5FA',
  },
  {
    id: 'non-la',
    name: 'Nón Lá',
    icon: '👒',
    color: '#059669',
    colorName: 'Xanh Ngọc',
    bgSoft: '#D1FAE5',
    borderColor: '#34D399',
  },
  {
    id: 'vuong-mien',
    name: 'Vương Miện',
    icon: '👑',
    color: '#D97706',
    colorName: 'Vàng Đồng',
    bgSoft: '#FEF3C7',
    borderColor: '#FBBF24',
  },
  {
    id: 'den-long',
    name: 'Đèn Lồng',
    icon: '🏮',
    color: '#7C3AED',
    colorName: 'Tím Huế',
    bgSoft: '#EDE9FE',
    borderColor: '#A78BFA',
  },
  {
    id: 'mu-ty-phu',
    name: 'Mũ Tỷ Phú',
    icon: '🎩',
    color: '#0891B2',
    colorName: 'Xanh Lam',
    bgSoft: '#CFFAFE',
    borderColor: '#22D3EE',
  },
];

export function getTokenOption(tokenId: PlayerTokenId): PlayerTokenOption {
  return PLAYER_TOKENS.find((t) => t.id === tokenId) ?? PLAYER_TOKENS[0];
}

// ============================================================================
// Câu chat nhanh gợi ý trong phòng chờ
// ============================================================================

export const QUICK_CHAT_PRESETS: string[] = [
  'Xin chào mọi người! 👋',
  'Sẵn sàng rồi! 🔥',
  'Bắt đầu đi chủ phòng! 🎲',
  'Đợi mình 1 xíu nhé ⏳',
  'Chúc cả nhà may mắn! 🍀',
  'Lên kèo tỷ phú thôi! 💰',
];

// ============================================================================
// 40 Ô BÀN CỜ CHUẨN QUỐC TẾ - CHỦ ĐỀ VIỆT NAM
// Cấu trúc:
// - 4 ô góc: 0, 10, 20, 30
// - 22 ô bất động sản (8 nhóm màu)
// - 4 bến xe: 5, 15, 25, 35
// - 2 công ty Điện / Nước: 12, 28
// - 3 ô Cơ Hội: 7, 22, 36
// - 3 ô Khí Vận: 2, 17, 33
// - 2 ô Thuế: 4, 38
// ============================================================================

export const BOARD_TILES: BoardTile[] = [
  // --- CẠNH DƯỚI (0 -> 10) ---
  {
    id: 0,
    name: 'BẮT ĐẦU',
    shortName: 'BẮT ĐẦU',
    type: 'go',
    passBonus: GAME_CONFIG.PASS_GO_BONUS,
    description: 'Nhận 200 triệu mỗi khi đi qua hoặc dừng tại ô này.',
  },
  {
    id: 1,
    name: 'Phố Cổ Hội An',
    shortName: 'Hội An',
    region: 'Quảng Nam',
    type: 'property',
    colorGroup: 'brown',
    price: 60,
    rent: [2, 10, 30, 90, 160, 250],
    houseCost: 50,
    mortgageValue: 30,
  },
  {
    id: 2,
    name: 'Khí Vận',
    shortName: 'Khí Vận',
    type: 'community_chest',
    description: 'Rút một thẻ bài Khí Vận.',
  },
  {
    id: 3,
    name: 'Phố Cổ Đồng Văn',
    shortName: 'Đồng Văn',
    region: 'Hà Giang',
    type: 'property',
    colorGroup: 'brown',
    price: 60,
    rent: [4, 20, 60, 180, 320, 450],
    houseCost: 50,
    mortgageValue: 30,
  },
  {
    id: 4,
    name: 'Thuế Thu Nhập',
    shortName: 'Thuế TN',
    type: 'tax',
    taxAmount: 200,
    description: 'Nộp 200 triệu tiền thuế thu nhập vào ngân hàng.',
  },
  {
    id: 5,
    name: 'Bến Xe Miền Đông',
    shortName: 'BX Miền Đông',
    region: 'TP.HCM',
    type: 'station',
    price: 200,
    rentByOwned: [25, 50, 100, 200],
    mortgageValue: 100,
  },
  {
    id: 6,
    name: 'Bãi Sau Vũng Tàu',
    shortName: 'Vũng Tàu',
    region: 'Bà Rịa - VT',
    type: 'property',
    colorGroup: 'light_blue',
    price: 100,
    rent: [6, 30, 90, 270, 400, 550],
    houseCost: 50,
    mortgageValue: 50,
  },
  {
    id: 7,
    name: 'Cơ Hội',
    shortName: 'Cơ Hội',
    type: 'chance',
    description: 'Rút một thẻ bài Cơ Hội.',
  },
  {
    id: 8,
    name: 'Biển Mũi Né',
    shortName: 'Mũi Né',
    region: 'Bình Thuận',
    type: 'property',
    colorGroup: 'light_blue',
    price: 100,
    rent: [6, 30, 90, 270, 400, 550],
    houseCost: 50,
    mortgageValue: 50,
  },
  {
    id: 9,
    name: 'Vịnh Nha Trang',
    shortName: 'Nha Trang',
    region: 'Khánh Hòa',
    type: 'property',
    colorGroup: 'light_blue',
    price: 120,
    rent: [8, 40, 100, 300, 450, 600],
    houseCost: 50,
    mortgageValue: 60,
  },
  {
    id: 10,
    name: 'NHÀ TÙ / THĂM TÙ',
    shortName: 'NHÀ TÙ',
    type: 'jail',
    description: 'Chỉ ghé thăm nếu tự đi tới; bị giam nếu vào từ ô Vào Tù hoặc rút thẻ.',
  },

  // --- CẠNH TRÁI (11 -> 20) ---
  {
    id: 11,
    name: 'Hồ Xuân Hương',
    shortName: 'Đà Lạt',
    region: 'Lâm Đồng',
    type: 'property',
    colorGroup: 'pink',
    price: 140,
    rent: [10, 50, 150, 450, 625, 750],
    houseCost: 100,
    mortgageValue: 70,
  },
  {
    id: 12,
    name: 'Công Ty Điện Lực',
    shortName: 'Điện Lực',
    region: 'EVN',
    type: 'utility',
    utilityKind: 'electric',
    price: 150,
    rentMultipliers: [4, 10],
    mortgageValue: 75,
    description: 'Tiền thuê bằng 4x điểm xúc xắc (hoặc 10x nếu sở hữu cả Điện & Nước).',
  },
  {
    id: 13,
    name: 'Đỉnh Fansipan',
    shortName: 'Sa Pa',
    region: 'Lào Cai',
    type: 'property',
    colorGroup: 'pink',
    price: 140,
    rent: [10, 50, 150, 450, 625, 750],
    houseCost: 100,
    mortgageValue: 70,
  },
  {
    id: 14,
    name: 'Cao Nguyên Mộc Châu',
    shortName: 'Mộc Châu',
    region: 'Sơn La',
    type: 'property',
    colorGroup: 'pink',
    price: 160,
    rent: [12, 60, 180, 500, 700, 900],
    houseCost: 100,
    mortgageValue: 80,
  },
  {
    id: 15,
    name: 'Bến Xe Miền Tây',
    shortName: 'BX Miền Tây',
    region: 'TP.HCM',
    type: 'station',
    price: 200,
    rentByOwned: [25, 50, 100, 200],
    mortgageValue: 100,
  },
  {
    id: 16,
    name: 'Chợ Nổi Cái Răng',
    shortName: 'Cần Thơ',
    region: 'Cần Thơ',
    type: 'property',
    colorGroup: 'orange',
    price: 180,
    rent: [14, 70, 200, 550, 750, 950],
    houseCost: 100,
    mortgageValue: 90,
  },
  {
    id: 17,
    name: 'Khí Vận',
    shortName: 'Khí Vận',
    type: 'community_chest',
    description: 'Rút một thẻ bài Khí Vận.',
  },
  {
    id: 18,
    name: 'Đảo Ngọc Phú Quốc',
    shortName: 'Phú Quốc',
    region: 'Kiên Giang',
    type: 'property',
    colorGroup: 'orange',
    price: 180,
    rent: [14, 70, 200, 550, 750, 950],
    houseCost: 100,
    mortgageValue: 90,
  },
  {
    id: 19,
    name: 'Quần Đảo Côn Đảo',
    shortName: 'Côn Đảo',
    region: 'Bà Rịa - VT',
    type: 'property',
    colorGroup: 'orange',
    price: 200,
    rent: [16, 80, 220, 600, 800, 1000],
    houseCost: 100,
    mortgageValue: 100,
  },
  {
    id: 20,
    name: 'ĐỖ XE MIỄN PHÍ',
    shortName: 'ĐỖ XE',
    type: 'free_parking',
    description: 'Nghỉ chân an toàn, không phải trả phí.',
  },

  // --- CẠNH TRÊN (21 -> 30) ---
  {
    id: 21,
    name: 'Đại Nội Huế',
    shortName: 'Cố Đô Huế',
    region: 'Thừa Thiên Huế',
    type: 'property',
    colorGroup: 'red',
    price: 220,
    rent: [18, 90, 250, 700, 875, 1050],
    houseCost: 150,
    mortgageValue: 110,
  },
  {
    id: 22,
    name: 'Cơ Hội',
    shortName: 'Cơ Hội',
    type: 'chance',
    description: 'Rút một thẻ bài Cơ Hội.',
  },
  {
    id: 23,
    name: 'Cầu Rồng Đà Nẵng',
    shortName: 'Cầu Rồng',
    region: 'Đà Nẵng',
    type: 'property',
    colorGroup: 'red',
    price: 220,
    rent: [18, 90, 250, 700, 875, 1050],
    houseCost: 150,
    mortgageValue: 110,
  },
  {
    id: 24,
    name: 'Bà Nà Hills',
    shortName: 'Bà Nà',
    region: 'Đà Nẵng',
    type: 'property',
    colorGroup: 'red',
    price: 240,
    rent: [20, 100, 300, 750, 925, 1100],
    houseCost: 150,
    mortgageValue: 120,
  },
  {
    id: 25,
    name: 'Bến Xe Đà Nẵng',
    shortName: 'BX Đà Nẵng',
    region: 'Đà Nẵng',
    type: 'station',
    price: 200,
    rentByOwned: [25, 50, 100, 200],
    mortgageValue: 100,
  },
  {
    id: 26,
    name: 'Vịnh Hạ Long',
    shortName: 'Hạ Long',
    region: 'Quảng Ninh',
    type: 'property',
    colorGroup: 'yellow',
    price: 260,
    rent: [22, 110, 330, 800, 975, 1150],
    houseCost: 150,
    mortgageValue: 130,
  },
  {
    id: 27,
    name: 'Quần Thể Tràng An',
    shortName: 'Tràng An',
    region: 'Ninh Bình',
    type: 'property',
    colorGroup: 'yellow',
    price: 260,
    rent: [22, 110, 330, 800, 975, 1150],
    houseCost: 150,
    mortgageValue: 130,
  },
  {
    id: 28,
    name: 'Công Ty Cấp Nước',
    shortName: 'Cấp Nước',
    region: 'Nước Sạch',
    type: 'utility',
    utilityKind: 'water',
    price: 150,
    rentMultipliers: [4, 10],
    mortgageValue: 75,
    description: 'Tiền thuê bằng 4x điểm xúc xắc (hoặc 10x nếu sở hữu cả Điện & Nước).',
  },
  {
    id: 29,
    name: 'Đảo Cát Bà',
    shortName: 'Cát Bà',
    region: 'Hải Phòng',
    type: 'property',
    colorGroup: 'yellow',
    price: 280,
    rent: [24, 120, 360, 850, 1025, 1200],
    houseCost: 150,
    mortgageValue: 140,
  },
  {
    id: 30,
    name: 'VÀO TÙ',
    shortName: 'VÀO TÙ',
    type: 'go_to_jail',
    description: 'Đi thẳng vào Nhà Tù, không đi qua BẮT ĐẦU và không nhận 200 triệu.',
  },

  // --- CẠNH PHẢI (31 -> 39) ---
  {
    id: 31,
    name: 'Chợ Bến Thành',
    shortName: 'Bến Thành',
    region: 'TP.HCM',
    type: 'property',
    colorGroup: 'green',
    price: 300,
    rent: [26, 130, 390, 900, 1100, 1275],
    houseCost: 200,
    mortgageValue: 150,
  },
  {
    id: 32,
    name: 'Phố Đi Bộ Nguyễn Huệ',
    shortName: 'Nguyễn Huệ',
    region: 'TP.HCM',
    type: 'property',
    colorGroup: 'green',
    price: 300,
    rent: [26, 130, 390, 900, 1100, 1275],
    houseCost: 200,
    mortgageValue: 150,
  },
  {
    id: 33,
    name: 'Khí Vận',
    shortName: 'Khí Vận',
    type: 'community_chest',
    description: 'Rút một thẻ bài Khí Vận.',
  },
  {
    id: 34,
    name: 'Landmark 81',
    shortName: 'Landmark 81',
    region: 'TP.HCM',
    type: 'property',
    colorGroup: 'green',
    price: 320,
    rent: [28, 150, 450, 1000, 1200, 1400],
    houseCost: 200,
    mortgageValue: 160,
  },
  {
    id: 35,
    name: 'Bến Xe Mỹ Đình',
    shortName: 'BX Mỹ Đình',
    region: 'Hà Nội',
    type: 'station',
    price: 200,
    rentByOwned: [25, 50, 100, 200],
    mortgageValue: 100,
  },
  {
    id: 36,
    name: 'Cơ Hội',
    shortName: 'Cơ Hội',
    type: 'chance',
    description: 'Rút một thẻ bài Cơ Hội.',
  },
  {
    id: 37,
    name: 'Hồ Tây',
    shortName: 'Hồ Tây',
    region: 'Hà Nội',
    type: 'property',
    colorGroup: 'dark_blue',
    price: 350,
    rent: [35, 175, 500, 1100, 1300, 1500],
    houseCost: 200,
    mortgageValue: 175,
  },
  {
    id: 38,
    name: 'Thuế Xa Xỉ',
    shortName: 'Thuế Xa Xỉ',
    type: 'tax',
    taxAmount: 100,
    description: 'Nộp 100 triệu tiền thuế tài sản xa xỉ vào ngân hàng.',
  },
  {
    id: 39,
    name: 'Hồ Hoàn Kiếm',
    shortName: 'Hoàn Kiếm',
    region: 'Hà Nội',
    type: 'property',
    colorGroup: 'dark_blue',
    price: 400,
    rent: [50, 200, 600, 1400, 1700, 2000],
    houseCost: 200,
    mortgageValue: 200,
  },
];

// ============================================================================
// Bộ 16 Thẻ Bài CƠ HỘI (Chance)
// ============================================================================

export const CHANCE_CARDS: GameCard[] = [
  {
    id: 'chance-01',
    deck: 'chance',
    title: 'Tiến thẳng về BẮT ĐẦU',
    description: 'Di chuyển đến ô BẮT ĐẦU và nhận ngay 200 triệu.',
    effect: { kind: 'move_to', tileId: 0, collectGoIfPassed: true },
  },
  {
    id: 'chance-02',
    deck: 'chance',
    title: 'Du lịch Bà Nà Hills',
    description: 'Tiến thẳng tới Bà Nà Hills. Nếu đi qua ô BẮT ĐẦU, nhận 200 triệu.',
    effect: { kind: 'move_to', tileId: 24, collectGoIfPassed: true },
  },
  {
    id: 'chance-03',
    deck: 'chance',
    title: 'Nghỉ dưỡng Đà Lạt',
    description: 'Tiến thẳng tới Hồ Xuân Hương (Đà Lạt). Nếu đi qua ô BẮT ĐẦU, nhận 200 triệu.',
    effect: { kind: 'move_to', tileId: 11, collectGoIfPassed: true },
  },
  {
    id: 'chance-04',
    deck: 'chance',
    title: 'Dạo bước Hồ Hoàn Kiếm',
    description: 'Di chuyển ngay tới Hồ Hoàn Kiếm (ô 39).',
    effect: { kind: 'move_to', tileId: 39, collectGoIfPassed: true },
  },
  {
    id: 'chance-05',
    deck: 'chance',
    title: 'Chuyến xe về Bến Xe Miền Đông',
    description: 'Di chuyển tới Bến Xe Miền Đông. Nếu đi qua ô BẮT ĐẦU, nhận 200 triệu.',
    effect: { kind: 'move_to', tileId: 5, collectGoIfPassed: true },
  },
  {
    id: 'chance-06',
    deck: 'chance',
    title: 'Đến Bến Xe gần nhất',
    description:
      'Tiến tới Bến Xe gần nhất. Nếu đã có chủ, trả tiền thuê gấp đôi; nếu chưa có chủ, bạn có thể mua.',
    effect: { kind: 'move_nearest', targetType: 'station', rentMultiplier: 2 },
  },
  {
    id: 'chance-07',
    deck: 'chance',
    title: 'Tăng tốc đến Bến Xe kế tiếp',
    description:
      'Tiến tới Bến Xe gần nhất. Nếu đã có chủ, trả tiền thuê gấp đôi; nếu chưa có chủ, bạn có thể mua.',
    effect: { kind: 'move_nearest', targetType: 'station', rentMultiplier: 2 },
  },
  {
    id: 'chance-08',
    deck: 'chance',
    title: 'Kiểm tra Điện / Nước gần nhất',
    description:
      'Tiến tới Công ty Điện Lực hoặc Cấp Nước gần nhất. Nếu đã có chủ, tung xúc xắc và trả 10x số điểm.',
    effect: { kind: 'move_nearest', targetType: 'utility', rentMultiplier: 10 },
  },
  {
    id: 'chance-09',
    deck: 'chance',
    title: 'Kẹt xe giờ cao điểm',
    description: 'Quay lùi lại 3 ô.',
    effect: { kind: 'move_relative', steps: -3 },
  },
  {
    id: 'chance-10',
    deck: 'chance',
    title: 'Cổ tức ngân hàng',
    description: 'Ngân hàng chi trả cổ tức cho bạn: nhận 50 triệu.',
    effect: { kind: 'collect', amount: 50 },
  },
  {
    id: 'chance-11',
    deck: 'chance',
    title: 'Đáo hạn trái phiếu xây dựng',
    description: 'Khoản đầu tư sinh lời vượt kỳ vọng: nhận 150 triệu.',
    effect: { kind: 'collect', amount: 150 },
  },
  {
    id: 'chance-12',
    deck: 'chance',
    title: 'Phạt vượt đèn đỏ',
    description: 'Vi phạm giao thông, nộp phạt 15 triệu cho ngân hàng.',
    effect: { kind: 'pay', amount: 15 },
  },
  {
    id: 'chance-13',
    deck: 'chance',
    title: 'Tu sửa toàn bộ bất động sản',
    description: 'Đóng phí bảo trì: 25 triệu cho mỗi nhà và 100 triệu cho mỗi khách sạn.',
    effect: { kind: 'repairs', perHouse: 25, perHotel: 100 },
  },
  {
    id: 'chance-14',
    deck: 'chance',
    title: 'Đắc cử Chủ tịch Hội đồng',
    description: 'Mời cả bàn tiệc ăn mừng: trả mỗi người chơi khác 50 triệu.',
    effect: { kind: 'pay_all', amountPerPlayer: 50 },
  },
  {
    id: 'chance-15',
    deck: 'chance',
    title: 'Vào Tù ngay lập tức!',
    description: 'Đi thẳng vào Nhà Tù. Không đi qua BẮT ĐẦU và không nhận 200 triệu.',
    effect: { kind: 'go_to_jail' },
  },
  {
    id: 'chance-16',
    deck: 'chance',
    title: 'Thẻ Ra Tù Miễn Phí',
    description: 'Giữ thẻ này để ra khỏi Nhà Tù miễn phí (hoặc trao đổi với người chơi khác).',
    effect: { kind: 'get_out_of_jail_free' },
  },
];

// ============================================================================
// Bộ 16 Thẻ Bài KHÍ VẬN (Community Chest)
// ============================================================================

export const COMMUNITY_CHEST_CARDS: GameCard[] = [
  {
    id: 'chest-01',
    deck: 'community_chest',
    title: 'Về ô BẮT ĐẦU',
    description: 'Di chuyển đến ô BẮT ĐẦU và nhận ngay 200 triệu.',
    effect: { kind: 'move_to', tileId: 0, collectGoIfPassed: true },
  },
  {
    id: 'chest-02',
    deck: 'community_chest',
    title: 'Ngân hàng tính nhầm có lợi cho bạn',
    description: 'Nhận 200 triệu tiền hoàn trả từ ngân hàng.',
    effect: { kind: 'collect', amount: 200 },
  },
  {
    id: 'chest-03',
    deck: 'community_chest',
    title: 'Thanh toán viện phí',
    description: 'Chi trả chi phí khám sức khỏe tổng quát: 50 triệu.',
    effect: { kind: 'pay', amount: 50 },
  },
  {
    id: 'chest-04',
    deck: 'community_chest',
    title: 'Chốt lời cổ phiếu',
    description: 'Bán cổ phiếu đúng đỉnh: nhận 50 triệu.',
    effect: { kind: 'collect', amount: 50 },
  },
  {
    id: 'chest-05',
    deck: 'community_chest',
    title: 'Thẻ Ra Tù Miễn Phí',
    description: 'Giữ thẻ này để sử dụng khi cần thoát khỏi Nhà Tù miễn phí.',
    effect: { kind: 'get_out_of_jail_free' },
  },
  {
    id: 'chest-06',
    deck: 'community_chest',
    title: 'Lệnh triệu tập — Vào Tù!',
    description: 'Đi thẳng vào Nhà Tù. Không đi qua BẮT ĐẦU và không nhận 200 triệu.',
    effect: { kind: 'go_to_jail' },
  },
  {
    id: 'chest-07',
    deck: 'community_chest',
    title: 'Quỹ du lịch đáo hạn',
    description: 'Nhận 100 triệu từ quỹ tiết kiệm du lịch.',
    effect: { kind: 'collect', amount: 100 },
  },
  {
    id: 'chest-08',
    deck: 'community_chest',
    title: 'Hoàn thuế thu nhập',
    description: 'Cơ quan thuế hoàn trả cho bạn 20 triệu.',
    effect: { kind: 'collect', amount: 20 },
  },
  {
    id: 'chest-09',
    deck: 'community_chest',
    title: 'Chúc mừng sinh nhật!',
    description: 'Thu 10 triệu tiền mừng sinh nhật từ mỗi người chơi khác.',
    effect: { kind: 'collect_from_all', amountPerPlayer: 10 },
  },
  {
    id: 'chest-10',
    deck: 'community_chest',
    title: 'Hợp đồng bảo hiểm đáo hạn',
    description: 'Nhận 100 triệu từ công ty bảo hiểm.',
    effect: { kind: 'collect', amount: 100 },
  },
  {
    id: 'chest-11',
    deck: 'community_chest',
    title: 'Đóng phí dịch vụ bệnh viện quốc tế',
    description: 'Trả 100 triệu cho ngân hàng.',
    effect: { kind: 'pay', amount: 100 },
  },
  {
    id: 'chest-12',
    deck: 'community_chest',
    title: 'Học phí khóa quản trị kinh doanh',
    description: 'Đầu tư tri thức: trả 50 triệu cho ngân hàng.',
    effect: { kind: 'pay', amount: 50 },
  },
  {
    id: 'chest-13',
    deck: 'community_chest',
    title: 'Phí tư vấn đầu tư',
    description: 'Nhận 25 triệu thù lao tư vấn dự án.',
    effect: { kind: 'collect', amount: 25 },
  },
  {
    id: 'chest-14',
    deck: 'community_chest',
    title: 'Đóng góp nâng cấp hạ tầng đô thị',
    description: 'Đóng 40 triệu cho mỗi nhà và 115 triệu cho mỗi khách sạn bạn đang sở hữu.',
    effect: { kind: 'repairs', perHouse: 40, perHotel: 115 },
  },
  {
    id: 'chest-15',
    deck: 'community_chest',
    title: 'Giải Nhì cuộc thi Ẩm Thực Việt',
    description: 'Nhận thưởng 10 triệu từ ban tổ chức.',
    effect: { kind: 'collect', amount: 10 },
  },
  {
    id: 'chest-16',
    deck: 'community_chest',
    title: 'Nhận thừa kế bất ngờ',
    description: 'Bạn được thừa kế 100 triệu từ người họ hàng xa.',
    effect: { kind: 'collect', amount: 100 },
  },
];
