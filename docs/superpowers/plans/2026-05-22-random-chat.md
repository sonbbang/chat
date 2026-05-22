# Random 1:1 Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an anonymous random 1:1 text+video chat service on Next.js/Vercel with Pusher-powered waiting room and WebRTC P2P video.

**Architecture:** Pusher Channels handles all realtime: presence channels track waiting users and room members (enabling automatic disconnect detection via `pusher:member_removed`). Vercel API routes handle Pusher auth and the matching webhook. WebRTC runs browser-to-browser with Google STUN only.

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind CSS, `pusher` (server), `pusher-js` (client), Jest + React Testing Library

---

## File Map

```
app/
├── page.tsx                        # Landing: mode select → /waiting?mode=
├── waiting/
│   ├── page.tsx                    # Suspense wrapper
│   └── WaitingRoomWrapper.tsx      # Reads ?mode= from URL
├── room/[id]/
│   ├── page.tsx                    # Suspense wrapper (async params)
│   └── RoomWrapper.tsx             # Reads ?mode= and ?offerer= from URL
└── api/
    ├── pusher/auth/route.ts        # Authorizes private + presence channels
    └── match/route.ts              # Pusher webhook: member_added → pair users

lib/
├── user-id.ts                      # getUserId(): UUID stored in sessionStorage
├── pusher-server.ts                # Server Pusher instance + getPusherChannelUsers()
├── pusher-client.ts                # Client Pusher singleton (lazy init)
└── match.ts                        # selectPair(): pure function, testable

components/
├── ModeSelector.tsx                # Radio: text | video
├── WaitingRoom.tsx                 # Subscribes to presence-waiting-{mode}
├── ChatRoom.tsx                    # Subscribes to presence-room-{id}, orchestrates everything
├── TextChat.tsx                    # Message list + send form
└── VideoPanel.tsx                  # Local/remote <video> + status overlay

hooks/
└── useWebRTC.ts                    # getUserMedia, RTCPeerConnection, Pusher signaling

__tests__/
├── lib/user-id.test.ts
├── lib/match.test.ts
└── components/TextChat.test.tsx
```

**Pusher channel names:**
| Channel | Purpose |
|---------|---------|
| `presence-waiting-text` | Text-only waiting queue |
| `presence-waiting-video` | Video+text waiting queue |
| `presence-room-{uuid}` | Chat room (presence for auto-disconnect) |

**Pusher client events** (require "Enable client events" in Pusher dashboard):
- `client-message` — text message between peers
- `client-partner-left` — explicit leave signal (immediate, vs ~30s presence timeout)
- `client-webrtc-offer` / `client-webrtc-answer` / `client-webrtc-ice` — WebRTC signaling

**Known limitation:** The match webhook has no distributed lock. At ~100 concurrent users, duplicate match attempts are extremely rare and acceptable.

---

## Task 1: Project Bootstrap

**Files:**
- Scaffold all project files
- Create: `.env.local`
- Create: `jest.config.ts`
- Create: `jest.setup.ts`

- [ ] **Step 1: Scaffold Next.js app in the existing repo directory**

```bash
npx create-next-app@latest . --typescript --tailwind --app --eslint --no-src-dir --yes
```

Expected: project files created. `npm run dev` starts without error.

- [ ] **Step 2: Install runtime dependencies**

```bash
npm install pusher pusher-js
```

- [ ] **Step 3: Install test dependencies**

```bash
npm install --save-dev jest jest-environment-jsdom @testing-library/react @testing-library/jest-dom @types/jest
```

- [ ] **Step 4: Create Jest config**

Create `jest.config.ts`:
```typescript
import type { Config } from 'jest';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({ dir: './' });

const config: Config = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
};

export default createJestConfig(config);
```

Create `jest.setup.ts`:
```typescript
import '@testing-library/jest-dom';
```

Add to `package.json` scripts if not present:
```json
"test": "jest",
"test:watch": "jest --watch"
```

- [ ] **Step 5: Create `.env.local`**

