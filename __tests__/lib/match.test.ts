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
