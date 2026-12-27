/* Запуск в DevTools → Console на https://wiki.teamfortress.com/wiki/Main_Page */
(async () => {
  'use strict';
  if (location.origin !== 'https://wiki.teamfortress.com') {
    alert('Откройте https://wiki.teamfortress.com/wiki/Main_Page и запустите скрипт в консоли этой страницы.');
    return;
  }
  if (window.tf2ImageCollector?.running) throw new Error('Сбор уже запущен.');
  const state = window.tf2ImageCollector = { running: true, stopped: false };
  const KEY = 'tf2_image_collector_v3';
  const categories = ['cosmetics', 'paints', 'warpaints', 'taunts'];
  let saved;
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
  const result = Object.fromEntries(categories.map(k => [k, saved.result?.[k] || {}]));
  const checked = new Set(saved.checked || []);
  let names = saved.names || null;
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;z-index:2147483647;inset:20px auto auto 20px;width:540px;max-width:90vw;background:#20242b;color:#fff;padding:20px;border:2px solid #d69b46;border-radius:12px;font:14px/1.5 sans-serif;box-shadow:0 8px 40px #0008';
  const heading = document.createElement('b'); heading.textContent = 'Сбор изображений TF2';
  const help = document.createElement('p');
  help.textContent = 'Выберите hats.js и HTML калькулятора. Можно также выбрать существующий tf2_images.json. Затем нажмите «Начать / продолжить». Прогресс хранится в этом браузере на сайте Wiki.';
  const input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.accept = '.js,.html,.json';
  const log = document.createElement('pre'); log.style.cssText = 'white-space:pre-wrap;max-height:220px;overflow:auto';
  const controls = document.createElement('div'); controls.style.marginTop = '16px';
  panel.append(heading, help, input, controls, log); document.body.append(panel);
  function say(s) { log.textContent = s; console.log('[TF2 images]', s); }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ result, checked: [...checked], names })); }
    catch (e) { say('Не удалось сохранить прогресс: ' + e.message + '. Скачайте текущий JSON.'); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'tf2_images.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function button(text, fn) { const b = document.createElement('button'); b.textContent = text; b.style.cssText = 'margin:4px;padding:8px;cursor:pointer'; b.onclick = fn; controls.append(b); return b; }
  button('Скачать JSON', download);
  button('Остановить', () => { state.stopped = true; save(); say('Остановка после текущего запроса. Прогресс сохранён.'); });
  const sleep = async ms => { const until = Date.now() + ms; while (Date.now() < until) { if (state.stopped) throw new Error('Остановлено пользователем'); await new Promise(r => setTimeout(r, Math.min(500, until - Date.now()))); } };
  let lastRequest = 0;
  async function request(url, type = 'json') {
    for (let attempt = 0; attempt < 5; attempt++) {
      await sleep(Math.max(0, 2500 - (Date.now() - lastRequest)));
      lastRequest = Date.now();
      let response;
      try { response = await fetch(url, { signal: AbortSignal.timeout(45000) }); }
      catch (e) { if (attempt === 4) throw e; await sleep(10000 * (attempt + 1)); continue; }
      if (response.status === 429 || response.status === 503) {
        const value = response.headers.get('Retry-After');
        const retry = value ? (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()) : 0;
        const backoff = 60000 * Math.pow(2, attempt);
        const wait = Math.max(Number.isFinite(retry) ? retry : 0, backoff);
        save(); say(`Wiki ответила ${response.status}. Пауза ${Math.ceil(wait / 1000)} сек. Прогресс сохранён.`);
        await sleep(wait); continue;
      }
      if (!response.ok) { const e = new Error('HTTP ' + response.status); e.status = response.status; throw e; }
      return type === 'json' ? response.json() : response.text();
    }
    throw new Error('Wiki продолжает ограничивать запросы. Попробуйте продолжить позже.');
  }
  async function api(params) {
    const data = await request('/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }));
    if (data.error) throw new Error(data.error.info || data.error.code);
    return data;
  }
  function block(text, name) {
    const match = text.match(new RegExp('const\\s+' + name + '\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*;'));
    if (!match) throw new Error('Не найдена база ' + name + ' в выбранном HTML.');
    return match[1];
  }
  function strings(text, regex) { return [...text.matchAll(regex)].map(m => JSON.parse('"' + m[1] + '"')); }
  const normalized = s => s.replaceAll('_', ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  async function fileUrls(titles) {
    const data = await api({ titles: [...new Set(titles)].join('|'), prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '96', redirects: '1' });
    const map = new Map();
    for (const p of data.query?.pages || []) {
      const info = p.imageinfo?.[0];
      if (info && /^image\//.test(info.mime)) map.set(normalized(p.title), info.thumburl || info.url);
    }
    for (const redirect of [...(data.query?.redirects || [])].reverse()) {
      if (map.has(normalized(redirect.to))) map.set(normalized(redirect.from), map.get(normalized(redirect.to)));
    }
    return map;
  }
  async function verify(url) {
    if (!url) return false;
    // Реальная загрузка картинки, включая декодирование браузером.
    return new Promise(resolve => {
      const image = new Image();
      const timer = setTimeout(() => { image.src = ''; resolve(false); }, 20000);
      image.onload = () => { clearTimeout(timer); resolve(image.naturalWidth > 0); };
      image.onerror = () => { clearTimeout(timer); resolve(false); };
      image.src = url;
    });
  }
  async function paintTitles() {
    const html = await request('/wiki/Paint_Can', 'text');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const map = new Map();
    for (const name of names.paints) {
      const links = [...doc.querySelectorAll('a')].filter(a => normalized(a.textContent) === normalized(name));
      for (const a of links) {
        const row = a.closest('tr');
        if (!row) continue;
        // Принимаем только однозначную строку конкретной краски.
        const mentioned = names.paints.filter(n => [...row.querySelectorAll('a')].some(l => normalized(l.textContent) === normalized(n)));
        if (mentioned.length !== 1) continue;
        const files = [...row.querySelectorAll('a[href]')].map(l => {
          try { return decodeURIComponent(new URL(l.getAttribute('href'), location.origin).pathname).split('/wiki/')[1]; } catch { return ''; }
        }).filter(t => /^File:Paint_Can_[\da-f]{6}(?:_[\da-f]{6})?\.png$/i.test(t || ''));
        if (new Set(files).size === 1) map.set(name, files[0]);
      }
    }
    return map;
  }
  const start = button('Начать / продолжить', async () => {
    start.disabled = true; state.stopped = false; state.running = true;
    try {
      const files = [...input.files];
      const hats = files.find(f => f.name === 'hats.js');
      const html = files.find(f => /\.html$/i.test(f.name));
      if (hats || html) {
        if (!hats || !html) throw new Error('Выберите одновременно hats.js и HTML калькулятора.');
        const ht = await hats.text(); const text = await html.text();
        names = {
          cosmetics: strings(ht, /"en"\s*:\s*"((?:\\.|[^"\\])*)"/g),
          paints: strings(block(text, 'TF2_PAINTS'), /\ben\s*:\s*"((?:\\.|[^"\\])*)"/g),
          taunts: strings(block(text, 'TF2_TAUNTS'), /\bname\s*:\s*"((?:\\.|[^"\\])*)"/g),
          warpaints: strings(block(text, 'TF2_WAR_PAINTS'), /"((?:\\.|[^"\\])*)"/g).filter(s => s.includes('|')).map(s => s.split('|')[0])
        };
        for (const k of categories) names[k] = [...new Set(names[k])];
      }
      if (!names || categories.some(k => !names[k]?.length)) throw new Error('Сначала выберите базы предметов.');
      const imported = files.find(f => f.name === 'tf2_images.json');
      if (imported) {
        const data = JSON.parse(await imported.text());
        for (const k of categories) for (const n of names[k]) {
          // Импортированные ссылки проверяем повторно, не считая их готовыми.
          if (typeof data[k]?.[n] === 'string' && !checked.has(k + '|' + n)) result[k][n] = data[k][n];
        }
      }
      for (const k of categories) {
        for (const n of Object.keys(result[k])) if (!names[k].includes(n)) delete result[k][n];
        for (const n of names[k]) if (!(n in result[k])) result[k][n] = null;
      }
      save();
      say('Предметов: ' + categories.map(k => `${k}: ${names[k].length}`).join(', '));
      const paintMap = names.paints.some(n => !checked.has('paints|' + n)) ? await paintTitles() : new Map();
      for (const category of categories) {
        const pending = names[category].filter(n => !checked.has(category + '|' + n));
        for (let i = 0; i < pending.length; i += 40) {
          const batch = pending.slice(i, i + 40);
          const titles = new Map(batch.map(n => [n, category === 'paints' ? paintMap.get(n) : 'File:Backpack ' + n + (category === 'warpaints' ? ' War Paint Factory New' : '') + '.png']));
          const requested = [...titles.values()].filter(Boolean);
          const urls = requested.length ? await fileUrls(requested) : new Map();
          for (const name of batch) {
            if (state.stopped) throw new Error('Остановлено пользователем');
            const key = category + '|' + name;
            let url = urls.get(normalized(titles.get(name) || '')) || null;
            // Разрешены только точные имена: чужая картинка не подставляется.
            if (!url && category !== 'paints') {
              const data = await api({ titles: name, prop: 'images', imlimit: 'max', redirects: '1' });
              const allowed = new Set([
                'File:Backpack ' + name + '.png',
                'File:Item icon ' + name + '.png',
                'File:Backpack ' + name + ' War Paint Factory New.png',
                'File:Backpack ' + name + ' War Paint.png'
              ].map(normalized));
              const candidates = (data.query?.pages || []).flatMap(p => p.images || []).map(p => p.title).filter(t => allowed.has(normalized(t)));
              if (candidates.length) { const found = await fileUrls(candidates); url = candidates.map(t => found.get(normalized(t))).find(Boolean) || null; }
            }
            const valid = url && await verify(url);
            result[category][name] = valid ? url : null;
            // Сетевые сбои загрузки не закрепляем: при продолжении проверим снова.
            if (valid || !url) checked.add(key);
            save();
            say(`${category}: ${name}\n${valid ? 'OK' : 'null — изображение не подтверждено'}\nОбработано: ${checked.size}. Подтверждено: ${categories.reduce((s, k) => s + Object.values(result[k]).filter(Boolean).length, 0)}`);
          }
        }
      }
      save(); download();
      say('Сбор завершён. tf2_images.json скачан. Неподтверждённые изображения записаны как null.\n' + categories.map(k => `${k}: ${Object.values(result[k]).filter(Boolean).length}/${names[k].length}`).join('\n'));
    } catch (e) { save(); say(e.message + '\nСкачайте текущий JSON или нажмите «Начать / продолжить» позже.'); }
    finally { start.disabled = false; state.running = false; }
  });
  state.running = false;
  say(names ? 'Найден сохранённый прогресс. Можно продолжить без повторного выбора файлов.' : 'Ожидание выбора файлов.');
})();
