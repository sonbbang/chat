import { NextRequest, NextResponse } from 'next/server';
import { pusherServer } from '@/lib/pusher-server';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = await req.text();
  const params = new URLSearchParams(body);
  const socketId = params.get('socket_id');
  const channel = params.get('channel_name');
  const userId = params.get('user_id') ?? `anon-${Date.now()}`;

  if (!socketId || !channel) {
    return NextResponse.json(
      { error: 'Missing socket_id or channel_name' },
      { status: 400 }
    );
  }

  const auth = pusherServer.authorizeChannel(socketId, channel, {
    user_id: userId,
    user_info: {},
  });

  return NextResponse.json(auth);
}
