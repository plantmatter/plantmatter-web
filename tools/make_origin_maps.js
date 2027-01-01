// 원산지 지도 모양 만들기 — 사용법:
//   mkdir t && cd t && npm i topojson-client@3.1.0 && curl -sO https://registry.npmjs.org/world-atlas/-/world-atlas-2.0.2.tgz && tar xzf world-atlas-2.0.2.tgz
//   NODE_PATH=./node_modules node <저장소>/tools/make_origin_maps.js ./package <저장소>/assets/maps
// 원산지 지도 모양 만들기 (사장님 지시 2026-12-17) — Natural Earth 50m (world-atlas) → assets/maps/<shape>.json { name, w, h, d }
// 나라 경계선 없이 한 색으로 (같은 색 테두리를 얇게 둘러 경계 틈을 메움 · 사이트 CSS) · 가장 긴 변 = 200
// usage: node shapes.js <world-atlas dir> <out dir>
const fs = require('fs'); const path = require('path'); const topo = require('topojson-client');
const [dir, out] = process.argv.slice(2);
const countries = JSON.parse(fs.readFileSync(path.join(dir, 'countries-50m.json'), 'utf8'));
const land = JSON.parse(fs.readFileSync(path.join(dir, 'land-50m.json'), 'utf8'));
const byName = {};
for (const f of topo.feature(countries, countries.objects.countries).features) byName[f.properties.name] = f;
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const landPolys = topo.feature(land, land.objects.land).features.flatMap((f) => polysOf(f.geometry));

const centroid = (ring) => { let x = 0, y = 0; for (const [a, b] of ring) { x += a; y += b; } return [x / ring.length, y / ring.length]; };
// 반평면 자르기 (Sutherland–Hodgman · 위도 기준): keep(lat) 이 참인 쪽만
const clipRing = (ring, limit, below) => {
  const inside = ([, lat]) => (below ? lat <= limit : lat >= limit);
  const cross = (a, b) => { const t = (limit - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), limit]; };
  const outR = [];
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i], prev = ring[(i + ring.length - 1) % ring.length];
    if (inside(cur)) { if (!inside(prev)) outR.push(cross(prev, cur)); outR.push(cur); }
    else if (inside(prev)) outR.push(cross(prev, cur));
  }
  return outR.length >= 3 ? outR : null;
};
const take = (name, o = {}) => {
  const f = byName[name]; if (!f) throw new Error('no country ' + name);
  let ps = polysOf(f.geometry);
  if (o.lon) ps = ps.filter((p) => { const [x] = centroid(p[0]); return x >= o.lon[0] && x <= o.lon[1]; });
  if (o.lat) ps = ps.filter((p) => { const [, y] = centroid(p[0]); return y >= o.lat[0] && y <= o.lat[1]; });
  if (o.maxLat != null) ps = ps.map((p) => p.map((r) => clipRing(r, o.maxLat, true)).filter(Boolean)).filter((p) => p.length);
  return ps;
};
const SEA = ['Myanmar', 'Thailand', 'Laos', 'Cambodia', 'Vietnam', 'Malaysia', 'Singapore', 'Brunei', 'Indonesia', 'Philippines', 'Timor-Leste'];
/* 동남아시아(뉴기니섬 빼고) — 인도네시아의 뉴기니섬 쪽(동경 131° 동쪽 · 파푸아)을 뺌. 넣으면 섬이 파푸아뉴기니 국경에서 세로로 잘려 보였음
   (사장님 지시 2026-12-21 '트리코카르파 지도 잘린다' · GBIF 기록도 이 식물들은 뉴기니섬에 없음) · 뉴기니섬이 필요한 곳은 se-asia-pacific(섬 전체) */
