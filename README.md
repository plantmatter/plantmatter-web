# PLANT MATTER — 홈페이지 (PC / 모바일 분리)

| 사이트 | 폴더 | 주소 | GitHub 저장소 |
| --- | --- | --- | --- |
| PC | `plantmatter.kr/` | https://plantmatter.kr | `plantmatter/plantmatter-web` |
| 모바일 | `m.plantmatter.kr/` | https://m.plantmatter.kr | `plantmatter/plantmatter-mobile` |

- 휴대폰(아이폰·안드로이드 폰)으로 plantmatter.kr에 들어오면 → 자동으로 m.plantmatter.kr로 이동
- PC로 m.plantmatter.kr에 들어오면 → 자동으로 plantmatter.kr로 이동
- 아이패드·갤럭시탭 같은 태블릿은 PC 사이트를 봅니다
- 자동 이동은 실제 도메인에서만 동작합니다. `github.io` 주소나 내 컴퓨터에서 미리 볼 때는 이동하지 않습니다.

## 현재 구성 (홈 화면만)

- 상단 바: PLANT MATTER 워드마크 · PLANT / MATTER / COLLABORATION / CONTACT 탭 · 검색 / 내 정보 / 장바구니 아이콘
- 홈: 첫 칸 영상(소리 없이 반복, '자세히 보기' → MATTER) + 사진 4장이 6초마다 자동으로 넘어가는 슬라이드 (아래 가는 막대를 누르면 그 사진으로, 휴대폰은 손가락으로 밀어서 넘김)
  - 사진 바꾸기: `assets/img/hero/`의 `hero-1~4.jpg`와 `.webp`를 같은 이름으로 교체 (PC·모바일 두 저장소 모두)
  - 영상: `assets/video/hero-fern.mp4`(PC 1920×1080) · 모바일은 `hero-fern-m.mp4`(세로 2:3). 소리 없는 MP4(H.264), 몇 MB 이내로. 첫 장면 사진(`hero-video*.jpg`)이 로딩 중에 보임. 영상이 있는 칸에서만 재생되고 다른 칸에서는 멈춤
  - 넘어가는 간격: `assets/js/main.js`의 `SLIDE_INTERVAL` (밀리초, 기본 6000)
  - 휴대폰에서 사진의 어느 부분을 가운데 둘지: `index.html`의 각 사진 `--fx` 값 (0%=왼쪽, 100%=오른쪽)
- 아직 없는 페이지와 기능(탭, 내 정보, 장바구니, 검색 결과)은 누르면 “준비 중입니다” 안내가 뜹니다.

### 페이지가 생기면 연결하는 법

두 사이트의 `index.html` 모두에서 해당 링크를 찾아 바꿉니다.

```html
<a href="#" data-soon="PLANT">PLANT</a>
```

```html
<a href="/plant/">PLANT</a>
```

`href`에 실제 주소를 넣고 `data-soon="…"`을 지우면 됩니다.

## 공통 틀 (모든 페이지)

- 상단 바 · PLANT 메뉴 · 하단 · 검색창 · 언어 창은 `assets/js/layout.js` 한 파일에 있습니다. 여기만 고치면 모든 페이지에 반영됩니다.
- PLANT 하위 분류(이름 · 순서 · 메뉴 썸네일)는 `layout.js` 맨 위의 `CATEGORIES`에서 바꿉니다. 썸네일은 세로 3:4, `assets/img/menu/`에 올립니다.

## PLANT 목록 페이지 (/plant/)

- 주소: `/plant/` (전체), `/plant/?c=tropical` · `?c=orchid` · `?c=fern` · `?c=caudex`
- PC: PLANT에 마우스를 올리면 메뉴가 펼쳐지고, PLANT를 누르면 전체 목록으로 갑니다. 모바일: PLANT를 누르면 메뉴가 펼쳐지고, 맨 아래 VIEW ALL로 전체 목록에 갑니다.
- 분류 탭을 누르면 새로고침 없이 목록이 바뀌고 주소도 같이 바뀝니다(뒤로 가기 가능).

### 식물 등록하기

> **지금은 관리자 페이지(/admin/)에서 제품을 올리고 고칩니다.** 아래 products.js 는 예비 목록입니다.
>
> **가격 기준:** 제품을 올릴 때는 네이버 스마트스토어 **https://smartstore.naver.com/plant_matter** 의 판매가를 그대로 씁니다.
> 운영자가 따로 금액 정정을 요청한 경우에만 그 금액으로 바꿉니다. 스토어에 아직 없는 제품은 `price: null` ('가격 문의').

