import type { PlayerTokenId } from '@shared/types';

export interface StoredSession {
  roomCode: string;
  playerId: string;
}

export interface StoredProfile {
  playerName: string;
  tokenId: PlayerTokenId;
}

const KEYS = {
  PLAYER_ID: 'ctp_player_id',
  ROOM_CODE: 'ctp_room_code',
  PLAYER_NAME: 'ctp_player_name',
  TOKEN_ID: 'ctp_token_id',
  TAB_SESSION: 'ctp_tab_session',
} as const;

const CHANNEL_NAME = 'co-ty-phu-session-sync';

export function saveProfile(profile: StoredProfile): void {
  try {
    localStorage.setItem(KEYS.PLAYER_NAME, profile.playerName);
    localStorage.setItem(KEYS.TOKEN_ID, profile.tokenId);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProfile(): StoredProfile {
  try {
    const playerName = localStorage.getItem(KEYS.PLAYER_NAME) ?? '';
    const tokenId = (localStorage.getItem(KEYS.TOKEN_ID) as PlayerTokenId | null) ?? 'xe-may';
    return { playerName, tokenId };
  } catch {
    return { playerName: '', tokenId: 'xe-may' };
  }
}

export function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(KEYS.PLAYER_ID, session.playerId);
    localStorage.setItem(KEYS.ROOM_CODE, session.roomCode);
    sessionStorage.setItem(KEYS.TAB_SESSION, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function loadTabSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(KEYS.TAB_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed.roomCode && parsed.playerId) {
      return { roomCode: parsed.roomCode, playerId: parsed.playerId };
    }
    return null;
  } catch {
    return null;
  }
}

export function loadLocalSession(): StoredSession | null {
  try {
    const playerId = localStorage.getItem(KEYS.PLAYER_ID);
    const roomCode = localStorage.getItem(KEYS.ROOM_CODE);
    if (roomCode && playerId) {
      return { roomCode, playerId };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSession(onlyIfMatches?: StoredSession): void {
  try {
    sessionStorage.removeItem(KEYS.TAB_SESSION);
    if (onlyIfMatches) {
      const currentPlayerId = localStorage.getItem(KEYS.PLAYER_ID);
      const currentRoomCode = localStorage.getItem(KEYS.ROOM_CODE);
      if (
        currentPlayerId === onlyIfMatches.playerId &&
        currentRoomCode === onlyIfMatches.roomCode
      ) {
        localStorage.removeItem(KEYS.PLAYER_ID);
        localStorage.removeItem(KEYS.ROOM_CODE);
      }
    } else {
      localStorage.removeItem(KEYS.PLAYER_ID);
      localStorage.removeItem(KEYS.ROOM_CODE);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Kiểm tra xem một phiên lưu trong localStorage có đang được mở ở tab khác
 * trong cùng trình duyệt hay không (tránh việc mở Tab 2 bị tự động chiếm phiên Tab 1).
 * Khi người dùng F5 cùng tab, tab đó đọc trực tiếp từ sessionStorage nên luôn reconnect chính xác.
 */
export function isSessionActiveInOtherTab(session: StoredSession): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const probeId = Math.random().toString(36).slice(2);
    const channel = new BroadcastChannel(CHANNEL_NAME);
    let settled = false;

    const finish = (active: boolean) => {
      if (settled) return;
      settled = true;
      channel.close();
      resolve(active);
    };

    channel.onmessage = (event) => {
      const data = event.data as
        | { type?: string; probeId?: string; playerId?: string; roomCode?: string }
        | undefined;
      if (
        data?.type === 'SESSION_ACTIVE_ACK' &&
        data.probeId === probeId &&
        data.playerId === session.playerId &&
        data.roomCode === session.roomCode
      ) {
        finish(true);
      }
    };

    channel.postMessage({
      type: 'SESSION_ACTIVE_PROBE',
      probeId,
      playerId: session.playerId,
      roomCode: session.roomCode,
    });

    setTimeout(() => finish(false), 160);
  });
}

export function subscribeTabSessionResponder(
  getActiveSession: () => StoredSession | null
): () => void {
  if (typeof BroadcastChannel === 'undefined') {
    return () => undefined;
  }

  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event) => {
    const data = event.data as
      | { type?: string; probeId?: string; playerId?: string; roomCode?: string }
      | undefined;
    if (data?.type !== 'SESSION_ACTIVE_PROBE' || !data.probeId) return;

    const current = getActiveSession();
    if (
      current &&
      current.playerId === data.playerId &&
      current.roomCode === data.roomCode
    ) {
      channel.postMessage({
        type: 'SESSION_ACTIVE_ACK',
        probeId: data.probeId,
        playerId: current.playerId,
        roomCode: current.roomCode,
      });
    }
  };

  return () => channel.close();
}
