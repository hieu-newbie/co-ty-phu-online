import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { GameRoom, PlayerTokenId, SimpleActionResponse } from '@shared/types';
import { GameBoard, type GameActions } from './components/GameBoard';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { socket } from './lib/socket';
import { soundEngine } from './lib/sound';
import {
  clearSession,
  isSessionActiveInOtherTab,
  loadLocalSession,
  loadProfile,
  loadTabSession,
  saveProfile,
  saveSession,
  subscribeTabSessionResponder,
  type StoredSession,
} from './lib/storage';

function readInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room') ?? '';
    return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  } catch {
    return '';
  }
}

export function App() {
  const initialProfile = loadProfile();

  const [playerName, setPlayerName] = useState(initialProfile.playerName);
  const [tokenId, setTokenId] = useState<PlayerTokenId>(initialProfile.tokenId);
  const [initialRoomCode] = useState(readInitialRoomCodeFromUrl);

  const [isConnected, setIsConnected] = useState(socket.connected);
  const [soundEnabled, setSoundEnabled] = useState(() => soundEngine.isEnabled());
  const [isRestoring, setIsRestoring] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  const [room, setRoom] = useState<GameRoom | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const activeSessionRef = useRef<StoredSession | null>(null);
  const isReconnectingRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  const handleToggleSound = useCallback(() => {
    const next = soundEngine.toggle();
    setSoundEnabled(next);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const setActiveRoomSession = useCallback((nextRoom: GameRoom, nextPlayerId: string) => {
    const session: StoredSession = { roomCode: nextRoom.code, playerId: nextPlayerId };
    activeSessionRef.current = session;
    saveSession(session);
    setRoom(nextRoom);
    setPlayerId(nextPlayerId);
    setErrorMessage(null);
  }, []);

  const attemptReconnect = useCallback(
    (session: StoredSession, silentOnFailure = false): Promise<boolean> => {
      if (isReconnectingRef.current) {
        return Promise.resolve(false);
      }
      isReconnectingRef.current = true;

      return new Promise((resolve) => {
        const timeout = setTimeout(() => {
          isReconnectingRef.current = false;
          resolve(false);
        }, 6000);

        socket.emit('room:reconnect', session, (response) => {
          clearTimeout(timeout);
          isReconnectingRef.current = false;

          if (response.ok) {
            setActiveRoomSession(response.room, response.playerId);
            if (response.notice) {
              showToast(response.notice);
            }
            resolve(true);
          } else {
            clearSession(session);
            activeSessionRef.current = null;
            setRoom(null);
            setPlayerId(null);
            if (!silentOnFailure) {
              setErrorMessage(response.message);
            }
            resolve(false);
          }
        });
      });
    },
    [setActiveRoomSession, showToast]
  );

  useEffect(() => {
    return subscribeTabSessionResponder(() => activeSessionRef.current);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function restoreOnMount() {
      const tabSession = loadTabSession();
      const localSession = loadLocalSession();

      let candidate: StoredSession | null = null;
      if (tabSession) {
        candidate = tabSession;
      } else if (localSession && !initialRoomCode) {
        const usedByAnotherTab = await isSessionActiveInOtherTab(localSession);
        if (!usedByAnotherTab) {
          candidate = localSession;
        }
      }

      if (cancelled) return;

      if (!candidate) {
        setIsRestoring(false);
        return;
      }

      const runReconnect = async () => {
        await attemptReconnect(candidate, true);
        if (!cancelled) {
          setIsRestoring(false);
        }
      };

      if (socket.connected) {
        void runReconnect();
      } else {
        const onConnectOnce = () => {
          socket.off('connect', onConnectOnce);
          if (!cancelled) {
            void runReconnect();
          }
        };
        socket.on('connect', onConnectOnce);

        setTimeout(() => {
          if (!cancelled) {
            socket.off('connect', onConnectOnce);
            setIsRestoring(false);
          }
        }, 5000);
      }
    }

    void restoreOnMount();

    return () => {
      cancelled = true;
    };
  }, [attemptReconnect, initialRoomCode]);

  useEffect(() => {
    const handleConnect = () => {
      setIsConnected(true);
      if (activeSessionRef.current) {
        void attemptReconnect(activeSessionRef.current, false);
      }
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleRoomUpdated = (updatedRoom: GameRoom) => {
      setRoom(updatedRoom);
    };

    const handleChatMessage = (message: GameRoom['chatMessages'][number]) => {
      setRoom((prev) => {
        if (!prev || prev.code !== message.roomCode) return prev;
        if (prev.chatMessages.some((m) => m.id === message.id)) return prev;
        return {
          ...prev,
          chatMessages: [...prev.chatMessages, message],
        };
      });
    };

    const handleGameStarted = (startedRoom: GameRoom) => {
      setRoom(startedRoom);
      setIsStarting(false);
      showToast('Ván đấu đã bắt đầu! Chúc bạn trở thành tỷ phú!');
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:updated', handleRoomUpdated);
    socket.on('room:chatMessage', handleChatMessage);
    socket.on('game:started', handleGameStarted);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:updated', handleRoomUpdated);
      socket.off('room:chatMessage', handleChatMessage);
      socket.off('game:started', handleGameStarted);
    };
  }, [attemptReconnect, showToast]);

  const handlePlayerNameChange = (name: string) => {
    setPlayerName(name);
    saveProfile({ playerName: name, tokenId });
  };

  const handleTokenChange = (nextTokenId: PlayerTokenId) => {
    setTokenId(nextTokenId);
    saveProfile({ playerName, tokenId: nextTokenId });
  };

  const handleCreateRoom = () => {
    const trimmed = playerName.trim();
    if (trimmed.length < 2) {
      setErrorMessage('Vui lòng nhập tên hiển thị từ 2 đến 20 ký tự.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    saveProfile({ playerName: trimmed, tokenId });

    socket.emit(
      'room:create',
      { playerName: trimmed, tokenId },
      (response) => {
        setIsSubmitting(false);
        if (response.ok) {
          setActiveRoomSession(response.room, response.playerId);
          showToast(`Đã tạo phòng ${response.room.code}!`);
        } else {
          setErrorMessage(response.message);
        }
      }
    );
  };

  const handleJoinRoom = (rawRoomCode: string) => {
    const trimmedName = playerName.trim();
    if (trimmedName.length < 2) {
      setErrorMessage('Vui lòng nhập tên hiển thị từ 2 đến 20 ký tự.');
      return;
    }

    const normalizedCode = rawRoomCode.trim().toUpperCase();
    if (normalizedCode.length !== 6) {
      setErrorMessage('Mã PIN phòng phải gồm đúng 6 ký tự.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    saveProfile({ playerName: trimmedName, tokenId });

    socket.emit(
      'room:join',
      { roomCode: normalizedCode, playerName: trimmedName, tokenId },
      (response) => {
        setIsSubmitting(false);
        if (response.ok) {
          const joinedMe = response.room.players.find(
            (p) => p.id === response.playerId
          );
          if (joinedMe) {
            setTokenId(joinedMe.tokenId);
            saveProfile({ playerName: trimmedName, tokenId: joinedMe.tokenId });
          }
          setActiveRoomSession(response.room, response.playerId);
          if (response.notice) {
            showToast(response.notice);
          } else {
            showToast(`Đã vào phòng ${response.room.code}!`);
          }
        } else {
          setErrorMessage(response.message);
        }
      }
    );
  };

  const handleSelectTokenInLobby = (nextTokenId: PlayerTokenId) => {
    if (!room || !playerId) return;
    socket.emit(
      'room:selectToken',
      { roomCode: room.code, playerId, tokenId: nextTokenId },
      (response) => {
        if (response.ok) {
          setTokenId(nextTokenId);
          saveProfile({ playerName, tokenId: nextTokenId });
          setErrorMessage(null);
        } else if (response.message) {
          setErrorMessage(response.message);
        }
      }
    );
  };

  const handleSendChat = (text: string) => {
    if (!room || !playerId) return;
    socket.emit('room:chat', { roomCode: room.code, playerId, text }, (response) => {
      if (!response.ok && response.message) {
        setErrorMessage(response.message);
      }
    });
  };

  const handleStartGame = () => {
    if (!room || !playerId) return;
    setIsStarting(true);
    setErrorMessage(null);
    socket.emit('room:start', { roomCode: room.code, playerId }, (response) => {
      setIsStarting(false);
      if (!response.ok && response.message) {
        setErrorMessage(response.message);
      }
    });
  };

  const handleAddBot = () => {
    if (!room || !playerId) return;
    setErrorMessage(null);
    socket.emit('room:addBot', { roomCode: room.code, playerId }, (response) => {
      if (!response.ok && response.message) {
        setErrorMessage(response.message);
      }
    });
  };

  const handleRemoveBot = (botId: string) => {
    if (!room || !playerId) return;
    setErrorMessage(null);
    socket.emit(
      'room:removeBot',
      { roomCode: room.code, playerId, botId },
      (response) => {
        if (!response.ok && response.message) {
          setErrorMessage(response.message);
        }
      }
    );
  };

  const handleLeaveRoom = () => {
    const current = activeSessionRef.current;
    if (current) {
      socket.emit('room:leave', current);
      clearSession(current);
      activeSessionRef.current = null;
    } else {
      clearSession();
    }
    setRoom(null);
    setPlayerId(null);
    setErrorMessage(null);
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  // Các hành động Game Engine (Đợt 2)
  const handleGameCallback = useCallback((response?: SimpleActionResponse) => {
    if (response && !response.ok && response.message) {
      setErrorMessage(response.message);
    } else {
      setErrorMessage(null);
    }
  }, []);

  const gameActions: GameActions = useMemo(() => {
    const emitSimple = (
      event:
        | 'game:rollDice'
        | 'game:payJailBail'
        | 'game:useJailCard'
        | 'game:buyProperty'
        | 'game:skipProperty'
        | 'game:resolveCard'
        | 'game:endTurn'
        | 'game:auctionPass'
        | 'game:cancelTrade'
        | 'game:settleDebt'
        | 'game:declareBankruptcy'
        | 'room:playAgain'
    ) => {
      if (!room || !playerId) return;
      socket.emit(event, { roomCode: room.code, playerId }, handleGameCallback);
    };

    const emitProperty = (
      event:
        | 'game:buildHouse'
        | 'game:sellHouse'
        | 'game:mortgageProperty'
        | 'game:unmortgageProperty',
      tileId: number
    ) => {
      if (!room || !playerId) return;
      socket.emit(
        event,
        { roomCode: room.code, playerId, tileId },
        handleGameCallback
      );
    };

    return {
      onRollDice: () => emitSimple('game:rollDice'),
      onPayJailBail: () => emitSimple('game:payJailBail'),
      onUseJailCard: () => emitSimple('game:useJailCard'),
      onBuyProperty: () => emitSimple('game:buyProperty'),
      onSkipProperty: () => emitSimple('game:skipProperty'),
      onResolveCard: () => emitSimple('game:resolveCard'),
      onEndTurn: () => emitSimple('game:endTurn'),
      onBuildHouse: (tileId) => emitProperty('game:buildHouse', tileId),
      onSellHouse: (tileId) => emitProperty('game:sellHouse', tileId),
      onMortgage: (tileId) => emitProperty('game:mortgageProperty', tileId),
      onUnmortgage: (tileId) => emitProperty('game:unmortgageProperty', tileId),
      onAuctionBid: (amount) => {
        if (!room || !playerId) return;
        socket.emit(
          'game:auctionBid',
          { roomCode: room.code, playerId, amount },
          handleGameCallback
        );
      },
      onAuctionPass: () => emitSimple('game:auctionPass'),
      onProposeTrade: (draft) => {
        if (!room || !playerId) return;
        socket.emit(
          'game:proposeTrade',
          { roomCode: room.code, playerId, ...draft },
          handleGameCallback
        );
      },
      onRespondTrade: (tradeId, accept) => {
        if (!room || !playerId) return;
        socket.emit(
          'game:respondTrade',
          { roomCode: room.code, playerId, tradeId, accept },
          handleGameCallback
        );
      },
      onCancelTrade: () => emitSimple('game:cancelTrade'),
      onSettleDebt: () => emitSimple('game:settleDebt'),
      onDeclareBankruptcy: () => emitSimple('game:declareBankruptcy'),
      onPlayAgain: () => emitSimple('room:playAgain'),
    };
  }, [room, playerId, handleGameCallback]);

  if (isRestoring) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-4">
        <div className="bg-white/95 backdrop-blur-md rounded-3xl px-7 py-6 shadow-2xl border border-white/20 flex items-center gap-3.5">
          <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
          <div>
            <div className="text-sm font-bold text-slate-900">
              Đang kiểm tra phiên chơi...
            </div>
            <div className="text-xs text-slate-500">
              Tự động khôi phục kết nối vào phòng nếu có
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Nút Bật/Tắt âm thanh góc trên phải ở Màn hình chính & Phòng chờ */}
      {(!room || room.status === 'waiting' || !room.gameState) && (
        <button
          type="button"
          data-testid="sound-toggle-btn"
          onClick={handleToggleSound}
          aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          className="fixed top-3 right-3 z-40 min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-emerald-950/85 hover:bg-emerald-900 text-emerald-100 border border-emerald-400/35 shadow-lg backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer"
        >
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-amber-300" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-400" />
          )}
          <span className="hidden sm:inline">
            {soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
          </span>
        </button>
      )}

      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
          <div className="bg-emerald-950/95 text-emerald-50 border border-emerald-400/40 rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-2.5 text-sm font-medium backdrop-blur-md">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {!room || !playerId ? (
        <HomeScreen
          playerName={playerName}
          tokenId={tokenId}
          initialRoomCode={initialRoomCode}
          isConnected={isConnected}
          isSubmitting={isSubmitting}
          errorMessage={errorMessage}
          onPlayerNameChange={handlePlayerNameChange}
          onTokenChange={handleTokenChange}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onClearError={() => setErrorMessage(null)}
        />
      ) : room.status === 'waiting' || !room.gameState ? (
        <LobbyScreen
          room={room}
          currentPlayerId={playerId}
          isConnected={isConnected}
          isStarting={isStarting}
          errorMessage={errorMessage}
          onSelectToken={handleSelectTokenInLobby}
          onAddBot={handleAddBot}
          onRemoveBot={handleRemoveBot}
          onSendChat={handleSendChat}
          onStartGame={handleStartGame}
          onLeaveRoom={handleLeaveRoom}
        />
      ) : (
        <GameBoard
          room={room}
          currentPlayerId={playerId}
          isConnected={isConnected}
          soundEnabled={soundEnabled}
          errorMessage={errorMessage}
          actions={gameActions}
          onToggleSound={handleToggleSound}
          onSendChat={handleSendChat}
          onLeaveRoom={handleLeaveRoom}
        />
      )}
    </>
  );
}

export default App;
