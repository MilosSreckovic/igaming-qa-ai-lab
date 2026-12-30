import { test, expect } from '../fixtures.js';
import { PLAYER } from '../support/api-client.js';

/** Birth date of someone who is exactly `years` old today, plus `extraDays` more days until their birthday. */
function birthDateForAge(years: number, daysUntilBirthday = 0): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() + daysUntilBirthday);
  return d.toISOString().slice(0, 10);
}

test.describe('Registration', () => {
  test('adult can register and then log in', async ({ api }) => {
    const res = await api.post('/api/register', { username: 'new_adult', password: 'Password1', birthDate: '1990-03-03' });
    expect(res.status()).toBe(201);

    const login = await api.post('/api/login', { username: 'new_adult', password: 'Password1' });
    expect(login.status()).toBe(200);
  });

  // Boundary values around the 18th birthday.
  const ageCases = [
    { name: 'turns 18 today', birthDate: birthDateForAge(18), status: 201 },
    { name: 'turns 18 tomorrow', birthDate: birthDateForAge(18, 1), status: 403 },
    { name: 'is 17', birthDate: birthDateForAge(17), status: 403 },
    { name: 'is 18 for a year already', birthDate: birthDateForAge(19), status: 201 },
  ];
  // Upper boundary: a birth date that cannot be real is rejected.
  for (const { name, birthDate, status } of [
    { name: 'is 120', birthDate: birthDateForAge(120), status: 201 },
    { name: 'would be 121', birthDate: birthDateForAge(121), status: 422 },
    { name: 'was born in 1800', birthDate: '1800-01-01', status: 422 },
  ]) {
    test(`upper age check: player who ${name} -> ${status}`, async ({ api }) => {
      const res = await api.post('/api/register', { username: 'age_check', password: 'Password1', birthDate });
      expect(res.status()).toBe(status);
      if (status === 422) expect((await res.json()).error).toBe('INVALID_BIRTH_DATE');
    });
  }

  for (const { name, birthDate, status } of ageCases) {
    test(`age check: player who ${name} -> ${status}`, async ({ api }) => {
      const res = await api.post('/api/register', { username: 'age_check', password: 'Password1', birthDate });
      expect(res.status()).toBe(status);
      if (status === 403) expect((await res.json()).error).toBe('UNDERAGE');
    });
  }

  const invalidInputs = [
    { name: 'username too short', body: { username: 'ab', password: 'Password1', birthDate: '1990-01-01' }, error: 'INVALID_USERNAME' },
    { name: 'username with spaces', body: { username: 'bad name', password: 'Password1', birthDate: '1990-01-01' }, error: 'INVALID_USERNAME' },
    { name: 'password too short', body: { username: 'valid_name', password: 'short', birthDate: '1990-01-01' }, error: 'WEAK_PASSWORD' },
    { name: 'malformed birth date', body: { username: 'valid_name', password: 'Password1', birthDate: '01/01/1990' }, error: 'INVALID_BIRTH_DATE' },
    { name: 'impossible birth date', body: { username: 'valid_name', password: 'Password1', birthDate: '1990-02-31' }, error: 'INVALID_BIRTH_DATE' },
  ];
  for (const { name, body, error } of invalidInputs) {
    test(`rejects ${name}`, async ({ api }) => {
      const res = await api.post('/api/register', body);
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe(error);
    });
  }

  test('rejects a username that is already taken', async ({ api }) => {
    const res = await api.post('/api/register', { username: PLAYER.username, password: 'Password1', birthDate: '1990-01-01' });
    expect(res.status()).toBe(409);
    expect((await res.json()).error).toBe('USERNAME_TAKEN');
  });

  // Found by the AI exploratory session (BUG-04): look-alike accounts allow impersonation.
  for (const lookAlike of ['PLAYER1', 'Player1', 'pLaYeR1']) {
    test(`rejects "${lookAlike}" because it differs from "player1" only by letter case`, async ({ api }) => {
      const res = await api.post('/api/register', { username: lookAlike, password: 'Password1', birthDate: '1990-01-01' });
      expect(res.status()).toBe(409);
      expect((await res.json()).error).toBe('USERNAME_TAKEN');
    });
  }

  test('a case-variant of a new username is also rejected', async ({ api }) => {
    expect((await api.post('/api/register', { username: 'Alice_QA', password: 'Password1', birthDate: '1990-01-01' })).status()).toBe(201);
    const res = await api.post('/api/register', { username: 'alice_qa', password: 'Password1', birthDate: '1990-01-01' });
    expect(res.status()).toBe(409);
  });
});

test.describe('Login and session', () => {
  test('wrong password is rejected without revealing which part was wrong', async ({ api }) => {
    const wrongPassword = await api.post('/api/login', { username: PLAYER.username, password: 'nope' });
    const unknownUser = await api.post('/api/login', { username: 'ghost', password: 'nope' });
    expect(wrongPassword.status()).toBe(401);
    expect(unknownUser.status()).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownUser.json());
  });

  test('protected endpoints require a token', async ({ api }) => {
    for (const url of ['/api/me', '/api/wallet', '/api/transactions']) {
      expect((await api.get(url)).status(), url).toBe(401);
    }
    expect((await api.post('/api/wallet/deposit', { amount: 10 })).status()).toBe(401);
    expect((await api.post('/api/games/nebula-reels/spin', { bet: 1 })).status()).toBe(401);
  });

  test('token stops working after logout', async ({ player }) => {
    expect((await player.get('/api/me')).status()).toBe(200);
    expect((await player.post('/api/logout')).status()).toBe(204);
    expect((await player.get('/api/me')).status()).toBe(401);
  });

  test('profile does not leak password data', async ({ player }) => {
    const body = JSON.stringify(await (await player.get('/api/me')).json());
    expect(body).not.toMatch(/password|hash|salt/i);
  });
});
