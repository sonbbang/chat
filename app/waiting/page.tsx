import { Suspense } from 'react';
import WaitingRoomWrapper from './WaitingRoomWrapper';

export default function WaitingPage() {
  return (
    <Suspense>
      <WaitingRoomWrapper />
    </Suspense>
  );
}
