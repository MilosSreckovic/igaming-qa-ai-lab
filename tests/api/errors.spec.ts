import { test, expect } from '../fixtures.js';

// Found by the AI exploratory session (BUG-05): error responses must not reveal internals.
const LEAK_PATTERN = /node_modules|body-parser|SyntaxError|\bat\s+\S+\s+\(|[A-Za-z]:\\|\/Users\/|\/home\//;

const endpoints = ['/api/login', '/api/register', '/api/wallet/deposit', '/api/limits/cool-off'];

test.describe('Malformed requests', () => {
  for (const url of endpoints) {
    test(`broken JSON to ${url} gets a clean JSON 400 without internals`, async ({ request }) => {
      const res = await request.post(url, { headers: { 'Content-Type': 'application/json' }, data: '{"username": ' });
      const body = await res.text();

      expect(res.status()).toBe(400);
      expect(res.headers()['content-type']).toContain('application/json');
      expect(JSON.parse(body)).toMatchObject({ error: 'BAD_REQUEST' });
      expect(body).not.toMatch(LEAK_PATTERN);
    });
  }

  test('unknown endpoints return a JSON 404', async ({ api }) => {
    const res = await api.get('/api/does-not-exist');
    expect(res.status()).toBe(404);
    expect((await res.json()).error).toBe('NOT_FOUND');
  });

  test('a body that is valid JSON but not an object does not crash the server', async ({ request, api }) => {
    const res = await request.post('/api/login', { headers: { 'Content-Type': 'application/json' }, data: '"just a string"' });
    expect(res.status()).toBeLessThan(500);
    // The server must still be healthy afterwards.
    expect((await api.get('/api/games')).status()).toBe(200);
  });
});