```
PUSHER_APP_ID=your_app_id
PUSHER_KEY=your_key
PUSHER_SECRET=your_secret
PUSHER_CLUSTER=ap3
NEXT_PUBLIC_PUSHER_KEY=your_key
NEXT_PUBLIC_PUSHER_CLUSTER=ap3
```

Get values from https://dashboard.pusher.com → create new Channels app (select nearest cluster).

- [ ] **Step 6: Verify test runner starts**

```bash
npm test -- --passWithNoTests
```
Expected: "Test Suites: 0 passed, 0 total"

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "chore: bootstrap Next.js with Pusher, Tailwind, Jest"
```

---

## Task 2: Core Utilities

**Files:**
- Create: `lib/user-id.ts`
- Create: `lib/match.ts`
- Create: `lib/pusher-server.ts`
- Create: `lib/pusher-client.ts`
- Test: `__tests__/lib/user-id.test.ts`
- Test: `__tests__/lib/match.test.ts`

- [ ] **Step 1: Write failing test for getUserId**

Create `__tests__/lib/user-id.test.ts`:
```typescript
/**
 * @jest-environment jsdom
 */
import { getUserId } from '@/lib/user-id';

beforeEach(() => sessionStorage.clear());

test('generates a UUID on first call', () => {
  expect(getUserId()).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  );
});

test('returns the same ID on subsequent calls', () => {
  expect(getUserId()).toBe(getUserId());
});

test('generates a new ID after sessionStorage is cleared', () => {
  const first = getUserId();
  sessionStorage.clear();
  expect(getUserId()).not.toBe(first);
});
```

- [ ] **Step 2: Run to confirm failure**

```bash
npm test -- user-id
```
Expected: FAIL — "Cannot find module '@/lib/user-id'"

- [ ] **Step 3: Implement getUserId**

Create `lib/user-id.ts`:
```typescript
const KEY = 'chat_uid';

export function getUserId(): string {
  if (typeof window === 'undefined') return '';
  let id = sessionStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(KEY, id);
  }
  return id;
}
```

- [ ] **Step 4: Run to confirm passing**

```bash
npm test -- user-id
```
Expected: PASS — 3 tests

- [ ] **Step 5: Write failing test for selectPair**

Create `__tests__/lib/match.test.ts`:
```typescript
import { selectPair } from '@/lib/match';

test('returns null for empty array', () => {
  expect(selectPair([])).toBeNull();
});

test('returns null for single user', () => {
  expect(selectPair(['a'])).toBeNull();
});

test('returns two distinct IDs both from the input', () => {
  const input = ['a', 'b', 'c', 'd'];
  const result = selectPair(input);
  expect(result).not.toBeNull();
  const [id1, id2] = result!;
  expect(id1).not.toBe(id2);
  expect(input).toContain(id1);
  expect(input).toContain(id2);
});

