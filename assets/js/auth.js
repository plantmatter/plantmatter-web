/* PLANT MATTER — 로그인 (Supabase Auth)
   PLANT MATTER 앱(plantmatter/plantmatter-app)과 같은 Supabase 프로젝트·같은 계정을 씁니다
   → 앱에서 이메일로 가입한 계정으로 웹에 로그인되고, 웹에서 가입한 계정으로 앱에도 로그인됩니다.
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.

   ▸ CONFIG 에는 앱의 .env 와 같은 값(Project URL · Publishable key)만 넣습니다.
     service_role 키나 시크릿 키는 절대 넣지 마세요 (사이트 파일은 누구나 볼 수 있습니다).
   ▸ 가입 확인 · 비밀번호 재설정은 앱처럼 메일로 받은 6자리 코드를 입력하는 방식입니다
     (Supabase 메일 템플릿이 링크 대신 {{ .Token }} 코드를 보냄 — 앱 README 1-5).
   ▸ 회원 정보(이름·휴대폰·배송지·동의 기록)는 shop_customers 테이블에 본인만 읽을 수 있게 저장됩니다
     → supabase/web01_shop_customers.sql 을 같은 프로젝트의 SQL Editor 에서 한 번 실행해야 합니다. */
(() => {
  const CONFIG = {
    url: 'https://qssrtzvipwvxcfszxomo.supabase.co',
    key: 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu',
  };

  let client = null;
  try {
    if (window.supabase && window.supabase.createClient) {
      client = window.supabase.createClient(CONFIG.url, CONFIG.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'pm-web-auth' },
      });
    }
  } catch (e) { console.error(e); }

  let user = null;
  const listeners = [];
  const emit = () => listeners.forEach((fn) => { try { fn(user); } catch (e) { console.error(e); } });
  const setUser = (next) => {
    const changed = (next && next.id) !== (user && user.id);
    user = next;
    if (changed) emit();
  };

  const ready = (async () => {
    if (!client) return null;
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      user = (data.session && data.session.user) || null;
    } catch (e) {
      console.warn('auth session', e);
      user = null;
    }
    client.auth.onAuthStateChange((event, session) => setUser((session && session.user) || null));
    return user;
  })();

  const cleanAddress = (a) => ({
    label: String(a.label || '').trim().slice(0, 20),
    name: String(a.name || '').trim().slice(0, 40),
    phone: String(a.phone || '').replace(/\D/g, '').slice(0, 15),
    zip: String(a.zip || '').replace(/\D/g, '').slice(0, 5),
    addr: String(a.addr || '').trim().slice(0, 120),
    addr2: String(a.addr2 || '').trim().slice(0, 80),
  });
  /* 네이버 · 카카오 · 구글 (사장님 지시 2027-01-02) — 카카오 · 구글은 Supabase 에 들어 있는 것, 네이버는 Supabase '사용자 지정(custom)' OIDC 로 등록한 것
     갔다가 돌아오는 동안만 쓰는 확인 값(PKCE)은 따로 둔 클라이언트(pm-oauth)에 담아 메일 코드 가입 · 비밀번호 찾기와 섞이지 않게 하고, 돌아오면 바로 지움 */
  const SOCIAL = { naver: 'custom:naver', kakao: 'kakao', google: 'google' };
  const SOCIAL_KEY = 'pm-oauth';
  const NAVER_PROFILE = `${CONFIG.url}/functions/v1/naver-profile`;
  const NAVER_FILL = 'pm-naver-fill';   // 받은 이름 · 번호 — 가입을 마치기 전에 새로고침하거나 다른 화면에 다녀와도 그대로 채우려고 이 창에만 잠깐 둠 (sessionStorage · 가입하거나 로그아웃하면 지움)
  const forgetFill = () => { try { sessionStorage.removeItem(NAVER_FILL); } catch (e) { /* 없음 */ } };
  let naverToken = '';   // 방금 네이버로 로그인하며 받은 접근 토큰 — 가입 화면을 채울 때 한 번 쓰고 버림 (기기에 저장하지 않음)
  const socialClient = () => window.supabase.createClient(CONFIG.url, CONFIG.key, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey: SOCIAL_KEY },
  });
  /* 구글은 Supabase 를 거치지 않고 우리 주소(/account/)로 바로 돌아옴 (사장님 지시 2027-01-02 — 거치면 구글 화면에 'qssr….supabase.co(으)로 이동'이 보임)
     구글이 준 확인서(id_token)를 주소의 # 뒤로 받아 signInWithIdToken 으로 로그인 · 계정과 이어지는 규칙은 예전과 같음
     id = 구글 클라이언트 ID (구글 로그인 주소에 그대로 보이는 공개 값 · 시크릿 아님) · on: true = 모두 / 'test' = ?social=test 에서만 (나머지는 예전 방식)
     hosts 의 https://…/account/ 두 주소가 구글 콘솔 '승인된 리디렉션 URI' 에 있어야 함 */
  const GOOGLE = { id: '445479592768-uucd8mk8lk6fttnmh6iir75683i9lho9.apps.googleusercontent.com', hosts: ['plantmatter.kr', 'm.plantmatter.kr'], back: '/account/', on: true };
  const GOOGLE_KEY = `${SOCIAL_KEY}-google`;
  const testing = () => new URLSearchParams(location.search).get('social') === 'test';   // 시험 주소 /account/?social=test
  const googleDirect = () => GOOGLE.hosts.includes(location.hostname) && Boolean(window.crypto && crypto.subtle)
    && (GOOGLE.on === true || (GOOGLE.on === 'test' && testing()));
  const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const randomHex = () => hex(crypto.getRandomValues(new Uint8Array(32)));
  const clearSocial = () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith(SOCIAL_KEY)).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* 저장소를 못 쓰면 남은 것도 없음 */ }
  };
  const providers = () => {
    const m = (user && user.app_metadata) || {};
    return Array.isArray(m.providers) && m.providers.length ? m.providers : [m.provider].filter(Boolean);
  };

  const need = () => { if (!client) throw Object.assign(new Error('network'), { code: 'network' }); return client; };

  const api = {
    ready,
    available: () => Boolean(client),
    client: () => client,   // 관리자 페이지(assets/js/admin.js)가 제품 · 문의 표를 직접 읽고 씀 (권한은 서버 RLS 가 확인)
    /* 관리자인지 (앱과 같은 관리자 명단 public.app_admins — supabase/web08) */
    async isAdmin() {
      if (!user || !client) return false;
      const { data, error } = await client.rpc('is_app_admin');
      return !error && data === true;
    },
    user: () => user,
    onChange: (fn) => listeners.push(fn),
    /* 로그인 토큰 (주문을 회원 주문으로 저장할 때 결제 서버에 함께 보냄) */
    async accessToken() {
      if (!client) return null;
      try { const { data } = await client.auth.getSession(); return (data.session && data.session.access_token) || null; } catch (e) { return null; }
    },

    async signIn(email, password) {
      const { data, error } = await need().auth.signInWithPassword({ email, password });
      if (error) throw error;
      setUser(data.user);
      return user;
    },
    /* 간편 로그인: 그 회사 로그인 화면으로 → 끝나면 redirectTo 로 돌아옴 (주소의 code 를 socialFinish 로) */
    async socialStart(p, redirectTo) {
      need();
      if (p === 'google' && googleDirect()) {
        const nonce = randomHex();
        const state = randomHex();
        localStorage.setItem(GOOGLE_KEY, JSON.stringify({ nonce, state, to: redirectTo }));
        location.href = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
          client_id: GOOGLE.id,
          redirect_uri: location.origin + GOOGLE.back,
          response_type: 'id_token',
          scope: 'openid email profile',
          nonce: hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce))),   // 확인서에는 이 값이 적혀 오고, Supabase 가 원래 값과 맞춰 봄
          state,
          prompt: 'select_account',   // 어느 계정인지 늘 고르게
        })}`;
        return;
      }
      const ask = p === 'google' ? { prompt: 'select_account' }   // 구글: 어느 계정인지 늘 고르게
        : p === 'naver' && testing() ? { auth_type: 'reprompt' } : null;   // 네이버 시험 주소: 이미 연결한 계정도 정보 제공 동의 화면을 다시 (항목을 바꾼 뒤 확인 · 검수 캡처용 — 손님에게는 처음 한 번만)
      const { data, error } = await socialClient().auth.signInWithOAuth({
        provider: SOCIAL[p],
        options: { redirectTo, skipBrowserRedirect: true, ...(ask ? { queryParams: ask } : {}) },
      });
      if (error) throw error;
      location.href = data.url;
    },
    async socialFinish(code, from) {
      const c = need();
      try {
        const r = await socialClient().auth.exchangeCodeForSession(code);
        if (r.error) throw r.error;
        const { access_token, refresh_token, provider_token } = r.data.session;
        naverToken = (from === 'naver' && provider_token) || '';   // setSession 이 화면을 바꾸기 전에
        const s = await c.auth.setSession({ access_token, refresh_token });
        if (s.error) throw s.error;
        setUser(s.data.user);
        return user;
      } finally { clearSocial(); }
    },
    /* 네이버로 처음 온 분의 이름 · 휴대폰 번호 (사장님 지시 2027-01-02) — 동의하지 않았거나 못 읽으면 빈 값 → 가입 화면에서 직접 넣음 · 서버 supabase/functions/naver-profile */
    async naverProfile() {
      const token = naverToken;
      naverToken = '';
      if (!token) {
        try { const p = JSON.parse(sessionStorage.getItem(NAVER_FILL)); return p && user && p.id === user.id ? p : {}; } catch (e) { return {}; }
      }
      try {
        const id = user.id;
        const r = await fetch(NAVER_PROFILE, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.key, Authorization: `Bearer ${await api.accessToken()}` }, body: JSON.stringify({ token }) });
        if (!r.ok) return {};
        const p = await r.json();
        try { sessionStorage.setItem(NAVER_FILL, JSON.stringify({ id, name: p.name, phone: p.phone })); } catch (e) { /* 못 쓰면 이번 화면에서만 */ }
        return p;
      } catch (e) { return {}; }
    },
    /* 구글에서 바로 돌아온 주소(/account/#state=…&id_token=… 또는 error=…)면 읽고 주소창은 바로 정리 — 우리가 보낸 요청(state)이 아니면 로그인하지 않음 */
    googleBack() {
      const h = new URLSearchParams(location.hash.slice(1));
      if (!h.get('state') || !(h.get('id_token') || h.get('error'))) return null;
      let sent = null;
      try { sent = JSON.parse(localStorage.getItem(GOOGLE_KEY)); } catch (e) { /* 없음 */ }
      clearSocial();
      const ok = Boolean(sent && sent.state === h.get('state'));
      const q = new URLSearchParams(ok ? new URL(sent.to, location.origin).search : '');   // 로그인 뒤 갈 곳(next)
      q.delete('sns');
      history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : ''));
      if (!ok) return { error: 'state', errorCode: '', text: '' };
      return h.get('id_token') ? { token: h.get('id_token'), nonce: sent.nonce } : { error: h.get('error'), errorCode: '', text: '' };
    },
    async googleFinish({ token, nonce }) {
      const { data, error } = await need().auth.signInWithIdToken({ provider: 'google', token, nonce });
      if (error) throw error;
      setUser(data.user);
      return user;
    },
    /* 간편 로그인으로만 쓰는 회원이면 그 이름('naver' · 'kakao' · 'google'), 이메일(앱 포함) · 애플 계정이 있으면 '' — 비밀번호가 없는 회원인지 볼 때도 */
    socialOnly() {
      const list = providers();
      if (!list.length || list.includes('email') || list.includes('apple')) return '';
      return Object.keys(SOCIAL).find((k) => list.includes(SOCIAL[k])) || '';
    },
    /* shop: { name, phone, zip, addr, addr2, marketing, terms, privacy, age14 } → 가입 직후 shop_customers 로 복사됨 (SQL 트리거)
       반환 confirm=true 이면 메일로 받은 코드를 verifySignup() 으로 확인해야 로그인됨 */
    async signUp(email, password, shop) {
      const { data, error } = await need().auth.signUp({ email, password, options: { data: { shop } } });
      if (error) throw error;
      /* 확인 메일을 쓰는 프로젝트에서 이미 가입된 메일이면 identities 가 빈 채로 옴 */
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw Object.assign(new Error('exists'), { code: 'user_already_exists' });
      }
      if (data.session) setUser(data.user);
      return { confirm: !data.session };
    },
    /* 가입 확인 코드 (앱과 같은 방식: 'email' → 안 되면 'signup') */
    async verifySignup(email, code) {
      const c = need();
      let r = await c.auth.verifyOtp({ email, token: code, type: 'email' });
      if (r.error) r = await c.auth.verifyOtp({ email, token: code, type: 'signup' });
      if (r.error) throw r.error;
      setUser(r.data.user);
    },
    async resendSignup(email) {
      const { error } = await need().auth.resend({ type: 'signup', email });
      if (error) throw error;
    },
    /* 비밀번호 찾기: 코드 받기 → 코드 확인 + 새 비밀번호 */
    async sendReset(email) {
      const { error } = await need().auth.resetPasswordForEmail(email);
      if (error) throw error;
    },
    async resetWithCode(email, code, password) {
      const c = need();
      const r = await c.auth.verifyOtp({ email, token: code, type: 'recovery' });
      if (r.error) throw r.error;
      const u = await c.auth.updateUser({ password });
      if (u.error) throw u.error;
      setUser(r.data.user);
    },
    async signOut() {
      forgetFill();
      const { error } = await need().auth.signOut();
      if (error) throw error;
      setUser(null);
    },
    async updatePassword(password) {
      const { error } = await need().auth.updateUser({ password });
      if (error) throw error;
    },
    async getCustomer() {
      if (!user) return null;
      const { data, error } = await need().from('shop_customers').select('*').eq('id', user.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async saveCustomer(c) {
      const { error } = await need().rpc('save_shop_customer', {
        p_name: c.name, p_phone: c.phone, p_zip: c.zip, p_addr: c.addr, p_addr2: c.addr2,
        p_marketing: Boolean(c.marketing),
        p_accept_terms: Boolean(c.terms), p_accept_privacy: Boolean(c.privacy), p_confirm_age: Boolean(c.age14),
      });
      if (error) throw error;
      forgetFill();
    },

    /* 이름 (회원 정보 · supabase/web45 — 본인인증한 계정은 서버가 그대로 둠) */
    async setRealName(v) {
      const { error } = await need().rpc('set_my_real_name', { p_real_name: v });
      if (error) throw error;
    },

    /* 기본 배송지 (배송지 이름 · 받는 분 · 연락처 · 주소) — 회원 아이디 · 휴대폰 번호는 그대로 (supabase/web25) */
    async saveDefaultAddress(a) {
      const { error } = await need().rpc('save_default_address', {
        p_label: a.label, p_name: a.name, p_phone: a.phone, p_zip: a.zip, p_addr: a.addr, p_addr2: a.addr2,
      });
      if (error) throw error;
    },

    /* 아이디를 쓸 수 있는지 (형식 + 다른 회원과 겹치지 않는지 — supabase/web04). 서버에 못 물어보면 null */
    async idAvailable(id) {
      const { data, error } = await need().rpc('shop_id_available', { p_id: id });
      if (error) return null;
      return data === true;
    },

    /* 추가 배송지 (기본 배송지 외에 2곳까지 — supabase/web03) */
    async listAddresses() {
      if (!user) return [];
      const { data, error } = await need().from('shop_addresses').select('*').order('created_at', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async addAddress(a) {
      const { error } = await need().from('shop_addresses').insert({ user_id: user.id, ...cleanAddress(a) });
      if (error) throw error;
    },
    async updateAddress(id, a) {
      const { error } = await need().from('shop_addresses').update(cleanAddress(a)).eq('id', id);
      if (error) throw error;
    },
    async deleteAddress(id) {
      const { error } = await need().from('shop_addresses').delete().eq('id', id);
      if (error) throw error;
    },

    /* 오류 → 화면 문구 키 (assets/js/i18n.js) */
    errorKey(err) {
      const code = String((err && (err.code || err.error_code)) || '');
      const msg = String((err && err.message) || err || '');
      if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'errLogin';
      if (code === 'user_banned' || /user is banned/i.test(msg)) return 'errBanned';   /* 관리자가 이용 정지한 계정 (supabase/web29) */
      if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) return 'errNotConfirmed';
      if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) return 'errExists';
      if (code === 'otp_expired' || code === 'otp_invalid' || /token has expired|otp|invalid.*token/i.test(msg)) return 'errCode';
      if (code === 'weak_password' || /password should/i.test(msg)) return 'errWeakPw';
      if (code === 'same_password') return 'errSamePw';
      if (/rate_limit|over_.*limit/.test(code) || /rate limit|security purposes/i.test(msg)) return 'errRate';
      if (/consent required/i.test(msg)) return 'errAgree';
      if (/name_locked/.test(msg)) return 'errNameLocked';
      if (/id_taken|shop_customers_id_unique/.test(msg)) return 'errIdTaken';
      if (/id_invalid/.test(msg)) return 'errIdFormat';
      if (/phone_taken|shop_customers_phone_one/.test(msg)) return 'errPhoneTaken';   /* 휴대폰 번호 하나당 한 계정 (supabase/web45) */
      if (/phone_required/.test(msg)) return 'errPhone';   /* 휴대폰 번호 필수 (supabase/web50) */
      if (/signup_closed/.test(msg)) return 'errSignupClosed';   /* 정식 오픈 전 (supabase/web49) */
      if (/name_required/.test(msg)) return 'errRealName';
      if (/address_limit/.test(msg)) return 'addrLimit';
      if (code === '42P01' || code === 'PGRST202' || code === 'PGRST205' || /shop_customers|shop_addresses|save_shop_customer|schema cache/i.test(msg)) return 'errSetup';
      if (code === 'network' || /failed to fetch|network|load failed/i.test(msg)) return 'errNetwork';
      return '';
    },
  };
  window.PM_AUTH = api;
})();
