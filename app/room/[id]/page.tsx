import { Suspense } from 'react';
import RoomWrapper from './RoomWrapper';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function RoomPage({ params }: Props) {
  const { id } = await params;
  return (
    <Suspense>
      <RoomWrapper roomId={id} />
    </Suspense>
  );
}