1. 사진을 도구로 정리합니다 — 흰 배경의 밝기·색감을 모든 사진이 같은 순백이 되도록 맞추고, **식물 크기와 위치를 '피커스 sp. 무룽 라야' 사진과 같은 비율로** 맞춰(흰 여백을 늘리거나 줄임) 세로 3:4(750×1000)로 저장합니다.
   ```bash
   python3 tools/prepare_product_photo.py 원본사진.jpg assets/img/products/new-plant.jpg
   ```
   (Python과 `pip install pillow numpy` 필요. 아래쪽 그라데이션은 사이트가 모든 사진에 똑같이 넣으므로 사진에는 넣지 않습니다.)
   화분째 찍은 사진도 화분·식물·그림자의 밝기와 결은 그대로 두고 바깥 배경만 순백으로 고릅니다(흰 화분이 날아가지 않음).
   특정 식물만 조금 크게/작게 보이게 하려면 끝에 `--size 1.15`(15% 크게) 또는 `--size 0.9`(10% 작게)를 붙입니다. 트리코카르파는 `--size 1.15`, 스페클리니아 그로비 #1·#2는 `--size 1.2`·`--size 1.07`로 만들었습니다.
2. `assets/js/products.js`에 한 묶음을 추가합니다 — 분류, 이름(한·영·일), 학명, 가격(원, 미정이면 `null` → "가격 문의"), 판매 상태(`available` / `soldout`), 사진 경로.
3. PC·모바일 두 저장소에 똑같이 올립니다.
- 지금 등록된 식물: 피커스 sp. ‘무룽 라야’ (₩22,000), 피커스 푼타타 Ficus punctata (₩60,000), 피커스 트리코카르파 Ficus trichocarpa (₩120,000), 스페클리니아 그로비 #1·#2 Specklinia grobyi (Orchid, 동일 상품 배송, 각 ₩110,000)

## 제품 상세 · 주문/결제

- 제품 상세: `/product/?id=식물id` (예: `/product/?id=ficus-trichocarpa`). 목록의 식물 사진·이름, 검색 결과를 누르면 이 페이지로 갑니다.
  - 왼쪽 큰 사진 · 오른쪽 이름 · 학명 · 가격 · 수량 · 총 금액 · 장바구니에 담기 / 구매하기 · 제품 정보, 맨 아래 경로(HOME / PLANT / 분류 / 이름) — 탬버린즈·무지개맨션 참고
  - `products.js`에 `images: ['…', '…']`(사진 여러 장), `desc: { ko, en, ja }`(설명), `stock`(최대 수량)을 넣으면 함께 보입니다.
- 주문/결제: `/checkout/?id=식물id&qty=수량` — 주문자 정보, 배송지(카카오 우편번호 찾기), 결제 수단(카드 · 실시간 계좌이체 · 가상계좌 → KG이니시스 결제창), 주문 금액 (바로 구매)
  - `/checkout/?from=cart` — 장바구니에 담긴 식물을 한 번에 주문 (주문명은 '첫 식물 외 n건')
- 장바구니: 상단 가방 아이콘을 누르면 오른쪽에서 열림 (탬버린즈 참고) — `assets/js/cart.js`
  - 목록 카드의 가방 버튼, 제품 상세의 **장바구니에 담기**로 담음 → 장바구니가 바로 열리고 아이콘에 개수 표시
  - 수량 변경(+/− 또는 숫자 직접 입력) · 삭제 · 합계 · 주문하기. 결제가 끝나면 주문한 식물은 장바구니에서 빠짐
  - 제품 상세·장바구니 수량은 숫자를 직접 입력할 수도 있음 (최대 `shop.js`의 `maxQty`, 지금 9개). 한 개체뿐인 식물(`stock: 1`)은 1개까지만 담기고 입력 칸 없음. 품절·가격 미정이 되면 장바구니에 표시만 되고 주문에서 빠짐
  - 지금은 그 기기·브라우저에만 저장됨 (`localStorage` 'pm-cart'). 회원 기기 간 동기화는 아직 없음
- 결제 결과: `/checkout/success/`, `/checkout/fail/` · PC 결제창 닫기: `/checkout/close/` (이니시스가 부름)
- 설정은 `assets/js/shop.js` 맨 위 (`payMethods`, `payUrl`, `shippingFee`, `freeShippingOver`, `maxQty`) — 비밀값은 없음

### 주문 · 결제 승인 (서버: Supabase Edge Function `shop-payment` · 결제대행: KG이니시스)

1. **결제하기**를 누르면 서버가 DB(`shop_products`)의 지금 가격 · 재고로 금액을 다시 계산하고 주문번호(`PM날짜…`)를 발급 → 주문을 `pending` 으로 저장
   (화면의 금액과 다르면 '가격이나 재고가 바뀌었습니다' 안내. 재고보다 많으면 주문 불가) · 결제창 서명도 서버가 만듦
