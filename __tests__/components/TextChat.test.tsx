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
