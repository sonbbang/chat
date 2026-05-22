'use client';
import { useSearchParams } from 'next/navigation';
import ChatRoom from '@/components/ChatRoom';

interface Props { roomId: string }

export default function RoomWrapper({ roomId }: Props) {
  const params = useSearchParams();
  const mode = (params.get('mode') ?? 'text') as 'text' | 'video';
  const isOfferer = params.get('offerer') === '1';
  return <ChatRoom roomId={roomId} mode={mode} isOfferer={isOfferer} />;
}