const SEA_W = () => SEA.flatMap((n) => (n === 'Indonesia' ? take(n, { lon: [90, 131] }) : take(n)));
const SHAPES = {
  borneo: () => landPolys.filter((p) => { const [x, y] = centroid(p[0]); return x > 108 && x < 120 && y > -5 && y < 8; }).sort((a, b) => area(b[0]) - area(a[0])).slice(0, 1),
  sumatra: () => landPolys.filter((p) => { const [x, y] = centroid(p[0]); return x > 94 && x < 107 && y > -7 && y < 6; }).sort((a, b) => area(b[0]) - area(a[0])).slice(0, 1),   // 수마트라섬 (라비시아 sp. ‘핑크’ · 2026-12-27)
  // 일본 규슈섬 (탐라란 ‘금모단’ · 미야자키현 · 2027-01-01) — 본섬 하나 (쓰시마 · 야쿠시마 · 오키나와 등은 뺌)
  kyushu: () => landPolys.filter((p) => { const [x, y] = centroid(p[0]); return x > 129 && x < 132.3 && y > 30.9 && y < 34.1; }).sort((a, b) => area(b[0]) - area(a[0])).slice(0, 1),
  'malay-peninsula': () => take('Malaysia', { lon: [99, 105] }),
  // 인도네시아 리아우 제도(Kepulauan Riau 주) — 바탐 · 빈탄 · 카리문 · 쿤두르 · 링가 · 싱켑 + 아남바스 · 나투나 (호마로메나 sp. ‘Young Platina’ · 2026-12-27)
  //   수마트라 앞 리아우주 섬(루팟 · 븡칼리스 · 메란티 · 인드라기리 하구)과 카리마타(서칼리만탄)는 뺌
  'riau-islands': () => take('Indonesia').filter((p) => { const [x, y] = centroid(p[0]); return (x >= 103.35 && x <= 105 && y >= -0.6 && y <= 1.3 && !(x < 104 && y < 0)) || (x >= 105.5 && x <= 109 && y >= 2.5 && y <= 4.5); }),
  malaysia: () => take('Malaysia'),
  thailand: () => take('Thailand'),
  ecuador: () => take('Ecuador', { lon: [-82, -74] }),
  peru: () => take('Peru'),
  madagascar: () => take('Madagascar'),
  brazil: () => take('Brazil', { lon: [-75, -34] }),   // 브라질 (먼 대서양 섬은 뺌 · 아시안테라 렙토티폴리아 · 2026-12-31)
  australia: () => take('Australia', { lon: [112, 155], lat: [-45, -9] }),   // 본토 + 태즈메이니아 (먼 남쪽 섬은 뺌 · 벌보필럼 맥퍼소니 · 2026-12-29)
  'south-africa-botswana': () => [...take('South Africa', { lat: [-36, -20] }), ...take('Botswana'), ...take('Lesotho')],   // 남아프리카공화국 + 보츠와나 (레소토 자리는 구멍으로 보이지 않게 채움 · 아데니아 글라우카 · 2026-12-30)
  'gabon-eq-guinea': () => [...take('Gabon'), ...take('Eq. Guinea')],
  'se-asia': () => SEA_W(),
  'se-asia-taiwan': () => [...SEA_W(), ...take('Taiwan')],
  'se-asia-pacific': () => [...SEA, 'Papua New Guinea', 'Solomon Is.', 'Vanuatu'].flatMap((n) => take(n)),
  's-se-asia': () => [...['India', 'Sri Lanka', 'Bangladesh', 'Bhutan', 'Nepal'].flatMap((n) => take(n)), ...SEA_W()].concat(take('China', { maxLat: 26.5, lon: [97, 123] })),
  'latin-america': () => [
    ...take('Mexico', { maxLat: 21.5 }),
    ...['Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Colombia', 'Venezuela', 'Guyana', 'Suriname', 'Peru', 'Brazil', 'Bolivia', 'Paraguay', 'Argentina', 'Uruguay'].flatMap((n) => take(n)),
    ...take('France', { lon: [-55, -51], lat: [2, 6] }),
    ...take('Ecuador', { lon: [-82, -74] }),
    ...take('Chile', { lon: [-80, -60] }),
  ],
};
function area(ring) { return Math.abs(ring.reduce((s, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return s + x1 * y2 - x2 * y1; }, 0) / 2); }

fs.mkdirSync(out, { recursive: true });
for (const [name, fn] of Object.entries(SHAPES)) {
  const polys = fn();
  let b = [1e9, 1e9, -1e9, -1e9];
  for (const p of polys) for (const [x, y] of p[0]) { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; }
  const k = Math.cos(((b[1] + b[3]) / 2) * Math.PI / 180);
  const spanX = (b[2] - b[0]) * k, spanY = b[3] - b[1];
  const sc = 200 / Math.max(spanX, spanY);
  const W = Math.round(spanX * sc * 10) / 10, H = Math.round(spanY * sc * 10) / 10;
  const P = ([lon, lat]) => [(lon - b[0]) * k * sc, (b[3] - lat) * sc];
  let d = ''; let kept = 0, dropped = 0;
  for (const poly of polys) {
    const px = poly[0].map(P);
    if (area(px) < 1.2) { dropped++; continue; }   // 너무 작은 섬은 뺌 (보이지 않음)
    kept++;
    for (const ring of poly) {
      let last = null; const pts = [];
      for (const c of ring) { const [x, y] = P(c); const q = [Math.round(x * 10) / 10, Math.round(y * 10) / 10]; if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) >= 0.7) { pts.push(q); last = q; } }
      if (pts.length >= 3) d += 'M' + pts.map((q) => q.join(' ')).join('L') + 'Z';
    }
  }
  fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify({ name, w: W, h: H, d }));
  console.log(name.padEnd(16), 'w', W, 'h', H, 'polys kept', kept, 'dropped', dropped, 'bytes', d.length);
}
