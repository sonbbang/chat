import PusherJS from 'pusher-js';
import { getUserId } from './user-id';

let client: PusherJS | null = null;

export function getPusherClient(): PusherJS {
  if (!client) {
    client = new PusherJS(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
      cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
      channelAuthorization: {
        endpoint: '/api/pusher/auth',
        transport: 'ajax',
        params: { user_id: getUserId() },
      },
    });
  }
  return client;
}
