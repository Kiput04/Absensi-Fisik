export const GENDERS = ['pria', 'wanita'];

export const ITEMS = [
  { key: 'lari_meter', label: 'Lari 12 menit', unit: 'meter', samapta: 'A', better: 'high', placeholder: 'contoh: 2800' },
  { key: 'pull_up', label: 'Pull Up / Chinning', unit: 'kali/1 menit', samapta: 'B', better: 'high', placeholder: 'contoh: 12' },
  { key: 'sit_up', label: 'Sit Up', unit: 'kali/1 menit', samapta: 'B', better: 'high', placeholder: 'contoh: 35' },
  { key: 'push_up', label: 'Push Up', unit: 'kali/1 menit', samapta: 'B', better: 'high', placeholder: 'contoh: 30' },
  { key: 'shuttle_run', label: 'Shuttle Run (6x10 m)', unit: 'detik', samapta: 'B', better: 'low', placeholder: 'contoh: 17.5' },
  { key: 'renang_detik', label: 'Renang 25 m', unit: 'detik', samapta: 'C', better: 'low', placeholder: 'contoh: 25' },
];

// Tabel acuan penerimaan Polri (tanpa usia, dibedakan jenis kelamin).
// Format: [ambang_nilai_mentah, skor] (step/ambang sesuai tabel resmi).
const TABLES = {
  lari_meter: {
    // Tabel resmi penerimaan Polri (pria), tanpa usia. [meter, skor]
    pria: [[0,0],[1984,31],[2005,32],[2026,33],[2048,34],[2069,35],[2090,36],[2111,37],[2132,38],[2153,39],[2174,40],[2195,41],[2216,42],[2237,43],[2259,44],[2280,45],[2301,46],[2322,47],[2343,48],[2364,49],[2386,50],[2407,51],[2428,52],[2449,53],[2470,54],[2491,55],[2513,56],[2534,57],[2555,58],[2576,59],[2597,60],[2618,61],[2639,62],[2661,63],[2682,64],[2703,65],[2725,66],[2746,67],[2767,68],[2788,69],[2809,70],[2820,71],[2851,72],[2872,73],[2893,74],[2914,75],[2936,76],[2957,77],[2978,78],[2999,79],[3021,80],[3041,81],[3062,82],[3084,83],[3105,84],[3126,85],[3148,86],[3169,87],[3190,88],[3211,89],[3232,90],[3253,91],[3274,92],[3296,93],[3317,94],[3338,95],[3369,96],[3380,97],[3401,98],[3422,99],[3444,100]],
    wanita: [[0,0],[1200,30],[1600,45],[2000,60],[2200,68],[2400,76],[2600,84],[2800,91],[3095,100]],
  },
  pull_up: { // pria = pull up, wanita = chinning
    // Tabel resmi penerimaan Polri (pria), tanpa usia. [jumlah, skor]
    pria: [[0,0],[1,4],[2,8],[3,14],[4,20],[5,26],[6,32],[7,39],[8,46],[9,52],[10,58],[11,64],[12,70],[13,76],[14,82],[15,88],[16,94],[17,100]],
    wanita: [[0,0],[10,30],[25,45],[40,60],[50,72],[60,84],[72,100]],
  },
  sit_up: {
    // Tabel resmi penerimaan Polri (pria), tanpa usia. [jumlah, skor]
    pria: [[0,0],[20,28],[21,30],[22,32],[23,35],[24,38],[25,41],[26,44],[27,48],[28,52],[29,56],[30,60],[31,64],[32,68],[33,72],[34,76],[35,80],[36,84],[37,88],[38,92],[39,96],[40,100]],
    wanita: [[0,0],[10,20],[20,40],[30,55],[40,75],[50,100],[55,100]],
  },
  push_up: {
    // Tabel resmi penerimaan Polri (pria), tanpa usia. [jumlah, skor]
    pria: [[0,0],[20,40],[21,42],[22,44],[23,46],[24,48],[25,50],[26,52],[27,55],[28,58],[29,61],[30,64],[31,67],[32,70],[33,73],[34,76],[35,79],[36,82],[37,85],[38,88],[39,91],[40,94],[41,97],[42,100]],
    wanita: [[0,0],[8,25],[15,45],[22,60],[30,80],[37,100],[40,100]],
  },
  shuttle_run: { // detik, lebih kecil lebih baik
    // Tabel resmi penerimaan Polri (pria), tanpa usia. [detik, skor] (batas atas tiap band)
    pria: [[16.2,100],[16.3,99],[16.4,98],[16.5,97],[16.6,96],[16.7,95],[16.8,94],[16.9,92],[17.0,90],[17.1,88],[17.2,86],[17.3,84],[17.4,82],[17.5,80],[17.6,78],[17.7,76],[17.8,74],[17.9,72],[18.0,70],[18.1,68],[18.2,66],[18.3,64],[18.4,62],[18.5,60],[18.6,58],[18.7,56],[18.8,54],[18.9,52],[19.0,51],[19.1,49],[19.2,47],[19.3,45],[19.4,43],[19.5,41],[19.6,40],[19.7,38],[19.8,36],[19.9,34],[20.0,32],[20.1,30],[20.2,28],[20.3,26],[20.4,24],[20.5,22],[20.6,21],[20.7,19],[20.8,17],[20.9,15],[21.0,13],[21.1,11],[21.2,10],[21.3,8],[21.4,6],[21.5,4],[21.6,2]],
    wanita: [[16.8,100],[17.6,100],[18.2,90],[19.0,80],[20.0,67],[21.5,55],[23.0,40],[26.0,0]],
  },
  renang_detik: { // 25m, detik, lebih kecil lebih baik
    pria: [[70,0],[55,41],[45,55],[35,70],[28,80],[22,90],[18,96],[14,100],[10,100]],
    wanita: [[80,0],[60,41],[50,55],[40,70],[33,80],[26,90],[20,100],[14,100]],
  },
};

