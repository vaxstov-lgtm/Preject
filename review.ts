import { App, Notice, TFile, TFolder, normalizePath } from "obsidian";
import {
  ClaudeModel,
  createClaude,
  generateReview,
} from "./ai";
import {
  PdfRef,
  extractPdfText,
  pdfMarkdownLink,
  reviewNotePath,
} from "./pdf";

export type ReviewSettings = {
  anthropicApiKey: string;
  model: ClaudeModel;
  outputFolder: string;
  pdfCharsLimit: number;
};

const FRONTMATTER_MARK = "pdf-review: true";

/** Generate (or skip if already exists) a review note for each PDF. */
export async function generateReviewsForAll(
  app: App,
  refs: PdfRef[],
  settings: ReviewSettings,
  onProgress: (current: number, total: number, label: string) => void,
): Promise<{ created: number; skipped: number; failed: number }> {
  if (!settings.anthropicApiKey) {
    throw new Error("Anthropic API key belum diisi di Settings.");
  }
  await ensureFolder(app, settings.outputFolder);
  const client = createClaude(settings.anthropicApiKey);

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i];
    onProgress(i + 1, refs.length, ref.displayName);

    const notePath = reviewNotePath(settings.outputFolder, ref);
    if (await fileExistsWithMark(app, notePath)) {
      skipped++;
      continue;
    }

    try {
      const text = await extractPdfText(ref.absPath, settings.pdfCharsLimit);
      if (!text.trim()) {
        console.warn(`[pdf-reviews] empty extraction: ${ref.absPath}`);
        failed++;
        continue;
      }
      const { markdown, topicalSummary } = await generateReview(
        client,
        settings.model,
        ref.displayName,
        text,
      );

      const noteContent = buildNoteContent(ref, markdown, topicalSummary);
      await writeNote(app, notePath, noteContent);
      created++;
    } catch (e) {
      console.error(`[pdf-reviews] review failed for ${ref.displayName}:`, e);
      new Notice(`Gagal review: ${ref.displayName} — lihat console`);
      failed++;
    }
  }

  return { created, skipped, failed };
}

function buildNoteContent(
  ref: PdfRef,
  reviewBody: string,
  topicalSummary: string,
): string {
  const frontmatter = [
    "---",
    FRONTMATTER_MARK,
    `pdf-key: ${quoteYaml(ref.key)}`,
    `pdf-display-name: ${quoteYaml(ref.displayName)}`,
    `pdf-abs-path: ${quoteYaml(ref.absPath)}`,
    ref.vaultPath ? `pdf-vault-path: ${quoteYaml(ref.vaultPath)}` : null,
    `topical-summary: ${quoteYaml(topicalSummary)}`,
    "---",
  ]
    .filter((x): x is string => x !== null)
    .join("\n");

  return [
    frontmatter,
    "",
    `# ${ref.displayName}`,
    "",
    `**Sumber**: ${pdfMarkdownLink(ref)}`,
    "",
    reviewBody,
    "",
    "## Related",
    "_(Belum di-generate. Jalankan command \"PDF Reviews: Build links\".)_",
    "",
  ].join("\n");
}

function quoteYaml(s: string): string {
  // Always wrap in double quotes and escape backslashes + double quotes.
  // This survives newlines and colons in summaries.
  const escaped = s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  return `"${escaped}"`;
}

async function ensureFolder(app: App, folder: string): Promise<void> {
  const norm = normalizePath(folder);
  const existing = app.vault.getAbstractFileByPath(norm);
  if (existing instanceof TFolder) return;
  if (existing) {
    throw new Error(`Output folder path exists but is not a folder: ${norm}`);
  }
  await app.vault.createFolder(norm);
}

async function fileExistsWithMark(app: App, path: string): Promise<boolean> {
  const f = app.vault.getAbstractFileByPath(path);
  if (!(f instanceof TFile)) return false;
  const content = await app.vault.read(f);
  return content.includes(FRONTMATTER_MARK);
}

async function writeNote(app: App, path: string, content: string): Promise<void> {
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await app.vault.modify(existing, content);
  } else {
    await app.vault.create(path, content);
  }
}
