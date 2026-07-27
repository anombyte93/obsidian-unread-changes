import { App, Modal, TFile } from "obsidian";
import type { UnreadController } from "../controller";
import type { LocalStore } from "../services/local-store";
import type { UnreadChangesSettings } from "../settings";
import { collapseContext, diffTexts, parseUnifiedDiff } from "../core/unified-diff";
import { renderDiff } from "./diff-view";

/**
 * Shows what changed in a note: current content vs the snapshot taken when it
 * was last read on this device; falls back to the newest changelog diff.
 */
export class DiffModal extends Modal {
	constructor(
		app: App,
		private controller: UnreadController,
		private store: LocalStore,
		private path: string,
	) {
		super(app);
	}

	async onOpen(): Promise<void> {
		this.titleEl.setText(`Changes — ${this.path.split("/").pop() ?? this.path}`);
		const body = this.contentEl.createDiv({ cls: "uc-diff-modal" });

		const file = this.app.vault.getAbstractFileByPath(this.path);
		if (!(file instanceof TFile)) {
			body.setText("Note not found.");
			return;
		}
		const current = await this.app.vault.cachedRead(file);
		const snapshot = await this.store.getSnapshot(this.path);

		if (snapshot) {
			body.createEl("p", { cls: "uc-diff-context", text: "Compared to the version you last read on this device:" });
			this.renderSnapshot(body, snapshot.content, current);
			return;
		}

		const entry = await this.controller.changelogReader.latestFor(this.path, 0);
		if (entry?.diff) {
			body.createEl("p", { cls: "uc-diff-context", text: `Latest changelog diff (${entry.author}, ${entry.timestamp}):` });
			renderDiff(body, collapseContext(parseUnifiedDiff(entry.diff)), this.viewOptions());
			return;
		}

		body.setText("No earlier version available yet — diffs appear once the note has been read on this device or has a changelog entry.");
	}

	private renderSnapshot(body: HTMLElement, before: string, after: string): void {
		if (before === after) {
			body.createEl("p", { text: "Content is identical to the version you last read." });
			return;
		}
		renderDiff(body, collapseContext(diffTexts(before, after)), this.viewOptions());
	}

	private viewOptions(): { wrap: boolean; onToggleWrap: (wrap: boolean) => void } {
		const settings = this.currentSettings();
		return {
			wrap: settings?.diffWrapLines ?? true,
			onToggleWrap: (wrap) => {
				if (settings) settings.diffWrapLines = wrap;
			},
		};
	}

	private currentSettings(): UnreadChangesSettings | undefined {
		const source = this.controller as unknown as { settings?: () => UnreadChangesSettings };
		return source.settings?.();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
