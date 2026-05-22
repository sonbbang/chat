import Pusher from 'pusher';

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
  });
  const parsed = await (res as unknown as { json(): Promise<unknown> }).json() as { users?: { id: string }[] };
  return parsed.users?.map((u) => u.id) ?? [];
}
