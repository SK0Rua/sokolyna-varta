// Орієнтовна вартість для завдання «Міст за найменшу ціну», у доларах США. Перевірено 22.12.2026.
// kind: pub — опубліковано, est — приблизна оцінка, game — умовна ціна для гри
const W = 'https://en.wikipedia.org/wiki/';
export const KINDS = { pub: 'за публікаціями', est: 'приблизна оцінка', game: 'умовна ціна' };
export const PRICES = {
  fpv: { usd: 400, kind: 'pub', src: ['Defence Blog', 'https://defence-blog.com/?p=83162'] },
  trembita: { usd: 10000, kind: 'pub', src: ['Вікіпедія', W + 'Trembita_(cruise_missile)'] },
  mid: { usd: 42000, kind: 'pub', note: 'клас FP-2', src: ['УНН', 'https://unn.ua/en/news/cost-as-a-strategic-tool-how-drones-are-changing-the-economics-of-war'] },
  deep: { usd: 65000, kind: 'pub', note: 'клас FP-1, публікують $55–75 тис.', src: ['UNITED24 Media', 'https://united24media.com/war-in-ukraine/ukraines-flamingo-cruise-missile-costs-just-600k-six-times-cheaper-than-a-tomahawk-21122'] },
  drone: { usd: 200000, kind: 'game', note: 'узято ціну «Лютого»', src: ['Мілітарний', 'https://militarnyi.com/uk/news/ukrayinske-peklo-bude-deshevshym-za-drony-lyutyj/'] },
  peklo: { usd: 150000, kind: 'est', note: 'відомо лише, що дешевше за «Лютий» ($200 тис.)', src: ['Мілітарний', 'https://militarnyi.com/uk/news/ukrayinske-peklo-bude-deshevshym-za-drony-lyutyj/'] },
  ruta: { usd: 250000, kind: 'est', note: 'виробник каже про «кілька сотень тисяч»', src: ['Fast Company', 'https://fastcompany.com/91647790/russian-exile-mikhail-kokorich-destinus-ukraine'] },
  neptun: { usd: 360000, kind: 'est', note: 'дивізіон із 72 ракетами поділено на 72', src: ['Forbes Україна', 'https://forbes.ua/inside/neptun-uraziv-moskvu-yak-ukrainskiy-raketniy-kompleks-okupiv-sebe-desyatikratno-14042022-5449'] },
  jet: { usd: 600000, kind: 'pub', note: 'трохи менше цієї суми', src: ['UNITED24 Media', 'https://united24media.com/war-in-ukraine/ukraines-flamingo-cruise-missile-costs-just-600k-six-times-cheaper-than-a-tomahawk-21122'] },
  sapsan: { usd: 750000, kind: 'est', note: 'ціну не розкрито, це наше припущення' },
  palianytsia: { usd: 1000000, kind: 'est', note: 'відомо лише, що менше $1 млн', src: ['Суспільне', 'https://suspilne.media/823011-ukrainska-dalekobijna-raketa-palanica-kostue-mens-niz-1-mln/'] },
  neptunL: { usd: 1500000, kind: 'est', note: 'оцінка експерта', src: ['24 Канал', 'https://24tv.ua/raketi-dovgiy-neptun-harakteristiki-tsina-dalnist_n2778362'] },
  kater: { usd: 245000, kind: 'pub', note: 'клас Sea Baby', src: ['Вікіпедія', W + 'Sea_Baby'] },
  magura: { usd: 273000, kind: 'pub', note: 'Magura V5', src: ['Вікіпедія', W + 'MAGURA_V5'] },
  potuzhnyi: { usd: 50000, kind: 'game', note: 'платиш, лише якщо розбив', shot: 4000, shotName: 'бомба', shotNote: 'клас Mk 82', shotKind: 'pub', shotSrc: ['The War Zone', 'https://www.twz.com/32277'] },
  f16: { usd: 18800000, kind: 'pub', note: 'F-16C/D, у цінах 1998 року; платиш, лише якщо розбив', src: ['Military Machine', 'https://militarymachine.com/f-16-cost'], shot: 110000, shotName: 'ракета', shotNote: 'клас AGM-65, верхня ціна', shotKind: 'pub', shotSrc: ['Вікіпедія', W + 'AGM-65_Maverick'] },
  falcon: { usd: 300000, kind: 'game', note: 'платиш, лише якщо розбив' },
};
export const money = (n) => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
export const short = (n) => n >= 1e6 ? '$' + String(Math.round(n / 1e5) / 10).replace('.', ',') + '\u00a0млн' : n >= 1e3 ? '$' + Math.round(n / 1e3) + '\u00a0тис.' : '$' + n;
export function priceTable(names) {
  const t = document.createElement('table'), row = (name, usd, kind, note, src) => {
    const r = t.insertRow(), a = r.insertCell(), b = r.insertCell(), c = r.insertCell(); a.textContent = name; b.textContent = money(usd); c.textContent = KINDS[kind] + (note ? ': ' + note : '');
    if (src) { const l = document.createElement('a'); l.href = src[1]; l.target = '_blank'; l.rel = 'noopener noreferrer'; l.textContent = src[0]; c.append(c.textContent.endsWith('.') ? ' ' : '. ', l); }
  };
  const list = []; for (const [id, p] of Object.entries(PRICES)) { if (p.shot) list.push([names[id] + ', ' + p.shotName, p.shot, p.shotKind, p.shotNote, p.shotSrc]); list.push([names[id], p.usd, p.kind, p.note, p.src]); }
  list.sort((a, b) => a[1] - b[1]).forEach((q) => row(...q)); return t;
}
