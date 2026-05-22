'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { getPusherClient } from '@/lib/pusher-client';
import { getUserId } from '@/lib/user-id';
import { useWebRTC } from '@/hooks/useWebRTC';
import TextChat, { type Message } from '@/components/TextChat';
import VideoPanel from '@/components/VideoPanel';
import type { Channel } from 'pusher-js';

interface Props {
  roomId: string;
  mode: 'text' | 'video';
  isOfferer: boolean;
}

export default function ChatRoom({ roomId, mode, isOfferer }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [partnerLeft, setPartnerLeft] = useState(false);

  const webrtc = useWebRTC(mode === 'video' ? channel : null, isOfferer);

  const goWaiting = useCallback(
    () => router.push(`/waiting?mode=${mode}`),
    [router, mode]
  );

  useEffect(() => {
    const pusher = getPusherClient();
    const ch = pusher.subscribe(`presence-room-${roomId}`);
    setChannel(ch);

    ch.bind('client-message', (data: { text: string }) => {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), text: data.text, isMine: false },
      ]);
    });

    ch.bind('client-partner-left', () => setPartnerLeft(true));
    ch.bind('pusher:member_removed', (member: { id: string }) => {
      if (member.id !== getUserId()) setPartnerLeft(true);
    });

    return () => {
      ch.unbind_all();
      pusher.unsubscribe(`presence-room-${roomId}`);
    };
  }, [roomId]);

  useEffect(() => {
    if (!partnerLeft) return;
    const timer = setTimeout(goWaiting, 2500);
    return () => clearTimeout(timer);
  }, [partnerLeft, goWaiting]);

  function sendMessage(text: string) {
    channel?.trigger('client-message', { text });
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), text, isMine: true },
    ]);
  }

  function handleLeave() {
    channel?.trigger('client-partner-left', {});
    goWaiting();
  }

  return (
    <div className="flex flex-col h-screen bg-white">
      {partnerLeft && (
        <div className="shrink-0 bg-yellow-50 border-b border-yellow-200 px-4 py-2 text-sm text-yellow-800 text-center">
          상대방이 떠났습니다. 잠시 후 대기실로 이동합니다...
        </div>
      )}

      {mode === 'video' && (
        <VideoPanel
          localStream={webrtc.localStream}
          remoteStream={webrtc.remoteStream}
          status={webrtc.status}
          error={webrtc.error}
          onRetry={() => window.location.reload()}
        />
      )}

      <TextChat messages={messages} onSend={sendMessage} />

      <div className="shrink-0 px-4 pb-4 flex justify-end border-t border-gray-100 pt-2">
        <button
          onClick={handleLeave}
          className="px-5 py-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium rounded-lg transition-colors"
        >
          나가기
        </button>
      </div>
    </div>
  );
}
