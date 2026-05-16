import { App, TFile, normalizePath } from "obsidian";
import { promises as fs } from "fs";
import * as path from "path";

// Use the legacy build — no worker, works in Electron/Node context.
// @ts-ignore — pdfjs-dist legacy build has no types
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

// Disable the worker. PDF.js will run on the main thread.
// This is fine for occasional batch processing.
(pdfjsLib as any).GlobalWorkerOptions.workerSrc = "";

export type PdfRef = {
  /** Stable identifier for the PDF (used as note filename) */
  key: string;
  /** Human-readable display name (filename without extension) */
  displayName: string;
  /** Absolute filesystem path (for fs.readFile) */
  absPath: string;
  /** Vault-relative path if inside the vault, otherwise null */
  vaultPath: string | null;
};

export type ScanOptions = {
  externalFolders: string[];
  includeVault: boolean;
};

/** Discover all PDFs in the vault and configured external folders. */
export async function scanPdfs(
  app: App,
  opts: ScanOptions,
): Promise<PdfRef[]> {
  const results: PdfRef[] = [];
  const vaultBase = (app.vault.adapter as any).basePath as string | undefined;

  if (opts.includeVault) {
    const vaultPdfs = app.vault.getFiles().filter((f) => f.extension.toLowerCase() === "pdf");
    for (const f of vaultPdfs) {
      const absPath = vaultBase ? path.join(vaultBase, f.path) : f.path;
      results.push({
        key: makeKey(f.basename),
        displayName: f.basename,
        absPath,
        vaultPath: f.path,
      });
    }
  }

  for (const folder of opts.externalFolders) {
    if (!folder.trim()) continue;
    try {
      const found = await walkDir(folder);
      for (const abs of found) {
        const base = path.basename(abs, path.extname(abs));
        results.push({
          key: makeKey(base),
          displayName: base,
          absPath: abs,
          vaultPath: null,
        });
      }
    } catch (e) {
      console.error(`[pdf-reviews] failed to scan ${folder}:`, e);
    }
  }

  // Dedup by absPath (a PDF inside an external folder that's also inside the
  // vault would otherwise be picked up twice).
  const seen = new Set<string>();
  return results.filter((r) => {
    if (seen.has(r.absPath)) return false;
    seen.add(r.absPath);
    return true;
  });
}

async function walkDir(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      const sub = await walkDir(full);
      out.push(...sub);
    } else if (e.isFile() && e.name.toLowerCase().endsWith(".pdf")) {
      out.push(full);
    }
  }
  return out;
}

/** Strip characters that would be invalid in Obsidian note filenames. */
function makeKey(base: string): string {
  return base
    .replace(/[\\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Read a PDF and return its plain text, capped at maxChars. */
export async function extractPdfText(absPath: string, maxChars: number): Promise<string> {
  const buf = await fs.readFile(absPath);
  // Convert Node Buffer to Uint8Array — pdfjs expects typed arrays
  const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);

  const loadingTask = (pdfjsLib as any).getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
  });
  const doc = await loadingTask.promise;

  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    if (out.length >= maxChars) break;
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((it: any) => it.str).join(" ");
    out += pageText + "\n\n";
  }
  await doc.destroy();
  return out.slice(0, maxChars);
}

/** Build the markdown link Obsidian uses to embed/reference the source PDF. */
export function pdfMarkdownLink(ref: PdfRef): string {
  if (ref.vaultPath) {
    return `[[${ref.vaultPath}|${ref.displayName}]]`;
  }
  // External PDFs: use a file:// link. Obsidian opens these in the OS default.
  const url = pathToFileURL(ref.absPath);
  return `[${ref.displayName}](${url})`;
}

function pathToFileURL(p: string): string {
  // Minimal file:// URL encoder. Handles spaces & non-ASCII.
  const normalized = p.replace(/\\/g, "/");
  const withSlash = normalized.startsWith("/") ? normalized : "/" + normalized;
  return "file://" + encodeURI(withSlash).replace(/#/g, "%23");
}

/** Vault-safe filename for the review note. */
export function reviewNoteName(ref: PdfRef): string {
  return `${ref.key}.md`;
}

/** Resolve the review note path inside the configured output folder. */
export function reviewNotePath(outputFolder: string, ref: PdfRef): string {
  return normalizePath(`${outputFolder}/${reviewNoteName(ref)}`);
}
