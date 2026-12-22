// Поширення результату: картинка 1200×630 з кадру гри, готовий текст і посилання на соцмережі
export const GAME = 'https://sk0rua.github.io/sokolyna-varta/', JAR = 'https://send.monobank.ua/jar/82ZC6wLZT9';
const $ = (id) => document.getElementById(id), BIG = '"Fira Sans Extra Condensed","Arial Narrow",sans-serif', logo = new Image(); logo.src = 'logo.webp';
let file = null, url = '';

// r: {title, value, text}
export function card(view, r) {
  const c = $('shareCard'), x = c.getContext('2d'), W = c.width, H = c.height, k = Math.max(W / view.width, H / view.height);
  x.fillStyle = '#2f3820'; x.fillRect(0, 0, W, H); x.drawImage(view, (W - view.width * k) / 2, (H - view.height * k) / 2, view.width * k, view.height * k);
  let g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#171b10f0'); g.addColorStop(0.45, '#171b1098'); g.addColorStop(0.75, '#171b1018'); g.addColorStop(1, '#171b1000'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#f4bb45'; x.fillRect(0, H - 104, W, 104);
  x.save(); x.beginPath(); x.arc(128, 122, 78, 0, 7); x.closePath(); x.lineWidth = 10; x.strokeStyle = '#f4bb45'; x.stroke(); x.clip(); if (logo.complete && logo.naturalWidth) x.drawImage(logo, 50, 44, 156, 156); x.restore();
  const put = (t, X, Y, size, weight, col, max) => { let s = size; do x.font = `${weight} ${s}px ${BIG}`; while (x.measureText(t).width > max && (s -= 2) > 20); x.fillStyle = col; x.fillText(t, X, Y); };
  x.textBaseline = 'alphabetic'; put('Благодійний фонд', 236, 106, 34, 700, '#f4bb45', 700); put('Соколина Варта', 234, 172, 74, 900, '#f6efdc', 700);
  put(r.title, 52, 290, 46, 800, '#f6efdc', 1090); x.shadowColor = '#171b10'; x.shadowBlur = 22; put(r.value, 48, 420, 140, 900, '#f4bb45', 760); put(r.call || 'Спробуй повторити!', 52, 486, 50, 800, '#f6efdc', 1090);
  x.shadowBlur = 0; put('Грай і підтримай фонд: sk0rua.github.io/sokolyna-varta', 52, H - 36, 46, 800, '#1b2014', W - 104);
}
const said = (t) => { $('shareInfo').textContent = t; };
async function copy(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  const a = $('shareText'); a.focus(); a.select(); try { return document.execCommand('copy'); } catch { return false; }
}
export async function openShare(view, r) {
  try { await Promise.race([logo.decode(), new Promise((f) => setTimeout(f, 800))]); } catch {}
  card(view(), r); file = null; const c = $('shareCard'); c.setAttribute('aria-label', `${r.title}: ${r.value}`);
  const text = `${r.text} Спробуй повторити! Це гра благодійного фонду «Соколина Варта».`, full = `${text}\nГра: ${GAME}\nПідтримати фонд: ${JAR}`, e = encodeURIComponent;
  $('shareText').value = full; said('');
  $('sTg').href = `https://t.me/share/url?url=${e(GAME)}&text=${e(text + '\nПідтримати фонд: ' + JAR)}`; $('sWa').href = `https://wa.me/?text=${e(full)}`;
  $('sX').href = `https://twitter.com/intent/tweet?url=${e(GAME)}&text=${e(text)}`; $('sFb').href = `https://www.facebook.com/sharer/sharer.php?u=${e(GAME)}`;
  $('sFb').onclick = () => { copy(full).then((ok) => said(ok ? 'Facebook не бере текст із посилання, тому я його скопіював: встав у допис' : 'Facebook не бере текст із посилання: скопіюй його звідси')); };
  $('sCopy').onclick = async () => said(await copy(full) ? 'Текст скопійовано' : 'Не вдалося скопіювати: виділи текст і скопіюй вручну');
  $('sSys').hidden = !navigator.share; $('sSys').onclick = async () => {
    const d = { title: 'Соколина Варта', text: full }, f = { ...d, files: file ? [file] : [] };
    try { await navigator.share(file && navigator.canShare?.(f) ? f : d); } catch (q) { if (q.name !== 'AbortError') said('Не вдалося відкрити меню телефона. Скористайся кнопками нижче'); }
  };
  if (!$('dShare').open) $('dShare').showModal();
  c.toBlob((b) => { if (!b) return; file = new File([b], 'sokolyna-varta.jpg', { type: 'image/jpeg' }); if (url) URL.revokeObjectURL(url); $('sSave').href = url = URL.createObjectURL(b); }, 'image/jpeg', 0.9);
}
