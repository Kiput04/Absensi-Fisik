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
// Format: [nilai_mentah, skor]. Skor diinterpolasi linear di antara titik.
const TABLES = {
  lari_meter: {
    pria: [[0,0],[1500,30],[2000,45],[2400,60],[2600,67],[2800,76],[3000,84],[3200,91],[3444,100]],
    wanita: [[0,0],[1200,30],[1600,45],[2000,60],[2200,68],[2400,76],[2600,84],[2800,91],[3095,100]],
  },
  pull_up: { // pria = pull up, wanita = chinning
    pria: [[0,0],[3,35],[6,50],[10,65],[13,80],[15,90],[17,100]],
    wanita: [[0,0],[10,30],[25,45],[40,60],[50,72],[60,84],[72,100]],
  },
  sit_up: {
    pria: [[0,0],[10,25],[20,45],[30,65],[35,82],[40,100],[45,100]],
    wanita: [[0,0],[10,20],[20,40],[30,55],[40,75],[50,100],[55,100]],
  },
  push_up: {
    pria: [[0,0],[10,25],[20,45],[28,60],[35,80],[42,100],[45,100]],
    wanita: [[0,0],[8,25],[15,45],[22,60],[30,80],[37,100],[40,100]],
  },
  shuttle_run: { // detik, lebih kecil lebih baik
    pria: [[24.0,0],[21.0,40],[19.5,55],[18.5,67],[17.8,80],[17.0,90],[16.2,100],[15.5,100]],
    wanita: [[26.0,0],[23.0,40],[21.5,55],[20.0,67],[19.0,80],[18.2,90],[17.6,100],[16.8,100]],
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
    if (v <= pts[0][0]) return pts[0][1];
    if (v >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
    for (let i = 1; i < pts.length; i++) {
      if (v <= pts[i][0]) {
        const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
        return y0 + ((v - x0) * (y1 - y0)) / (x1 - x0 || 1);
      }
    }
  } else {
    // lower is better: table is ordered by raw ascending (fast->slow scores descending in meaning)
    // Our tables are given as [seconds, score] with larger seconds = lower score.
    if (v <= pts[0][0]) return pts[0][1];
    if (v >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
    for (let i = 1; i < pts.length; i++) {
      if (v <= pts[i][0]) {
        const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
        return y0 + ((v - x0) * (y1 - y0)) / (x1 - x0 || 1);
      }
    }
  }
  return pts[pts.length - 1][1];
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

