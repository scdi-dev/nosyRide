import {useEffect, useRef, useState} from 'react';
import {
  Lock,
  Send,
  Users,
  User,
  Phone,
  Video,
  Mic,
  MicOff,
  VideoOff,
  PhoneOff,
  Volume2,
} from 'lucide-react';
import type {AppUser, ChatRoom, EncryptedMessage} from '../types/ride';
import type {TranslationDict} from '../i18n/translations';
import {decryptLocalMessage, encryptLocalMessage} from '../services/cryptoService';
import {formatShortDate} from '../services/format';

interface MessagingViewProps {
  t: TranslationDict;
  currentUser: AppUser;
  rooms: ChatRoom[];
  encryptedMessages: EncryptedMessage[];
  onSendMessage: (roomId: string, msg: EncryptedMessage) => void;
  onCreateGroupRoom: (name: string) => void;
}

export function MessagingView({
  t,
  currentUser,
  rooms,
  encryptedMessages,
  onSendMessage,
  onCreateGroupRoom,
}: MessagingViewProps) {
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id ?? '');
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroup, setShowNewGroup] = useState(false);

  // Interface d'appel audio / vidéo
  const [callMode, setCallMode] = useState<'audio' | 'video' | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const activeRoom = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0];
  const roomMessages = encryptedMessages.filter((m) => m.roomId === activeRoom?.id);

  useEffect(() => {
    let active = true;
    (async () => {
      const updates: Record<string, string> = {};
      for (const msg of roomMessages) {
        if (decryptedMap[msg.id] !== undefined) continue;
        updates[msg.id] = await decryptLocalMessage(msg.ciphertext, msg.iv);
      }
      if (active && Object.keys(updates).length > 0) {
        setDecryptedMap((prev) => ({...prev, ...updates}));
      }
    })();
    return () => {
      active = false;
    };
  }, [roomMessages, decryptedMap]);

  useEffect(() => {
    if (!callMode) {
      setCallSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [callMode]);

  const stopCall = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCallMode(null);
    setMuted(false);
    setCamOff(false);
    setMediaNotice(null);
  };

  const startCall = async (mode: 'audio' | 'video') => {
    setCallMode(mode);
    setMediaNotice(null);
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === 'video',
        });
        streamRef.current = stream;
        if (localVideoRef.current && mode === 'video') {
          localVideoRef.current.srcObject = stream;
        }
      } catch {
        setMediaNotice(
          'Micro/caméra non autorisé sur cet appareil — interface d’appel en mode aperçu.',
        );
      }
    } else {
      setMediaNotice('Interface d’appel prête (WebRTC requis pour le flux en direct).');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeRoom) return;
    setDraft('');
    const {ciphertext, iv} = await encryptLocalMessage(text);
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const msg: EncryptedMessage = {
      id,
      roomId: activeRoom.id,
      senderId: currentUser.id,
      senderName: currentUser.fullName,
      senderRole: currentUser.role,
      ciphertext,
      iv,
      createdAt: new Date().toISOString(),
    };
    setDecryptedMap((prev) => ({...prev, [id]: text}));
    onSendMessage(activeRoom.id, msg);
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <section className="mx-auto grid w-full max-w-6xl gap-4 lg:grid-cols-12">
      {/* Liste des discussions & groupes */}
      <aside className="rounded-3xl border border-[#DCE6E9] bg-white p-4 lg:col-span-4">
        <div className="flex items-center justify-between gap-2 pb-3">
          <div>
            <h1 className="font-display text-lg font-bold text-[#0F2027]">
              {t.nav.messages}
            </h1>
            <p className="inline-flex items-center gap-1 text-xs text-[#4E7A55]">
              <Lock className="h-3 w-3" />
              <span>{t.common.encryptedLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewGroup((v) => !v)}
            className="min-h-[38px] rounded-xl border border-[#DCE6E9] px-3 text-xs font-semibold text-[#0E7C94] hover:bg-[#EEF7F9]"
          >
            + Groupe
          </button>
        </div>

        {showNewGroup && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newGroupName.trim().length < 2) return;
              onCreateGroupRoom(newGroupName.trim());
              setNewGroupName('');
              setShowNewGroup(false);
            }}
            className="mb-3 flex gap-2"
          >
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Nom du groupe…"
              maxLength={40}
              className="min-h-[40px] flex-1 rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-xs focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-[#0E7C94] px-3 text-xs font-semibold text-white"
            >
              OK
            </button>
          </form>
        )}

        <ul className="space-y-1.5">
          {rooms.map((room) => {
            const active = room.id === activeRoom?.id;
            return (
              <li key={room.id}>
                <button
                  type="button"
                  onClick={() => setSelectedRoomId(room.id)}
                  className={`flex min-h-[58px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-start transition-colors ${
                    active ? 'bg-[#EEF7F9] text-[#0E7C94]' : 'hover:bg-[#F4F7F8]'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      active ? 'bg-[#0E7C94] text-white' : 'bg-[#F4F7F8] text-[#51666F]'
                    }`}
                  >
                    {room.type === 'group' ? (
                      <Users className="h-4 w-4" />
                    ) : (
                      <User className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#0F2027]">
                      {room.name}
                    </span>
                    <span className="block truncate text-xs text-[#51666F]">
                      {room.membersLabel}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Fil de discussion chiffré */}
      <div className="flex min-h-[460px] flex-col overflow-hidden rounded-3xl border border-[#DCE6E9] bg-white lg:col-span-8">
        {activeRoom && (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-[#ECF1F3] px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate font-display text-base font-semibold text-[#0F2027]">
                  {activeRoom.name}
                </h2>
                <p className="text-xs text-[#51666F]">{activeRoom.membersLabel}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => startCall('audio')}
                  aria-label="Appel audio"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE6E9] text-[#0E7C94] hover:bg-[#EEF7F9]"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => startCall('video')}
                  aria-label="Appel vidéo"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE6E9] text-[#0E7C94] hover:bg-[#EEF7F9]"
                >
                  <Video className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8FAFB] p-4 sm:p-5">
              <div className="mx-auto flex w-fit items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-[11px] font-medium text-[#4E7A55] shadow-xs">
                <Lock className="h-3 w-3" />
                <span>Messages chiffrés localement (AES-GCM) sur cet appareil</span>
              </div>

              {roomMessages.length === 0 ? (
                <p className="py-12 text-center text-sm text-[#667B83]">
                  Aucun message dans cette conversation. Écrivez pour démarrer.
                </p>
              ) : (
                roomMessages.map((msg) => {
                  const mine = msg.senderId === currentUser.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <span className="mb-1 text-[11px] text-[#667B83]">
                        {msg.senderName} · {t.roles[msg.senderRole]} ·{' '}
                        {formatShortDate(msg.createdAt)}
                      </span>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${
                          mine
                            ? 'bg-[#0E7C94] text-white'
                            : 'border border-[#DCE6E9] bg-white text-[#0F2027]'
                        }`}
                      >
                        {decryptedMap[msg.id] ?? 'Déchiffrement…'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-[#ECF1F3] bg-white p-3 sm:p-4"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Écrire un message chiffré…"
                maxLength={500}
                className="min-h-[46px] flex-1 rounded-2xl border border-[#DCE6E9] bg-[#F4F7F8] px-4 text-sm focus:border-[#0E7C94] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label={t.common.send}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0E7C94] text-white transition hover:bg-[#0A5D6F]"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Superposition d'appel audio / vidéo */}
      {callMode && activeRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2027]/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex w-full max-w-sm flex-col items-center rounded-3xl bg-[#132931] p-6 text-center text-white shadow-2xl">
            <p className="text-xs font-medium text-[#7AD3E4]">
              {callMode === 'video' ? 'Appel vidéo sécurisé' : 'Appel audio sécurisé'} ·{' '}
              <span className="tabular-nums">{formatTimer(callSeconds)}</span>
            </p>
            <h3 className="mt-2 font-display text-xl font-bold">{activeRoom.name}</h3>

            {callMode === 'video' ? (
              <div className="mt-4 h-44 w-full overflow-hidden rounded-2xl bg-[#0A191F]">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${camOff ? 'opacity-0' : 'opacity-100'}`}
                />
              </div>
            ) : (
              <div className="my-6 flex h-24 w-24 items-center justify-center rounded-full bg-[#0E7C94]/30 text-[#7AD3E4]">
                <Volume2 className="h-10 w-10" />
              </div>
            )}

            {mediaNotice && (
              <p className="mt-3 text-xs text-[#C7DCE2]">{mediaNotice}</p>
            )}

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label="Couper le micro"
                className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                  muted ? 'bg-[#C89222] text-white' : 'bg-white/15 text-white'
                }`}
              >
                {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              {callMode === 'video' && (
                <button
                  type="button"
                  onClick={() => setCamOff((c) => !c)}
                  aria-label="Caméra"
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                    camOff ? 'bg-[#C89222] text-white' : 'bg-white/15 text-white'
                  }`}
                >
                  {camOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </button>
              )}
              <button
                type="button"
                onClick={stopCall}
                aria-label="Raccrocher"
                className="flex h-12 w-14 items-center justify-center rounded-full bg-[#C93B2B] text-white transition hover:bg-[#AE2F21]"
              >
                <PhoneOff className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
