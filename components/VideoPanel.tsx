'use client';
import { useEffect, useRef } from 'react';
import type { WebRTCState } from '@/hooks/useWebRTC';

type Props = Pick<WebRTCState, 'localStream' | 'remoteStream' | 'status' | 'error'> & {
  onRetry: () => void;
};

function VideoEl({
  stream,
  muted,
  label,
}: {
  stream: MediaStream | null;
  muted: boolean;
  label: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (video) video.srcObject = stream;
    return () => {
      if (video) video.srcObject = null;
    };
  }, [stream]);
  return (
    <div className="relative flex-1 bg-black rounded-lg overflow-hidden min-h-0">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className="w-full h-full object-cover"
      />
      {!stream && (
        <div className="absolute inset-0 flex items-center justify-center text-gray-500 text-xs">
          {label}
        </div>
      )}
    </div>
  );
}

export default function VideoPanel({
  localStream,
  remoteStream,
  status,
  error,
  onRetry,
}: Props) {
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
