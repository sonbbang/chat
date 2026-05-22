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
