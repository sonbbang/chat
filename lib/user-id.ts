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
