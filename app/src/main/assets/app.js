const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const HAS_BRIDGE = !!window.FrankensteinBridge;
let cbSeq = 0;
const pendingCb = new Map();

window.FrankensteinCallback = (id, payload) => {
  const p = pendingCb.get(id);
  if (!p) return;
  pendingCb.delete(id);
  try {
    const r = JSON.parse(payload);
    if (r.ok) p.resolve(r.data); else p.reject(new Error(r.error || 'ошибка моста'));
  } catch (e) { p.reject(e); }
};

function bridgeCall(method, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!window.FrankensteinBridge) return reject(new Error('нативный мост недоступен'));
    const id = 'cb' + (++cbSeq);
    pendingCb.set(id, { resolve, reject });
    try {
      window.FrankensteinBridge.call(method, JSON.stringify(payload || {}), id);
    } catch (e) {
      pendingCb.delete(id);
      reject(e);
    }
  });
}

function bridgeApi(path, opts = {}) {
  const clean = path.split('?')[0];
  let body = {};
  try { body = opts.body ? JSON.parse(opts.body) : {}; } catch { body = {}; }
  if (clean.startsWith('/api/organ/')) {
    const id = clean.split('/')[3];
    const name = new URLSearchParams(path.split('?')[1] || '').get('name') || '';
    return bridgeCall('organ', { id, name });
  }
  const method = clean.replace('/api/', '');
  return bridgeCall(method, body);
}

async function api(path, opts = {}) {
  if (HAS_BRIDGE) return bridgeApi(path, opts);
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({ error: 'сервер вернул не-JSON' }));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function log(msg, tone = '') {
  const box = $('#log');
  const line = document.createElement('div');
  line.className = 'log-line ' + tone;
  const t = new Date().toLocaleTimeString('ru-RU', { hour12: false });
  line.innerHTML = `<span class="t">[${t}]</span><span class="m">${esc(msg)}</span>`;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

function placeholder(body, text) { body.innerHTML = `<span class="muted">${esc(text)}</span>`; }
function fail(body, err) { body.innerHTML = `<span style="color:var(--red)">⚠ ${esc(err.message || err)}</span>`; }

let organs = [];
let ocrWorker = null;
let creatureChart = null;
let ratesChart = null;

async function boot() {
  try {
    const health = await api('/api/health');
    organs = await api('/api/organs');
    $('#organCount').textContent = health.organs;
    $('#organMeta').textContent = `alive ${health.uptime}s`;
    $('#led').classList.add('on');
    $('#statusText').textContent = 'LAB ONLINE';
    log(`Френкинштейн подключён. Органов: ${health.organs}.`, 'ok');
  } catch (e) {
    $('#led').classList.add('err');
    $('#statusText').textContent = 'LAB OFFLINE';
    log(`Не удалось подключиться: ${e.message}`, 'err');
  }
  renderOrgans();
  setInterval(() => {
    const el = $('#uptime');
    if (el) el.textContent = 'в работе с ' + new Date().toLocaleString('ru-RU');
  }, 60000);
  $('#uptime').textContent = 'в работе с ' + new Date().toLocaleString('ru-RU');
}

function makeCard(o) {
  const card = document.createElement('article');
  card.className = 'organ';
  card.innerHTML = `
    <div class="head">
      <span class="name">${esc(o.name)}</span>
      <span class="badge ${esc(o.kind)}">${esc(o.kind.toUpperCase())}</span>
    </div>
    <div class="donor">донор: ${esc(o.project)}</div>
    <div class="desc">${esc(o.desc)}</div>
    <div class="body"></div>`;
  return { card, body: $('.body', card) };
}

function renderOrgans() {
  const grid = $('#organGrid');
  for (const o of organs) {
    const { card, body } = makeCard(o);
    grid.appendChild(card);
    placeholder(body, 'орган ждёт команды…');
    const setup = SETUPS[o.id];
    if (setup) setup(card, body);
  }
}

function addGo(card, label, fn) {
  const btn = document.createElement('button');
  btn.className = 'go';
  btn.textContent = label;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = '⚡ …';
    try { await fn(btn); }
    catch (e) { fail($('.body', card), e); log(`${label}: ${e.message}`, 'err'); }
    finally { btn.disabled = false; btn.textContent = old; }
  });
  card.appendChild(btn);
  return btn;
}

