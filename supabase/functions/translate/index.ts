// PLANT MATTER — 관리자 페이지 자동 번역 (한국어 → 영어 · 일본어)
// ※ 지금은 쓰지 않음 (2026-12-04): admin.js 의 AUTO_TRANSLATE = false · 배포된 함수도 내려 둠.
//    영어 · 일본어는 채팅으로 Claude 에게 보내 번역해서 올림. 다시 쓰려면 이 함수를 배포하고 키를 넣은 뒤 true 로.
// 관리자 페이지 › 제품 편집에서 [저장]을 누르면 한국어로 쓴 이름 · 설명 · 원산지 · 자생지 · 증식지를
// 각 언어의 학술 · 원예 표기에 맞춰 영어 · 일본어로 바꿔 돌려줍니다. 식물이면 일본어 이름(가타카나)도.
//
// ▸ 관리자(is_app_admin)만 부를 수 있음 — 로그인한 관리자의 토큰을 그대로 받아 확인
// ▸ 필요한 비밀 값: ANTHROPIC_API_KEY (Supabase › Edge Functions › Secrets 에서 사장님이 직접 넣음 · 사이트 코드에는 절대 넣지 않음)
// ▸ 모델: Claude Opus 5.5 (거절되면 Claude Opus 4.8 로 한 번 더)
// 배포: Supabase 관리 API 또는 `supabase functions deploy translate --no-verify-jwt` (토큰 확인은 함수 안에서 함)

import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.17.0/helpers/zod";
import { z } from "npm:zod@4.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const PUBLISHABLE_KEY = "sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu"; // 공개 키 (사이트와 같음)
const ORIGINS = ["https://plantmatter.kr", "https://m.plantmatter.kr", "http://localhost:8765", "http://localhost:8766"];
const MODELS = ["claude-opus-5-5", "claude-opus-4-8"]; // 앞 모델이 거절하면 다음 모델로

const MAX_ITEMS = 12;
const MAX_CHARS = 2000;

const Result = z.object({
  items: z.array(z.object({ id: z.string(), en: z.string(), ja: z.string() })),
  ja_name: z.string(),
});
type ResultT = z.infer<typeof Result>;

type Item = { id: string; ko: string };
type Plant = { ko_name: string; latin: string; tag: string };

const SYSTEM = `You translate Korean text from the admin page of PLANT MATTER, a Korean shop for rare tropical plants (aroids, begonias, orchids, ferns and similar), into English and Japanese for its product pages.

Write each translation the way it would read in that language's botanical and horticultural writing. Keep scientific names in Latin exactly as given; don't translate them. Use the place-name forms found in each language's references (for example 중앙칼리만탄 → Central Kalimantan / 中部カリマンタン州). Keep brand names and model codes as written. Personal names: romanize them in English; in Japanese write them in katakana, since the kanji can't be known (하세 케이스케 → ハセ・ケイスケ). Keep the meaning, the facts and the line breaks; don't add or drop information.

If the input has "plant", also write "ja_name", the plant's Japanese name in the style the shop uses: genus and epithet in katakana as Japanese horticulture writes them, joined by ・ (Ficus punctata → フィカス・プンクタタ); a qualifier such as sp., aff. or cf. stays in Latin after the katakana genus; a cultivar or locality name goes in 「」 in katakana (Ficus sp. ‘Murung Raya’ → フィカス sp.「ムルン・ラヤ」); keep a trailing specimen number such as #3. If there is no "plant", set "ja_name" to an empty string.

Return every item with its id.`;

async function isAdmin(authorization: string): Promise<boolean> {
  if (!/^Bearer\s+\S+/.test(authorization)) return false;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/is_app_admin`, {
    method: "POST",
    headers: { apikey: PUBLISHABLE_KEY, Authorization: authorization, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!r.ok) return false;
  return (await r.json()) === true;
}

function cleanItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) return [];
  const out: Item[] = [];
  for (const it of raw) {
    if (!it || typeof it !== "object") continue;
    const id = String((it as Record<string, unknown>).id ?? "");
    const ko = String((it as Record<string, unknown>).ko ?? "").trim();
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(id) || !ko) continue;
    out.push({ id, ko: ko.slice(0, MAX_CHARS) });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

function cleanPlant(raw: unknown): Plant | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const latin = String(r.latin ?? "").trim().slice(0, 200);
  if (!latin) return null;
  return { latin, ko_name: String(r.ko_name ?? "").trim().slice(0, 120), tag: String(r.tag ?? "").trim().slice(0, 12) };
}

async function translate(client: Anthropic, items: Item[], plant: Plant | null): Promise<ResultT> {
  const input = JSON.stringify(plant ? { items, plant } : { items });
  for (const model of MODELS) {
    const res = await client.messages.parse({
      model,
      max_tokens: 8000,
      system: SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Result) },
      messages: [{ role: "user", content: input }],
    });
    if (res.stop_reason === "refusal") continue; // 거절되면 다음 모델로
    if (!res.parsed_output) throw new Error("unparsed");
    return res.parsed_output;
  }
  throw new Error("refused");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!(await isAdmin(req.headers.get("Authorization") ?? ""))) return json({ error: "forbidden" }, 403);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "no_key" }, 503);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const items = cleanItems(body.items);
  const plant = cleanPlant(body.plant);
  if (!items.length && !plant) return json({ items: [], ja_name: "" });

  try {
    const out = await translate(new Anthropic(), items, plant);
    const wanted = new Set(items.map((i) => i.id));
    return json({
      items: out.items.filter((i) => wanted.has(i.id) && i.en.trim() && i.ja.trim()),
      ja_name: plant ? out.ja_name.trim() : "",
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return json({ error: "bad_key" }, 503);
    if (err instanceof Anthropic.RateLimitError) return json({ error: "rate_limited" }, 429);
    if (err instanceof Anthropic.APIError) return json({ error: "api", status: err.status }, 502);
    console.error(err);
    return json({ error: "failed" }, 500);
  }
});
