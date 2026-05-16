import {
  App,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  normalizePath,
} from "obsidian";
import {
  ClaudeModel,
  MODEL_LABELS,
  MODEL_PRICING,
  VoyageModel,
} from "./ai";
import { scanPdfs } from "./pdf";
import { generateReviewsForAll } from "./review";
import { buildLinks } from "./linker";

interface PluginSettings {
  anthropicApiKey: string;
  voyageApiKey: string;
  model: ClaudeModel;
  voyageModel: VoyageModel;
  outputFolder: string;
  externalFolders: string; // newline-separated absolute paths
  includeVault: boolean;
  pdfCharsLimit: number;
  topKCandidates: number;
  maxLinksPerNote: number;
}

const DEFAULT_SETTINGS: PluginSettings = {
  anthropicApiKey: "",
  voyageApiKey: "",
  model: "claude-opus-4-7",
  voyageModel: "voyage-3.5-lite",
  outputFolder: "PDF Reviews",
  externalFolders: "",
  includeVault: true,
  pdfCharsLimit: 80000,
  topKCandidates: 15,
  maxLinksPerNote: 5,
};

export default class PdfReviewsPlugin extends Plugin {
  settings!: PluginSettings;

  async onload() {
    await this.loadSettings();

    this.addCommand({
      id: "generate-reviews",
      name: "Generate reviews untuk semua PDF",
      callback: () => this.runGenerateReviews(),
    });

    this.addCommand({
      id: "build-links",
      name: "Build links antar review",
      callback: () => this.runBuildLinks(),
    });

    this.addSettingTab(new PdfReviewsSettingTab(this.app, this));
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  async runGenerateReviews() {
    const externalFolders = this.settings.externalFolders
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    new Notice("Memindai PDF...");
    const refs = await scanPdfs(this.app, {
      externalFolders,
      includeVault: this.settings.includeVault,
    });
    if (refs.length === 0) {
      new Notice("Tidak ada PDF ditemukan. Cek setting folder eksternal & 'Include vault'.");
      return;
    }
    new Notice(`Ditemukan ${refs.length} PDF. Mulai generate review...`);

    const status = createPersistentNotice();
    try {
      const result = await generateReviewsForAll(
        this.app,
        refs,
        {
          anthropicApiKey: this.settings.anthropicApiKey,
          model: this.settings.model,
          outputFolder: normalizePath(this.settings.outputFolder),
          pdfCharsLimit: this.settings.pdfCharsLimit,
        },
        (current, total, label) => {
          status.update(`Review [${current}/${total}]: ${label}`);
        },
      );
      status.hide();
      new Notice(
        `Selesai: ${result.created} dibuat, ${result.skipped} dilewati (sudah ada), ${result.failed} gagal.`,
        8000,
      );
    } catch (e) {
      status.hide();
      console.error(e);
      new Notice(`Error: ${(e as Error).message}`, 10000);
    }
  }

  async runBuildLinks() {
    new Notice("Membangun link antar review...");
    const status = createPersistentNotice();
    try {
      const result = await buildLinks(
        this.app,
        {
          anthropicApiKey: this.settings.anthropicApiKey,
          voyageApiKey: this.settings.voyageApiKey,
          model: this.settings.model,
          voyageModel: this.settings.voyageModel,
          outputFolder: normalizePath(this.settings.outputFolder),
          topKCandidates: this.settings.topKCandidates,
          maxLinksPerNote: this.settings.maxLinksPerNote,
        },
        (current, total, label) => {
          status.update(`Link [${current}/${total}]: ${label}`);
        },
      );
      status.hide();
      new Notice(
        `Selesai: ${result.updated} note di-update, ${result.linksCreated} link dibuat.`,
        8000,
      );
    } catch (e) {
      status.hide();
      console.error(e);
      new Notice(`Error: ${(e as Error).message}`, 10000);
    }
  }
}

function createPersistentNotice() {
  const notice = new Notice("", 0);
  return {
    update: (text: string) => {
      notice.setMessage(text);
    },
    hide: () => notice.hide(),
  };
}

class PdfReviewsSettingTab extends PluginSettingTab {
  plugin: PdfReviewsPlugin;

