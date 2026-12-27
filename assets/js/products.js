/* PLANT MATTER — 판매 제품 목록
   ▸ 실제 판매 정보(가격 · 재고 · 품절 · 새 제품)는 관리자 페이지 /admin/ 에서 고칩니다.
     사이트는 Supabase 의 shop_products 표를 읽고(supabase/web08_admin_products.sql),
     아래 목록은 그 표를 읽지 못할 때(서버 장애 · 4초 넘게 응답 없음) 대신 쓰는 예비입니다.
   ▸ 아래 칸 설명은 관리자 페이지의 입력 칸과 같은 뜻입니다.
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.

   category : 'tropical' | 'orchid' | 'fern' | 'caudex'   (layout.js 의 CATEGORIES 와 같은 이름)
   name     : 화면에 보이는 이름 (한국어 / English / 日本語)
   sci      : 학명 [이탤릭으로 쓸 부분, 나머지]   예) ['Ficus', 'sp. ‘Murung Raya’']
   price    : 원 단위 숫자 (예: 32000). 아직 정하지 않았으면 null → '가격 문의'로 표시
              ▸ 가격 기준: 네이버 스마트스토어 https://smartstore.naver.com/plant_matter 의 판매가 그대로
                (운영자가 따로 정정을 요청한 제품만 그 금액으로). 스토어에 없는 제품은 null
   status   : 'available'(판매 중) | 'soldout'(품절)
   image    : 세로 3:4 사진 — PC 저장소의 tools/prepare_product_photo.py 로 만든 파일
              (흰 배경을 같은 순백으로 고르고, 식물 크기를 '무룽 라야' 사진과 같은 비율로 맞춤.
               아래쪽 그라데이션은 사이트가 모든 사진에 똑같이 넣음)
   (선택) images : 제품 상세에서 차례로 보일 사진 여러 장  예) ['/assets/img/products/a.jpg', '/assets/img/products/a-2.jpg']
                   둘째 장부터는 회색 톤이 덮임 · 모바일(옆으로 넘김)에서만 주소 끝 #white = 흰 배경 그대로, #grad = 흰 배경 + 아래 그라데이션
                   첫 장은 대표 3:4 (PC 는 3:4 틀 · 모바일은 1:1 틀에 가운데를 잘라 보임 · 주소 끝 #y84 = 위에서 84% 지점 기준으로 자름)
   (선택) desc   : 제품 상세의 설명 문구 { ko: '…', en: '…', ja: '…' }
   (선택) stock  : 한 번에 살 수 있는 최대 수량 (없으면 shop.js 의 maxQty). 한 개체뿐이면 1
   (선택) exact  : true 이면 '동일 개체 배송' — 사진과 동일한 개체가 배송됨 (목록·상세에 표시)
   ── 식물이 아닌 협업 제품 (화분 등) ──
   collab   : layout.js 의 COLLABS 이름 (예: 'thichi-yuiitsumuni') → COLLABORATION 페이지 그 탭에 나옴. category 는 넣지 않음 (PLANT 목록에서 빠짐)
   line     : layout.js 의 PRODUCT_LINES 이름 (예: 'base-series' · 'origin') → PRODUCT 페이지 그 탭에 나옴. category 는 넣지 않음
   matter   : layout.js 의 MATTERS 이름 → MATTER 페이지 그 탭에 나옴 (지금은 MATTER 항목 없음)
   sub      : 이름 아래 둘째 줄 (학명 대신, 이탤릭 아님)  예) 'BOWL LONG - 4'
   plain    : true 이면 사진 아래쪽 그라데이션 없음 — 사진은 tools/prepare_product_photo.py --bg f4f4f2 (단색 아주 밝은 회색)
   팔리면 status 를 'soldout' 으로 바꿔 주세요.
   제품 상세 주소: /product/?id=아래의 id
 */
