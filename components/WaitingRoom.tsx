'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getPusherClient } from '@/lib/pusher-client';
import { getUserId } from '@/lib/user-id';
import type { Channel } from 'pusher-js';

interface RoomReadyEvent {
  roomId: string;
  userId1: string;
  userId2: string;
  mode: 'text' | 'video';
}

interface Props {
  mode: 'text' | 'video';
}

export default function WaitingRoom({ mode }: Props) {
  const router = useRouter();
  const channelRef = useRef<Channel | null>(null);

  useEffect(() => {
    const userId = getUserId();
    const pusher = getPusherClient();
    const channelName = `presence-waiting-${mode}`;
    const channel = pusher.subscribe(channelName);
    channelRef.current = channel;

    channel.bind('room-ready', (data: RoomReadyEvent) => {
      if (data.userId1 !== userId && data.userId2 !== userId) return;
      const offerer = data.userId1 === userId ? '1' : '0';
      router.push(`/room/${data.roomId}?mode=${data.mode}&offerer=${offerer}`);
    });

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(channelName);
    };
  }, [mode, router]);

  function handleCancel() {
    const pusher = getPusherClient();
    pusher.unsubscribe(`presence-waiting-${mode}`);
    router.push('/');
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 bg-gray-50">
      <div className="h-12 w-12 rounded-full border-4 border-blue-500 border-t-transparent animate-spin" />
      <p className="text-lg font-medium text-gray-700">상대방을 찾고 있습니다...</p>
      <p className="text-sm text-gray-400">
        모드: {mode === 'video' ? '텍스트 + 화상' : '텍스트 전용'}
      </p>
      <button
        onClick={handleCancel}
        className="px-6 py-2 text-sm text-gray-500 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors"
      >
        취소
      </button>
    </main>
  );
}
