# Random 1:1 Chat Service — Design Spec
**Date:** 2026-05-22  
**Stack:** Next.js (App Router) + Vercel + Pusher Channels + WebRTC P2P

---

## Executive Summary

익명 랜덤 1:1 채팅 서비스. 대기실에서 모드(텍스트 전용 / 텍스트+화상)를 선택하면 랜덤으로 상대를 매칭해 채팅방을 열어준다. 채팅 종료 후 대기실로 복귀. 로그인 없음, 신고 기능 없음, ~100명 동시접속 규모.

---

## 1. Architecture

```
Browser (Next.js App Router)
  /              → 랜딩: 모드 선택 + 입장
  /waiting       → 대기실: 매칭 대기
  /room/[id]     → 채팅방: 텍스트 + 선택적 화상

Vercel API Routes
  POST /api/pusher/auth   → Pusher Private/Presence 채널 인증
  POST /api/join          → 대기열 등록
  POST /api/match         → 매칭 로직 (Pusher webhook 수신)
  POST /api/leave         → 방/대기열 퇴장

Pusher Channels
  presence-waiting-text   → 텍스트 전용 대기열
  presence-waiting-video  → 화상+텍스트 대기열
  private-room-{uuid}     → 채팅방 (텍스트 메시지 + WebRTC 시그널)

WebRTC P2P (화상 모드)
  STUN: stun.l.google.com:19302
  Signaling: private-room-{id} 채널을 통한 SDP/ICE 교환
```

**상태 저장소:** 별도 DB 없음. Pusher Presence 채널이 대기열 상태를 담당. 매칭 완료된 roomId는 클라이언트 sessionStorage에 보관.

**익명 userId:** 앱 최초 로드 시 `crypto.randomUUID()`로 생성, sessionStorage에 저장. Pusher Presence 채널의 `user_id`로 사용.

---

## 2. Pages & Components

```
app/
├── page.tsx                  # 랜딩: 모드 선택 + 입장 버튼
├── waiting/page.tsx          # 대기실: 매칭 대기 스피너 + 취소
├── room/[id]/page.tsx        # 채팅방: 텍스트 + 화상(선택)
│
├── api/
│   ├── pusher/auth/route.ts  # Pusher 채널 인증 엔드포인트
│   ├── join/route.ts         # 대기열 등록
│   ├── match/route.ts        # 매칭 실행 (Pusher member_added webhook)
│   └── leave/route.ts        # 퇴장 처리
│
└── components/
    ├── ModeSelector.tsx      # 텍스트 / 화상+텍스트 선택 UI
    ├── WaitingRoom.tsx       # Presence 채널 구독 + 매칭 대기 표시
    ├── ChatRoom.tsx          # 채팅방 컨테이너
    ├── TextChat.tsx          # 메시지 목록 + 입력창
    └── VideoPanel.tsx        # 로컬/원격 비디오 스트림 (화상 모드만)
```

---

## 3. Matching Flow

1. 사용자가 모드 선택 후 `/waiting` 진입
2. 클라이언트가 `POST /api/join {mode}` 호출 → `presence-waiting-{mode}` 채널 구독
3. Pusher `member_added` webhook → `POST /api/match` 트리거
4. `/api/match`에서 Pusher Server API로 `presence-waiting-{mode}` 채널의 현재 members 조회, 2명 이상이면 랜덤 페어링:
   - `roomId = uuid()`
   - `presence-waiting-{mode}` 채널에 `room-ready` 이벤트 트리거: `{ roomId, userId1, userId2 }`
5. 대기실의 모든 클라이언트가 이벤트 수신 → 자신의 userId가 `userId1` 또는 `userId2`인 경우만 `router.push('/room/${roomId}')`
6. `/room/[id]` 진입 시 `private-room-{id}` 채널 구독
7. 화상 모드: Offer/Answer/ICE를 채널을 통해 교환 → WebRTC P2P 연결

---

## 4. WebRTC Signaling Flow

```
User A (Offerer)                  Pusher Channel              User B (Answerer)
     │                                  │                            │
     │── getUserMedia() ───────────────>│                            │
     │── createOffer() ────────────────>│                            │
     │── trigger: webrtc-offer ────────>│── receive: webrtc-offer ──>│
     │                                  │                            │── createAnswer()
     │<── trigger: webrtc-answer ───────│<── trigger: webrtc-answer ─│
     │── setRemoteDescription() ────────│                            │
     │── trigger: ice-candidate ───────>│── receive: ice-candidate ─>│
     │<── trigger: ice-candidate ───────│<── trigger: ice-candidate ─│
     │                                  │                            │
     │◄═════════════ P2P Video/Audio Stream ══════════════════════════│
```

Pusher 채널 이벤트 타입: `webrtc-offer`, `webrtc-answer`, `webrtc-ice-candidate`  
모두 `private-room-{id}` 채널에서 교환. 연결 수립 후 미디어 스트림은 P2P.

---

## 5. Error Handling & Edge Cases

| 상황 | 처리 |
|------|------|
| 대기자 1명뿐 | 스피너 유지, 타임아웃 없음 |
| 매칭 직후 상대 이탈 | `member_removed` → "상대가 떠났습니다" 토스트 → 자동 `/waiting` 복귀 |
| WebRTC 연결 실패 | 텍스트 채팅 유지, 화상 영역에 "연결 실패" + 재시도 버튼 |
| 탭 닫기/새로고침 | Pusher presence 자동 감지 → 상대방에게 `room-closed` 이벤트 |
| 대기자 홀수 | 마지막 1명은 계속 대기 (짝수 단위 매칭) |
| Pusher 재연결 | Pusher JS SDK 자동 재연결, 재연결 중 "연결 중..." 배너 표시 |

---

## 6. Tech Stack

| 역할 | 기술 |
|------|------|
| Framework | Next.js 15 (App Router) |
| Deployment | Vercel |
| Realtime | Pusher Channels (JS SDK + pusher server) |
| Video/Audio | WebRTC (browser native) |
| STUN | stun.l.google.com:19302 |
| Styling | Tailwind CSS |
| Language | TypeScript |

---

## 7. Environment Variables

```
PUSHER_APP_ID=
PUSHER_KEY=
PUSHER_SECRET=
PUSHER_CLUSTER=
NEXT_PUBLIC_PUSHER_KEY=
NEXT_PUBLIC_PUSHER_CLUSTER=
```

---

## 8. Out of Scope

- 사용자 인증 / 계정
- 채팅 기록 저장
- 신고/차단
- TURN 서버 (필요 시 Twilio TURN을 나중에 추가)
- 모바일 앱 (반응형 웹으로 대응)
