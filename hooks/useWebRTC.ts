'use client';
import { useEffect, useRef, useState } from 'react';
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

  useEffect(() => {
    if (!channel) return;

    let cancelled = false;
    const ch = channel;

    async function init() {
      setState((s) => ({ ...s, status: 'connecting' }));

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            status: 'failed',
            error: '카메라/마이크 접근 권한이 거부되었습니다.',
          }));
        }
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      setState((s) => ({ ...s, localStream: stream }));

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (e) => {
        if (!cancelled) setState((s) => ({ ...s, remoteStream: e.streams[0] }));
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          ch.trigger('client-webrtc-ice', { candidate: e.candidate.toJSON() });
        }
      };

      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        if (pc.connectionState === 'connected') {
          setState((s) => ({ ...s, status: 'connected' }));
        } else if (pc.connectionState === 'failed') {
          setState((s) => ({
            ...s,
            status: 'failed',
            error: '화상 연결이 끊겼습니다.',
          }));
        }
      };

      ch.bind('client-webrtc-ice', (data: { candidate: RTCIceCandidateInit }) => {
        if (!cancelled) pc.addIceCandidate(data.candidate).catch(() => {});
      });

      if (isOfferer) {
        async function sendOffer() {
          if (cancelled) return;
          try {
            const offer = await pc.createOffer();
            if (cancelled) return;
            await pc.setLocalDescription(offer);
            ch.trigger('client-webrtc-offer', { sdp: offer });
          } catch {
            if (!cancelled) {
              setState((s) => ({
                ...s,
                status: 'failed',
                error: '화상 연결 초기화에 실패했습니다.',
              }));
            }
          }
        }

        if (ch.subscribed) {
          sendOffer();
        } else {
          ch.bind('pusher:subscription_succeeded', sendOffer);
        }

        ch.bind(
          'client-webrtc-answer',
          async (data: { sdp: RTCSessionDescriptionInit }) => {
            if (!cancelled) {
              await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            }
          }
        );
      } else {
        ch.bind(
          'client-webrtc-offer',
          async (data: { sdp: RTCSessionDescriptionInit }) => {
            if (cancelled) return;
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
              const answer = await pc.createAnswer();
              if (cancelled) return;
              await pc.setLocalDescription(answer);
              ch.trigger('client-webrtc-answer', { sdp: answer });
            } catch {
              // ignore — connection may have been cleaned up
            }
          }
        );
      }
    }

    init();

    return () => {
      cancelled = true;
      ch.unbind_all();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current = null;
      setState({
        localStream: null,
        remoteStream: null,
        status: 'idle',
        error: null,
      });
    };
  }, [channel, isOfferer]);

  return state;
}