function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function interp(table, raw, better) {
  if (raw === null || raw === undefined || raw === '' || Number.isNaN(Number(raw))) return null;
  const v = Number(raw);
  if (v < 0) return null;
  const pts = [...table].sort((a, b) => a[0] - b[0]);
  if (better === 'high') {
    // Step: skor = ambang tertinggi yang <= nilai mentah.
    if (v < pts[0][0]) return 0;
    let score = pts[0][1];
    for (const [x, y] of pts) {
      if (v >= x) score = y;
      else break;
    }
    return score;
  }
  // lower is better (detik): skor = ambang terkecil yang >= nilai mentah.
  if (v <= pts[0][0]) return pts[0][1]; // lebih cepat/sama dengan batas terbaik
  const max = pts[pts.length - 1];
  if (v > max[0]) return 0; // lebih lambat dari batas terendah di tabel
  for (const [x, y] of pts) {
    if (v <= x) return y;
  }
  return max[1];
}

export function scoreItem(key, gender, raw) {
  const item = ITEMS.find((i) => i.key === key);
  const table = TABLES[key]?.[gender];
  if (!item || !table) return null;
  const s = interp(table, raw, item.better);
  if (s === null) return null;
  return Math.round(clamp(s, 0, 100) * 100) / 100;
}

export function scoreEvaluation(ev) {
  const gender = ev.gender;
  const detail = {};
  for (const item of ITEMS) {
    detail[item.key] = scoreItem(item.key, gender, ev[item.key]);
  }
  const avg = (keys) => {
    const vals = keys.map((k) => detail[k]).filter((v) => typeof v === 'number');
    if (!vals.length) return null;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
  };
  const samaptaA = avg(['lari_meter']);
  const samaptaB = avg(['pull_up', 'sit_up', 'push_up', 'shuttle_run']);
  const samaptaC = avg(['renang_detik']);
  const present = [samaptaA, samaptaB, samaptaC].filter((v) => typeof v === 'number');
  const total = present.length ? Math.round((present.reduce((a, b) => a + b, 0) / present.length) * 100) / 100 : null;
  return { detail, samaptaA, samaptaB, samaptaC, total };
}

export function kategori(score) {
  if (score === null || score === undefined) return '-';
  if (score >= 81) return 'Baik Sekali';
  if (score >= 61) return 'Baik';
  if (score >= 41) return 'Cukup';
  if (score >= 21) return 'Kurang';
  return 'Kurang Sekali';
}

