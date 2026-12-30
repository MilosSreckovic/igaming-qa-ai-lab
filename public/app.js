// Nebula Casino demo frontend: plain JS, no build step.
const $ = (sel) => document.querySelector(sel);
const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

const state = { token: sessionStorage.getItem('token'), profile: null };

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw Object.assign(new Error(data?.message ?? 'Request failed'), { code: data?.error });
  return data;
}

function showError(testId, err) {
  const el = byTestId(testId);
  el.textContent = err ? err.message : '';
  el.hidden = !err;
}

let toastTimer;
function toast(message) {
  const el = byTestId('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3000);
}

function showView(name) {
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id !== `view-${name}`));
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'wallet') loadTransactions();
  if (name === 'limits') {
    // Preselect right away, not after the request: a slow response must not undo what the player picks.
    byTestId('reality-select').value = state.profile.limits.realityCheckMinutes ?? '';
    renderLimits();
  }
}

async function refreshProfile() {
  state.profile = await api('GET', '/api/me');
  byTestId('header-balance').textContent = state.profile.balance;
  byTestId('wallet-balance').textContent = state.profile.balance;
  byTestId('header-username').textContent = state.profile.username;
}

async function enterApp() {
  byTestId('topbar').hidden = false;
  await refreshProfile();
  await loadLobby();
  showView('lobby');
}

function leaveApp() {
  state.token = null;
  state.profile = null;
  sessionStorage.removeItem('token');
  byTestId('topbar').hidden = true;
  showView('auth');
}

// ---------- Auth ----------
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  try {
    const { token } = await api('POST', '/api/login', { username: form.get('username'), password: form.get('password') });
    state.token = token;
    sessionStorage.setItem('token', token);
    showError('login-error', null);
    e.target.reset();
    await enterApp();
  } catch (err) {
    showError('login-error', err);
  }
});

$('#register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  try {
    await api('POST', '/api/register', {
      username: form.get('username'),
      password: form.get('password'),
      birthDate: form.get('birthDate'),
    });
    showError('register-error', null);
    e.target.reset();
    toast('Account created. You can log in now.');
  } catch (err) {
    showError('register-error', err);
  }
});

$('#logout').addEventListener('click', async () => {
  try { await api('POST', '/api/logout'); } catch { /* session may already be gone */ }
  leaveApp();
});

document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));

// ---------- Lobby ----------
async function loadLobby() {
  const games = await api('GET', '/api/games');
  const list = byTestId('game-list');
  list.innerHTML = '';
  for (const game of games) {
    const li = document.createElement('li');
    li.dataset.testid = `game-${game.id}`;
    const title = document.createElement('h3');
    title.textContent = game.name;
    li.append(title);
    if (game.status === 'available') {
      const play = document.createElement('button');
      play.textContent = 'Play';
      play.dataset.testid = `play-${game.id}`;
      play.addEventListener('click', openGame);
      li.append(play);
    } else {
      const soon = document.createElement('p');
      soon.className = 'soon';
      soon.textContent = 'Coming soon';
      li.append(soon);
    }
    list.append(li);
  }
}

// ---------- Game ----------
async function openGame() {
  const table = await api('GET', '/api/games/nebula-reels/paytable');
  const list = byTestId('paytable');
  list.innerHTML = '';
  for (const symbol of table.symbols) {
    const li = document.createElement('li');
    li.textContent = `3 × ${symbol}: ${table.threeOfAKind[symbol]}× bet`;
    list.append(li);
  }
  const two = document.createElement('li');
  two.textContent = `2 × star: ${table.twoStars}× bet`;
  list.append(two);
  showError('game-error', null);
  await refreshProfile();
  showView('game');
  renderRealityCheck();
}

/** Shows the reminder and keeps Spin disabled until the player confirms it. */
function renderRealityCheck() {
  const { due, minutesPlayed, wagered, won, net } = state.profile.realityCheck;
  byTestId('reality-check').hidden = !due;
  byTestId('spin-button').disabled = due;
  if (!due) return;
  byTestId('rc-minutes').textContent = minutesPlayed;
  byTestId('rc-wagered').textContent = wagered;
  byTestId('rc-won').textContent = won;
  byTestId('rc-net').textContent = net;
  byTestId('rc-continue').focus();
}