test('works with exactly two users', () => {
  const result = selectPair(['x', 'y']);
  expect(result).toEqual(expect.arrayContaining(['x', 'y']));
});
```

- [ ] **Step 6: Run to confirm failure**

```bash
npm test -- match
```
Expected: FAIL — "Cannot find module '@/lib/match'"

- [ ] **Step 7: Implement selectPair**

Create `lib/match.ts`:
```typescript
export function selectPair(userIds: string[]): [string, string] | null {
  if (userIds.length < 2) return null;
  const shuffled = [...userIds].sort(() => Math.random() - 0.5);
  return [shuffled[0], shuffled[1]];
}
```

- [ ] **Step 8: Run both tests**

```bash
npm test -- --testPathPattern="user-id|match"
```
Expected: PASS — 7 tests

- [ ] **Step 9: Create Pusher server instance**

Create `lib/pusher-server.ts`:
```typescript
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
```

- [ ] **Step 10: Create Pusher client singleton**

Create `lib/pusher-client.ts`:
```typescript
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
```

- [ ] **Step 11: Commit**

```bash
git add lib/ __tests__/ && git commit -m "feat: userId utility, selectPair logic, Pusher singletons"
```

---

## Task 3: Pusher Auth Route

**Files:**
- Create: `app/api/pusher/auth/route.ts`

- [ ] **Step 1: Create auth route**

Create `app/api/pusher/auth/route.ts`:
```typescript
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
```

- [ ] **Step 2: Smoke test**

```bash
npm run dev
```

In a separate terminal (replace `your_key:your_secret` with real credentials encoded):
```bash
curl -s -X POST http://localhost:3000/api/pusher/auth \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "socket_id=1234.5678&channel_name=presence-waiting-text&user_id=test-uid"
```
Expected: JSON with an `auth` field like `"abc123:sha256hexhash"`

- [ ] **Step 3: Commit**

```bash
git add app/api/pusher/ && git commit -m "feat: Pusher channel auth endpoint"
```

---

## Task 4: Match Route (Pusher Webhook)

**Files:**
- Create: `app/api/match/route.ts`

- [ ] **Step 1: Create match route**

Create `app/api/match/route.ts`:
```typescript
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
```

- [ ] **Step 2: Configure Pusher webhook**

1. Go to https://dashboard.pusher.com → your app → **Webhooks**
2. Add webhook endpoint: `https://your-vercel-domain.vercel.app/api/match`
   - For local dev: install ngrok (`npm i -g ngrok`), run `ngrok http 3000`, use the HTTPS URL
3. Event type: check **"Presence"** (covers member_added/member_removed)
4. Go to **App Settings** tab → enable **"Enable client events"**

- [ ] **Step 3: Commit**

```bash
git add app/api/match/ && git commit -m "feat: Pusher matching webhook handler"
```

---

## Task 5: Landing Page + ModeSelector

**Files:**
- Modify: `app/page.tsx`
- Create: `components/ModeSelector.tsx`

- [ ] **Step 1: Create ModeSelector**

Create `components/ModeSelector.tsx`:
```typescript
'use client';

interface Props {
  value: 'text' | 'video';
  onChange: (mode: 'text' | 'video') => void;
}

export default function ModeSelector({ value, onChange }: Props) {
  const options = [
    { mode: 'text' as const, icon: '💬', label: '텍스트 채팅', desc: '텍스트로만 대화합니다' },
    { mode: 'video' as const, icon: '📹', label: '텍스트 + 화상', desc: '카메라와 마이크가 필요합니다' },
  ];

  return (
    <div className="flex flex-col gap-3">
      {options.map(({ mode, icon, label, desc }) => (
        <label
          key={mode}
          className={`flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
            value === mode ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-gray-300'
          }`}
        >
          <input
            type="radio"
            name="mode"
            value={mode}
            checked={value === mode}
            onChange={() => onChange(mode)}
            className="sr-only"
          />
          <span className="text-2xl">{icon}</span>
          <div>
            <p className="font-medium text-gray-900">{label}</p>
            <p className="text-sm text-gray-500">{desc}</p>
          </div>
        </label>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Replace app/page.tsx**

```typescript
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ModeSelector from '@/components/ModeSelector';

