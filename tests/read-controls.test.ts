import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { App } from "obsidian";
import { MarkdownView, Notice, TFile } from "obsidian";
import { _setCreateDivFactory } from "./stubs/obsidian";
import { BannerManager } from "../src/ui/banner";
import { InboxView } from "../src/ui/inbox-view";
import type { UnreadController } from "../src/controller";
import type { UnreadChangesSettings } from "../src/settings";
import type { LocalStore } from "../src/services/local-store";

// ── fake DOM ──────────────────────────────────────────────────────────────

interface FakeElOptions {
	cls?: string;
	text?: string;
	disabled?: boolean;
}

/** Minimal HTMLElement substitute that records listeners and children. */
class FakeEl {
	tag: string;
	classList: Set<string>;
	attributes = new Map<string, string>();
	textContent = "";
	disabled = false;
	parentElement: FakeEl | null = null;
	firstChild: FakeEl | null = null;
	children: FakeEl[] = [];
	private listeners = new Map<string, Set<(event?: unknown) => void>>();

	constructor(tag = "div", opts: FakeElOptions = {}) {
		this.tag = tag;
		this.classList = new Set(opts.cls ? opts.cls.split(/\s+/).filter(Boolean) : []);
		this.textContent = opts.text ?? "";
		this.disabled = opts.disabled ?? false;
	}

	// mutation helpers ------------------------------------------------------

	empty(): void {
		for (const child of this.children) child.parentElement = null;
		this.children = [];
		this.firstChild = null;
	}

	createEl<K extends string>(tag: K, opts?: FakeElOptions): FakeEl {
		const el = new FakeEl(tag, opts);
		el.parentElement = this;
		this.children.push(el);
		if (this.firstChild === null) this.firstChild = el;
		return el;
	}

	createDiv(opts?: FakeElOptions): FakeEl {
		return this.createEl("div", opts);
	}

	createSpan(opts?: FakeElOptions): FakeEl {
		return this.createEl("span", opts);
	}

	remove(): void {
		if (this.parentElement) {
			const idx = this.parentElement.children.indexOf(this);
			if (idx >= 0) this.parentElement.children.splice(idx, 1);
			this.parentElement = null;
		}
	}

	insertBefore(node: FakeEl, ref: FakeEl | null): FakeEl {
		if (node.parentElement) node.remove();
		node.parentElement = this;
		const idx = ref ? this.children.indexOf(ref) : -1;
		if (idx < 0) {
			this.children.push(node);
		} else {
			this.children.splice(idx, 0, node);
		}
		this.firstChild = this.children[0] ?? null;
		return node;
	}

	// queries ---------------------------------------------------------------

	findByText(text: string, tag?: string): FakeEl | null {
		const queue: FakeEl[] = [this];
		while (queue.length > 0) {
			const el = queue.shift()!;
			if ((!tag || el.tag === tag) && el.textContent === text) return el;
			queue.push(...el.children);
		}
		return null;
	}

	findButton(text: string): FakeEl | null {
		return this.findByText(text, "button");
	}

	// events ----------------------------------------------------------------

	addEventListener(event: string, cb: (event?: unknown) => void): void {
		let set = this.listeners.get(event);
		if (!set) {
			set = new Set();
			this.listeners.set(event, set);
		}
		set.add(cb);
	}

	click(): void {
		const set = this.listeners.get("click");
		if (set) for (const cb of set) cb({});
	}
}

/** Convenience: build a tree of FakeEl from a compact spec (for manual setup). */
function el(tag = "div", opts: FakeElOptions = {}): FakeEl {
	return new FakeEl(tag, opts);
}

/** Create a fake contentEl with a single pre-existing child so insertBefore works. */
function contentElWithFirst(): FakeEl {
	const root = el("contentEl");
	root.firstChild = el("placeholder");
	root.children.push(root.firstChild);
	root.firstChild.parentElement = root;
	return root;
}

/** Wire global createDiv/createEl/createSpan to produce inspectable FakeEl nodes. */
function installDomGlobals(): void {
	_setCreateDivFactory(() => new FakeEl("div"));
}

// ── fake controller ───────────────────────────────────────────────────────