  constructor(app: App, plugin: PdfReviewsPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "PDF Reviews & Linker" });

    new Setting(containerEl)
      .setName("Anthropic API Key")
      .setDesc("Dapatkan di console.anthropic.com. Disimpan lokal di vault.")
      .addText((t) =>
        t
          .setPlaceholder("sk-ant-...")
          .setValue(this.plugin.settings.anthropicApiKey)
          .onChange(async (v) => {
            this.plugin.settings.anthropicApiKey = v.trim();
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Voyage AI API Key")
      .setDesc("Dapatkan di dash.voyageai.com. Dipakai untuk embedding (cari kandidat link).")
      .addText((t) =>
        t
          .setPlaceholder("pa-...")
          .setValue(this.plugin.settings.voyageApiKey)
          .onChange(async (v) => {
            this.plugin.settings.voyageApiKey = v.trim();
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Claude model")
      .setDesc(
        "Default Opus 4.7 (paling capable, paling mahal). Untuk 300 buku, " +
          "pertimbangkan Sonnet 4.6 atau Haiku 4.5 untuk hemat biaya.",
      )
      .addDropdown((d) => {
        const opts = Object.entries(MODEL_LABELS) as [ClaudeModel, string][];
        for (const [k, v] of opts) d.addOption(k, v);
        d.setValue(this.plugin.settings.model).onChange(async (v) => {
          this.plugin.settings.model = v as ClaudeModel;
          await this.plugin.saveSettings();
          this.display(); // refresh cost estimate
        });
      });

    new Setting(containerEl)
      .setName("Voyage model")
      .setDesc("voyage-3.5-lite paling murah; voyage-3.5 lebih akurat; voyage-3-large terbaik.")
      .addDropdown((d) => {
        d.addOption("voyage-3.5-lite", "voyage-3.5-lite (paling murah)");
        d.addOption("voyage-3.5", "voyage-3.5");
        d.addOption("voyage-3-large", "voyage-3-large (paling akurat)");
        d.setValue(this.plugin.settings.voyageModel).onChange(async (v) => {
          this.plugin.settings.voyageModel = v as VoyageModel;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Output folder")
      .setDesc("Folder di dalam vault tempat menyimpan note review.")
      .addText((t) =>
        t
          .setPlaceholder("PDF Reviews")
          .setValue(this.plugin.settings.outputFolder)
          .onChange(async (v) => {
            this.plugin.settings.outputFolder = v.trim() || "PDF Reviews";
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Include vault PDFs")
      .setDesc("Scan semua PDF di dalam vault.")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.includeVault).onChange(async (v) => {
          this.plugin.settings.includeVault = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("External PDF folders")
      .setDesc(
        "Folder absolut di filesystem (di luar vault) untuk di-scan. Satu baris per folder.",
      )
      .addTextArea((t) => {
        t.setPlaceholder("/Users/me/Books\n/Users/me/Papers")
          .setValue(this.plugin.settings.externalFolders)
          .onChange(async (v) => {
            this.plugin.settings.externalFolders = v;
            await this.plugin.saveSettings();
          });
        t.inputEl.rows = 4;
        t.inputEl.style.width = "100%";
      });

    new Setting(containerEl)
      .setName("PDF text limit (karakter)")
      .setDesc(
        "Batas teks yang dikirim ke Claude per PDF. Default 80000 (≈20K token). " +
          "Naikkan kalau buku panjang & ingin review lebih akurat.",
      )
      .addText((t) =>
        t
          .setValue(String(this.plugin.settings.pdfCharsLimit))
          .onChange(async (v) => {
            const n = parseInt(v, 10);
            if (!Number.isNaN(n) && n > 0) {
              this.plugin.settings.pdfCharsLimit = n;
              await this.plugin.saveSettings();
              this.renderCostEstimate(containerEl);
            }
          }),
      );

    new Setting(containerEl)
      .setName("Top-K kandidat per buku")
      .setDesc(
        "Embedding mengambil K kandidat terdekat sebelum LLM verifikasi. Default 15.",
      )
      .addText((t) =>
        t
          .setValue(String(this.plugin.settings.topKCandidates))
          .onChange(async (v) => {
            const n = parseInt(v, 10);
            if (!Number.isNaN(n) && n > 0) {
              this.plugin.settings.topKCandidates = n;
              await this.plugin.saveSettings();
            }
          }),
      );

    new Setting(containerEl)
      .setName("Max link per note")
      .setDesc("Maksimum jumlah link relasi yang ditulis ke section Related.")
      .addText((t) =>
        t
          .setValue(String(this.plugin.settings.maxLinksPerNote))
          .onChange(async (v) => {
            const n = parseInt(v, 10);
            if (!Number.isNaN(n) && n > 0) {
              this.plugin.settings.maxLinksPerNote = n;
              await this.plugin.saveSettings();
            }
          }),
      );

    containerEl.createEl("h3", { text: "Estimasi biaya" });
    this.renderCostEstimate(containerEl);

    containerEl.createEl("h3", { text: "Cara pakai" });
    const help = containerEl.createDiv();
    help.createEl("p", {
      text:
        "1. Isi Anthropic API key & Voyage API key. " +
        "2. Atur folder eksternal kalau ada PDF di luar vault. " +
        "3. Buka command palette → \"PDF Reviews: Generate reviews untuk semua PDF\". " +
        "4. Setelah selesai, jalankan \"PDF Reviews: Build links antar review\". " +
        "Note review yang sudah ada (punya frontmatter `pdf-review: true`) akan dilewati " +
        "saat re-run, jadi aman untuk lanjut/restart.",
    });
  }

  private renderCostEstimate(container: HTMLElement) {
    // Remove previous estimate
    container.querySelectorAll(".pdf-reviews-cost-estimate").forEach((n) => n.remove());

    const div = container.createDiv({ cls: "pdf-reviews-cost-estimate" });
    const pricing = MODEL_PRICING[this.plugin.settings.model];
    const charsPerToken = 4;
    const inputTokensPerBook =
      this.plugin.settings.pdfCharsLimit / charsPerToken;
    const outputTokensPerBook = 700; // ~500-word review
    const N = 300; // assumed corpus size for estimate

    const reviewCost =
      (N * inputTokensPerBook * pricing.input +
        N * outputTokensPerBook * pricing.output) /
      1_000_000;

    // Linking: each book makes K verify calls × ~400 input + 100 output tokens
    const K = this.plugin.settings.topKCandidates;
    const linkInputPerCall = 400;
    const linkOutputPerCall = 100;
    const linkCost =
      (N * K * linkInputPerCall * pricing.input +
        N * K * linkOutputPerCall * pricing.output) /
      1_000_000;

    // Voyage embedding cost — negligible
    const embeddingCost = 0.05;

    div.createEl("b", { text: "Estimasi (asumsi 300 buku):" });
    div.createEl("br");
    div.appendText(
      `Review phase: ~$${reviewCost.toFixed(2)} (${this.plugin.settings.model})`,
    );
    div.createEl("br");
    div.appendText(`Linking phase: ~$${linkCost.toFixed(2)}`);
    div.createEl("br");
    div.appendText(`Embedding (Voyage): ~$${embeddingCost.toFixed(2)}`);
    div.createEl("br");
    div.createEl("b", {
      text: `Total: ~$${(reviewCost + linkCost + embeddingCost).toFixed(2)}`,
    });
    div.createEl("br");
    div.appendText("Angka kasar, biaya sesungguhnya tergantung panjang PDF.");
  }
}
