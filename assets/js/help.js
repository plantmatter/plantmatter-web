/* PLANT MATTER — 고객센터 첫 화면 (사장님 지시 2026-12-23) · CONTACT › Customer Support
   ▸ 시안 1 '도움말 먼저' → 다듬기 시안 C '왼쪽 주제 · 오른쪽 답': '무엇을 도와드릴까요?' + 오른쪽 '주문 조회'
     회원은 '주문 조회' 대신 글자 탭 [도움말 · 내 문의 내역 (답변 대기 N)] (시안 C · 사장님 지시 2026-12-25) — 같은 자리에서 도움말 ↔ 내 문의 내역 (내역은 inquiry.js)
     PC = 왼쪽 주제 여섯 줄(고른 주제 검정 + 점) · 오른쪽 그 주제의 질문 · 모바일 = 위 글자 탭(옆으로 밀기) · 아래 질문
     질문을 누르면 답 (+ / −) · 아래 '원하는 답이 없나요?' + [1:1 문의하기] (PC 는 '배송 1:1 문의하기') → 유형이 채워진 양식 · 그 아래 고객센터 전화 · 운영 시간 · 이메일 (layout.js BIZ)
     모바일은 두 줄로 나뉘는 곳 없이 모두 한 줄 (고객센터 줄의 이메일은 '이메일' 글씨를 누르면 메일 쓰기)
   ▸ 양식으로 갈 때 · 돌아올 때 = 마이페이지 칸 바꿀 때와 같은 움직임 (움직임 줄이기 설정이면 바로) · '도움말로 돌아가기'는 쓰던 내용을 그대로 둠
   ▸ 주소에 ?order= · ?topic= · ?product= 가 있으면(주문 · 상품 화면에서 옴) 처음부터 양식
   ▸ 답의 규정 글(발송 · 방문 수령 · 주문 취소 · 교환 · 반품 · 환불)은 i18n pol* 을 그대로 씀 → 규정을 바꾸면 상품 화면 · 안내 페이지와 함께 바뀜
     배송비 = shop.js config (shippingFee · freeShippingOver) · 적립률 1% = account.js · checkout.js POINT_RATE 와 같게 (적립률을 바꾸면 여기 글도)
   ▸ 모바일 = 시안 A '주제 목록 → 질문' (사장님 지시 2026-12-25 '모바일에서 보면 조금 지저분해' → 시안 A · layout.js PM_HC_LIST — PC 는 위 그대로)
     첫 화면 = 제목 · 회색 칸 한 줄(회원 '내 문의 내역 · 답변 대기 N ›' / 비회원 '비회원 주문 조회 ›') · 주제 여섯 줄(›) · [1:1 문의하기] · 고객센터 두 줄
     주제를 누르면 그 주제 화면(‹ 도움말 · 주제 이름 · 질문 · '원하는 답이 없나요?' [주제 1:1 문의하기]) · 내 문의 내역도 같은 방식(‹ 도움말)
     화면을 바꿀 때 = 마이페이지 칸 바꿀 때와 같은 움직임 · 휴대폰 '뒤로'를 누르면 첫 화면으로 (history.pushState)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const root = document.querySelector('[data-inq]');
  const hub = root && root.querySelector('[data-hc]');
  if (!PM || !hub) return;
  const { t } = PM;
  const stage = root.querySelector('[data-hc-stage]');
  const nav = hub.querySelector('[data-hc-nav]');
  const pane = hub.querySelector('[data-hc-pane]');
  const form = root.querySelector('[data-inq-form]');
  const hist = root.querySelector('[data-inq-history]');
  const views = hub.querySelector('[data-hc-views]');
  const links = hub.querySelector('[data-hc-links]');
  const waitEl = hub.querySelector('[data-hc-wait]');
  const TOPICS = ['order', 'shipping', 'return', 'product', 'member', 'etc'];
  const LIST = window.PM_HC_LIST === true;   // 모바일 = 주제 목록 → 질문 (시안 A · 2026-12-25)
  const lang = () => (['en', 'ja'].includes(PM.getLang()) ? PM.getLang() : 'ko');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  /* 배송비 문장 — shop.js 설정을 그대로 (영어 · 일본어는 환율 금액) */
  const shipText = () => {
    const S = window.PM_SHOP;
    const c = (S && S.config) || { shippingFee: 4500, freeShippingOver: 50000 };
    const L = lang();
    const m = (n) => (L === 'ko' || !S ? `${Number(n).toLocaleString('ko-KR')}원` : S.money(n, L));
    const over = c.freeShippingOver;
    if (L === 'en') return `Shipping is ${m(c.shippingFee)}${over != null ? `, and free on orders of ${m(over)} or more` : ''}.`;
    if (L === 'ja') return `送料は${m(c.shippingFee)}${over != null ? `で、商品合計${m(over)}以上で無料です` : 'です'}。`;
    return `배송비는 ${m(c.shippingFee)}${over != null ? `이며, 상품 합계 ${m(over)} 이상이면 무료입니다` : '입니다'}.`;
  };

  /* 주제별 자주 묻는 답 — [질문, 답, [링크 글, 주소] …] */
  const DATA = {
    ko: {
      noAnswer: '원하는 답이 없나요?',
      ask: (x) => `${x} 1:1 문의하기`,
      order: [
        ['어떤 결제 수단을 쓸 수 있나요?', '신용 · 체크카드로 결제할 수 있습니다. 실시간 계좌이체와 무통장입금(가상계좌)은 2027년 1월 8일부터 쓸 수 있습니다. 회원은 쿠폰과 적립금도 함께 쓸 수 있습니다.'],
        ['주문을 취소하고 싶어요.', () => t('polCancelText'), [() => t('footOrders'), '/order/']],
        ['영수증은 어디서 받나요?', '결제가 끝나면 주문 내역과 결제 금액이 담긴 구매 영수증을 이메일로 보내 드립니다.'],
      ],
      shipping: [
        ['언제 발송되나요?', () => t('polShipPlant')],
        ['배송비는 얼마인가요?', shipText],
        ['송장번호는 어디서 보나요?', () => `발송되면 송장번호를 이메일로 알려 드리고, 회원은 마이페이지 › ${t('myNavOrders')}, 비회원은 주문 조회에서도 볼 수 있습니다.`, [() => t('footOrders'), '/order/']],
        ['직접 받으러 갈 수 있나요?', () => t('polPickup')],
      ],
      return: [
        ['식물이 상하거나 깨져서 왔어요.', () => t('polReturnPlant')],
        ['화분 등 제품을 반품하고 싶어요.', () => t('polReturnGoods')],
        ['환불은 언제 되나요?', () => t('polRefundText'), [() => t('hcGuide'), '/guide/']],
      ],
      product: [
        ['사진 속 식물이 그대로 오나요?', () => `상품 화면에 '${t('exactShip')}'이 표시된 상품은 사진 속 개체 그대로 보내 드립니다.`],
        ['품절된 상품은 다시 들어오나요?', () => `품절 상품 화면의 [${t('rsBtn')}]을 누르시면 다시 입고될 때마다 이메일로 알려 드립니다.`],
        ['가격이 보이지 않는 상품이 있어요.', () => `가격 대신 [${t('askBtn')}]가 보이는 상품은 문의를 남겨 주시면 가격을 안내해 드립니다.`],
      ],
      member: [
        ['적립금은 어떻게 쌓이고 쓰나요?', '회원가입을 마치면 가입 축하 적립금 1,000P를 드리고, 회원 주문이 배송 완료되면 상품 금액의 1%가 적립됩니다. 받으신 제품의 리뷰를 쓰시면 일반 리뷰 300P, 사진 리뷰 500P를 드립니다. 결제할 때 1원 단위로 바로 쓸 수 있습니다.'],
        ['쿠폰은 어떻게 쓰나요?', '마이페이지 › 적립금 · 쿠폰에서 코드를 등록하고 받으신 쿠폰을 보실 수 있습니다. 주문/결제 화면에서 쓸 쿠폰을 고르시면 되고, 한 주문에 한 장을 적립금과 함께 쓸 수 있습니다. 발송 전에 주문을 취소하시면 쿠폰을 돌려드립니다.'],
        ['비밀번호를 잊었어요.', () => `로그인 화면의 '${t('forgotPw')}'에서 이메일로 받은 코드로 새 비밀번호를 정할 수 있습니다.`, [() => t('forgotPw'), '/account/reset/']],
        ['회원 탈퇴는 어디서 하나요?', () => `마이페이지 › ${t('accInfo')} 맨 아래 '${t('withdraw')}'에서 할 수 있습니다.`],
      ],
      etc: [
        ['도매 · 협업 문의는 어디에 하나요?', 'CONTACT 의 B2B · COLLAB 탭에서 남겨 주세요.', ['B2B', '/contact/?c=b2b'], ['COLLAB', '/contact/?c=collab']],
        ['행사 소식은 어디서 보나요?', '상단 MATTER 메뉴에서 행사 · 전시 소식을 보실 수 있습니다.', ['MATTER', '/matter/']],
      ],
    },
    en: {
      noAnswer: "Didn't find your answer?",
      ask: (x) => `Ask about ${x}`,
      order: [
        ['Which payment methods can I use?', 'You can pay by credit or debit card. Real-time bank transfer and bank deposit (virtual account) will be available from January 8, 2027. Members can also use coupons and points.'],
        ['I want to cancel my order.', () => t('polCancelText'), [() => t('footOrders'), '/order/']],
        ['Where do I get a receipt?', 'Once payment is complete, we email you a purchase receipt with your order details and the amount paid.'],
      ],
      shipping: [
        ['When will my order ship?', () => t('polShipPlant')],
        ['How much is shipping?', shipText],
        ['Where can I find my tracking number?', () => `We email you the tracking number when your order ships. Members can also see it in My Page › ${t('myNavOrders')}, and guests in Order lookup.`, [() => t('footOrders'), '/order/']],
        ['Can I pick up my order in person?', () => t('polPickup')],
      ],
      return: [
        ['My plant arrived damaged or wilted.', () => t('polReturnPlant')],
        ['I want to return a pot or other product.', () => t('polReturnGoods')],
        ['When will I get my refund?', () => t('polRefundText'), [() => t('hcGuide'), '/guide/']],
      ],
      product: [
        ['Will I receive the exact plant in the photos?', () => `Products marked “${t('exactShip')}” are shipped as the exact specimen shown in the photos.`],
        ['Will sold-out items come back?', () => `Tap [${t('rsBtn')}] on a sold-out product and we will email you each time it is back in stock.`],
        ['Some products show no price.', () => `For products showing [${t('askBtn')}] instead of a price, send us an inquiry and we will tell you the price.`],
      ],
      member: [
        ['How do points work?', 'You receive 1,000 welcome points when you finish signing up, and 1% of the product amount is added as points when a member order is delivered. A review of a product you received earns 300 P, or 500 P with a photo. You can use them right away at checkout.'],
        ['How do I use a coupon?', 'Add a coupon code and see your coupons in My account › Points · Coupons, then choose one at checkout. You can use one coupon per order, together with points. If you cancel before the order ships, the coupon is returned.'],
        ['I forgot my password.', () => `Use “${t('forgotPw')}” on the login screen — we email you a code to set a new password.`, [() => t('forgotPw'), '/account/reset/']],
        ['How do I delete my account?', () => `Go to My Page › ${t('accInfo')} and use “${t('withdraw')}” at the bottom.`],
      ],
      etc: [
        ['Where do I send wholesale or collaboration inquiries?', 'Please use the B2B or COLLAB tab in CONTACT.', ['B2B', '/contact/?c=b2b'], ['COLLAB', '/contact/?c=collab']],
        ['Where can I see event news?', 'See the MATTER menu at the top for events and exhibitions.', ['MATTER', '/matter/']],
      ],
    },
    ja: {
      noAnswer: '答えが見つかりませんか？',
      ask: (x) => `${x}について問い合わせる`,
      order: [
        ['どの決済方法が使えますか？', 'クレジット・デビットカードでお支払いいただけます。リアルタイム口座振替と銀行振込(仮想口座)は2027年1月8日からご利用いただけます。会員の方はクーポンとポイントも併用できます。'],
        ['注文をキャンセルしたいです。', () => t('polCancelText'), [() => t('footOrders'), '/order/']],
        ['領収書はどこで受け取れますか？', '決済が完了すると、ご注文内容とお支払い金額を記載した購入領収書をメールでお送りします。'],
      ],
      shipping: [
        ['いつ発送されますか？', () => t('polShipPlant')],
        ['送料はいくらですか？', shipText],
        ['追跡番号はどこで確認できますか？', () => `発送時に追跡番号をメールでお知らせします。会員の方はマイページ › ${t('myNavOrders')}、非会員の方は注文照会でも確認できます。`, [() => t('footOrders'), '/order/']],
        ['直接受け取りに行けますか？', () => t('polPickup')],
      ],
      return: [
        ['植物が傷んだ状態・破損した状態で届きました。', () => t('polReturnPlant')],
        ['鉢などの商品を返品したいです。', () => t('polReturnGoods')],
        ['返金はいつになりますか？', () => t('polRefundText'), [() => t('hcGuide'), '/guide/']],
      ],
      product: [
        ['写真の植物がそのまま届きますか？', () => `「${t('exactShip')}」と表示された商品は、写真の個体をそのままお送りします。`],
        ['品切れの商品は再入荷しますか？', () => `品切れ商品ページの［${t('rsBtn')}］を押すと、再入荷のたびにメールでお知らせします。`],
        ['価格が表示されていない商品があります。', () => `価格の代わりに［${t('askBtn')}］が表示されている商品は、お問い合わせいただければ価格をご案内します。`],
      ],
      member: [
        ['ポイントはどのように貯まり、使えますか？', '会員登録を完了すると登録特典として1,000ポイントを差し上げ、会員のご注文が配達完了になると商品金額の1%がポイントとして付与されます。受け取られた商品のレビューを投稿されると、通常300P、写真付き500Pを差し上げます。決済時にすぐお使いいただけます。'],
        ['クーポンはどのように使いますか？', 'マイページ › ポイント・クーポンでコードの登録とクーポンの確認ができます。ご注文手続きの画面で使うクーポンをお選びください。1回のご注文に1枚、ポイントと併用できます。発送前にキャンセルされた場合はクーポンをお返しします。'],
        ['パスワードを忘れました。', () => `ログイン画面の「${t('forgotPw')}」から、メールで届くコードで新しいパスワードを設定できます。`, [() => t('forgotPw'), '/account/reset/']],
        ['退会はどこでできますか？', () => `マイページ › ${t('accInfo')} の一番下「${t('withdraw')}」から手続きできます。`],
      ],
      etc: [
        ['卸売・コラボのお問い合わせはどこからですか？', 'CONTACT の B2B・COLLAB タブからお送りください。', ['B2B', '/contact/?c=b2b'], ['COLLAB', '/contact/?c=collab']],
        ['イベント情報はどこで見られますか？', '上部の MATTER メニューでイベント・展示のお知らせをご覧いただけます。', ['MATTER', '/matter/']],
      ],
    },
  };
  const val = (v) => (typeof v === 'function' ? v() : v);
  const topicName = (k) => t(`inqT_${k}`);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EASE = 'cubic-bezier(.2, .7, .2, 1)';
  const q0 = new URLSearchParams(location.search).get('topic');
  let current = TOPICS.includes(q0) ? q0 : TOPICS[0];

  /* 주제 목록 (PC 왼쪽 줄 · 모바일 위 글자 탭 — 같은 버튼, 모양만 CSS) */
  const CHEV = '<svg class="hc__chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>';
  const BACK = '<svg viewBox="0 0 8 14" aria-hidden="true"><path d="M7 1L1 7l6 6"/></svg>';
  const renderNav = () => {
    nav.textContent = '';
    if (LIST) {   // 모바일: 주제 여섯 줄 (누르면 그 주제 화면)
      nav.removeAttribute('role');
      TOPICS.forEach((k) => {
        const b = el('button', 'hc__tab');
        b.type = 'button';
        b.dataset.topic = k;
        b.append(el('span', '', topicName(k)));
        b.insertAdjacentHTML('beforeend', CHEV);
        nav.append(b);
      });
      return;
    }
    TOPICS.forEach((k) => {
      const b = el('button', 'hc__tab', topicName(k));
      b.type = 'button';
      b.id = `hc-tab-${k}`;
      b.dataset.topic = k;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', 'hc-pane');
      b.setAttribute('aria-selected', String(k === current));
      b.tabIndex = k === current ? 0 : -1;
      nav.append(b);
    });
  };
  /* 고른 주제의 질문 (누르면 답) + '원하는 답이 없나요?' [1:1 문의하기] */
  const renderPane = () => {
    const D = DATA[lang()];
    pane.textContent = '';
    pane.setAttribute('aria-labelledby', `hc-tab-${current}`);
    const list = el('div', 'hc__qs');
    D[current].forEach(([q, a, ...links], i) => {
      const item = el('div', 'hc-q');
      const btn = el('button', 'hc-q__q');
      btn.type = 'button';
      btn.id = `hc-q-${current}-${i}`;
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', `hc-a-${current}-${i}`);
      btn.append(el('span', '', q), el('i', 'hc-q__plus'));
      btn.lastChild.setAttribute('aria-hidden', 'true');
      const ans = el('div', 'hc-q__a', val(a));
      ans.id = `hc-a-${current}-${i}`;
      ans.setAttribute('role', 'region');
      ans.setAttribute('aria-labelledby', btn.id);
      ans.hidden = true;
      links.forEach(([label, href]) => {
        const link = el('a', 'hc__link', `${val(label)} →`);
        link.href = href;
        ans.append(' ', link);
      });
      item.append(btn, ans);
      list.append(item);
    });
    const ask = el('div', 'hc__ask');
    const go = el('button', 'btn-buy');
    go.type = 'button';
    go.dataset.hcAskTopic = current;
    go.append(el('span', 'hc__ask-long', D.ask(topicName(current))), el('span', 'hc__ask-short', t('footInquiry')));
    ask.append(el('span', 'hc__ask-q', D.noAnswer), go);
    if (LIST) {   // 모바일 주제 화면: ‹ 도움말 · 주제 이름
      const top = el('div', 'hc__top');
      const back = el('button', 'hc__home');
      back.type = 'button';
      back.dataset.hcHome = '';
      back.innerHTML = BACK;
      back.append(el('span', '', t('hcHelp')));
      const h = el('h3', 'hc__tt', topicName(current));
      h.tabIndex = -1;
      top.append(back, h);
      pane.append(top);
    }
    pane.append(list, ask);
  };
  const fadeIn = (node, dy) => {
    if (calm() || !node.animate) return;
    node.animate([{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  };
  /* 모바일 탭: 고른 탭이 칸 밖이면 옆으로 밀어 보이게 (페이지는 움직이지 않음) */
  const revealTab = (b) => {
    if (nav.scrollWidth <= nav.clientWidth) return;
    const r = b.getBoundingClientRect();
    const n = nav.getBoundingClientRect();
    const pad = 16;
    let dx = 0;
    if (r.left < n.left + pad) dx = r.left - n.left - pad;
    else if (r.right > n.right - pad) dx = r.right - n.right + pad;
    if (dx) nav.scrollTo({ left: nav.scrollLeft + dx, behavior: calm() ? 'auto' : 'smooth' });
  };
  const pick = (k, focus) => {
    if (!TOPICS.includes(k)) return;
    if (LIST) { openTopic(k); return; }
    const same = k === current;
    current = k;
    nav.querySelectorAll('[data-topic]').forEach((b) => {
      const on = b.dataset.topic === k;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) { revealTab(b); if (focus) b.focus({ preventScroll: true }); }
    });
    if (same) return;
    renderPane();
    fadeIn(pane, 8);
  };
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-topic]');
    if (b) pick(b.dataset.topic);
  });
  /* 탭 키보드: ← → ↑ ↓ · Home · End */
  nav.addEventListener('keydown', (e) => {
    if (LIST) return;
    const i = TOPICS.indexOf(current);
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: TOPICS.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    pick(TOPICS[(to + TOPICS.length) % TOPICS.length], true);
  });
  /* 질문을 누르면 답 */
  pane.addEventListener('click', (e) => {
    const q = e.target.closest('.hc-q__q');
    if (!q) return;
    const open = q.getAttribute('aria-expanded') !== 'true';
    const ans = q.nextElementSibling;
    q.setAttribute('aria-expanded', String(open));
    q.parentElement.classList.toggle('is-open', open);
    ans.hidden = !open;
    if (open) fadeIn(ans, -4);
  });

  /* 도움말 ↔ 양식 — 마이페이지 칸 바꿀 때와 같은 움직임 (나가는 쪽 .2초 · 들어오는 쪽 반대편에서) */
  let anims = [];
  const show = (toForm, after) => {
    const set = () => {
      root.classList.toggle('is-form', toForm);
      window.scrollTo(0, 0);
      if (after) after();
    };
    anims.forEach((a) => a.cancel());
    anims = [];
    if (calm() || !stage.animate || root.hidden) { set(); return; }
    const d = toForm ? 1 : -1;
    const out = stage.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-d * 28}px)` }],
      { duration: 200, easing: 'ease-in', fill: 'forwards' });
    anims = [out];
    out.finished.then(() => {
      set();
      out.cancel();
      anims = [stage.animate([{ opacity: 0, transform: `translateX(${d * 28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 480, easing: EASE })];
    }, () => { /* 중간에 다시 눌러 취소됨 */ });
  };
  const openForm = (topic) => {
    if (topic && form.elements.topic) form.elements.topic.value = topic;
    show(true, () => {
      const f = form.elements.topic && !form.elements.topic.value ? form.elements.topic : form.elements.title;
      if (f && !form.hidden) f.focus({ preventScroll: true });
    });
  };
  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-hc-ask-topic]');
    if (a) { openForm(a.dataset.hcAskTopic); return; }
    if (e.target.closest('[data-hc-back]')) { show(false); return; }
    if (e.target.closest('[data-hc-to-hist]')) { show(false, () => setView('hist')); return; }   // 문의를 보낸 뒤 [내 문의 내역 보기]
    if (e.target.closest('[data-hc-home]')) { if (pushed) history.back(); else goHome(true); return; }   // 모바일 ‹ 도움말
    if (e.target.closest('[data-hc-me]')) enter(() => setView('hist'), '.hc__top--hist .hc__tt');   // 모바일 회색 칸 '내 문의 내역'
  });

  /* 모바일 (시안 A): 첫 화면 ↔ 주제 화면 · 내 문의 내역 — 마이페이지 칸 바꿀 때와 같은 움직임 · 휴대폰 '뒤로' = 첫 화면 */
  let pushed = false;
  let slides = [];
  const keepTop = () => {   // 화면을 바꾼 뒤 칸 맨 위가 화면 위로 올라가 있으면 맨 위로
    const gnb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gnb-h')) || 0;
    const y = hub.getBoundingClientRect().top + window.scrollY - gnb - 16;
    if (window.scrollY > y) window.scrollTo(0, Math.max(0, y));
  };
  const slide = (apply, d, focusSel) => {
    slides.forEach((a) => a.cancel());
    slides = [];
    const done = () => {
      apply();
      keepTop();
      const f = focusSel && hub.querySelector(focusSel);
      if (f) f.focus({ preventScroll: true });
    };
    if (calm() || !hub.animate) { done(); return; }
    const out = hub.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-d * 28}px)` }],
      { duration: 200, easing: 'ease-in', fill: 'forwards' });
    slides = [out];
    out.finished.then(() => {
      done();
      out.cancel();
      slides = [hub.animate([{ opacity: 0, transform: `translateX(${d * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 480, easing: EASE })];
    }, () => { /* 중간에 다시 눌러 취소됨 */ });
  };
  const enter = (apply, focusSel) => {
    slide(apply, 1, focusSel);
    if (!pushed) { try { history.pushState({ hcSub: 1 }, ''); pushed = true; } catch (e) { /* 그대로 */ } }
  };
  const goHome = (anim) => {
    const apply = () => { hub.classList.remove('is-topic'); setView('help'); };
    if (anim) slide(apply, -1, '.hc__tab[data-topic="' + current + '"]'); else apply();
  };
  function openTopic(k) {
    enter(() => { current = k; renderPane(); hub.classList.add('is-topic'); }, '.hc__tt');
  }
  if (LIST) {
    window.addEventListener('popstate', () => {
      if (!pushed) return;
      pushed = false;
      if (root.classList.contains('is-form')) show(false, () => goHome(false));
      else goHome(true);
    });
  }

  /* 회원 = [도움말 · 내 문의 내역] 글자 탭 (inquiry.js 가 회원이면 hist.hidden = false · 답변 대기 수 = hist.dataset.wait) */
  let view = 'help';
  const setView = (v, anim, focus) => {
    if (v === 'hist' && (!hist || hist.hidden)) v = 'help';
    const changed = v !== view;
    view = v;
    hub.classList.toggle('is-hist', v === 'hist');
    if (views) views.querySelectorAll('[data-hc-view]').forEach((b) => {
      const on = b.dataset.hcView === v;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus({ preventScroll: true });
    });
    if (changed && anim) fadeIn(v === 'hist' ? hist : hub.querySelector('.hc__body'), 8);
  };
  if (views) {
    views.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hc-view]');
      if (b) setView(b.dataset.hcView, true);
    });
    views.addEventListener('keydown', (e) => {
      const to = { ArrowRight: 'hist', ArrowDown: 'hist', End: 'hist', ArrowLeft: 'help', ArrowUp: 'help', Home: 'help' }[e.key];
      if (!to) return;
      e.preventDefault();
      setView(to, true, true);
    });
  }
  const syncHist = () => {
    const member = Boolean(hist && !hist.hidden);
    if (views) views.hidden = !member;
    if (links) links.hidden = member;
    if (!member && view !== 'help') setView('help');
    const n = Number(hist && hist.dataset.wait) || 0;
    if (waitEl) {
      waitEl.hidden = !member || !n;
      waitEl.textContent = '';
      waitEl.append(el('span', 'hc__wait-l', `${t('inqWaiting')} `), String(n));
    }
    if (LIST) {   // 모바일 회색 칸: 회원 = 내 문의 내역 (답변 대기 N) · 비회원 = 비회원 주문 조회
      meBtn.hidden = !member;
      meLink.hidden = member;
      meBtn.querySelector('.hc__me-l').textContent = t('inqHistory');
      const w = meBtn.querySelector('.hc__me-wait');
      w.hidden = !n;
      w.textContent = `${t('inqWaiting')} ${n}`;
      meLink.querySelector('.hc__me-l').textContent = t('olkGuestLink');
      histTitle.textContent = t('inqHistory');
      histBack.querySelector('span').textContent = t('hcHelp');
      askAll.textContent = t('footInquiry');
    }
  };
  let meBtn, meLink, histTitle, histBack, askAll;
  if (LIST) {
    hub.classList.add('is-list');
    const me = el('div', 'hc__me');
    meBtn = el('button', 'hc__me-row');
    meBtn.type = 'button';
    meBtn.dataset.hcMe = '';
    meBtn.append(el('span', 'hc__me-l'), el('span', 'hc__me-wait'));
    meBtn.insertAdjacentHTML('beforeend', CHEV);
    meLink = el('a', 'hc__me-row');
    meLink.href = '/order/';
    meLink.append(el('span', 'hc__me-l'));
    meLink.insertAdjacentHTML('beforeend', CHEV);
    me.append(meBtn, meLink);
    hub.querySelector('.hc__head').after(me);
    const all = el('div', 'hc__askall');
    askAll = el('button', 'btn-buy');
    askAll.type = 'button';
    askAll.dataset.hcAskTopic = '';
    all.append(askAll);
    nav.after(all);
    if (hist) {   // 내 문의 내역 화면 맨 위: ‹ 도움말 · 내 문의 내역 (문의 하나를 열면 숨김 — 그 안의 ‹ 목록으로)
      const top = el('div', 'hc__top hc__top--hist');
      histBack = el('button', 'hc__home');
      histBack.type = 'button';
      histBack.dataset.hcHome = '';
      histBack.innerHTML = BACK;
      histBack.append(el('span'));
      histTitle = el('h3', 'hc__tt');
      histTitle.tabIndex = -1;
      top.append(histBack, histTitle);
      hist.prepend(top);
    } else {
      histBack = el('button');
      histBack.append(el('span'));
      histTitle = el('span');
    }
  }
  if (hist) new MutationObserver(syncHist).observe(hist, { attributes: true, attributeFilter: ['hidden', 'data-wait'] });
  syncHist();

  /* 고객센터 줄 (layout.js 가 data-biz 칸을 채운 뒤): 전화번호는 누르면 전화 · 이메일은 누르면 메일 쓰기 */
  const linkUp = (sel, href) => {
    const box = root.querySelector(sel);
    const v = box && box.querySelector('[data-biz]');
    if (!v || !v.textContent.trim() || box.querySelector('a')) return;
    const a = el('a');
    a.href = href(v.textContent.trim());
    while (box.firstChild) a.append(box.firstChild);
    box.append(a);
  };
  linkUp('.hc__tel', (x) => `tel:${x.replace(/[^\d+]/g, '')}`);
  linkUp('.hc__mail', (x) => `mailto:${x}`);

  /* 주문 · 상품 화면에서 ?order= · ?topic= · ?product= 로 오면 바로 양식 */
  const qs = new URLSearchParams(location.search);
  if (qs.get('order') || qs.get('topic') || qs.get('product')) root.classList.add('is-form');

  renderNav();
  renderPane();
  PM.onLang(() => { renderNav(); renderPane(); syncHist(); });
})();