2. 이니시스 결제창이 열림 — PC: 표준결제(화면 위에 뜸) · 휴대폰 · 태블릿: 이니시스 모바일 결제 페이지로 이동
3. 결제창이 끝나면 이니시스가 **서버로** 결과를 보냄 → 서버가 **재고를 잡고**(모자라면 승인하지 않아 결제되지 않음) 이니시스에 승인 요청
   → 주문번호 · 금액 확인 → 주문 `paid` → `/checkout/success/?orderId=…&k=…` 로 보냄 (k: 서버 서명 · 주문번호만으로는 남의 주문을 볼 수 없음)
   - 가상계좌는 `waiting`(입금 대기) + 입금 계좌 · 기한(3일) 안내. 입금되면 이니시스 입금 통보로 `paid` (아래 '실제 판매' 3번 설정 필요)
     · 통보 내용은 믿지 않고 서버가 이니시스 거래조회로 다시 확인 · 기한이 지난 미입금 주문은 다음 주문이 들어올 때 정리(취소 + 고객 메일)
   - 승인에 실패하면 잡았던 재고를 되돌리고 주문은 `failed` · 승인됐는데 금액이 다르거나 응답이 끊기면 자동으로 결제 취소(망취소)
4. 운영자에게 주문 알림 메일 (`ORDER_TO`, 없으면 `WHOLESALE_TO` = plantmatter.biz@gmail.com) · 관리자 페이지 **ORDERS** 탭에서 확인
5. 보낸 뒤 **[발송 처리 (송장번호 입력)]** → 택배사 고르기 · 송장번호 입력 → **[발송 완료 · 고객에게 알림]**
   → 주문이 '배송 중'으로 바뀌고 고객에게 택배사 · 송장번호 · [배송 조회] 링크가 담긴 메일. 마이페이지 주문 내역에도 [배송 조회]
   - 송장을 잘못 넣었으면 그 주문의 **[송장 수정]** (체크하면 고객에게 바뀐 송장으로 다시 알림)
   - 직접 배송(퀵 · 방문 전달)은 송장번호 없이 '직접 배송'
   - 택배사 목록 · 배송 조회 주소: `assets/js/shop.js` 의 `COURIERS` 와 함수의 `COURIERS` (두 곳 같게). 이 주소들은 택배사 사이트에 접속할 수 없는 곳에서 만들어서 **처음 발송할 때 [배송 조회]를 한 번 눌러 열리는지 확인**해 주세요

**취소 · 환불**: 고객은 마이페이지에서 취소(결제 확인 전 바로 · 뒤에는 요청), 운영자는 관리자 페이지 주문 카드의 **[주문 취소 (판매자)]**(사유 입력 → 이니시스 전액 취소 · 재고 되돌림 · 고객 메일)
- **이니시스 상점관리자에서 직접 취소하면 사이트에 알려 주는 통보가 없어** 주문 · 재고 · 고객 메일이 그대로 남음 → 취소는 사이트 관리자 페이지에서
- 입금이 끝난 가상계좌는 돌려줄 계좌가 필요해 자동 환불이 안 됨 → 고객에게 환불 계좌를 받아 이니시스 상점관리자에서 환불한 뒤 사이트에서 취소

**배송비**: 4,500원, 상품 합계 50,000원 이상이면 무료 (`assets/js/shop.js` 의 `shippingFee` · `freeShippingOver` = 함수의 `SHIPPING`, 세 곳 같게). 제품 상세 · 장바구니 · 주문/결제에 표시

**고객 메일** (주문자 이메일로, 주문할 때 고른 언어 한 · 영 · 일, 답장은 plantmatter.biz@gmail.com 으로)
- 주문 완료 · 입금 안내(가상계좌: 계좌 · 기한) · 입금 확인 · 발송 안내(송장 · 배송 조회) · 취소 안내(고객 취소 · 취소 요청 수락 · 판매자 취소 · 입금 기한 지남)
- 보낸 기록은 주문의 `mail_log` — 같은 메일은 두 번 가지 않음. 실패하면 관리자 주문 카드에 빨간 글씨 **고객 메일 실패**와 이유
- 표: `supabase/web23_order_tracking.sql` (택배사 · 송장번호 · 발송 시각 · 메일 기록, 적용함)
- 표 · 재고 함수: `supabase/web10_orders.sql` (주문은 서버만 저장, 회원은 자기 주문만, 관리자는 모두 보기)
- 함수 코드: `supabase/functions/shop-payment/index.ts` (배송비를 바꾸면 이 파일의 `SHIPPING` 도 같게 · 사업자 정보를 바꾸면 고객 메일 아래의 `BIZ` 도 같게)
- 배포: Management API `functions/deploy?slug=shop-payment`, `verify_jwt: false` (또는 `supabase functions deploy shop-payment --no-verify-jwt`)
  **사이트(PC · 모바일)와 함수는 함께 올림** — 화면과 서버가 주고받는 값(배송비 · 결제창 값)이 맞아야 주문이 됨