byTestId('rc-continue').addEventListener('click', async () => {
  try {
    await api('POST', '/api/reality-check/acknowledge');
    showError('game-error', null);
  } catch (err) {
    showError('game-error', err);
  }
  await refreshProfile();
  renderRealityCheck();
});
byTestId('rc-break').addEventListener('click', () => showView('limits'));

$('#spin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = byTestId('spin-button');
  const result = byTestId('spin-result');
  button.disabled = true;
  try {
    const bet = Number(new FormData(e.target).get('bet'));
    const round = await api('POST', '/api/games/nebula-reels/spin', { bet });
    round.reels.forEach((symbol, i) => (byTestId(`reel-${i}`).textContent = symbol));
    result.textContent = round.win > 0 ? `You won ${round.win} CR!` : 'No win this time.';
    result.classList.toggle('win', round.win > 0);
    showError('game-error', null);
    await refreshProfile();
  } catch (err) {
    if (err.code === 'REALITY_CHECK_DUE') {
      showError('game-error', null);
      await refreshProfile();
    } else {
      showError('game-error', err);
    }
  } finally {
    button.disabled = false;
    renderRealityCheck();
  }
});

// ---------- Wallet ----------
async function loadTransactions() {
  const rows = await api('GET', '/api/transactions');
  const body = byTestId('transactions-table').querySelector('tbody');
  body.innerHTML = '';
  for (const tx of rows) {
    const tr = document.createElement('tr');
    tr.dataset.testid = `tx-${tx.id}`;
    for (const value of [tx.id, tx.type, tx.amount, tx.balanceAfter, new Date(tx.createdAt).toLocaleTimeString()]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    body.append(tr);
  }
}

function walletAction(formId, url, verb) {
  $(formId).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const amount = Number(new FormData(e.target).get('amount'));
      await api('POST', url, { amount });
      showError('wallet-error', null);
      e.target.reset();
      toast(`${verb} of ${amount} CR successful.`);
      await refreshProfile();
      await loadTransactions();
    } catch (err) {
      showError('wallet-error', err);
    }
  });
}
walletAction('#deposit-form', '/api/wallet/deposit', 'Deposit');
walletAction('#withdraw-form', '/api/wallet/withdraw', 'Withdrawal');

// ---------- Limits ----------
async function renderLimits() {
  await refreshProfile();
  const { limits, depositedToday } = state.profile;
  byTestId('current-limit').textContent = limits.dailyDepositLimit === null ? 'none' : `${limits.dailyDepositLimit} CR`;
  byTestId('deposited-today').textContent = depositedToday;
  byTestId('cooloff-status').textContent = activeUntil(limits.coolOffUntil);
  byTestId('exclusion-status').textContent = activeUntil(limits.selfExcludedUntil);
  byTestId('reality-status').textContent = limits.realityCheckMinutes === null ? 'off' : `every ${limits.realityCheckMinutes} minutes`;
}

function activeUntil(iso) {
  const until = iso && new Date(iso);
  return until && until > new Date() ? `active until ${until.toLocaleString()}` : 'not active';
}

$('#limit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = new FormData(e.target).get('limit');
  try {
    await api('PUT', '/api/limits', { dailyDepositLimit: raw === '' ? null : Number(raw) });
    showError('limits-error', null);
    e.target.reset();
    toast('Deposit limit saved.');
    await renderLimits();
  } catch (err) {
    showError('limits-error', err);
  }
});

$('#cooloff-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('POST', '/api/limits/cool-off', { hours: Number(new FormData(e.target).get('hours')) });
    showError('limits-error', null);
    toast('Your break has started.');
    await renderLimits();
  } catch (err) {
    showError('limits-error', err);
  }
});

$('#reality-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = new FormData(e.target).get('minutes');
  try {
    await api('PUT', '/api/limits/reality-check', { minutes: raw === '' ? null : Number(raw) });
    showError('limits-error', null);
    toast('Reality check saved.');
    await renderLimits();
  } catch (err) {
    showError('limits-error', err);
  }
});

$('#exclusion-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  try {
    await api('POST', '/api/limits/self-exclusion', { months: Number(form.get('months')), confirm: form.has('confirm') });
    showError('limits-error', null);
    e.target.reset();
    toast('Self-exclusion has started.');
    await renderLimits();
  } catch (err) {
    showError('limits-error', err);
  }
});

// ---------- Start ----------
if (state.token) enterApp().catch(leaveApp);
else showView('auth');
