export function selectPair(userIds: string[]): [string, string] | null {
  if (userIds.length < 2) return null;
  const shuffled = [...userIds].sort(() => Math.random() - 0.5);
  return [shuffled[0], shuffled[1]];
}