- **테스트 상점(INIpayTest)으로 받은 주문은 `test` 표시가 붙고 재고는 확인만 하고 줄이지 않습니다**

### 지금은 테스트 결제 모드

Supabase Secrets 에 이니시스 값이 없어서 서버가 **이니시스 공용 테스트 상점(`INIpayTest`)** 과 테스트 결제창(stgstdpay)을 씁니다.
결제 화면에 '테스트 결제 모드'가 보이고, 주문은 '테스트' 표시로 저장되며 알림 메일 제목에 [테스트]가 붙습니다.
- 테스트 상점이라도 실제 카드 정보를 넣으면 승인 문자가 올 수 있으니 **소액으로 시험하고, 끝나면 관리자 페이지 [주문 취소 (판매자)]로 취소**해 주세요
- 테스트 상점의 취소 · 거래조회 키는 이니시스 공개 샘플 값을 넣어 두었습니다(확인 못 함). 시험 때 취소가 '이니시스 결제 취소 실패'로 나오면 이 키 문제이니 알려 주세요

### 실제 판매를 시작하려면 (KG이니시스)

이미 된 것: 사업자등록 · 통신판매업 신고(제2026-성남분당B-1177호) · 하단 사업자 정보 · 이용약관(청약철회 · 환급) · 개인정보처리방침(결제대행 KG이니시스) · 결제 화면

1. **KG이니시스 전자결제 계약** (진행 중) — 계약한 결제 수단(신용카드 · 실시간 계좌이체 · 가상계좌)을 `assets/js/shop.js` 의 `payMethods` 에 맞춤 (PC · 모바일 둘 다)
   - PC(웹표준결제)와 모바일 결제를 모두 쓰므로 계약 때 둘 다 되는지 확인
   - 사이트 주소는 `https://plantmatter.kr` · `https://m.plantmatter.kr`
