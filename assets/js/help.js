/* PLANT MATTER — 고객센터 첫 화면 = 시안 1 '도움말 먼저' (사장님 지시 2026-12-23) · CONTACT › Customer Support
   ▸ '무엇을 도와드릴까요?' + 주제 카드 여섯 개 → 누르면 그 주제의 자주 묻는 답 → [주제 1:1 문의하기] 로 양식 (유형이 채워짐)
     위 바로가기: 주문 조회 · 배송 · 교환 · 환불 안내 · 1:1 문의하기(유형 없이 양식) · 내 문의 내역(회원 · 있을 때만) · 아래: 고객센터 전화 · 이메일 (layout.js BIZ)
   ▸ 양식으로 갈 때 · 돌아올 때 = 마이페이지 칸 바꿀 때와 같은 움직임 (움직임 줄이기 설정이면 바로) · '도움말로 돌아가기'는 쓰던 내용을 그대로 둠
   ▸ 주소에 ?order= · ?topic= · ?product= 가 있으면(주문 · 상품 화면에서 옴) 처음부터 양식
   ▸ 답의 규정 글(발송 · 방문 수령 · 주문 취소 · 교환 · 반품 · 환불)은 i18n pol* 을 그대로 씀 → 규정을 바꾸면 상품 화면 · 안내 페이지와 함께 바뀜
     배송비 = shop.js config (shippingFee · freeShippingOver) · 적립률 1% = account.js · checkout.js POINT_RATE 와 같게 (적립률을 바꾸면 여기 글도)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const root = document.querySelector('[data-inq]');
  const hub = root && root.querySelector('[data-hc]');
  if (!PM || !hub) return;
  const { t } = PM;
  const stage = root.querySelector('[data-hc-stage]');
  const grid = hub.querySelector('[data-hc-grid]');
  const openEl = hub.querySelector('[data-hc-open]');
  const form = root.querySelector('[data-inq-form]');
  const hist = root.querySelector('[data-inq-history]');
  const histBtn = hub.querySelector('[data-hc-hist]');
  const TOPICS = ['order', 'shipping', 'return', 'product', 'member', 'etc'];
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

  /* 주제별 설명 · 자주 묻는 답 — [질문, 답, [링크 글, 주소] …] */
  const DATA = {
    ko: {
      noAnswer: '원하는 답이 없나요?',
      ask: (x) => `${x} 1:1 문의하기`,
      order: ['결제 수단 · 주문 취소 · 영수증', [
        ['어떤 결제 수단을 쓸 수 있나요?', '신용 · 체크카드, 실시간 계좌이체, 무통장입금(가상계좌)으로 결제할 수 있습니다. 회원은 적립금도 함께 쓸 수 있습니다.'],
        ['주문을 취소하고 싶어요.', () => t('polCancelText'), [() => t('footOrders'), '/order/']],
        ['영수증은 어디서 받나요?', '결제가 끝나면 주문 내역과 결제 금액이 담긴 구매 영수증을 이메일로 보내 드립니다.'],
      ]],
      shipping: ['발송 일정 · 배송비 · 송장번호 · 방문 수령', [
        ['언제 발송되나요?', () => t('polShipPlant')],
        ['배송비는 얼마인가요?', shipText],
        ['송장번호는 어디서 보나요?', () => `발송되면 송장번호를 이메일로 알려 드리고, 회원은 마이페이지 › ${t('myNavOrders')}, 비회원은 주문 조회에서도 볼 수 있습니다.`, [() => t('footOrders'), '/order/']],
        ['직접 받으러 갈 수 있나요?', () => t('polPickup')],
      ]],
      return: ['파손 · 시듦 · 반품 · 환불', [
        ['식물이 상하거나 깨져서 왔어요.', () => t('polReturnPlant')],
        ['화분 등 제품을 반품하고 싶어요.', () => t('polReturnGoods')],
        ['환불은 언제 되나요?', () => t('polRefundText'), [() => t('hcGuide'), '/guide/']],
      ]],
      product: ['동일 개체 · 재입고 · 가격 문의', [
        ['사진 속 식물이 그대로 오나요?', () => `상품 화면에 '${t('exactShip')}'이 표시된 상품은 사진 속 개체 그대로 보내 드립니다.`],
        ['품절된 상품은 다시 들어오나요?', () => `품절 상품 화면의 [${t('rsBtn')}]을 누르시면 다시 입고될 때마다 이메일로 알려 드립니다.`],
        ['가격이 보이지 않는 상품이 있어요.', () => `가격 대신 [${t('askBtn')}]가 보이는 상품은 문의를 남겨 주시면 가격을 안내해 드립니다.`],
      ]],
      member: ['적립금 · 비밀번호 · 회원 탈퇴', [
        ['적립금은 어떻게 쌓이고 쓰나요?', '회원 주문이 배송 완료되면 상품 금액의 1%가 적립되고, 결제할 때 1원 단위로 바로 쓸 수 있습니다.'],
        ['비밀번호를 잊었어요.', () => `로그인 화면의 '${t('forgotPw')}'에서 이메일로 받은 코드로 새 비밀번호를 정할 수 있습니다.`, [() => t('forgotPw'), '/account/reset/']],
        ['회원 탈퇴는 어디서 하나요?', () => `마이페이지 › ${t('accInfo')} 맨 아래 '${t('withdraw')}'에서 할 수 있습니다.`],
      ]],
      etc: ['도매 · 협업 · 행사 · 그 밖의 문의', [
        ['도매 · 협업 문의는 어디에 하나요?', 'CONTACT 의 B2B · COLLAB 탭에서 남겨 주세요.', ['B2B', '/contact/?c=b2b'], ['COLLAB', '/contact/?c=collab']],
        ['행사 소식은 어디서 보나요?', '상단 MATTER 메뉴에서 행사 · 전시 소식을 보실 수 있습니다.', ['MATTER', '/matter/']],
      ]],
    },
    en: {
      noAnswer: "Didn't find your answer?",
      ask: (x) => `Ask about ${x}`,
      order: ['Payment · cancellation · receipts', [
        ['Which payment methods can I use?', 'You can pay by credit or debit card, real-time bank transfer, or bank deposit (virtual account). Members can also use their points.'],
        ['I want to cancel my order.', () => t('polCancelText'), [() => t('footOrders'), '/order/']],
        ['Where do I get a receipt?', 'Once payment is complete, we email you a purchase receipt with your order details and the amount paid.'],
      ]],
      shipping: ['Dispatch · shipping fee · tracking · pickup', [
        ['When will my order ship?', () => t('polShipPlant')],
        ['How much is shipping?', shipText],
        ['Where can I find my tracking number?', () => `We email you the tracking number when your order ships. Members can also see it in My Page › ${t('myNavOrders')}, and guests in Order lookup.`, [() => t('footOrders'), '/order/']],
        ['Can I pick up my order in person?', () => t('polPickup')],
      ]],
      return: ['Damage · wilting · returns · refunds', [
        ['My plant arrived damaged or wilted.', () => t('polReturnPlant')],
        ['I want to return a pot or other product.', () => t('polReturnGoods')],
        ['When will I get my refund?', () => t('polRefundText'), [() => t('hcGuide'), '/guide/']],
      ]],
      product: ['Exact specimen · restock · price', [
        ['Will I receive the exact plant in the photos?', () => `Products marked “${t('exactShip')}” are shipped as the exact specimen shown in the photos.`],
        ['Will sold-out items come back?', () => `Tap [${t('rsBtn')}] on a sold-out product and we will email you each time it is back in stock.`],
        ['Some products show no price.', () => `For products showing [${t('askBtn')}] instead of a price, send us an inquiry and we will tell you the price.`],
      ]],
      member: ['Points · password · account deletion', [
        ['How do points work?', 'When a member order is delivered, 1% of the product amount is added as points, which you can use right away at checkout.'],
        ['I forgot my password.', () => `Use “${t('forgotPw')}” on the login screen — we email you a code to set a new password.`, [() => t('forgotPw'), '/account/reset/']],
        ['How do I delete my account?', () => `Go to My Page › ${t('accInfo')} and use “${t('withdraw')}” at the bottom.`],
      ]],
      etc: ['Wholesale · collaboration · events · other', [
        ['Where do I send wholesale or collaboration inquiries?', 'Please use the B2B or COLLAB tab in CONTACT.', ['B2B', '/contact/?c=b2b'], ['COLLAB', '/contact/?c=collab']],
        ['Where can I see event news?', 'See the MATTER menu at the top for events and exhibitions.', ['MATTER', '/matter/']],
      ]],
    },
    ja: {
      noAnswer: 'お探しの答えが見つかりませんか？',
      ask: (x) => `${x}について問い合わせる`,
      order: ['決済方法・注文キャンセル・領収書', [
        ['どの決済方法が使えますか？', 'クレジット・デビットカード、リアルタイム口座振替、銀行振込(仮想口座)でお支払いいただけます。会員の方はポイントも併用できます。'],
        ['注文をキャンセルしたいです。', () => t('polCancelText'), [() => t('footOrders'), '/order/']],
        ['領収書はどこで受け取れますか？', '決済が完了すると、ご注文内容とお支払い金額を記載した購入領収書をメールでお送りします。'],
      ]],
      shipping: ['発送日程・送料・追跡番号・店頭受取', [
        ['いつ発送されますか？', () => t('polShipPlant')],
        ['送料はいくらですか？', shipText],
        ['追跡番号はどこで確認できますか？', () => `発送時に追跡番号をメールでお知らせします。会員の方はマイページ › ${t('myNavOrders')}、非会員の方は注文照会でも確認できます。`, [() => t('footOrders'), '/order/']],
        ['直接受け取りに行けますか？', () => t('polPickup')],
      ]],
      return: ['破損・しおれ・返品・返金', [
        ['植物が傷んだ状態・破損した状態で届きました。', () => t('polReturnPlant')],
        ['鉢などの商品を返品したいです。', () => t('polReturnGoods')],
        ['返金はいつになりますか？', () => t('polRefundText'), [() => t('hcGuide'), '/guide/']],
      ]],
      product: ['同一個体・再入荷・価格', [
        ['写真の植物がそのまま届きますか？', () => `「${t('exactShip')}」と表示された商品は、写真の個体をそのままお送りします。`],
        ['品切れの商品は再入荷しますか？', () => `品切れ商品ページの［${t('rsBtn')}］を押すと、再入荷のたびにメールでお知らせします。`],
        ['価格が表示されていない商品があります。', () => `価格の代わりに［${t('askBtn')}］が表示されている商品は、お問い合わせいただければ価格をご案内します。`],
      ]],
      member: ['ポイント・パスワード・退会', [
        ['ポイントはどのように貯まり、使えますか？', '会員のご注文が配達完了になると商品金額の1%がポイントとして付与され、決済時にすぐお使いいただけます。'],
        ['パスワードを忘れました。', () => `ログイン画面の「${t('forgotPw')}」から、メールで届くコードで新しいパスワードを設定できます。`, [() => t('forgotPw'), '/account/reset/']],
        ['退会はどこでできますか？', () => `マイページ › ${t('accInfo')} の一番下「${t('withdraw')}」から手続きできます。`],
      ]],
      etc: ['卸売・コラボ・イベント・その他', [
        ['卸売・コラボのお問い合わせはどこからですか？', 'CONTACT の B2B・COLLAB タブからお送りください。', ['B2B', '/contact/?c=b2b'], ['COLLAB', '/contact/?c=collab']],
        ['イベント情報はどこで見られますか？', '上部の MATTER メニューでイベント・展示のお知らせをご覧いただけます。', ['MATTER', '/matter/']],
      ]],
    },
  };
  const val = (v) => (typeof v === 'function' ? v() : v);
  const topicName = (k) => t(`inqT_${k}`);
  let current = '';

  /* 주제 카드 */
  const renderGrid = () => {
    const D = DATA[lang()];
    grid.textContent = '';
    TOPICS.forEach((k) => {
      const b = el('button', `hc__t${k === current ? ' is-on' : ''}`);
      b.type = 'button';
      b.dataset.topic = k;
      b.setAttribute('aria-expanded', String(k === current));
      b.append(el('b', '', topicName(k)), el('span', '', D[k][0]));
      grid.append(b);
    });
  };
  /* 고른 주제의 자주 묻는 답 + [주제 1:1 문의하기] */
  const renderOpen = () => {
    openEl.textContent = '';
    openEl.hidden = !current;
    if (!current) return;
    const D = DATA[lang()];
    openEl.append(el('h3', 'hc__open-t', topicName(current)));
    const dl = el('dl', 'hc__qa');
    D[current][1].forEach(([q, a, ...links]) => {
      const row = el('div');
      const dd = el('dd', '', val(a));
      links.forEach(([label, href]) => {
        const link = el('a', 'hc__link', `${val(label)} →`);
        link.href = href;
        dd.append(' ', link);
      });
      row.append(el('dt', '', q), dd);
      dl.append(row);
    });
    const ask = el('div', 'hc__ask');
    const btn = el('button', 'btn-buy', D.ask(topicName(current)));
    btn.type = 'button';
    btn.dataset.hcAskTopic = current;
    ask.append(el('span', '', D.noAnswer), btn);
    openEl.append(dl, ask);
  };
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-topic]');
    if (!b) return;
    current = current === b.dataset.topic ? '' : b.dataset.topic;   // 같은 카드를 다시 누르면 접음
    renderGrid();
    renderOpen();
    if (current) {
      const r = openEl.getBoundingClientRect();
      if (r.bottom > window.innerHeight) openEl.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'nearest' });
    }
  });

  /* 도움말 ↔ 양식 — 마이페이지 칸 바꿀 때와 같은 움직임 (나가는 쪽 .2초 · 들어오는 쪽 반대편에서) */
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
        { duration: 480, easing: 'cubic-bezier(.2, .7, .2, 1)' })];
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
    if (e.target.closest('[data-hc-ask]')) { openForm(''); return; }
    if (e.target.closest('[data-hc-back]')) { show(false); return; }
    if (e.target.closest('[data-hc-hist]')) hist.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  });

  /* '내 문의 내역' 바로가기 = 회원 문의 내역이 보일 때만 (inquiry.js 가 hist.hidden 을 정함) */
  const syncHist = () => { histBtn.hidden = !hist || hist.hidden; };
  if (hist) new MutationObserver(syncHist).observe(hist, { attributes: true, attributeFilter: ['hidden'] });
  syncHist();

  /* 고객센터 전화번호는 누르면 전화 (layout.js 가 data-biz 칸을 채운 뒤) */
  const phone = root.querySelector('.hc__contact [data-biz="phone"]');
  if (phone && phone.textContent.trim() && !phone.querySelector('a')) {
    const a = el('a', '', phone.textContent.trim());
    a.href = `tel:${phone.textContent.replace(/[^\d+]/g, '')}`;
    phone.textContent = '';
    phone.append(a);
  }

  /* 주문 · 상품 화면에서 ?order= · ?topic= · ?product= 로 오면 바로 양식 */
  const qs = new URLSearchParams(location.search);
  if (qs.get('order') || qs.get('topic') || qs.get('product')) root.classList.add('is-form');

  renderGrid();
  PM.onLang(() => { renderGrid(); renderOpen(); });
})();
