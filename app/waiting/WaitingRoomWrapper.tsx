'use client';
import { useSearchParams } from 'next/navigation';
import WaitingRoom from '@/components/WaitingRoom';

export default function WaitingRoomWrapper() {
  const params = useSearchParams();
  const mode = (params.get('mode') ?? 'text') as 'text' | 'video';
  return <WaitingRoom mode={mode} />;
}