2. 계약이 끝나면 이니시스 가맹점관리자(https://iniweb.inicis.com)에서 아래 값을 확인해 **사장님이 직접** Supabase 대시보드 > Edge Functions > Secrets 에 넣음
   (https://supabase.com/dashboard/project/qssrtzvipwvxcfszxomo/functions/secrets · 채팅 · 사이트 · 저장소 어디에도 붙여 넣지 않음)
   - `INICIS_MID` : 상점아이디 (MID)
   - `INICIS_SIGNKEY` : 웹결제 signkey (상점정보 > 계약정보 > 부가정보)
   - `INICIS_API_KEY` : INIAPI key (상점정보 > 계약정보 > KEY 정보) — 취소(환불) · 거래조회
   - `INICIS_HASHKEY` : (모바일 금액위변조 HashKey를 받았으면) — 넣으면 모바일 결제창에 위변조 검증값이 붙음
   - 세 값(MID · signkey · INIAPI key)을 넣은 뒤부터 받은 주문은 실제 결제 · 실제 재고 차감 · '테스트' 표시가 빠짐. 사이트 파일은 바꿀 것 없음
3. **가상계좌를 쓰면** 가맹점관리자의 가상계좌 입금통보(노티) 주소에
   `https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment?pg=inicis&r=noti` 등록 (PC 결제분. 모바일은 결제할 때 서버가 이 주소를 함께 보냄)
4. 적은 금액으로 PC · 휴대폰에서 한 번씩 결제 → 관리자 페이지에서 발송 처리 → 마이페이지에서 확인 → 관리자 페이지 [주문 취소 (판매자)]로 취소(환불)까지 해 보기

## 로그인 · 회원 (/account/)

- **PLANT MATTER 앱(plantmatter/plantmatter-app)과 같은 Supabase 프로젝트·같은 계정**을 씁니다. 앱에서 이메일로 가입한 계정으로 웹에 로그인되고, 웹에서 가입한 계정으로 앱에도 로그인됩니다.
  - 연결 값(Project URL · Publishable key)은 `assets/js/auth.js` 맨 위 `CONFIG` — 앱의 `.env`(EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY)와 **같은 값**이어야 합니다. 시크릿·service_role 키는 절대 넣지 않습니다.
  - 가입 확인 · 비밀번호 찾기는 앱과 같이 **메일로 받은 6자리 코드**를 입력합니다 (앱 README 1-5의 메일 템플릿).
  - 앱에서 Apple로만 가입한 계정은 비밀번호가 없어서, 웹에서는 '비밀번호 찾기'로 비밀번호를 만든 뒤 로그인합니다.
  - 이름·휴대폰·배송지·동의 기록은 `shop_customers` 테이블에 저장되고 **본인만** 읽을 수 있습니다. 앱의 테이블은 건드리지 않습니다.
- 페이지: `/account/`(로그인 ↔ 마이페이지), `/account/signup/`(회원가입 → 코드 입력), `/account/reset/`(코드 + 새 비밀번호)
- 상단의 사람 아이콘 → `/account/`. 주문/결제에서 로그인하면 저장된 정보가 자동으로 채워집니다(비회원 주문도 가능).
- 파일: `assets/js/auth.js`(연결), `account.js`(화면), `form.js`(입력 검사), `postcode.js`(주소 찾기), `assets/vendor/supabase-2.118.0.js`(Supabase 라이브러리)

### 처음 한 번 해야 할 설정 (앱이 쓰는 Supabase 프로젝트에서)

1. **SQL Editor**에서 `supabase/web01_shop_customers.sql` 전체를 붙여 넣고 실행 → 회원 정보 테이블과 저장 기능이 생깁니다.
   이어서 `supabase/web02_name_change_limit.sql`도 실행 → 회원 이름 변경 제한(처음 정한 이름 제외, 2번까지는 바로, 그 뒤로는 마지막 변경 후 60일).
   그리고 `supabase/web03_shop_addresses.sql`도 실행 → 추가 배송지(기본 배송지 외 2곳, 본인만 보기·서버에서 2곳 제한).
   마지막으로 `supabase/web04_member_id_identity.sql` 실행 → '이름'이 '아이디'(2~20자, 겹치지 않게)로 바뀝니다.
   ▸ 회원 정보에서 **이름·주민등록번호는 받지 않습니다** (마이페이지에 칸 없음, 주문자 이름은 결제할 때 직접 입력). web04 가 만든 본인인증용 칸(real_name · birth_date · gender)은 쓰지 않아 비어 있습니다.
2. 메일 발송 서버(SMTP)와 코드 메일 템플릿은 앱 설정(앱 README 1-5, 1-6)을 그대로 함께 씁니다.

- 아직 없는 것: 회원 탈퇴(앱 계정도 함께 지워지므로 안내와 함께 따로 만들 예정), 주문 내역(결제 승인 서버 연결 후)

## 관리자 페이지 (/admin/) — 제품 · 재고 · 문의 관리

- 관리자 계정으로 로그인 → **마이페이지 아래 [관리자 페이지]** 또는 `/admin/` (검색엔진 비노출)
  - 관리자 = 앱과 같은 관리자 명단 `public.app_admins` (지금: plantmatter.biz@gmail.com). 앱의 MATTER 행사 · 매장 등록 권한도 같음
  - 관리자 추가: Supabase SQL Editor 에서
    `insert into public.app_admins (user_id) select id from auth.users where lower(email) = lower('이메일') on conflict do nothing;`
- **PRODUCTS**: 가격 · 재고 · 상태(판매 중 / 품절 / 숨김)를 고치고 그 줄의 [저장] → 사이트에 바로 반영
  - 재고 0 = SOLD OUT, 비우면 수량 관리 안 함, 재고가 있으면 한 번에 그 수까지만 구매 가능
  - ↑ ↓ 로 목록 순서, [편집] 으로 이름(한·영·일) · 구분(PLANT 분류 / COLLABORATION) · 학명 또는 모델명 · 동일 상품 배송 · 단색 배경 · 설명 · 사진
  - **+ 새 제품**: 사진은 세로 3:4(750×1000)로 가운데 기준 자동 맞춤만 됨 → 배경 정리 · 톤 보정은 `tools/prepare_product_photo.py` 로 한 사진을 올리기
  - 지우기 대신 '숨김'을 권장 (주문 기록과 맞추기 위해)
- **B2B · COLLAB**: 도매 문의 · 협업 제안 목록 (메일 발송 실패도 표시), 사업자등록증 열기(2분짜리 임시 링크), 지우기
- 데이터: Supabase `shop_products` 표 · `product-images` 공개 버킷 (`supabase/web08_admin_products.sql`)
  - 사이트는 이 표를 읽고(약 0.1~0.3초), 못 읽으면 `assets/js/products.js` 의 예비 목록을 씀
  - 권한은 서버(RLS)가 확인: 누구나 읽기(숨김 제외), 고치기 · 문의 보기는 관리자만
- **ORDERS**: 결제 확인 · 발송 처리(택배사 · 송장번호 → 고객 메일) · 송장 수정 · 배송 완료 · 취소 요청 수락/거부 · 고객 메일 기록 (위 '주문 · 결제 승인')
- 재고는 결제가 승인될 때 서버가 자동으로 줄이고, 취소되면 되돌림 (테스트 키 주문은 줄이지 않음)

## PRODUCT (/products/)

- 상단 탭 순서: PLANT · **PRODUCT** · COLLAB · MATTER · CONTACT (COLLAB 페이지 주소는 그대로 `/collaboration/`)
- PLANT 와 같은 형식: 상단 **PRODUCT** 탭의 아래로 열리는 메뉴(BASE Series · ORIGIN) + `/products/` 페이지(ALL · 각 항목 탭, 옆으로 넘기는 애니메이션)
  (제품 상세는 `/product/?id=…` 라서 목록 페이지 주소는 복수형 `/products/`)
- 항목은 `assets/js/layout.js` 의 `PRODUCT_LINES`, 제품은 관리자 페이지에서 **구분 → PRODUCT › BASE Series / ORIGIN** 으로 등록 (표의 `line` 칸 — `supabase/web09_product_lines.sql`)
- ALL 은 모든 PRODUCT 제품. 제품이 없으면 '제품을 준비하고 있습니다'

## MATTER — 행사 소식 (/matter/ · /event/?id=…)

- **앱과 같은 데이터**: PLANT MATTER 앱의 MATTER 행사 표 `public.matter_events` 와 공개 사진 저장소 `matter-media` 를 그대로 씀
  → 앱에서 올린 행사가 사이트에, 사이트 관리자 페이지에서 올린 행사가 앱에 함께 나옴 (표 구조: 앱 저장소 `supabase/schema.sql`)
- 목록 `/matter/`: 큰 제목 + 탭 **ALL · 묶음**(지금 THE BOTANICAL, 주소 `?c=the-botanical`), 포스터 카드(A2 비율 1:√2 · 자르지 않음) · 상태(예정 / 진행 중 / 종료, 날짜로 자동) · 기간 · 장소. PC 3열 · 모바일 2열. 예정·진행 중이 먼저, 지난 행사는 아래에 살짝 흐리게
- **묶음(행사 시리즈)**: `assets/js/layout.js` 의 `MATTERS` — 상단 MATTER 메뉴와 페이지 탭에 함께 생김. **행사 이름이 묶음 이름으로 시작하면 자동으로 그 묶음** (예: `THE BOTANICAL VOL.04`). 앱과 같은 표라 묶음 칸을 따로 두지 않음
- 상세 `/event/?id=…`: 포스터 전체(여러 장이면 차례로) · 기간 · 장소 + 네이버 지도 · 소개 글 · 링크 버튼(신청 · 예약 · 인스타그램 등)
- 올리기: **관리자 페이지 › EVENTS › + 새 행사** — 포스터(최대 6장, 첫 장이 대표 · 자르지 않고 긴 쪽 2000px), 이름, 한 줄 소개, 시작일 · 종료일, 장소, 소개 글, 링크
- 코드: `assets/js/events.js` (목록 · 상세), 관리자 `assets/js/admin.js` 의 '행사' 부분

## COLLABORATION (/collaboration/)

- PLANT 와 같은 형식: 상단 **COLLABORATION** 탭에 마우스를 올리면(모바일은 누르면) 아래로 메뉴가 열리고, 탭을 누르면 `/collaboration/` 페이지
- 페이지: 제목 · 분류 탭(ALL · 각 협업) · 옆으로 넘기는 애니메이션 — `assets/js/group.js`
  - ALL: 협업 카드 목록 / 각 협업(`/collaboration/?c=gecko-in-the-library`): 지금은 '소개를 준비하고 있습니다'
- 항목(이름 · 메뉴 썸네일 3:4)은 `assets/js/layout.js` 의 `COLLABS` 에서 추가·수정 (PC·모바일 두 저장소 모두)
  - 지금: GECKO IN THE LIBRARY (사진 없음 → 회색 칸), THICHI YUIITSUMUNI (메뉴 사진 = BOWL LONG - 4)
- 각 협업의 제품: `products.js` 에 `collab: 'thichi-yuiitsumuni'` 로 추가 → 그 탭에 PLANT 와 같은 카드로 나옴 (PLANT 목록에는 안 나옴)
  - 둘째 줄은 학명 대신 `sub` (예: 'BOWL LONG - 4'), 상세의 정보에는 '모델' · '협업'
  - 사진: 단색 아주 밝은 회색 배경 · 그라데이션 없음 → `python3 tools/prepare_product_photo.py 원본.jpg assets/img/products/이름.jpg --zoom 1.0 --fy 0.5 --match-tone --bg f4f4f2` 후 `plain: true`
    (`--zoom 1.0` = 확대 없이 원본 가로 전체를 쓰고 3:4 에 맞게 위아래 빈 배경만 조금 자름 · `--match-tone` = 검은 화분 · 금색 태그 · 손(피부) 톤을 THICHI 3점 평균(POT_TONE · BRASS_TONE · SKIN_TONE)에 맞춤, 배경은 그대로)

## CONTACT · B2B(도매) 문의 · COLLAB(협업 제안) (/contact/)

- 분류 탭 **B2B** (`/contact/?c=b2b`) · **COLLAB** (`/contact/?c=collab`) — PLANT 목록의 분류 탭과 같은 모양
- **COLLAB 협업 제안**: 업체 또는 개인명, 이메일, 협업 유형, 제안 내용, 관련 링크(선택), 개인정보 동의(필수)
  → 표 `collab_proposals` 에 저장(`supabase/web07_collab_proposals.sql`) + 메일 "[협업 제안] 이름 · 유형" (답장 → 제안한 분).
    받는 주소는 `WHOLESALE_TO`, 협업 제안만 다른 곳으로 받으려면 Secrets 에 `COLLAB_TO` 추가
- 아래는 **B2B 도매 문의** 설명입니다.


- 상단 **CONTACT** 탭 → 도매 문의 양식: 업체명, 담당자 성함, 이메일, 휴대폰 번호, 업종(선택), 문의 내용(선택), **사업자등록증 파일**(PDF·JPG·PNG·HEIC·WEBP, 10MB 이하), 개인정보 수집·이용 동의(필수)
- 보내면 → Supabase Edge Function `wholesale-inquiry` (`supabase/functions/wholesale-inquiry/index.ts`)가
  1. 내용을 다시 확인하고 (같은 곳에서 1시간 5건까지, 자동 프로그램 걸러 냄)
  2. 사업자등록증(사업자 확인은 이 첨부로)을 비공개 저장소 `wholesale-docs`, 내용을 표 `wholesale_inquiries`에 저장 (사이트 공개 키로는 읽기·쓰기 불가)
  3. **운영자에게 메일** (`noreply@plantmatter.kr` → `WHOLESALE_TO`, 사업자등록증 첨부). 메일에 **답장하면 문의한 분에게** 바로 갑니다.
  4. 1년 지난 문의·파일은 새 문의가 들어올 때 지웁니다 (동의 문구의 보유 기간과 같음)
- 저장된 문의 보기: Supabase 대시보드 › Table Editor › `wholesale_inquiries`, 파일은 Storage › `wholesale-docs`. 메일이 안 갔으면 `email_error` 칸에 이유가 남습니다.
- 양식 위에 연락처(이메일·전화·카카오톡·인스타그램·응대 시간)를 함께 보이려면 `assets/js/contact.js` 맨 위 `CONTACT`에 넣기 (비워 두면 안 보임)

### 처음 한 번 설정 (끝남)
1. `supabase/web05_wholesale_inquiries.sql` → `web06_wholesale_optional_fields.sql` 실행 — 표 · 비공개 버킷
2. 함수 배포: Management API `functions/deploy?slug=wholesale-inquiry`, `verify_jwt: false` (또는 `supabase functions deploy wholesale-inquiry --no-verify-jwt`)
3. Supabase 대시보드 › Edge Functions › **Secrets** (https://supabase.com/dashboard/project/qssrtzvipwvxcfszxomo/functions/secrets)
   - `RESEND_API_KEY` — Resend › API Keys › Create (Sending access, 도메인 plantmatter.kr)
   - `WHOLESALE_TO` — 문의를 받을 이메일 (여러 개면 쉼표). 받는 주소를 바꿀 때도 여기서만 바꾸면 됩니다.
   - 둘 중 하나라도 없으면 양식에 '지금은 온라인 문의를 받을 수 없습니다'가 나옵니다.

## 언어 (한국어 · English · 日本語)

- 하단 `VIEW IN …` → 언어 설정 창에서 바꿉니다. 고른 언어는 브라우저에 저장되고, PC ↔ 모바일로 이동해도 유지됩니다.
- 처음 방문하면 브라우저 언어를 따릅니다 (한국어 → 한국어, 일본어 → 일본어, 그 외 → 영어).
- 화면 문구는 `assets/js/i18n.js`에 모여 있습니다. **PC·모바일 두 저장소의 파일이 같아야 하니 둘 다 고쳐 주세요.**
- 일본어는 Noto Sans JP, 한국어는 Noto Sans KR로 표시됩니다.
- 주소 끝에 `?lang=en`, `?lang=ja`, `?lang=ko`를 붙이면 그 언어로 바로 열리는 링크가 됩니다.

### 일본어 주소 (/ja/…) · 공유 미리보기

- 링크를 공유할 때 미리보기(카카오톡 · LINE · 인스타그램 등)에 나오는 글은 앱이 **주소마다** 페이지 안의 글을 읽어 가는 것이라,
  화면 언어만 바꿔서는 바뀌지 않습니다. 그래서 일본어로 볼 때는 주소 앞에 `/ja`가 붙습니다 (`plantmatter.kr/ja/plant/`).
  - 한국어 · 영어: 원래 주소 · 미리보기 글 **Different Plants and Matter**
  - 일본어: `/ja/…` 주소 · 미리보기 글 **他にはない希少な植物と、他にはない多彩な素材** (제목은 PLANT MATTER プラントマター)
- `/ja/…` 링크로 들어오면 일본어로 열리고, 언어를 바꾸면 주소의 `/ja`도 함께 붙거나 떨어집니다 (`assets/js/layout.js` 맨 위).
- `ja/` 폴더의 페이지는 **`python3 tools/make_ja_pages.py` 가 만듭니다** — 페이지(HTML)를 고친 뒤에는 PC · 모바일 저장소에서 각각 꼭 다시 실행하세요.
  `ja/` 폴더는 직접 고치지 마세요(실행할 때마다 통째로 새로 씀). 일본어 문구는 그 파일 맨 위 `JA_TAGLINE`.
- 일본 쪽에 직접 알릴 때는 `https://plantmatter.kr/ja/` 주소를 쓰면 됩니다.

## 디자인 기준

- 앱과 같은 톤: 흰 배경, `#171717` 모노톤, 얇은 선, 각진 모서리, 대문자 라벨, 이탤릭 학명
- 로고: 앱의 PLANT MATTER 워드마크 원본(배경만 투명 처리), 파비콘은 워드마크의 `P`
- 서체: 영문·숫자 Figtree (300 / 700 / 큰 숫자 800), 한글 Noto Sans KR (300 / 700)

## 배포 (GitHub Pages, 저장소 2개)

> **고친 내용을 올릴 때마다** 모든 페이지의 `?v=` 값과 루트의 `version.txt`를 같은 새 값으로 바꿔 주세요.
> 페이지(HTML)를 고쳤다면 올리기 전에 `python3 tools/make_ja_pages.py` 도 실행해 일본어 주소 페이지(`ja/`)를 다시 만들어 주세요.
> 예전에 받아 둔 페이지를 브라우저가 잠깐 다시 쓰더라도, 페이지가 `version.txt`와 비교해 스스로 한 번 새로고침합니다 (`assets/js/layout.js` 맨 위). 결제 페이지는 제외.

### 1. PC 사이트
1. GitHub에서 새 저장소 `plantmatter-web` (Public) 생성
2. **uploading an existing file** → `plantmatter.kr` 폴더 **안의** 파일과 폴더를 모두 올리고 **Commit changes**
3. **Settings → Pages** → `Deploy from a branch` → `main` / `(root)` → Save
4. **Custom domain**에 `plantmatter.kr`이 들어 있는지 확인 (없으면 입력 후 Save)

### 2. 모바일 사이트
1. 새 저장소 `plantmatter-mobile` (Public) 생성
2. `m.plantmatter.kr` 폴더 **안의** 파일과 폴더를 모두 올리고 **Commit changes**
3. **Settings → Pages** → `Deploy from a branch` → `main` / `(root)` → Save
4. **Custom domain**에 `m.plantmatter.kr`이 들어 있는지 확인

### 3. 도메인 업체 DNS 설정
기본으로 들어 있는 주차(파킹) 페이지용 A 레코드나 웹 포워딩이 있으면 먼저 지우거나 끕니다. 그다음 아래 레코드를 추가합니다.

| 타입 | 호스트 | 값 |
| --- | --- | --- |
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | plantmatter.github.io |
| CNAME | m | plantmatter.github.io |

CNAME 값 끝에 점을 붙이라는 안내가 있으면 `plantmatter.github.io.`로 입력하세요.

### 4. HTTPS
DNS 반영(수 분 ~ 최대 하루) 후 두 저장소 모두 **Settings → Pages**에서 **Enforce HTTPS**를 켭니다.

## 내 컴퓨터에서 미리 보기

```bash
cd plantmatter.kr
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000` 을 엽니다. 모바일 사이트는 `m.plantmatter.kr` 폴더에서 같은 방법으로 실행하고, 브라우저 개발자 도구의 휴대폰 화면 모드로 보면 됩니다.