window.PM_PRODUCTS = [
  {
    id: 'ficus-murung-raya',
    category: 'tropical',
    name: { ko: '피커스 sp. ‘무룽 라야’', en: 'Ficus sp. ‘Murung Raya’', ja: 'フィカス sp.「ムルン・ラヤ」' },
    sci: ['Ficus', 'sp. ‘Murung Raya’'],
    desc: { ko: "피커스 sp. ‘무룽 라야’는 인도네시아 보르네오섬 중부칼리만탄주 무룽 라야 지역에서 하세 케이스케가 채집한 덩굴성 무화과나무속 식물입니다.\n자그마한 잎 표면에 은은하게 감도는 은빛 광택이 매력적인 식물입니다.", en: "Ficus sp. ‘Murung Raya’ is a climbing Ficus collected by Keisuke Hase in Murung Raya, Central Kalimantan, on the island of Borneo, Indonesia.\nIts charm lies in the soft silvery sheen that glimmers across the surface of its small leaves.", ja: "フィカス sp.「ムルン・ラヤ」は、インドネシア・ボルネオ島、中部カリマンタン州ムルン・ラヤ地域で長谷圭祐氏が採集した、つる性のイチジク属植物です。\n小さな葉の表面にほのかに漂う銀色の光沢が魅力の植物です。" },
    code: 'LA0515-05',   // 계통 코드 (LA熱帯草屋 · 長谷圭祐 채집 편 · supabase/web12_product_code.sql)
    origin: { ko: '인도네시아 보르네오섬, 중부칼리만탄주 무룽 라야', en: 'Murung Raya, Central Kalimantan, Borneo, Indonesia', ja: 'インドネシア・ボルネオ島、中部カリマンタン州ムルン・ラヤ' },
    habitat: { ko: '산지 운무림', en: 'Montane cloud forest', ja: '山地雲霧林' },
    climate: { elevation: [1400], day: [22, 25], night: [15, 18], humidity: [75, 95] },   // 자생지 기후 (web17 · 추정값 근거는 그 SQL)
    specimen: { place: { ko: '대한민국 / 책방의 게코', en: 'South Korea / Gecko in the Library', ja: '韓国 / 書房のヤモリ' }, method: 'division_cutting', form: 'pot', rooted: 'rooted', size: { min: 5, max: 8 } },
    price: 22000,
    status: 'available',
    image: '/assets/img/products/ficus-murung-raya.jpg?v=4',
    images: ['/assets/img/products/ficus-murung-raya-1.jpg?v=2', '/assets/img/products/ficus-murung-raya-4.jpg?v=1#grad', '/assets/img/products/ficus-murung-raya-2.jpg?v=5#grad', '/assets/img/products/ficus-murung-raya-3.jpg?v=8#grad']   // 상세: 1 전체 (대표 3:4) · 2 줄기 끝 · 3 잎 확대 · 4 새순 (1:1) (image = 목록 썸네일 3:4) · #grad = 모바일 아래 그라데이션 (PC는 회색 톤)
  },
  {
    id: 'ficus-punctata',
    category: 'tropical',
    name: { ko: '피커스 푼타타', en: 'Ficus punctata', ja: 'フィカス・プンクタタ' },
    sci: ['Ficus punctata', ''],
    desc: { ko: "‘피커스 푼타타’는 동남아시아의 전역에 자생하는 덩굴성 무화과나무입니다.\n어릴 때는 작고 비대칭적인 잎을 내며, 기근을 이용해 나무 표면을 타고 자랍니다.\n성장에 따라 잎의 크기와 형태가 달라지는 독특한 모습을 보여줍니다.", en: "Ficus punctata is a climbing fig native throughout Southeast Asia.\nWhen young, it produces small, asymmetrical leaves and climbs tree trunks by means of its aerial roots.\nAs it grows, its leaves change in size and shape, giving it a distinctive character.", ja: "フィカス・プンクタタは、東南アジア全域に自生するつる性のイチジク属植物です。\n幼いうちは小さく左右非対称の葉をつけ、気根を使って樹木の表面をよじ登りながら育ちます。\n成長とともに葉の大きさや形が変わっていく、独特の姿を見せてくれます。" },
    origin: { ko: '동남아시아 및 대만 남부', en: 'Southeast Asia and southern Taiwan', ja: '東南アジアおよび台湾南部' },
    habitat: { ko: '열대 저지대 및 산지 우림', en: 'Tropical lowland and montane rainforest', ja: '熱帯低地雨林および山地雨林' },
    climate: { elevation: [0, 1700], day: [22, 28], night: [18, 24], humidity: [60, 80] },   // 자생지 기후 (web18 · 사장님 자료) · 해발 [0, 1700] = 1,700m 이하
    specimen: { place: { ko: '대한민국 / 책방의 게코', en: 'South Korea / Gecko in the Library', ja: '韓国 / 書房のヤモリ' }, method: 'division_cutting', form: 'pot', rooted: 'rooted', size: { min: 5, max: 8 } },
    price: 60000,
    status: 'available',
    image: '/assets/img/products/ficus-punctata.jpg?v=7',
    images: ['/assets/img/products/ficus-punctata-1.jpg?v=2', '/assets/img/products/ficus-punctata-2.jpg?v=2#grad', '/assets/img/products/ficus-punctata-3.jpg?v=2#grad', '/assets/img/products/ficus-punctata-4.jpg?v=2#grad']   // 상세: 1 대표 (3:4) · 2 줄기 · 3 새순 · 4 잎 · 공중뿌리 (1:1) (image = 목록 썸네일 3:4)
  },
  {
    id: 'ficus-trichocarpa',
    category: 'tropical',
    name: { ko: '피커스 트리코카르파', en: 'Ficus trichocarpa', ja: 'フィカス・トリコカルパ' },
    sci: ['Ficus trichocarpa', ''],
    price: 120000,
    status: 'available',
    image: '/assets/img/products/ficus-trichocarpa.jpg?v=4',
    images: ['/assets/img/products/ficus-trichocarpa-1.jpg?v=2', '/assets/img/products/ficus-trichocarpa-3.jpg?v=3#grad', '/assets/img/products/ficus-trichocarpa-4.jpg?v=2#grad', '/assets/img/products/ficus-trichocarpa-2.jpg?v=2#grad']   // 상세: 1 대표 (3:4) · 2 신엽 (가장 어린 잎이 가운데) · 3 잎 · 4 잎 확대 (1:1) (image = 목록 썸네일 3:4) — 흰 배경 (그림자 원본 그대로) · #grad = 모바일 아래 그라데이션 (PC는 회색 톤)
  },
  {
    id: 'specklinia-grobyi-1',
    category: 'orchid',
    name: { ko: '스페클리니아 그로비 #1', en: 'Specklinia grobyi #1', ja: 'スペクリニア・グロビー #1' },
    sci: ['Specklinia grobyi', ''],
    price: 110000,
    status: 'available',
    stock: 1,
    exact: true,
    image: '/assets/img/products/specklinia-grobyi-1.jpg?v=2'
  },
  {
    id: 'specklinia-grobyi-2',
    category: 'orchid',
    name: { ko: '스페클리니아 그로비 #2', en: 'Specklinia grobyi #2', ja: 'スペクリニア・グロビー #2' },
    sci: ['Specklinia grobyi', ''],
    price: 110000,
    status: 'available',
    stock: 1,
    exact: true,
    image: '/assets/img/products/specklinia-grobyi-2.jpg?v=2'
  },
  {
    id: 'biophytum-aeschynomenifolia-1',
    category: 'tropical',
    name: { ko: '비오피툼 에스키노메니폴리아 #1', en: 'Biophytum aeschynomenifolia #1', ja: 'ビオフィツム・エスキノメニフォリア #1' },
    sci: ['Biophytum aeschynomenifolia', ''],
    price: 100000,
    stock: 0,   // 스마트스토어에서 판매됨
    exact: true,
    status: 'soldout',
    image: '/assets/img/products/biophytum-aeschynomenifolia-1.jpg?v=2'
  },
  {
    id: 'biophytum-aeschynomenifolia-2',
    category: 'tropical',
    name: { ko: '비오피툼 에스키노메니폴리아 #2', en: 'Biophytum aeschynomenifolia #2', ja: 'ビオフィツム・エスキノメニフォリア #2' },
    sci: ['Biophytum aeschynomenifolia', ''],
    price: 150000,
    stock: 0,   // 스마트스토어에서 판매됨
    exact: true,
    status: 'soldout',
    image: '/assets/img/products/biophytum-aeschynomenifolia-2.jpg?v=2'
  },
  {
    id: 'biophytum-aeschynomenifolia-3',
    category: 'tropical',
    name: { ko: '비오피툼 에스키노메니폴리아 #3', en: 'Biophytum aeschynomenifolia #3', ja: 'ビオフィツム・エスキノメニフォリア #3' },
    sci: ['Biophytum aeschynomenifolia', ''],
    price: 200000,
    stock: 1,
    exact: true,
    status: 'available',
    image: '/assets/img/products/biophytum-aeschynomenifolia-3.jpg?v=2'
  },
  /* ───── COLLABORATION · THICHI YUIITSUMUNI — 협업 화분 (식물이 아니라 PLANT 목록에는 나오지 않음) ───── */
  {
    id: 'biophytum-dendroides',
    category: 'tropical',
    name: { ko: '비오피툼 덴드로이디스', en: 'Biophytum dendroides', ja: 'ビオフィツム・デンドロイデス' },
    sci: ['Biophytum dendroides', ''],
    price: 200000,
    stock: 0,   // 판매됨
    exact: true,
    status: 'soldout',
    image: '/assets/img/products/biophytum-dendroides.jpg?v=1'
  },
  {
    id: 'staurogyne-subglabra',
    category: 'tropical',
    name: { ko: '스트로징 서브글라브라', en: 'Staurogyne subglabra', ja: 'スタウロギネ・サブグラブラ' },
    sci: ['Staurogyne subglabra', ''],   // 유통명 (이름 아래 둘째 줄 · 명명자 없음)
    sciName: ['Staurogyne subglabra', 'C.B.Clarke'],   // 학명 (개체 정보 · 명명자는 여기에만)
    price: 120000,
    stock: 3,
    status: 'available',
    image: '/assets/img/products/staurogyne-subglabra.jpg?v=4',
    images: ['/assets/img/products/staurogyne-subglabra.jpg?v=4', '/assets/img/products/staurogyne-subglabra-4.jpg?v=5', '/assets/img/products/staurogyne-subglabra-3.jpg?v=5#white']   // #white: 이 사진만 흰 배경 그대로
  },
  {
    id: 'culcasia-rotundifolia',
    category: 'tropical',
    name: { ko: '쿨카시아 로툰디폴리아', en: 'Culcasia rotundifolia', ja: 'クルカシア・ロツンディフォリア' },
    sci: ['Culcasia rotundifolia', ''],
    sciName: ['Culcasia rotundifolia', 'Bogner'],
    code: 'LA0022-05z',
    price: null,   // 가격 미정 → 가격 문의
    status: 'available',
    image: '/assets/img/products/culcasia-rotundifolia.jpg?v=1'
  },
  {
    id: 'thichi-bucotsu-bowl-long-4',
    collab: 'thichi-yuiitsumuni',
    name: { ko: 'THICHIのBUCOTSU鉢', en: 'THICHIのBUCOTSU鉢', ja: 'THICHIのBUCOTSU鉢' },
    sub: 'BOWL LONG - 4',
    price: 40000,
    status: 'available',
    plain: true,
    image: '/assets/img/products/thichi-bucotsu-bowl-long-4.jpg?v=6'
  },
  {
    id: 'thichi-bucotsu-bowl-mid-4',
    collab: 'thichi-yuiitsumuni',
    name: { ko: 'THICHIのBUCOTSU鉢', en: 'THICHIのBUCOTSU鉢', ja: 'THICHIのBUCOTSU鉢' },
    sub: 'BOWL MID - 4',
    price: 35000,
    status: 'available',
    plain: true,
    image: '/assets/img/products/thichi-bucotsu-bowl-mid-4.jpg?v=6'
  },
  {
    id: 'thichi-bucotsu-bowl-mid-5',
    collab: 'thichi-yuiitsumuni',
    name: { ko: 'THICHIのBUCOTSU鉢', en: 'THICHIのBUCOTSU鉢', ja: 'THICHIのBUCOTSU鉢' },
    sub: 'BOWL MID - 5',
    price: 39000,
    status: 'available',
    plain: true,
    image: '/assets/img/products/thichi-bucotsu-bowl-mid-5.jpg?v=6'
  }
];

