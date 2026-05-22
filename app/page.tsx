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