interface FakeControllerOptions {
	unreadPaths?: Set<string>;
	lastReadAtMap?: Map<string, number>;
	entries?: Map<string, { author: string; at: number; summary?: string } | null>;
	changelogFiles?: Map<string, FakeEl>;
	markAllReadImpl?: () => Promise<void>;
}

function fakeController(opts: FakeControllerOptions = {}): UnreadController {
	const unreadPaths = opts.unreadPaths ?? new Set<string>();
	const lastReadAtMap = opts.lastReadAtMap ?? new Map<string, number>();
	const entries = opts.entries ?? new Map<string, { author: string; at: number; summary?: string } | null>();
	const changelogFiles = opts.changelogFiles ?? new Map<string, FakeEl>();
	const markAllReadImpl = opts.markAllReadImpl ?? (async () => {});

	const calls = {
		markRead: vi.fn(async (_path: string) => {
			unreadPaths.delete(_path);
		}),
		markUnread: vi.fn((_path: string) => {
			unreadPaths.add(_path);
		}),
		markAllRead: vi.fn(() => markAllReadImpl()),
	};

	const listeners = new Set<() => void>();

	const ctrl = {
		isUnread: (path: string) => unreadPaths.has(path),
		getUnread: () => [...unreadPaths].map((p) => ({ path: p, reason: "changed" as const, hash: "h" })),
		lastReadAt: (path: string) => lastReadAtMap.get(path) ?? 0,
		markRead: calls.markRead,
		markUnread: calls.markUnread,
		markAllRead: calls.markAllRead,
		onChange: (listener: () => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		emitChanged: () => {
			for (const fn of listeners) fn();
		},
		changelogReader: {
			latestFor: async (path: string, _since: number) => entries.get(path) ?? null,
			changelogFile: (path: string) => changelogFiles.get(path) ?? null,
			invalidate: () => {},
		},
	} as unknown as UnreadController & { emitChanged: () => void };

	return ctrl;
}

// ── fake app / settings / store ────────────────────────────────────────────

function bannerApp(contentEl: FakeEl, filePath: string): App {
	// Extend the stubbed MarkdownView so `leaf.view instanceof MarkdownView`
	// resolves to true inside BannerManager.reconcile().
	class FakeMarkdownView extends MarkdownView {
		contentEl = contentEl;
		file = { path: filePath, stat: { mtime: 1000 } };
	}
	const view = new FakeMarkdownView();
	const leaf = { id: "leaf-1", view };
	return {
		workspace: {
			getLeavesOfType: (type: string) => (type === "markdown" ? [leaf] : []),
			getLeaf: () => ({ openFile: async () => {} }),
		},
		vault: {
			getAbstractFileByPath: (path: string) =>
				path === filePath ? { path, stat: { mtime: 1000 } } : null,
		},
	} as unknown as App;
}

function fakeSettings(overrides: Partial<UnreadChangesSettings> = {}): () => UnreadChangesSettings {
	return () => ({
		stateFolder: "_unread/state",
		changelogFolder: "_changelog",
		markReadMode: "dwell" as const,
		dwellSeconds: 3,
		excludedFolders: [],
		showFolderCounts: true,
		showBanner: true,
		...overrides,
	});
}

function fakeStore(): LocalStore {
	return {} as unknown as LocalStore;
}

function inboxApp(filePaths: string[]): { app: App; files: Map<string, { path: string; stat: { mtime: number }; basename: string; parent: { path: string } }> } {
	const files = new Map<string, { path: string; stat: { mtime: number }; basename: string; parent: { path: string } }>();
	for (const p of filePaths) {
		const basename = p.split("/").pop() ?? p;
		const parentPath = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
		files.set(p, { path: p, stat: { mtime: 2000 }, basename, parent: { path: parentPath } });
	}
	const app = {
		vault: {
			getAbstractFileByPath: (path: string) => files.get(path) ?? null,
		},
		workspace: {
			getLeaf: () => ({ openFile: async () => {} }),
		},
	} as unknown as App;
	return { app, files };
}

/**
 * InboxView.redraw() filters rows via `file instanceof TFile`. Under the stub
 * `obsidian` module, TFile is an empty class, so plain objects fail the check.
 * This patches the stubbed TFile to recognise our fake file objects.
 */
function patchTFile(): void {
	Object.defineProperty(TFile, Symbol.hasInstance, {
		value: (obj: unknown) => obj !== null && typeof obj === "object" && "path" in (obj as Record<string, unknown>),
		configurable: true,
	});
}

// ── tests ──────────────────────────────────────────────────────────────────

beforeEach(() => {
	Notice.reset();
	installDomGlobals();
	patchTFile();
});

afterEach(() => {
	vi.restoreAllMocks();
});

// ─── Banner ────────────────────────────────────────────────────────────────

describe("BannerManager read/unread toggle", () => {
	test("marks an unread banner read", async () => {
		const path = "Notes/A.md";
		const contentEl = contentElWithFirst();
		const ctrl = fakeController({
			unreadPaths: new Set([path]),
			entries: new Map([[path, { author: "Alice", at: 2000 }]]),
		});
		const manager = new BannerManager(
			bannerApp(contentEl, path),
			ctrl,
			fakeStore(),
			fakeSettings(),
		);

		await manager.reconcile();

		const readBtn = contentEl.findButton("Mark read");
		expect(readBtn).not.toBeNull();
		readBtn!.click();
		expect((ctrl as unknown as { markRead: { mock: { calls: string[][] } } }).markRead.mock.calls).toEqual([[path]]);
	});

	test("toggles a read sticky banner back to unread", async () => {
		const path = "Notes/A.md";
		const contentEl = contentElWithFirst();
		const ctrl = fakeController({
			unreadPaths: new Set([path]),
			entries: new Map([[path, { author: "Alice", at: 2000 }]]),
		});
		const manager = new BannerManager(
			bannerApp(contentEl, path),
			ctrl,
			fakeStore(),
			fakeSettings(),
		);

		// initial render: unread, click to mark read
		await manager.reconcile();
		contentEl.findButton("Mark read")!.click();
		await vi.waitFor(() => {
			expect((ctrl as unknown as { markRead: { mock: { calls: unknown[][] } } }).markRead.mock.calls).toHaveLength(1);
		});

		// controller reports read now — banner should reconcile to "Mark unread"
		await manager.reconcile();

		const unreadBtn = contentEl.findButton("Mark unread");
		expect(unreadBtn).not.toBeNull();
		expect(unreadBtn!.disabled).toBe(false);

		// clicking the reverse toggle calls markUnread once, not markRead
		const beforeMarkRead = (ctrl as unknown as { markRead: { mock: { calls: unknown[][] } } }).markRead.mock.calls.length;
		unreadBtn!.click();
		expect((ctrl as unknown as { markUnread: { mock: { calls: unknown[][] } } }).markUnread.mock.calls).toEqual([[path]]);
		expect((ctrl as unknown as { markRead: { mock: { calls: unknown[][] } } }).markRead.mock.calls).toHaveLength(beforeMarkRead);
	});
});

// ─── Inbox ─────────────────────────────────────────────────────────────────

describe("InboxView bulk read control", () => {
	test("renders Mark all as read in a non-empty inbox", async () => {
		const { app } = inboxApp(["Projects/A.md"]);
		const ctrl = fakeController({
			unreadPaths: new Set(["Projects/A.md"]),
			entries: new Map([["Projects/A.md", { author: "Bob", at: 2000 }]]),
		});
		const view = new InboxView({} as never, ctrl);
		(view as unknown as { app: App }).app = app;
		(view as unknown as { contentEl: FakeEl }).contentEl = el("contentEl");

		await view.onOpen();

		const contentEl = (view as unknown as { contentEl: FakeEl }).contentEl;
		expect(contentEl.findButton("Mark all as read")).not.toBeNull();
	});

	test("omits the bulk action in an empty inbox", async () => {
		const ctrl = fakeController({
			unreadPaths: new Set(),
		});
		const view = new InboxView({} as never, ctrl);
		(view as unknown as { app: App }).app = inboxApp([]).app;
		(view as unknown as { contentEl: FakeEl }).contentEl = el("contentEl");

		await view.onOpen();

		const contentEl = (view as unknown as { contentEl: FakeEl }).contentEl;
		expect(contentEl.findButton("Mark all as read")).toBeNull();
	});

	test("prevents duplicate bulk read on rapid clicks and mid-pending redraw", async () => {
		let resolveBulk: () => void = () => {};
		const ctrl = fakeController({
			unreadPaths: new Set(["Projects/A.md"]),
			entries: new Map([["Projects/A.md", { author: "Bob", at: 2000 }]]),
			markAllReadImpl: () => new Promise<void>((resolve) => {
				resolveBulk = resolve;
			}),
		});
		const { app } = inboxApp(["Projects/A.md"]);
		const view = new InboxView({} as never, ctrl);
		(view as unknown as { app: App }).app = app;
		(view as unknown as { contentEl: FakeEl }).contentEl = el("contentEl");

		await view.onOpen();
		const contentEl = (view as unknown as { contentEl: FakeEl }).contentEl;

		// click twice rapidly
		contentEl.findButton("Mark all as read")!.click();
		contentEl.findButton("Mark all as read")!.click();

		// simulate controller recompute -> onChange -> redraw while pending
		(ctrl as unknown as { emitChanged: () => void }).emitChanged();
		await vi.waitFor(() => {
			expect(contentEl.findButton("Marking all as read\u2026")).not.toBeNull();
		});
		const pendingBtn = contentEl.findButton("Marking all as read\u2026")!;
		expect(pendingBtn.disabled).toBe(true);

		// assert controller invoked exactly once despite double click + redraw
		const markAllReadCalls = (ctrl as unknown as { markAllRead: { mock: { calls: unknown[][] } } }).markAllRead.mock.calls;
		expect(markAllReadCalls).toHaveLength(1);

		resolveBulk();
		await vi.waitFor(() => {
			expect(contentEl.findButton("Mark all as read")).not.toBeNull();
		});
		const restoredBtn = contentEl.findButton("Mark all as read")!;
		expect(restoredBtn.disabled).toBe(false);
	});

	test("reconciles successful bulk read: control disappears when inbox empties", async () => {
		const paths = ["Projects/A.md"];
		const ctrl = fakeController({
			unreadPaths: new Set(paths),
			entries: new Map([["Projects/A.md", { author: "Bob", at: 2000 }]]),
			markAllReadImpl: async () => {
				// simulate controller emptying the unread set on success
				paths.forEach((p) => (ctrl as unknown as { isUnread: (p: string) => boolean; markRead: (p: string) => void }).markRead(p));
			},
		});
		const { app } = inboxApp(["Projects/A.md"]);
		const view = new InboxView({} as never, ctrl);
		(view as unknown as { app: App }).app = app;
		(view as unknown as { contentEl: FakeEl }).contentEl = el("contentEl");

		await view.onOpen();
		const contentEl = (view as unknown as { contentEl: FakeEl }).contentEl;

		contentEl.findButton("Mark all as read")!.click();
		await vi.waitFor(() => {
			expect(contentEl.findButton("Mark all as read")).toBeNull();
		});
		// inbox should now show the empty-state message
		expect(contentEl.findByText("All caught up — no unread changes.")).not.toBeNull();
	});

	test("recovers from rejected bulk read: restores interactivity and shows notice", async () => {
		const ctrl = fakeController({
			unreadPaths: new Set(["Projects/A.md"]),
			entries: new Map([["Projects/A.md", { author: "Bob", at: 2000 }]]),
			markAllReadImpl: () => Promise.reject(new Error("io")),
		});
		const { app } = inboxApp(["Projects/A.md"]);
		const view = new InboxView({} as never, ctrl);
		(view as unknown as { app: App }).app = app;
		(view as unknown as { contentEl: FakeEl }).contentEl = el("contentEl");

		await view.onOpen();
		const contentEl = (view as unknown as { contentEl: FakeEl }).contentEl;

		contentEl.findButton("Mark all as read")!.click();

		await vi.waitFor(() => {
			expect(contentEl.findButton("Mark all as read")).not.toBeNull();
		});
		const restoredBtn = contentEl.findButton("Mark all as read")!;
		expect(restoredBtn.disabled).toBe(false);

		expect(Notice.messages).toContain("Not every note could be marked read.");
	});
});
