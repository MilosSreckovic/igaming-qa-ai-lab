// Test players loaded on every start and on POST /api/test/reset.
// These are fake demo accounts for a local app with virtual credits only.
export const SEED_PLAYERS = [
  { username: 'player1', password: 'Demo1234!', birthDate: '1995-05-15', balance: 500 },
  { username: 'lowbalance', password: 'Demo1234!', birthDate: '1990-01-01', balance: 2 },
  { username: 'newbie', password: 'Demo1234!', birthDate: '2000-10-10', balance: 0 },
] as const;
