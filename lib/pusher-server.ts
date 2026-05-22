import Pusher from 'pusher';
import type { IncomingMessage } from 'http';

export const pusherServer = new Pusher({
  appId: process.env.PUSHER_APP_ID!,
  key: process.env.PUSHER_KEY!,
  secret: process.env.PUSHER_SECRET!,
  cluster: process.env.PUSHER_CLUSTER!,
  useTLS: true,
});

export async function getPusherChannelUsers(channel: string): Promise<string[]> {
  const res = await pusherServer.get({
    path: `/channels/${channel}/users`,
  }) as unknown as IncomingMessage;

  const body = await new Promise<string>((resolve, reject) => {
    let data = '';
    res.on('data', (chunk: Buffer) => (data += chunk.toString()));
    res.on('end', () => resolve(data));
    res.on('error', reject);
  });

  const parsed = JSON.parse(body) as { users?: { id: string }[] };
  return parsed.users?.map((u) => u.id) ?? [];
}
