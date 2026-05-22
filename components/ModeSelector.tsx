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