const SETUPS = {
  cat(card, body) {
    addGo(card, 'Достать кота', async () => {
      const r = await api('/api/organ/cat');
      if (!r?.url) throw new Error('кот сбежал');
      body.innerHTML = `<img src="${esc(r.url)}" alt="cat" />`;
      log('Кошкарма подключена: кот получен.', 'ok');
    });
  },
  xkcd(card, body) {
    addGo(card, 'Комикс', async () => {
      const r = await api('/api/organ/xkcd');
      body.innerHTML = `<strong>${esc(r.safe_title)}</strong> <span class="muted">#${esc(r.num)}</span><img src="${esc(r.img)}" alt="xkcd" title="${esc(r.alt)}" />`;
      log(`XKCD #${r.num}: ${r.safe_title}`, 'ok');
    });
  },
  chuck(card, body) {
    addGo(card, 'Факт', async () => {
      const r = await api('/api/organ/chuck');
      body.innerHTML = `<span>${esc(r.value)}</span>`;
      log('Чак Норрис одобрил этот факт.', 'ok');
    });
  },
  advice(card, body) {
    addGo(card, 'Совет', async () => {
      const r = await api('/api/organ/advice');
      body.innerHTML = `<span style="color:var(--amber)">“${esc(r.advice)}”</span>`;
      log('Оракул выдал совет.', 'ok');
    });
  },
  wiki(card, body) {
    addGo(card, 'Статья', async () => {
      const r = await api('/api/organ/wiki');
      const url = r.content_urls?.desktop?.page;
      body.innerHTML = `<strong>${esc(r.title)}</strong><div>${esc((r.extract || '').slice(0, 320))}…</div>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">читать →</a>` : ''}`;
      log(`Википедия: ${r.title}`, 'ok');
    });
  },
  weather(card, body) {
    addGo(card, 'Погода в Алматы', async () => {
      const r = await api('/api/organ/weather');
      body.innerHTML = `<span style="font-size:22px;color:var(--green)">${esc(r.temperature)}°C</span> <span class="muted">ветер ${esc(r.windspeed)} км/ч</span>`;
      log(`Термометр: ${r.temperature}°C, ветер ${r.windspeed}.`, 'ok');
    });
  },
  rates(card, body) {
    const canvas = document.createElement('canvas');
    canvas.className = 'rates-chart';
    body.appendChild(canvas);
    addGo(card, 'Курсы USD', async () => {
      const r = await api('/api/organ/rates');
      const keys = ['EUR', 'KZT', 'GBP', 'CNY', 'JPY'].filter(k => r[k]);
      if (ratesChart) ratesChart.destroy();
      ratesChart = new Chart(canvas, {
        type: 'bar',
        data: { labels: keys, datasets: [{ label: 'за 1 USD', data: keys.map(k => r[k]), backgroundColor: ['#7cff6b', '#b26bff', '#ffd166', '#4fd1c5', '#ff6b6b'] }] },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { ticks: { color: '#6f8a78' }, grid: { color: '#1f3527' } }, x: { ticks: { color: '#6f8a78' }, grid: { display: false } } } },
      });
      log(`Курсы обновлены: ${keys.length} валют.`, 'ok');
    });
  },
  agify(card, body) {
    const input = document.createElement('input');
    input.placeholder = 'введи имя (например, Борис)';
    body.appendChild(input);
    addGo(card, 'Угадать возраст', async () => {
      const name = input.value.trim() || 'Frank';
      const r = await api('/api/organ/agify?name=' + encodeURIComponent(name));
      body.innerHTML = `<div><strong>${esc(r.name)}</strong>: примерно <span style="color:var(--purple)">${r.age ?? '?'}</span> лет <span class="muted">(выборка ${esc(r.count ?? '?')})</span></div>`;
      body.appendChild(input);
      log(`Agify: ${r.name} → ${r.age} лет.`, 'ok');
    });
  },
  ocr(card, body) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    body.appendChild(input);
    addGo(card, 'Распознать', async (btn) => {
      const file = input.files[0];
      if (!file) throw new Error('сначала выбери картинку');
      btn.textContent = 'загрузка движка…';
      if (!ocrWorker) {
        ocrWorker = await Tesseract.createWorker('eng', 1, {
          workerPath: '/vendor/worker.min.js',
          corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6',
          langPath: 'https://tessdata.projectnaptha.com/4.0.0',
          logger: m => { if (m.status === 'recognizing text') btn.textContent = 'читаю… ' + Math.round(m.progress * 100) + '%'; },
        });
      }
      const { data } = await ocrWorker.recognize(file);
      body.innerHTML = `<div style="color:var(--green);white-space:pre-wrap">${esc((data.text || '').trim() || '(текст не найден)')}</div>`;
      body.appendChild(input);
      log('Tesseract прочитал текст с картинки.', 'ok');
    });
  },
  qr(card, body) {
    const input = document.createElement('input');
    input.placeholder = 'text для QR-кода';
    body.appendChild(input);
    addGo(card, 'Запечатать', async () => {
      const r = await api('/api/qr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: input.value || 'Френкинштейн' }) });
      body.innerHTML = `<img src="${r.dataUrl}" alt="qr" />`;
      body.appendChild(input);
      log('QR-паспорт создан.', 'ok');
    });
  },
  md(card, body) {
    const ta = document.createElement('textarea');
    ta.placeholder = '# Заголовок\n\n**жирный** и [ссылка](https://...)';
    ta.value = '# Отчёт №13\n\nМонстр **сшит** удачно. См. [журнал](https://example.com).';
    body.appendChild(ta);
    const out = document.createElement('div');
    out.className = 'md-out';
    body.appendChild(out);
    addGo(card, 'Перевести', async () => {
      const r = await api('/api/markdown', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: ta.value }) });
      out.innerHTML = r.html;
      log('Markdown → безопасный HTML.', 'ok');
    });
  },
  hash(card, body) {
    const input = document.createElement('input');
    input.placeholder = 'текст для сжигания';
    input.value = 'frankenstein';
    body.appendChild(input);
    const sel = document.createElement('select');
    sel.innerHTML = ['sha256', 'sha512', 'md5', 'sha1'].map(a => `<option value="${a}">${a}</option>`).join('');
    body.appendChild(sel);
    addGo(card, 'Сжечь', async () => {
      const r = await api('/api/hash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: input.value, algo: sel.value }) });
      body.innerHTML = `<div style="color:var(--amber);word-break:break-all">${esc(r.hash)}</div>`;
      body.appendChild(input); body.appendChild(sel);
      log(`Хэш ${r.algo} посчитан.`, 'ok');
    });
  },
};

const WELD_STEPS = [
  'Подключаю нервную систему (Express)…',
  'Вшиваю кошачий глаз (The Cat API)…',
  'Прикручиваю ЭКГ (Chart.js)…',
  'Вкручиваю лампочку в голову (Tesseract.js)…',
  'Сшиваю паспорт (qrcode)…',
  'Заливаю ток из публичных API…',
  'О БОЖЕ… ОНО ДВИГАЕТСЯ',
];

async function animate() {
  const btn = $('#animateBtn');
  const weld = $('#weld');
  const creatureBox = $('#creature');
  btn.disabled = true;
  weld.innerHTML = '';
  weld.classList.remove('hidden');
  creatureBox.classList.add('hidden');
  log('НАЧАЛАСЬ СВАРКА. Держись.', 'warn');

  for (const step of WELD_STEPS) {
    const line = document.createElement('div');
    line.className = 'weld-step';
    line.innerHTML = `<span class="spark"></span><span>${esc(step)}</span>`;
    weld.appendChild(line);
    await sleep(180 + Math.random() * 160);
    line.classList.add('done');
  }

  try {
    const c = await api('/api/creature', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    renderCreature(c, creatureBox);
    creatureBox.classList.remove('hidden');
    log(`СУЩЕСТВО ОЖИЛО: ${c.name} (ID ${c.id})`, 'ok');
    weld.classList.add('hidden');
  } catch (e) {
    weld.innerHTML = `<div class="weld-step" style="color:var(--red)">⚠ Сварка сорвалась: ${esc(e.message)}</div>`;
    log(`Сварка сорвалась: ${e.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
}

function renderCreature(c, box) {
  const stats = c.stats;
  box.innerHTML = `
    <div class="creature-top">
      <img class="creature-photo" src="${esc(c.image)}" alt="creature" />
      <div class="creature-id">
        <h3 class="creature-name">${esc(c.name)}</h3>
        <div class="creature-title">${esc(c.title)} · ID ${esc(c.id)}</div>
        <div class="kv">
          <span class="k">диагноз</span><span class="v">${esc(c.diagnosis)}</span>
          <span class="k">суперсила</span><span class="v">${esc(c.power)}</span>
          <span class="k">шрам</span><span class="v">${esc(c.scar)}</span>
          <span class="k">возраст</span><span class="v">${c.age ?? '?' } лет по Agify</span>
          <span class="k">погода</span><span class="v">${c.weather ? esc(c.weather.temp) + '°C, ветер ' + esc(c.weather.wind) : '—'}</span>
          <span class="k">курс</span><span class="v">${c.rates ? 'EUR ' + esc(c.rates.EUR ?? '—') + (c.rates.KZT ? ' / KZT ' + esc(c.rates.KZT) : '') : '—'}</span>
        </div>
      </div>
    </div>
    <div class="creature-bottom">
      <div class="chart-box">
        <h4>ЭЛЕКТРОКАРДИОГРАММА / ХАРАКТЕР</h4>
        <canvas id="creatureRadar"></canvas>
      </div>
      <div class="passport">
        <h4 class="muted">ПАСПОРТ СУЩЕСТВА</h4>
        <img src="${c.qr}" alt="passport QR" />
      </div>
    </div>
    <details style="margin-top:14px">
      <summary class="muted" style="cursor:pointer">Документы из донорских органов</summary>
      <div style="font-size:12px;margin-top:8px">
        <p><strong>Совет оракула:</strong> ${esc(c.advice || '—')}</p>
        <p><strong>Чак Норрис:</strong> ${esc(c.joke || '—')}</p>
        <p><strong>Комикс XKCD:</strong> ${c.xkcd ? esc(c.xkcd.title) + ' — ' + esc(c.xkcd.alt) : '—'}</p>
        <p><strong>Из Википедии:</strong> ${c.wiki ? esc(c.wiki.title) + ': ' + esc((c.wiki.extract || '').slice(0, 180)) + '…' : '—'}</p>
      </div>
    </details>
    <div class="btn-row">
      <button class="small-btn" id="speakBtn">🔊 Заговорить</button>
      <button class="small-btn purple" id="copyBtn">Копировать паспорт</button>
      <button class="small-btn" id="againBtn">⚡ Ещё монстр</button>
    </div>`;

  if (creatureChart) creatureChart.destroy();
  creatureChart = new Chart($('#creatureRadar', box), {
    type: 'radar',
    data: {
      labels: ['Сила', 'Хаос', 'Милота', 'Напряжение', 'Вонь', 'Мудрость'],
      datasets: [{ label: c.name, data: [stats.strength, stats.chaos, stats.cuteness, stats.voltage, stats.stench, stats.wisdom], borderColor: '#7cff6b', backgroundColor: 'rgba(124,255,107,.18)', pointBackgroundColor: '#b26bff' }],
    },
    options: { responsive: true, plugins: { legend: { labels: { color: '#6f8a78' } } }, scales: { r: { ticks: { display: false }, grid: { color: '#1f3527' }, pointLabels: { color: '#a9c4b2', font: { size: 10 } }, min: 0, max: 100 } } },
  });

  $('#speakBtn', box).addEventListener('click', () => {
    if (!('speechSynthesis' in window)) { log('Браузер не умеет говорить.', 'warn'); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(c.voiceLine);
    u.lang = 'ru-RU';
    u.rate = 0.9;
    speechSynthesis.speak(u);
    log('Монстр подал голос.', 'ok');
  });
  $('#copyBtn', box).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(c.passport); log('Паспорт скопирован.', 'ok'); }
    catch { log('Не получилось скопировать (нет доступа к буферу).', 'warn'); }
  });
  $('#againBtn', box).addEventListener('click', animate);
}

$('#animateBtn').addEventListener('click', animate);
boot();
