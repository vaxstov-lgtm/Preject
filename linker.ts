import { App, Notice, TFile, TFolder } from "obsidian";
import {
  ClaudeModel,
  VoyageModel,
  cosineSim,
  createClaude,
  embedTexts,
  verifyRelation,
} from "./ai";
import { reviewNotePath } from "./pdf";

export type LinkerSettings = {
  anthropicApiKey: string;
  voyageApiKey: string;
  model: ClaudeModel;
  voyageModel: VoyageModel;
  outputFolder: string;
  topKCandidates: number;
  maxLinksPerNote: number;
};

type NoteEntry = {
  notePath: string;
  noteName: string; // filename without .md
  displayName: string;
  summary: string;
};

/** Read review notes, embed their topical summaries, build cross-links. */
export async function buildLinks(
  app: App,
  settings: LinkerSettings,
  onProgress: (current: number, total: number, label: string) => void,
): Promise<{ updated: number; linksCreated: number }> {
  if (!settings.anthropicApiKey) {
    throw new Error("Anthropic API key belum diisi di Settings.");
  }
  if (!settings.voyageApiKey) {
    throw new Error("Voyage API key belum diisi di Settings.");
  }

  const entries = await collectEntries(app, settings.outputFolder);
  if (entries.length < 2) {
    throw new Error(
      `Butuh minimal 2 review note di folder "${settings.outputFolder}". Hanya ditemukan ${entries.length}.`,
    );
  }

  onProgress(0, entries.length, "Embedding ringkasan...");
  const embeddings = await embedAll(settings, entries);

  const client = createClaude(settings.anthropicApiKey);
  let updated = 0;
  let linksCreated = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    onProgress(i + 1, entries.length, entry.displayName);

    // Find top-K candidates (excluding self)
    const sims = embeddings.map((emb, j) =>
      j === i ? -Infinity : cosineSim(embeddings[i], emb),
    );
    const candidates = sims
      .map((s, j) => ({ index: j, sim: s }))
      .sort((a, b) => b.sim - a.sim)
      .slice(0, settings.topKCandidates);

    // LLM-verify each candidate; collect confirmed relations.
    const confirmed: { entry: NoteEntry; kind: string; reason: string }[] = [];
    for (const c of candidates) {
      if (confirmed.length >= settings.maxLinksPerNote) break;
      const other = entries[c.index];
      try {
        const result = await verifyRelation(
          client,
          settings.model,
          { name: entry.displayName, summary: entry.summary },
          { name: other.displayName, summary: other.summary },
        );
        if (result) {
          confirmed.push({ entry: other, kind: result.kind, reason: result.reason });
        }
      } catch (e) {
        console.error(`[pdf-reviews] verify failed:`, e);
      }
    }

    if (confirmed.length === 0) continue;

    const file = app.vault.getAbstractFileByPath(entry.notePath);
    if (!(file instanceof TFile)) continue;
    const content = await app.vault.read(file);
    const updatedContent = replaceRelatedSection(content, confirmed);
    if (updatedContent !== content) {
      await app.vault.modify(file, updatedContent);
      updated++;
      linksCreated += confirmed.length;
    }
  }

  return { updated, linksCreated };
}

async function collectEntries(app: App, outputFolder: string): Promise<NoteEntry[]> {
  const folder = app.vault.getAbstractFileByPath(outputFolder);
  if (!(folder instanceof TFolder)) {
    throw new Error(`Output folder tidak ditemukan: ${outputFolder}`);
  }
  const entries: NoteEntry[] = [];
  const walk = (f: TFolder) => {
    for (const child of f.children) {
      if (child instanceof TFolder) walk(child);
      else if (child instanceof TFile && child.extension === "md") {
        // We collect — read happens below.
        entries.push({
          notePath: child.path,
          noteName: child.basename,
          displayName: child.basename,
          summary: "",
        });
      }
    }
  };
  walk(folder);

  // Read each note's frontmatter to extract topical-summary + display name.
  const filtered: NoteEntry[] = [];
  for (const e of entries) {
    const file = app.vault.getAbstractFileByPath(e.notePath);
    if (!(file instanceof TFile)) continue;
    const content = await app.vault.read(file);
    if (!content.includes("pdf-review: true")) continue;
    const summary = parseFrontmatterField(content, "topical-summary");
    const displayName = parseFrontmatterField(content, "pdf-display-name") || e.noteName;
    if (!summary) continue;
    filtered.push({ ...e, summary, displayName });
  }
  return filtered;
}

function parseFrontmatterField(content: string, key: string): string | null {
  if (!content.startsWith("---")) return null;
  const end = content.indexOf("\n---", 3);
  if (end === -1) return null;
  const fm = content.slice(3, end);
  const re = new RegExp(`^${escapeRegex(key)}:\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*$`, "m");
  const m = fm.match(re);
  if (!m) return null;
  return m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function embedAll(
  settings: LinkerSettings,
  entries: NoteEntry[],
): Promise<number[][]> {
  const BATCH = 64;
  const out: number[][] = [];
  for (let i = 0; i < entries.length; i += BATCH) {
    const slice = entries.slice(i, i + BATCH).map((e) => e.summary);
    const batch = await embedTexts(
      settings.voyageApiKey,
      settings.voyageModel,
      slice,
      "document",
    );
    out.push(...batch);
  }
  return out;
}

function replaceRelatedSection(
  noteContent: string,
  related: { entry: NoteEntry; kind: string; reason: string }[],
): string {
  const lines: string[] = ["## Related", ""];
  for (const r of related) {
    lines.push(`- [[${r.entry.noteName}]] — *${r.kind}*: ${r.reason}`);
  }
  lines.push("");
  const newSection = lines.join("\n");

  const startIdx = noteContent.indexOf("## Related");
  if (startIdx === -1) {
    return noteContent.trimEnd() + "\n\n" + newSection;
  }
  // Replace from "## Related" to end-of-file (we always put Related last).
  return noteContent.slice(0, startIdx) + newSection;
}
