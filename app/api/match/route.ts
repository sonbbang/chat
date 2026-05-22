import { NextRequest, NextResponse } from 'next/server';
import { pusherServer, getPusherChannelUsers } from '@/lib/pusher-server';
import { selectPair } from '@/lib/match';

interface WebhookEvent {
  name: string;
  channel: string;
}

interface WebhookBody {
  time_ms: number;
  events: WebhookEvent[];
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body: WebhookBody = await req.json();

  for (const event of body.events) {
    if (event.name !== 'member_added') continue;
    if (!event.channel.startsWith('presence-waiting-')) continue;

    const mode = event.channel.replace('presence-waiting-', '') as 'text' | 'video';
    const userIds = await getPusherChannelUsers(event.channel);
    const pair = selectPair(userIds);

    if (!pair) continue;

    const roomId = crypto.randomUUID();
    await pusherServer.trigger(event.channel, 'room-ready', {
      roomId,
      userId1: pair[0],
      userId2: pair[1],
      mode,
    });
  }

  return NextResponse.json({ ok: true });
}
