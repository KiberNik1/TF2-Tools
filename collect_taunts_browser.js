/* Запустите целиком в Console на https://wiki.teamfortress.com/wiki/Main_Page */
(async () => {
  'use strict';
  if (location.origin !== 'https://wiki.teamfortress.com') return alert('Запустите скрипт на https://wiki.teamfortress.com/wiki/Main_Page');
  if (window.tf2TauntsBusy) return alert('Сбор насмешек уже запущен.');
  const KEY = 'tf2_taunts_images_v1';
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
  let output = { taunts: {} }, stop = false, last = 0;
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;z-index:2147483647;top:20px;left:20px;width:550px;max-width:90vw;padding:20px;background:#252830;color:white;border:2px solid #dba352;border-radius:10px;font:14px/1.5 sans-serif';
  const title = document.createElement('b'); title.textContent = 'Изображения насмешек TF2';
  const info = document.createElement('p'); info.textContent = 'Выберите HTML калькулятора и, при наличии, tf2_images.json. Скрипт обрабатывает только насмешки, остальные разделы JSON сохраняет.';
  const input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.accept = '.html,.json';
  const log = document.createElement('pre'); log.style.cssText = 'white-space:pre-wrap;max-height:240px;overflow:auto';
  const buttons = document.createElement('div'); panel.append(title, info, input, buttons, log); document.body.append(panel);
  const say = s => { log.textContent = s; console.log('[TF2 taunts]', s); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { console.warn('Не удалось сохранить кэш. Скачайте JSON.'); } };
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'tf2_images.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function button(label, fn) { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:8px 8px 0 0;padding:8px'; b.onclick = fn; buttons.append(b); return b; }
  button('Скачать JSON', download);
  button('Остановить', () => { stop = true; say('Остановка после текущего запроса. Кэш сохранён.'); });
  async function wait(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (stop) throw new Error('Остановлено'); await new Promise(r => setTimeout(r, Math.min(500, end - Date.now()))); }
  }
  async function api(params) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await wait(Math.max(0, 3000 - (Date.now() - last))); last = Date.now();
      let r;
      try { r = await fetch('/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }), { signal: AbortSignal.timeout(45000) }); }
      catch (e) { if (attempt === 4) throw e; await wait(10000 * (attempt + 1)); continue; }
      if ([429, 503].includes(r.status)) {
        const h = r.headers.get('Retry-After');
        const delay = h ? (/^\d+$/.test(h) ? Number(h) * 1000 : Date.parse(h) - Date.now()) : 0;
        const ms = Math.max(Number.isFinite(delay) ? delay : 0, 60000 * Math.pow(2, attempt));
        save(); say('HTTP ' + r.status + '. Пауза ' + Math.ceil(ms / 1000) + ' сек.'); await wait(ms); continue;
      }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json(); if (data.error) throw new Error(data.error.info || data.error.code); return data;
    }
    throw new Error('Wiki ограничивает запросы. Продолжите позже.');
  }
  const norm = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  function variants(name) {
    const plain = name.replace(/^Taunt:\s*/i, '');
    return [...new Set([plain, plain.replace(/^The /, ''), 'Taunt ' + plain, 'Taunt: ' + plain])];
  }
  function score(title, name, pageTitle) {
    const file = title.replace(/^File:/i, '').replace(/_/g, ' ').replace(/\.(png|webp|jpg)$/i, '');
    if (!/^(Backpack|Item icon) /i.test(file)) return 0;
    const base = file.replace(/^(Backpack|Item icon) /i, '').replace(/^Taunt[: ]+/i, '');
    const targets = [...variants(name), ...variants(pageTitle || name)].map(s => norm(s.replace(/^Taunt[: ]+/i, '')));
    const n = norm(base);
    if (targets.includes(n)) return /^Backpack/i.test(file) ? 100 : 90;
    // Допускаем только типичный суффикс класса/команды, а не чужую картинку со страницы.
    const clean = norm(base.replace(/ (Scout|Soldier|Pyro|Demoman|Heavy|Engineer|Medic|Sniper|Spy|RED|BLU)$/i, ''));
    return targets.includes(clean) ? 60 : 0;
  }
  async function imageUrls(titles) {
    if (!titles.length) return [];
    const data = await api({ titles: [...new Set(titles)].slice(0, 50).join('|'), prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '96', redirects: '1' });
    return (data.query?.pages || []).flatMap(p => {
      const i = p.imageinfo?.[0]; return i && /^image\//.test(i.mime) ? [{ title: p.title, url: i.thumburl || i.url }] : [];
    });
  }
  async function valid(url) {
    try { const u = new URL(url); if (u.protocol !== 'https:' || u.hostname !== 'wiki.teamfortress.com') return false; } catch { return false; }
    return new Promise(resolve => {
      const image = new Image(); const timer = setTimeout(() => { image.src = ''; resolve(false); }, 20000);
      image.onload = () => { clearTimeout(timer); resolve(image.naturalWidth > 0); };
      image.onerror = () => { clearTimeout(timer); resolve(false); }; image.src = url;
    });
  }
  async function find(name) {
    const direct = variants(name).flatMap(n => ['File:Backpack ' + n + '.png', 'File:Item icon ' + n + '.png']);
    const initial = await imageUrls(direct);
    for (const item of initial.sort((a, b) => score(b.title, name) - score(a.title, name))) if (await valid(item.url)) return item.url;
    // Страницы могут называться с Taunt:, с The или без него. Учитываем перенаправления.
    const pageNames = [...new Set([...variants(name), 'Taunt: ' + name.replace(/^The /, '')])];
    const images = new Map(); let continuation = {};
    do {
      const data = await api({ titles: pageNames.join('|'), prop: 'images', imlimit: 'max', redirects: '1', ...continuation });
      for (const page of data.query?.pages || []) for (const image of page.images || []) {
        const rank = score(image.title, name, page.title);
        if (rank) images.set(image.title, Math.max(rank, images.get(image.title) || 0));
      }
      continuation = data.continue;
    } while (continuation);
    const candidates = [...images.keys()].sort((a, b) => images.get(b) - images.get(a));
    const urls = await imageUrls(candidates);
    urls.sort((a, b) => (images.get(b.title) || 0) - (images.get(a.title) || 0));
    for (const item of urls) if (await valid(item.url)) return item.url;
    return null;
  }
  const start = button('Начать / продолжить', async () => {
    if (window.tf2TauntsBusy) return;
    stop = false; window.tf2TauntsBusy = true; start.disabled = true;
    try {
      const files = [...input.files]; const html = files.find(f => /\.html$/i.test(f.name));
      if (!html) throw new Error('Выберите HTML калькулятора.');
      const text = await html.text(); const block = text.match(/const\s+TF2_TAUNTS\s*=\s*\[([\s\S]*?)\]\s*;/);
      if (!block) throw new Error('В HTML не найдена база TF2_TAUNTS.');
      const names = [...new Set([...block[1].matchAll(/\bname\s*:\s*"((?:\\.|[^"\\])*)"/g)].map(m => JSON.parse('"' + m[1] + '"')))];
      if (!names.length) throw new Error('Список насмешек пуст.');
      const json = files.find(f => /\.json$/i.test(f.name));
      if (json) { output = JSON.parse(await json.text()); if (!output || typeof output !== 'object' || Array.isArray(output)) throw new Error('Неверный формат JSON.'); }
      if (!output.taunts || typeof output.taunts !== 'object' || Array.isArray(output.taunts)) output.taunts = {};
      const missing = [];
      for (let i = 0; i < names.length; i++) {
        if (stop) throw new Error('Остановлено');
        const name = names[i]; say(`${i + 1}/${names.length}: ${name}`);
        // Старые ссылки тоже проверяются; null из предыдущего сбора не пропускаются.
        let url = null;
        for (const candidate of [...new Set([cache[name], output.taunts[name]].filter(v => typeof v === 'string'))]) {
          if (await valid(candidate)) { url = candidate; break; }
        }
        if (!url) url = await find(name);
        if (url) { output.taunts[name] = url; cache[name] = url; }
        else {
          // Уже существующую ссылку не удаляем из-за временного сетевого сбоя.
          if (typeof output.taunts[name] !== 'string') output.taunts[name] = null;
          missing.push(name);
        }
        save(); console.log(name, url || 'Не удалось подтвердить');
      }
      download(); say('Готово. Подтверждено: ' + (names.length - missing.length) + '/' + names.length + '\nНе подтверждены:\n' + (missing.join('\n') || 'нет') + '\nСуществующие неподтверждённые ссылки сохранены без изменений.');
    } catch (e) { save(); say(e.message + '\nТекущий JSON можно скачать. Для продолжения нажмите кнопку повторно.'); }
    finally { window.tf2TauntsBusy = false; start.disabled = false; }
  });
  say('Выберите файлы. Null из прошлого JSON будут проверены заново.');
})();