/* ---------- 실제 제품 목록 읽기 (Supabase shop_products) ----------
   페이지 스크립트는 PM_PRODUCTS_READY 가 끝난 뒤 그립니다 (plant · collaboration · product · checkout · cart).
   남은 수량(stock)이 0 이면 품절로 표시. 숨김(hidden) 제품은 서버가 보내지 않음 */
(function () {
  var URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/shop_products?select=*&order=sort.asc,id.asc';
  var KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (auth.js 와 같음). 시크릿 키는 절대 넣지 말 것
  var fromRow = function (r) {
    var p = { id: r.id, name: r.name || {}, price: r.price, status: r.stock === 0 ? 'soldout' : r.status, image: r.image };
    if (r.category) p.category = r.category;
    if (r.created_at) p.created = r.created_at;   // 올린 때 — 식물 NEW 표시(3일 · shop.js isNew) · PLANT 목록 순서
    if (r.collab) p.collab = r.collab;
    if (r.line) p.line = r.line;
    if (r.matter) p.matter = r.matter;
    if (r.sci) p.sci = r.sci;
    if (r.taxon) p.taxon = r.taxon;   // 이름 구성 (속명 · 한정어 · 종소명 · 명명자 · 식별명 · web16)
    if (r.sci_name) p.sciName = r.sci_name;   // 학명 (개체 정보 · 명명자 포함) — 없으면 유통명(sci)
    if (r.sub) p.sub = r.sub;
    if (r.code) p.code = r.code;
    if (r.origin) p.origin = r.origin;     // 원산지 { ko, en, ja } (web13)
    if (r.origin_map && r.origin_map.shape) p.originMap = r.origin_map;   // 원산지 지도 { shape, lat, lon, label } (web40 · 상품 화면 이름 옆 · 테스트)
    if (r.habitat) p.habitat = r.habitat;  // 자생 환경 { ko, en, ja }
    if (r.climate) p.climate = r.climate;  // 자생 해발 · 주간/야간 기온 · 습도 (web17)
    if (r.specimen) p.specimen = r.specimen;   // 증식지 · 증식 방식 · 판매 형태 · 발근 · 크기 (web14)
    if (r.spec && ((r.spec.rows && r.spec.rows.length) || r.spec.note)) p.spec = r.spec;   // 제품 정보 표 · 구매 전 참고 사항 (web37)
    if (r.stock != null) p.stock = r.stock;
    if (r.exact) p.exact = true;
    if (r.plain) p.plain = true;
    if (r.images && r.images.length) p.images = r.images;
    if (r.description) p.desc = r.description;
    /* 프리오더 (supabase/web35): 발송 예정일 · 마감일 — 마감일(한국 날짜)이 지나면 품절처럼 '프리오더 마감' */
    if (r.preorder_ship) {
      var today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      p.pre = { ship: r.preorder_ship, until: r.preorder_until || null, closed: Boolean(r.preorder_until && r.preorder_until < today) };
      if (p.pre.closed) p.status = 'soldout';
    }
    return p;
  };
  /* 같은 종의 번호 개체(이름 끝 #1 · #2 …)는 늘 번호 순으로 나란히 — 그 종에서 가장 최근 올린 개체 자리에
     (사장님 지시 2026-12-27 '순서는 항상 123순' · 라비시아 푸밀라 ‘실버 크롬’ #2 를 나중에 올려 #1 앞에 서던 것) · admin.js 같은 규칙 */
  var specimenNo = function (r) { var m = String((r.name && r.name.ko) || '').match(/#(\d+)\s*$/); return m ? Number(m[1]) : null; };
  var speciesKey = function (r) {
    return (r.sci || []).join(' ').trim().toLowerCase() || String((r.name && r.name.ko) || '').replace(/\s*#\d+\s*$/, '').trim();
  };
  var groupNumbered = function (xs, rowOf) {
    var groups = {};
    xs.forEach(function (x) { var r = rowOf(x); if (specimenNo(r) !== null) (groups[speciesKey(r)] = groups[speciesKey(r)] || []).push(x); });
    Object.keys(groups).forEach(function (k) { groups[k].sort(function (a, b) { return specimenNo(rowOf(a)) - specimenNo(rowOf(b)); }); });
    var out = [];
    var seen = {};
    xs.forEach(function (x) {
      var r = rowOf(x);
      if (specimenNo(r) === null) { out.push(x); return; }
      var k = speciesKey(r);
      if (!seen[k]) { seen[k] = true; out.push.apply(out, groups[k]); }
    });
    return out;
  };
  /* 순서: 식물(PLANT · category)은 올린 순서 — 최근 올린 식물이 맨 앞 (created_at · 사장님 지시 2026-12-14 · 같은 때 올린 것은 sort 순)
     제품(PRODUCT · COLLAB)은 관리자에서 정한 순서(sort) 그대로 */
  var plantsNewestFirst = function (rows) {
    var all = rows.map(function (r, i) { return { r: r, i: i }; });
    var plants = all.filter(function (x) { return Boolean(x.r.category); }).sort(function (a, b) {
      return (Date.parse(b.r.created_at) || 0) - (Date.parse(a.r.created_at) || 0) || a.i - b.i;
    });
    var rest = all.filter(function (x) { return !x.r.category; });
    return groupNumbered(plants, function (x) { return x.r; }).concat(rest).map(function (x) { return x.r; });
  };
  var get = function (url) {
    return window.fetch
      ? fetch(url, { headers: { apikey: KEY } }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null);
  };
  /* 하위 카테고리 (site_categories · supabase/web32) 도 함께 읽어 메뉴 · 분류 탭을 맞춤 (layout.js PM_SET_CATEGORIES) */
  var CATS_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/site_categories?select=kind,id,name,img,match,sort&order=sort.asc,id.asc';
  /* 참고 금액용 환율 (fx_rates · supabase/web39 · 하루 한 번 자동 갱신) → window.PM_FX = { USD, JPY } (1원 = ?) · shop.js fx (영어 · 일본어 화면 금액) */
  var FX_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/fx_rates?select=rates&base=eq.KRW';
  var load = Promise.all([get(URL), get(CATS_URL), get(FX_URL)]);
  var timeout = new Promise(function (res) { setTimeout(function () { res([null, null, null]); }, 4000); });
  window.PM_PRODUCTS_READY = Promise.race([load, timeout]).then(function (got) {
    var rows = got[0];
    var cats = got[1];
    var fx = got[2];
    if (Array.isArray(fx) && fx[0] && fx[0].rates) window.PM_FX = fx[0].rates;
    if (Array.isArray(cats) && cats.length && window.PM_SET_CATEGORIES) window.PM_SET_CATEGORIES(cats);
    if (Array.isArray(rows) && rows.length) window.PM_PRODUCTS = plantsNewestFirst(rows).map(fromRow);
    return window.PM_PRODUCTS;
  });
})();
