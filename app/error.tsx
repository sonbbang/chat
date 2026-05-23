'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 p-8 text-center">
      <p className="text-red-500 font-medium">오류가 발생했습니다</p>
      <p className="text-sm text-gray-500 font-mono break-all max-w-md">{error.message || '(메시지 없음)'}</p>
      <p className="text-xs text-gray-400 font-mono break-all max-w-md">{error.name}</p>
      <p className="text-xs text-gray-400 font-mono break-all max-w-md whitespace-pre-wrap">{error.stack?.slice(0, 300)}</p>
      <button
        onClick={reset}
        className="px-4 py-2 text-sm bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
      >
        다시 시도
      </button>
    </main>
  );
}
