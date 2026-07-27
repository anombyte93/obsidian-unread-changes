import { ItemView, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type { UnreadController } from "../controller";
import type { ChangelogEntry } from "../core/types";
import { timeAgo } from "./format";
import { normaliseType, normaliseUrgency, sectionFor, sortByUrgencyThenRecency, typeClass, URGENCY_LABEL, URGENCY_MARKER, type Urgency } from "./urgency";

export const INBOX_VIEW_TYPE = "unread-changes-inbox";

const REASON_LABEL: Record<string, string> = {
	new: "new note",
	changed: "changed",
	marked: "marked unread",
};

export interface InboxViewOptions {
	sectionsEnabled?: () => boolean;
	recentlyRead?: () => Promise<Array<{ path: string; readAt: number }>> | Array<{ path: string; readAt: number }>;
	onBump?: (path: string, from: Urgency, to: Urgency) => void | Promise<void>;
}

/** Right-sidebar inbox: every unread note, newest change first, with attribution. */
export class InboxView extends ItemView {
	private unsubscribe: (() => void) | null = null;
	/** redraw is async (changelog reads) — stale generations must abort, not interleave */
	private redrawGeneration = 0;
	/** view-level pending flag so controller-triggered redraws can't spawn a second active bulk button */
	private markingAllRead = false;

	constructor(
		leaf: WorkspaceLeaf,
		private controller: UnreadController,
		private options: InboxViewOptions = {},
	) {
		super(leaf);
	}

	getViewType(): string {
		return INBOX_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Unread changes";
	}

	getIcon(): string {
		return "inbox";
	}

	async onOpen(): Promise<void> {
		this.unsubscribe = this.controller.onChange(() => void this.redraw());
		await this.redraw();
	}

	async onClose(): Promise<void> {
		this.unsubscribe?.();
		this.unsubscribe = null;
	}

	private async redraw(): Promise<void> {
		const generation = ++this.redrawGeneration;
		const container = this.contentEl;

		const unread = this.controller.getUnread();
		const rows = unread
			.map((info) => {
				const file = this.app.vault.getAbstractFileByPath(info.path);
				return { info, file: file instanceof TFile ? file : null };
			})
			.filter((r) => r.file !== null)
			.sort((a, b) => (b.file?.stat.mtime ?? 0) - (a.file?.stat.mtime ?? 0));

		// resolve attribution BEFORE touching the DOM, checking staleness after each await
		const resolved = [];
		for (const { info, file } of rows) {
			const entry =
				(await this.controller.changelogReader.latestFor(info.path, this.controller.lastReadAt(info.path))) ??
				(await this.controller.changelogReader.latestFor(info.path, 0));
			if (generation !== this.redrawGeneration) return; // superseded — abort
			resolved.push({ info, file: file!, entry });
		}
		if (!this.options.sectionsEnabled?.()) {
			this.renderFlat(container, resolved);
			return;
		}

		const recent = await this.options.recentlyRead?.() ?? [];
		if (generation !== this.redrawGeneration) return;
		const trail = [];
		for (const recentInfo of recent.sort((a, b) => b.readAt - a.readAt).slice(0, 20)) {
			if (this.controller.isUnread(recentInfo.path)) continue;
			const file = this.app.vault.getAbstractFileByPath(recentInfo.path);
			if (!(file instanceof TFile)) continue;
			const entry =
				(await this.controller.changelogReader.latestFor(recentInfo.path, 0));
			if (generation !== this.redrawGeneration) return;
			trail.push({ info: { path: recentInfo.path, reason: "changed" as const }, file, entry, at: recentInfo.readAt });
		}

		container.empty();
		if (resolved.length === 0 && trail.length === 0) {
			container.createDiv({ cls: "uc-inbox-empty", text: "All caught up — no unread changes." });
			return;
		}

		const header = container.createDiv({ cls: "uc-inbox-header" });
		const bulkBtn = header.createEl("button", {
			text: this.markingAllRead ? "Marking all as read\u2026" : "Mark all as read",
		});
		bulkBtn.disabled = this.markingAllRead;
		bulkBtn.addEventListener("click", () => void this.markAllAsRead());

		const needsYou = sortByUrgencyThenRecency(resolved, (row) => normaliseUrgency(row.entry?.urgency), (row) => row.entry?.at ?? row.file.stat.mtime)
			.filter((row) => sectionFor(normaliseUrgency(row.entry?.urgency)) === "needs-you");
		const reads = sortByUrgencyThenRecency(resolved, (row) => normaliseUrgency(row.entry?.urgency), (row) => row.entry?.at ?? row.file.stat.mtime)
			.filter((row) => sectionFor(normaliseUrgency(row.entry?.urgency)) === "reads");
		this.renderSection(container, "needs-you", "Needs you", needsYou);
		this.renderSection(container, "reads", "Reads", reads);
		this.renderSection(container, "trail", "Trail", trail);
	}

	private renderFlat(container: HTMLElement, resolved: Array<{ info: { path: string; reason: string }; file: TFile; entry: ChangelogEntry | null }>): void {
		container.empty();
		if (resolved.length === 0) {
			container.createDiv({ cls: "uc-inbox-empty", text: "All caught up — no unread changes." });
			return;
		}
		const header = container.createDiv({ cls: "uc-inbox-header" });
		const bulkBtn = header.createEl("button", { text: this.markingAllRead ? "Marking all as read\u2026" : "Mark all as read" });
		bulkBtn.disabled = this.markingAllRead;
		bulkBtn.addEventListener("click", () => void this.markAllAsRead());
		for (const { info, file, entry } of resolved) {
			const item = container.createDiv({ cls: "uc-inbox-item" });
			item.createDiv({ cls: "uc-inbox-title", text: file.basename });
			const who = entry
				? `${entry.author} · ${timeAgo(entry.at)}`
				: `${REASON_LABEL[info.reason] ?? info.reason} · ${timeAgo(file.stat.mtime)}`;
			const folder = file.parent?.path && file.parent.path !== "/" ? `${file.parent.path} · ` : "";
			item.createDiv({ cls: "uc-inbox-meta", text: `${folder}${who}` });
			if (entry?.summary) item.createDiv({ cls: "uc-inbox-summary", text: entry.summary });
			item.addEventListener("click", (event) => {
				const mouse = event as MouseEvent;
				void this.app.workspace.getLeaf(mouse.ctrlKey || mouse.metaKey).openFile(file);
			});
		}
	}

	private renderSection(container: HTMLElement, key: string, label: string, rows: Array<{ info: { path: string; reason: string }; file: TFile; entry: ChangelogEntry | null; at?: number }>): void {
		const section = container.createDiv({ cls: `uc-inbox-section uc-inbox-section-${key}` });
		const header = section.createEl("button", { cls: "uc-inbox-section-header", text: `${label} (${rows.length})` });
		const body = section.createDiv({ cls: "uc-inbox-section-body" });
		header.addEventListener("click", () => {
			body.classList.toggle("uc-inbox-collapsed");
		});
		for (const row of rows) this.renderRow(body, row, key === "trail");
	}

	private renderRow(parent: HTMLElement, row: { info: { path: string; reason: string }; file: TFile; entry: ChangelogEntry | null; at?: number }, trail = false): void {
		const urgency = normaliseUrgency(row.entry?.urgency);
		const type = normaliseType(row.entry?.changeType, row.info.path);
		const item = parent.createDiv({ cls: `uc-inbox-item ${trail ? "uc-inbox-trail" : ""}` });
		item.createSpan({ cls: typeClass(type), text: type });
		item.createSpan({ cls: `uc-urgency-${urgency}`, text: `${URGENCY_MARKER[urgency]} ${URGENCY_LABEL[urgency]}` });
		item.createDiv({ cls: "uc-inbox-title", text: row.file.basename });
		const who = row.entry ? `${row.entry.author} · ${timeAgo(row.entry.at)}` : `${REASON_LABEL[row.info.reason] ?? row.info.reason} · ${timeAgo(row.at ?? row.file.stat.mtime)}`;
		const folder = row.file.parent?.path && row.file.parent.path !== "/" ? `${row.file.parent.path} · ` : "";
		item.createDiv({ cls: "uc-inbox-meta", text: `${folder}${who}` });
		if (row.entry?.summary) item.createDiv({ cls: "uc-inbox-summary", text: row.entry.summary });
		if (!trail) {
			const bump = item.createDiv({ cls: "uc-inbox-bump" });
			const up = bump.createEl("button", { text: "↑" });
			up.disabled = urgency === "decision";
			up.addEventListener("click", () => void this.bump(row.info.path, urgency, urgency === "fyi" ? "action" : "decision"));
			const down = bump.createEl("button", { text: "↓" });
			down.disabled = urgency === "fyi";
			down.addEventListener("click", () => void this.bump(row.info.path, urgency, urgency === "decision" ? "action" : "fyi"));
		}
		item.addEventListener("click", (event) => {
			const mouse = event as MouseEvent;
			void this.app.workspace.getLeaf(mouse.ctrlKey || mouse.metaKey).openFile(row.file);
		});
	}

	private async bump(path: string, from: Urgency, to: Urgency): Promise<void> {
		await this.options.onBump?.(path, from, to);
	}

	private async markAllAsRead(): Promise<void> {
		if (this.markingAllRead) return;
		this.markingAllRead = true;
		try {
			await this.controller.markAllRead();
		} catch {
			new Notice("Not every note could be marked read.");
		} finally {
			this.markingAllRead = false;
			void this.redraw();
		}
	}
}
