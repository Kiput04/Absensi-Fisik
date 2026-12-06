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
    // Tabel resmi penerimaan Polri, tanpa usia. [meter, skor]
    pria: [[0,0],[1984,31],[2005,32],[2026,33],[2048,34],[2069,35],[2090,36],[2111,37],[2132,38],[2153,39],[2174,40],[2195,41],[2216,42],[2237,43],[2259,44],[2280,45],[2301,46],[2322,47],[2343,48],[2364,49],[2386,50],[2407,51],[2428,52],[2449,53],[2470,54],[2491,55],[2513,56],[2534,57],[2555,58],[2576,59],[2597,60],[2618,61],[2639,62],[2661,63],[2682,64],[2703,65],[2725,66],[2746,67],[2767,68],[2788,69],[2809,70],[2820,71],[2851,72],[2872,73],[2893,74],[2914,75],[2936,76],[2957,77],[2978,78],[2999,79],[3021,80],[3041,81],[3062,82],[3084,83],[3105,84],[3126,85],[3148,86],[3169,87],[3190,88],[3211,89],[3232,90],[3253,91],[3274,92],[3296,93],[3317,94],[3338,95],[3369,96],[3380,97],[3401,98],[3422,99],[3444,100]],
    wanita: [[0,0],[1600,28],[1603,29],[1624,30],[1645,31],[1666,32],[1687,33],[1708,34],[1729,35],[1750,36],[1772,37],[1793,38],[1814,39],[1836,40],[1857,41],[1878,42],[1899,43],[1920,44],[1941,45],[1962,46],[1984,47],[2005,48],[2026,49],[2048,50],[2069,51],[2090,52],[2111,53],[2132,54],[2153,55],[2174,56],[2195,57],[2216,58],[2237,59],[2259,60],[2280,61],[2301,62],[2322,63],[2343,64],[2364,65],[2385,66],[2407,67],[2428,68],[2449,69],[2470,70],[2491,71],[2513,72],[2534,73],[2555,74],[2576,75],[2597,76],[2618,77],[2639,78],[2661,79],[2682,80],[2703,81],[2725,82],[2746,83],[2767,84],[2788,85],[2809,86],[2830,87],[2851,88],[2872,89],[2893,90],[2914,91],[2936,92],[2957,93],[2978,94],[2999,95],[3020,96],[3041,97],[3062,98],[3084,99],[3095,100]],
  },
  pull_up: { // pria = pull up, wanita = chinning
    // Tabel resmi penerimaan Polri, tanpa usia. [jumlah, skor]
    pria: [[0,0],[1,4],[2,8],[3,14],[4,20],[5,26],[6,32],[7,39],[8,46],[9,52],[10,58],[11,64],[12,70],[13,76],[14,82],[15,88],[16,94],[17,100]],
    wanita: [[0,0],[30,1],[33,2],[34,5],[35,7],[36,10],[37,12],[38,15],[39,17],[40,20],[41,22],[42,25],[43,27],[44,30],[45,32],[46,35],[47,37],[48,40],[49,42],[50,45],[51,47],[52,50],[53,52],[54,55],[55,57],[56,60],[57,62],[58,65],[59,67],[60,70],[61,72],[62,75],[63,77],[64,80],[65,82],[66,85],[67,87],[68,90],[69,92],[70,95],[71,97],[72,100]],
  },
  sit_up: {
    // Tabel resmi penerimaan Polri, tanpa usia. [jumlah, skor]
    pria: [[0,0],[20,28],[21,30],[22,32],[23,35],[24,38],[25,41],[26,44],[27,48],[28,52],[29,56],[30,60],[31,64],[32,68],[33,72],[34,76],[35,80],[36,84],[37,88],[38,92],[39,96],[40,100]],
    wanita: [[0,0],[17,1],[18,3],[19,6],[20,10],[21,12],[22,15],[23,19],[24,21],[25,24],[26,26],[27,29],[28,33],[29,37],[30,39],[31,42],[32,46],[33,48],[34,51],[35,55],[36,57],[37,60],[38,64],[39,66],[40,69],[41,73],[42,75],[43,78],[44,82],[45,84],[46,87],[47,91],[48,93],[49,96],[50,100]],
  },
  push_up: {
    // Tabel resmi penerimaan Polri, tanpa usia. [jumlah, skor]
    pria: [[0,0],[20,40],[21,42],[22,44],[23,46],[24,48],[25,50],[26,52],[27,55],[28,58],[29,61],[30,64],[31,67],[32,70],[33,73],[34,76],[35,79],[36,82],[37,85],[38,88],[39,91],[40,94],[41,97],[42,100]],
    wanita: [[0,0],[9,2],[10,6],[11,9],[12,13],[13,16],[14,20],[15,23],[16,27],[17,30],[18,34],[19,37],[20,41],[21,44],[22,48],[23,51],[24,55],[25,58],[26,62],[27,65],[28,69],[29,72],[30,76],[31,79],[32,83],[33,86],[34,90],[35,93],[36,97],[37,100]],
  },
  shuttle_run: { // detik, lebih kecil lebih baik
    // Tabel resmi penerimaan Polri, tanpa usia. [detik, skor] (batas atas tiap band)
    pria: [[16.2,100],[16.3,99],[16.4,98],[16.5,97],[16.6,96],[16.7,95],[16.8,94],[16.9,92],[17.0,90],[17.1,88],[17.2,86],[17.3,84],[17.4,82],[17.5,80],[17.6,78],[17.7,76],[17.8,74],[17.9,72],[18.0,70],[18.1,68],[18.2,66],[18.3,64],[18.4,62],[18.5,60],[18.6,58],[18.7,56],[18.8,54],[18.9,52],[19.0,51],[19.1,49],[19.2,47],[19.3,45],[19.4,43],[19.5,41],[19.6,40],[19.7,38],[19.8,36],[19.9,34],[20.0,32],[20.1,30],[20.2,28],[20.3,26],[20.4,24],[20.5,22],[20.6,21],[20.7,19],[20.8,17],[20.9,15],[21.0,13],[21.1,11],[21.2,10],[21.3,8],[21.4,6],[21.5,4],[21.6,2]],
    wanita: [[17.6,100],[17.7,99],[17.8,98],[17.9,97],[18.0,96],[18.1,95],[18.2,94],[18.3,93],[18.4,92],[18.5,91],[18.6,90],[18.7,89],[18.8,88],[18.9,87],[19.0,86],[19.1,85],[19.2,84],[19.3,83],[19.4,82],[19.5,81],[19.6,80],[19.7,79],[19.8,78],[19.9,77],[20.0,76],[20.1,75],[20.2,74],[20.3,73],[20.4,72],[20.5,71],[20.6,70],[20.7,69],[20.8,68],[20.9,67],[21.0,66],[21.1,65],[21.2,64],[21.3,63],[21.4,62],[21.5,61],[21.6,60],[21.7,59],[21.8,58],[21.9,57],[22.0,56],[22.1,55],[22.2,54],[22.3,53],[22.4,52],[22.5,51],[22.6,50],[22.7,49],[22.8,48],[22.9,47],[23.0,46],[23.1,45],[23.2,44],[23.3,43],[23.4,42],[23.5,41],[23.6,40],[23.7,39],[23.8,38],[23.9,37],[24.0,36],[24.1,35],[24.2,34],[24.3,33],[24.4,32],[24.5,31],[24.6,30],[24.7,29],[24.8,28],[24.9,27],[25.0,26],[25.1,25],[25.2,24],[25.3,23],[25.4,22],[25.5,21],[25.6,20],[25.7,19],[25.8,18],[25.9,17],[26.0,16],[26.1,15],[26.2,14],[26.3,13],[26.4,12],[26.5,11],[26.6,10],[26.7,9],[26.8,8],[26.9,7],[27.0,6],[27.1,5],[27.2,4],[27.3,3],[27.4,2],[27.5,1]],
  },
  renang_detik: { // 25m, detik, lebih kecil lebih baik
    // Tabel resmi penerimaan Polri (pria), tanpa usia. [detik, skor] (batas atas tiap band)
    pria: [[14.0,100],[14.7,99],[15.4,98],[16.1,97],[16.8,96],[17.5,95],[18.2,94],[18.9,93],[19.6,92],[20.3,91],[21.0,90],[21.7,89],[22.4,88],[23.1,87],[23.8,86],[24.5,85],[25.2,84],[25.9,83],[26.6,82],[27.3,81],[28.0,80],[28.7,79],[29.4,78],[30.1,77],[30.8,76],[31.5,75],[32.2,74],[32.9,73],[33.6,72],[34.3,71],[35.0,70],[35.7,69],[36.4,68],[37.1,67],[37.8,66],[38.5,65],[39.2,64],[39.9,63],[40.6,62],[41.3,61],[42.0,60],[42.7,59],[43.4,58],[44.1,57],[44.8,56],[45.5,55],[46.2,54],[46.9,53],[47.6,52],[48.3,51],[49.0,50],[49.7,49],[50.4,48],[51.1,47],[51.8,46],[52.5,45],[53.2,44],[53.9,43],[54.6,42],[55.0,41]],
    wanita: [[20,100],[20.7,99],[21.3,98],[22,97],[22.7,96],[23.4,95],[24,94],[24.7,93],[25.4,92],[26,91],[26.7,90],[27.4,89],[28,88],[28.7,87],[29.4,86],[30.1,85],[30.7,84],[31.4,83],[32.1,82],[32.7,81],[33.4,80],[34.1,79],[34.7,78],[35.4,77],[36.1,76],[36.8,75],[37.4,74],[38.1,73],[38.8,72],[39.4,71],[40.1,70],[40.8,69],[41.4,68],[42.1,67],[42.8,66],[43.5,65],[44.1,64],[44.8,63],[45.5,62],[46.1,61],[46.8,60],[47.5,59],[48.1,58],[48.8,57],[49.5,56],[50.2,55],[50.8,54],[51.5,53],[52.2,52],[52.8,51],[53.5,50],[54.2,49],[54.8,48],[55.5,47],[56.2,46],[56.8,45],[57.5,44],[58.2,43],[58.8,42],[60,41]],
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
  // Bandingkan dengan toleransi kecil agar input desimal (mis. 20,70) tetap pas.
  const EPS = 1e-6;
  if (v <= pts[0][0] + EPS) return pts[0][1]; // lebih cepat/sama dengan batas terbaik
  const max = pts[pts.length - 1];
  if (v > max[0] + EPS) return 0; // lebih lambat dari batas terendah di tabel
  for (const [x, y] of pts) {
    if (v <= x + EPS) return y;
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
  const round2 = (n) => Math.round(n * 100) / 100;

  // Samapta A = nilai lari 12 menit.
  const samaptaA = typeof detail.lari_meter === 'number' ? round2(detail.lari_meter) : null;
  // Samapta B = (pull up + sit up + push up + shuttle run) / 4.
  // Item kosong dihitung 0 jika ada minimal satu item B yang diisi.
  const bKeys = ['pull_up', 'sit_up', 'push_up', 'shuttle_run'];
  const bRaw = bKeys.map((k) => detail[k]);
  const samaptaB = bRaw.some((v) => typeof v === 'number')
    ? round2(bRaw.reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0) / 4)
    : null;
  // Renang (Samapta C).
  const samaptaC = typeof detail.renang_detik === 'number' ? round2(detail.renang_detik) : null;

  // TKJ (nilai jasmani) = (Samapta A + Samapta B) / 2.
  const tkj =
    typeof samaptaA === 'number' && typeof samaptaB === 'number'
      ? round2((samaptaA + samaptaB) / 2)
      : typeof samaptaA === 'number'
        ? samaptaA
        : typeof samaptaB === 'number'
          ? samaptaB
          : null;

  // Nilai akhir = TKJ * 0,8 + Renang * 0,2.
  const total =
    typeof tkj === 'number' && typeof samaptaC === 'number'
      ? round2(tkj * 0.8 + samaptaC * 0.2)
      : typeof tkj === 'number'
        ? tkj
        : typeof samaptaC === 'number'
          ? samaptaC
          : null;

  return { detail, samaptaA, samaptaB, samaptaC, tkj, total };
}

export function kategori(score) {
  if (score === null || score === undefined) return '-';
  if (score >= 81) return 'Baik Sekali';
  if (score >= 61) return 'Baik';
  if (score >= 41) return 'Cukup';
  if (score >= 21) return 'Kurang';
  return 'Kurang Sekali';
}

