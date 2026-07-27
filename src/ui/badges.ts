import { requireApiVersion, WorkspaceLeaf, type App, type View } from "obsidian";
import type { UnreadController } from "../controller";
import type { UnreadChangesSettings } from "../settings";
import { CHANGE_TYPES, typeClass, type Urgency } from "./urgency";

/** The undocumented parts of the file-explorer view we rely on (isolated here). */
interface FileExplorerItem {
	selfEl: HTMLElement;
	file?: { path?: string };
}
interface FileExplorerView extends View {
	fileItems: Record<string, FileExplorerItem>;
}

const FILE_CLASS = "uc-unread";
const FOLDER_CLASS = "uc-has-unread";
const COUNT_ATTR = "data-uc-count";

export interface BadgeOptions {
	typeFor?: (path: string) => string | undefined;
	urgencyFor?: (path: string) => Urgency | undefined;
}

/**
 * Decorates the file explorer: unread dot on files/folders, optional rollup count on folders.
 * Pure DOM class/attr writes on `fileItems[path].selfEl` — these persist across
 * the explorer's virtualized re-renders; a childList MutationObserver catches
 * full re-renders (our own attribute writes never re-trigger it).
 */
export class BadgeManager {
	private observers: MutationObserver[] = [];
	private observedContainers = new WeakSet<HTMLElement>();
	private rafHandle = 0;

	constructor(
		private app: App,
		private controller: UnreadController,
		private settings: () => UnreadChangesSettings,
		private options: BadgeOptions = {},
	) {}

	/** Coalesced refresh — safe to call often. */
	schedule(): void {
		if (this.rafHandle) return;
		this.rafHandle = window.requestAnimationFrame(() => {
			this.rafHandle = 0;
			void this.refresh();
		});
	}

	async refresh(): Promise<void> {
		const unread = this.controller.unreadPaths();
		const counts = this.controller.folderCounts();
		const showFolderCounts = this.settings().showFolderCounts;
		for (const leaf of this.app.workspace.getLeavesOfType("file-explorer")) {
			const view = await this.resolveView(leaf);
			if (!view?.fileItems) continue;
			this.observe(view.containerEl);
			for (const [path, item] of Object.entries(view.fileItems)) {
				const el = item?.selfEl;
				if (!el) continue;
				if (el.classList.contains("nav-folder-title")) {
					const count = this.folderCount(counts, path, item);
					el.classList.toggle(FOLDER_CLASS, count !== undefined);
					if (showFolderCounts && count !== undefined) el.setAttribute(COUNT_ATTR, String(count));
					else el.removeAttribute(COUNT_ATTR);
				} else {
					const candidate = this.pathCandidates(path, item).find((value) => unread.has(value));
					el.classList.toggle(FILE_CLASS, candidate !== undefined);
					const currentType = candidate ? this.options.typeFor?.(candidate) : undefined;
					for (const type of CHANGE_TYPES) el.classList.remove(typeClass(type));
					if (currentType) el.classList.add(typeClass(currentType));
					for (const urgency of ["decision", "action", "fyi"] as const) el.classList.toggle(`uc-urgency-${urgency}`, candidate !== undefined && this.options.urgencyFor?.(candidate) === urgency);
				}
			}
		}
	}

	private folderCount(counts: Map<string, number>, path: string, item: FileExplorerItem): number | undefined {
		for (const candidate of this.pathCandidates(path, item)) {
			const count = counts.get(candidate);
			if (count !== undefined) return count;
		}
		return undefined;
	}

	private pathCandidates(path: string, item: FileExplorerItem): string[] {
		const candidates = new Set<string>();
		for (const raw of [path, item.file?.path]) {
			if (!raw) continue;
			candidates.add(raw);
			const normalized = raw.replace(/\/+$/, "");
			if (normalized) candidates.add(normalized);
		}
		return [...candidates];
	}

	private async resolveView(leaf: WorkspaceLeaf): Promise<FileExplorerView | null> {
		if (requireApiVersion("1.7.2")) {
			const deferred = leaf as unknown as { loadIfDeferred?: () => Promise<void> };
			if (deferred.loadIfDeferred) await deferred.loadIfDeferred();
		}
		const view = leaf.view as FileExplorerView | undefined;
		return view && "fileItems" in view ? view : null;
	}

	/** Re-apply after Obsidian rebuilds explorer rows (collapse/expand/scroll bursts). */
	private observe(containerEl: HTMLElement): void {
		if (this.observedContainers.has(containerEl)) return;
		this.observedContainers.add(containerEl);
		const observer = new MutationObserver(() => this.schedule());
		observer.observe(containerEl, { childList: true, subtree: true });
		this.observers.push(observer);
	}

	destroy(): void {
		if (this.rafHandle) window.cancelAnimationFrame(this.rafHandle);
		for (const observer of this.observers) observer.disconnect();
		this.observers = [];
		for (const leaf of this.app.workspace.getLeavesOfType("file-explorer")) {
			const view = leaf.view as FileExplorerView | undefined;
			if (!view || !("fileItems" in view)) continue;
			for (const item of Object.values(view.fileItems)) {
				item?.selfEl?.classList.remove(FILE_CLASS, FOLDER_CLASS);
				item?.selfEl?.removeAttribute(COUNT_ATTR);
			}
		}
	}
}