export default function Home() {
  const [mode, setMode] = useState<'text' | 'video'>('text');
  const router = useRouter();

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm p-8 flex flex-col gap-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">랜덤 채팅</h1>
          <p className="text-sm text-gray-500 mt-1">익명으로 낯선 사람과 대화하세요</p>
        </div>
        <ModeSelector value={mode} onChange={setMode} />
        <button
          onClick={() => router.push(`/waiting?mode=${mode}`)}
          className="w-full py-3 bg-blue-500 hover:bg-blue-600 text-white font-medium rounded-xl transition-colors"
        >
          시작하기
        </button>
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Manual check**

`npm run dev` → open http://localhost:3000  
Mode selector renders, "시작하기" navigates to `/waiting?mode=text`.

- [ ] **Step 4: Commit**

```bash
git add app/page.tsx components/ModeSelector.tsx && git commit -m "feat: landing page with mode selector"
```

---

## Task 6: Waiting Room

**Files:**
- Create: `components/WaitingRoom.tsx`
- Create: `app/waiting/WaitingRoomWrapper.tsx`
- Create: `app/waiting/page.tsx`

- [ ] **Step 1: Create WaitingRoom component**

Create `components/WaitingRoom.tsx`:
```typescript
'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getPusherClient } from '@/lib/pusher-client';
import { getUserId } from '@/lib/user-id';
import type { Channel } from 'pusher-js';

interface RoomReadyEvent {
  roomId: string;
  userId1: string;
  userId2: string;
  mode: 'text' | 'video';
}

interface Props {
  mode: 'text' | 'video';
}

export default function WaitingRoom({ mode }: Props) {
  const router = useRouter();
  const channelRef = useRef<Channel | null>(null);

  useEffect(() => {
    const userId = getUserId();
    const pusher = getPusherClient();
    const channelName = `presence-waiting-${mode}`;
    const channel = pusher.subscribe(channelName);
    channelRef.current = channel;

    channel.bind('room-ready', (data: RoomReadyEvent) => {
      if (data.userId1 !== userId && data.userId2 !== userId) return;
      const offerer = data.userId1 === userId ? '1' : '0';
      router.push(`/room/${data.roomId}?mode=${data.mode}&offerer=${offerer}`);
    });

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(channelName);
    };
  }, [mode, router]);

  function handleCancel() {
    const pusher = getPusherClient();
    pusher.unsubscribe(`presence-waiting-${mode}`);
    router.push('/');
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 bg-gray-50">
      <div className="h-12 w-12 rounded-full border-4 border-blue-500 border-t-transparent animate-spin" />
      <p className="text-lg font-medium text-gray-700">상대방을 찾고 있습니다...</p>
      <p className="text-sm text-gray-400">
        모드: {mode === 'video' ? '텍스트 + 화상' : '텍스트 전용'}
      </p>
      <button
        onClick={handleCancel}
        className="px-6 py-2 text-sm text-gray-500 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors"
      >
        취소
      </button>
    </main>
  );
}
```

- [ ] **Step 2: Create WaitingRoomWrapper**

Create `app/waiting/WaitingRoomWrapper.tsx`:
```typescript
'use client';
import { useSearchParams } from 'next/navigation';
import WaitingRoom from '@/components/WaitingRoom';

export default function WaitingRoomWrapper() {
  const params = useSearchParams();
  const mode = (params.get('mode') ?? 'text') as 'text' | 'video';
  return <WaitingRoom mode={mode} />;
}
```

- [ ] **Step 3: Create waiting page**

Create `app/waiting/page.tsx`:
```typescript
import { Suspense } from 'react';
import WaitingRoomWrapper from './WaitingRoomWrapper';

export default function WaitingPage() {
  return (
    <Suspense>
      <WaitingRoomWrapper />
    </Suspense>
  );
}
```

- [ ] **Step 4: Manual check**

Navigate to http://localhost:3000/waiting?mode=text  
Spinner and "상대방을 찾고 있습니다..." appear. "취소" returns to `/`.

- [ ] **Step 5: Commit**

```bash
git add app/waiting/ components/WaitingRoom.tsx && git commit -m "feat: waiting room with Pusher presence subscription"
```

---

## Task 7: TextChat Component

**Files:**
- Create: `components/TextChat.tsx`
- Test: `__tests__/components/TextChat.test.tsx`

- [ ] **Step 1: Write failing tests**

Create `__tests__/components/TextChat.test.tsx`:
```typescript
import { render, screen, fireEvent } from '@testing-library/react';
import TextChat from '@/components/TextChat';

const msgs = [
  { id: '1', text: '안녕하세요', isMine: true },
  { id: '2', text: '반갑습니다', isMine: false },
];

test('renders all messages', () => {
  render(<TextChat messages={msgs} onSend={jest.fn()} />);
  expect(screen.getByText('안녕하세요')).toBeInTheDocument();
  expect(screen.getByText('반갑습니다')).toBeInTheDocument();
});

test('calls onSend with text and clears input', () => {
  const onSend = jest.fn();
  render(<TextChat messages={[]} onSend={onSend} />);
  const input = screen.getByPlaceholderText('메시지 입력...');
  fireEvent.change(input, { target: { value: '테스트' } });
  fireEvent.submit(input.closest('form')!);
  expect(onSend).toHaveBeenCalledWith('테스트');
  expect(input).toHaveValue('');
});

test('does not call onSend for whitespace-only input', () => {
  const onSend = jest.fn();
  render(<TextChat messages={[]} onSend={onSend} />);
  const input = screen.getByPlaceholderText('메시지 입력...');
  fireEvent.change(input, { target: { value: '   ' } });
  fireEvent.submit(input.closest('form')!);
  expect(onSend).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to confirm failure**

```bash
npm test -- TextChat
```
Expected: FAIL — "Cannot find module '@/components/TextChat'"

- [ ] **Step 3: Implement TextChat**

Create `components/TextChat.tsx`:
```typescript
'use client';
import { useState, useRef, useEffect } from 'react';

export interface Message {
  id: string;
  text: string;
  isMine: boolean;
}

interface Props {
  messages: Message[];
  onSend: (text: string) => void;
}

export default function TextChat({ messages, onSend }: Props) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setInput('');
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`max-w-xs px-3 py-2 rounded-2xl text-sm break-words ${
              msg.isMine
                ? 'self-end bg-blue-500 text-white rounded-br-sm'
                : 'self-start bg-gray-100 text-gray-900 rounded-bl-sm'
            }`}
          >
            {msg.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={handleSubmit} className="flex gap-2 p-4 border-t border-gray-100">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="메시지 입력..."
          className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
        />
        <button
          type="submit"
          className="px-4 py-2 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600"
        >
          전송
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 4: Run to confirm passing**

```bash
npm test -- TextChat
```
Expected: PASS — 3 tests

- [ ] **Step 5: Commit**

```bash
git add components/TextChat.tsx __tests__/components/ && git commit -m "feat: TextChat component"
```

---

## Task 8: WebRTC Hook + VideoPanel

**Files:**
- Create: `hooks/useWebRTC.ts`
- Create: `components/VideoPanel.tsx`

- [ ] **Step 1: Create useWebRTC hook**

Create `hooks/useWebRTC.ts`:
```typescript
'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import type { Channel } from 'pusher-js';

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export interface WebRTCState {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  status: 'idle' | 'connecting' | 'connected' | 'failed';
  error: string | null;
}

export function useWebRTC(channel: Channel | null, isOfferer: boolean): WebRTCState {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<WebRTCState>({
    localStream: null,
    remoteStream: null,
    status: 'idle',
    error: null,
  });

  const cleanup = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current = null;
  }, []);

  useEffect(() => {
    if (!channel) return;

    async function init() {
      setState((s) => ({ ...s, status: 'connecting' }));

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        setState((s) => ({ ...s, status: 'failed', error: '카메라/마이크 접근 권한이 거부되었습니다.' }));
        return;
      }

      localStreamRef.current = stream;
      setState((s) => ({ ...s, localStream: stream }));

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (e) => setState((s) => ({ ...s, remoteStream: e.streams[0] }));

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          channel.trigger('client-webrtc-ice', { candidate: e.candidate.toJSON() });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setState((s) => ({ ...s, status: 'connected' }));
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          setState((s) => ({ ...s, status: 'failed', error: '화상 연결이 끊겼습니다.' }));
        }
      };

      channel.bind('client-webrtc-ice', (data: { candidate: RTCIceCandidateInit }) => {
        pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
      });

      if (isOfferer) {
        async function sendOffer() {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          channel!.trigger('client-webrtc-offer', { sdp: offer });
        }

        if (channel.subscribed) {
          sendOffer();
        } else {
          channel.bind('pusher:subscription_succeeded', sendOffer);
        }

        channel.bind('client-webrtc-answer', async (data: { sdp: RTCSessionDescriptionInit }) => {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        });
      } else {
        channel.bind('client-webrtc-offer', async (data: { sdp: RTCSessionDescriptionInit }) => {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          channel.trigger('client-webrtc-answer', { sdp: answer });
        });
      }
    }

    init();
    return cleanup;
  }, [channel, isOfferer, cleanup]);

  return state;
}
```

- [ ] **Step 2: Create VideoPanel**

Create `components/VideoPanel.tsx`:
```typescript
'use client';
import { useEffect, useRef } from 'react';
import type { WebRTCState } from '@/hooks/useWebRTC';

type Props = Pick<WebRTCState, 'localStream' | 'remoteStream' | 'status' | 'error'> & {
  onRetry: () => void;
};

function VideoEl({ stream, muted, label }: { stream: MediaStream | null; muted: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <div className="relative flex-1 bg-black rounded-lg overflow-hidden min-h-0">
      <video ref={ref} autoPlay playsInline muted={muted} className="w-full h-full object-cover" />
      {!stream && (
        <div className="absolute inset-0 flex items-center justify-center text-gray-500 text-xs">
          {label}
        </div>
      )}
    </div>
  );
}

export default function VideoPanel({ localStream, remoteStream, status, error, onRetry }: Props) {
  if (error) {
    return (
      <div className="h-48 flex flex-col items-center justify-center bg-gray-900 text-white gap-3 flex-shrink-0">
        <p className="text-sm text-gray-300">{error}</p>
        <button
          onClick={onRetry}
          className="px-4 py-1.5 text-sm border border-white/30 rounded hover:bg-white/10 transition-colors"
        >
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex gap-2 p-2 h-48 bg-gray-900 flex-shrink-0">
      <VideoEl stream={remoteStream} muted={false} label="상대방 화면" />
      <VideoEl stream={localStream} muted label="내 화면" />
      {status === 'connecting' && (
        <div className="absolute top-3 left-3 text-xs text-white/80 bg-black/50 px-2 py-1 rounded">
          연결 중...
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add hooks/ components/VideoPanel.tsx && git commit -m "feat: WebRTC hook and VideoPanel"
```

---

## Task 9: ChatRoom + Room Page

**Files:**
- Create: `components/ChatRoom.tsx`
- Create: `app/room/[id]/RoomWrapper.tsx`
- Create: `app/room/[id]/page.tsx`

- [ ] **Step 1: Create ChatRoom component**

Create `components/ChatRoom.tsx`:
```typescript
'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { getPusherClient } from '@/lib/pusher-client';
import { useWebRTC } from '@/hooks/useWebRTC';
import TextChat, { type Message } from '@/components/TextChat';
import VideoPanel from '@/components/VideoPanel';
import type { Channel } from 'pusher-js';

interface Props {
  roomId: string;
  mode: 'text' | 'video';
  isOfferer: boolean;
}

export default function ChatRoom({ roomId, mode, isOfferer }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [partnerLeft, setPartnerLeft] = useState(false);

  const webrtc = useWebRTC(mode === 'video' ? channel : null, isOfferer);

  const goWaiting = useCallback(
    () => router.push(`/waiting?mode=${mode}`),
    [router, mode]
  );

  useEffect(() => {
    const pusher = getPusherClient();
    const ch = pusher.subscribe(`presence-room-${roomId}`);
    setChannel(ch);

    ch.bind('client-message', (data: { text: string }) => {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), text: data.text, isMine: false },
      ]);
    });

    ch.bind('client-partner-left', () => setPartnerLeft(true));
    ch.bind('pusher:member_removed', () => setPartnerLeft(true));

    return () => {
      ch.unbind_all();
      pusher.unsubscribe(`presence-room-${roomId}`);
    };
  }, [roomId]);

  useEffect(() => {
    if (!partnerLeft) return;
    const timer = setTimeout(goWaiting, 2500);
    return () => clearTimeout(timer);
  }, [partnerLeft, goWaiting]);

  function sendMessage(text: string) {
    channel?.trigger('client-message', { text });
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), text, isMine: true },
    ]);
  }

  function handleLeave() {
    channel?.trigger('client-partner-left', {});
    goWaiting();
  }

  return (
    <div className="flex flex-col h-screen bg-white">
      {partnerLeft && (
        <div className="shrink-0 bg-yellow-50 border-b border-yellow-200 px-4 py-2 text-sm text-yellow-800 text-center">
          상대방이 떠났습니다. 잠시 후 대기실로 이동합니다...
        </div>
      )}

      {mode === 'video' && (
        <VideoPanel
          localStream={webrtc.localStream}
          remoteStream={webrtc.remoteStream}
          status={webrtc.status}
          error={webrtc.error}
          onRetry={() => window.location.reload()}
        />
      )}

      <TextChat messages={messages} onSend={sendMessage} />

      <div className="shrink-0 px-4 pb-4 flex justify-end border-t border-gray-100 pt-2">
        <button
          onClick={handleLeave}
          className="px-5 py-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium rounded-lg transition-colors"
        >
          나가기
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create RoomWrapper**

Create `app/room/[id]/RoomWrapper.tsx`:
```typescript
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
```

- [ ] **Step 3: Create room page**

Create `app/room/[id]/page.tsx`:
```typescript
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
```

- [ ] **Step 4: End-to-end test (local)**

Prerequisites:
- `.env.local` filled with real Pusher credentials
- Pusher dashboard: "Enable client events" ON, webhook pointing to ngrok URL `/api/match`
- `ngrok http 3000` running (copy the HTTPS URL to Pusher webhook)

```bash
npm run dev
```

1. Open two browser tabs at http://localhost:3000
2. Both select the same mode → click "시작하기" → both land on `/waiting`
3. Pusher `member_added` webhook fires → `/api/match` runs → `room-ready` event triggers
4. Both tabs navigate to `/room/{uuid}` — same room
5. **Text test:** type a message in tab A → appears in tab B
6. **Video test (video mode):** camera/mic streams appear in both tabs
7. Click "나가기" → both tabs return to `/waiting`
8. Close a tab while in room → remaining tab shows "상대방이 떠났습니다..." and returns to `/waiting` after 2.5s

- [ ] **Step 5: Commit**

```bash
git add components/ChatRoom.tsx app/room/ && git commit -m "feat: ChatRoom and room page with text and video"
```

---

## Task 10: Vercel Deployment

**Files:** No new files — deploy existing code

- [ ] **Step 1: Push to GitHub**

```bash
git remote add origin https://github.com/YOUR_USERNAME/chat.git
git push -u origin main
```

- [ ] **Step 2: Create Vercel project**

1. https://vercel.com/new → import the GitHub repo
2. Framework preset: Next.js (auto-detected)
3. Add all 6 environment variables (same as `.env.local`)
4. Deploy

- [ ] **Step 3: Update Pusher webhook URL**

Pusher dashboard → Webhooks → change URL from ngrok to `https://your-app.vercel.app/api/match`

- [ ] **Step 4: Production smoke test**

Open two different browser windows (or incognito) to `https://your-app.vercel.app`  
Repeat end-to-end test from Task 9 Step 4.

- [ ] **Step 5: Final commit**

```bash
git add . && git commit -m "chore: production deployment complete"
```

---

## Checklist: Spec → Plan Coverage

| Spec requirement | Task |
|-----------------|------|
| 익명 접속, UUID userId | Task 2 (user-id.ts) |
| 모드 선택 (텍스트/화상) | Task 5 (ModeSelector) |
| 대기실 + 매칭 | Task 4 (match webhook) + Task 6 (WaitingRoom) |
| 텍스트 채팅 | Task 7 (TextChat) + Task 9 (ChatRoom) |
| 화상 통화 (WebRTC) | Task 8 (useWebRTC + VideoPanel) |
| 채팅 종료 후 대기실 복귀 | Task 9 (handleLeave + goWaiting) |
| 브라우저 닫기 감지 | Task 9 (pusher:member_removed) |
| Pusher auth | Task 3 |
| Vercel 배포 | Task 10 |
| ENV vars | Task 1 + Task 10 |
