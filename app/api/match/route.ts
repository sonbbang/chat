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
  const rawBody = await req.text();

  const webhookResult = pusherServer.webhook({
    headers: {
      'x-pusher-key': req.headers.get('x-pusher-key') ?? '',
      'x-pusher-signature': req.headers.get('x-pusher-signature') ?? '',
      'content-type': req.headers.get('content-type') ?? '',
    },
    rawBody,
  });

  if (!webhookResult.isValid()) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  try {
    const body: WebhookBody = JSON.parse(rawBody);

    for (const event of body.events ?? []) {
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
  } catch {
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
