import Anthropic from "@anthropic-ai/sdk";
import { requestUrl } from "obsidian";

export type ClaudeModel =
  | "claude-opus-4-7"
  | "claude-sonnet-4-6"
  | "claude-haiku-4-5";

export type VoyageModel = "voyage-3.5-lite" | "voyage-3.5" | "voyage-3-large";

export const MODEL_LABELS: Record<ClaudeModel, string> = {
  "claude-opus-4-7": "Claude Opus 4.7 (paling capable, mahal)",
  "claude-sonnet-4-6": "Claude Sonnet 4.6 (seimbang)",
  "claude-haiku-4-5": "Claude Haiku 4.5 (paling murah, cepat)",
};

/** Per-1M-tokens pricing in USD. Used for cost estimation only. */
export const MODEL_PRICING: Record<ClaudeModel, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-4-7": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1 },
};

export function createClaude(apiKey: string): Anthropic {
  // dangerouslyAllowBrowser is needed because Electron's renderer process
  // looks like a browser to the SDK's environment check, even though we're
  // running in a desktop app with a trusted local key store.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

/** Generate a concise review for a single PDF given its extracted text. */
export async function generateReview(
  client: Anthropic,
  model: ClaudeModel,
  displayName: string,
  pdfText: string,
): Promise<{ markdown: string; topicalSummary: string }> {
  const systemPrompt =
    "Anda adalah pembaca buku berpengalaman. Tugas Anda: baca cuplikan teks PDF " +
    "dan tulis review ringkas dalam Bahasa Indonesia. Review harus singkat (300–500 kata), " +
    "berbasis isi, tanpa basa-basi pembuka. Format ketat sebagai berikut:\n\n" +
    "## Ringkasan\n<2–3 kalimat inti buku>\n\n" +
    "## Tema Utama\n- <poin 1>\n- <poin 2>\n- <poin 3>\n\n" +
    "## Argumen / Insight Penting\n<paragraf pendek>\n\n" +
    "## Untuk Siapa Buku Ini\n<1–2 kalimat>\n\n" +
    "## Topical Summary\n<1 paragraf 5–7 kalimat yang mendeskripsikan topik, " +
    "konsep kunci, dan posisi argumentatif buku ini. Tulisan ini akan dipakai " +
    "untuk mencari buku-buku terkait, jadi tulislah secara informatif dan kaya kata kunci.>";

  const userPrompt =
    `Judul/nama file: ${displayName}\n\n` +
    `Cuplikan teks PDF (mungkin terpotong di akhir):\n\n${pdfText}`;

  const response = await client.messages.create({
    model,
    max_tokens: 2000,
    system: systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  });

  let text = "";
  for (const block of response.content) {
    if (block.type === "text") text += block.text;
  }

  // Split off the topical summary so we can embed it separately.
  const splitIdx = text.indexOf("## Topical Summary");
  if (splitIdx === -1) {
    return { markdown: text, topicalSummary: text.slice(0, 1000) };
  }
  const markdown = text.slice(0, splitIdx).trim();
  const topicalSummary = text
    .slice(splitIdx + "## Topical Summary".length)
    .trim();
  return { markdown, topicalSummary };
}

/** Voyage AI embedding API. Direct HTTP (no SDK). */
export async function embedTexts(
  apiKey: string,
  model: VoyageModel,
  inputs: string[],
  inputType: "document" | "query",
): Promise<number[][]> {
  const resp = await requestUrl({
    url: "https://api.voyageai.com/v1/embeddings",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      input: inputs,
      model,
      input_type: inputType,
    }),
    throw: false,
  });
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`Voyage API ${resp.status}: ${resp.text.slice(0, 500)}`);
  }
  const json = resp.json as { data: { embedding: number[]; index: number }[] };
  // Sort by index just in case the API returns out of order.
  return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

export function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Ask Claude to verify and describe a relationship between two books given
 * their topical summaries. Returns null if Claude judges the connection
 * spurious.
 */
export async function verifyRelation(
  client: Anthropic,
  model: ClaudeModel,
  bookA: { name: string; summary: string },
  bookB: { name: string; summary: string },
): Promise<{ kind: string; reason: string } | null> {
  const system =
    "Anda adalah kurator perpustakaan. Diberikan dua ringkasan buku, tentukan " +
    "apakah keduanya saling terkait secara substansial. Jawab dalam JSON dengan " +
    "schema: {\"related\": boolean, \"kind\": string, \"reason\": string}. " +
    "Field \"kind\" salah satu dari: 'memperluas', 'kontradiksi', " +
    "'prasyarat', 'studi kasus', 'tema serupa', 'metodologi serupa'. " +
    "Field \"reason\" dalam Bahasa Indonesia, maks 25 kata, jelaskan koneksinya. " +
    "Set related=false jika koneksinya cuma kebetulan kata kunci.";

  const user =
    `Buku A: ${bookA.name}\n${bookA.summary}\n\n` +
    `Buku B: ${bookB.name}\n${bookB.summary}`;

  const resp = await client.messages.create({
    model,
    max_tokens: 300,
    system,
    messages: [{ role: "user", content: user }],
  });

  let text = "";
  for (const block of resp.content) {
    if (block.type === "text") text += block.text;
  }

  // Extract first JSON object from the response.
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as {
      related: boolean;
      kind: string;
      reason: string;
    };
    if (!parsed.related) return null;
    return { kind: parsed.kind, reason: parsed.reason };
  } catch {
    return null;
  }
}
