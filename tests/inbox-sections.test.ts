import { describe, expect, test } from "vitest";
import type { App } from "obsidian";
import { TFile } from "obsidian";
import { _setCreateDivFactory } from "./stubs/obsidian";
import { InboxView } from "../src/ui/inbox-view";
import type { UnreadController } from "../src/controller";

class El {
	children: El[] = [];
	parentElement: El | null = null;
	classList = new Set<string>();
	textContent = "";
	disabled = false;
	private listeners = new Map<string, () => void>();
	constructor(public tag = "div", opts: { cls?: string; text?: string; disabled?: boolean } = {}) {
		for (const cls of opts.cls?.split(/\s+/) ?? []) if (cls) this.classList.add(cls);
		this.textContent = opts.text ?? "";
		this.disabled = opts.disabled ?? false;
	}
	empty(): void { this.children = []; }
	createEl(tag: string, opts: { cls?: string; text?: string; disabled?: boolean } = {}): El {
		const child = new El(tag, opts); child.parentElement = this; this.children.push(child); return child;
	}
	createDiv(opts?: { cls?: string; text?: string }): El { return this.createEl("div", opts); }
	createSpan(opts?: { cls?: string; text?: string }): El { return this.createEl("span", opts); }
	addEventListener(event: string, cb: () => void): void { this.listeners.set(event, cb); }
	click(): void { this.listeners.get("click")?.(); }
	findAll(cls: string): El[] { return [this, ...this.children.flatMap((child) => child.findAll(cls))].filter((el) => el.classList.has(cls)); }
	findText(text: string): El | undefined { return [this, ...this.children.map((child) => child.findText(text)).filter((child): child is El => child !== undefined)].find((el) => el.textContent === text); }
}

function controller(entries: Record<string, { author: string; summary: string; at: number; urgency?: string; changeType?: string } | null>, unreadPaths = Object.keys(entries)) : UnreadController {
	const paths = unreadPaths;
	return {
		getUnread: () => paths.map((path) => ({ path, reason: "changed", hash: "h" })),
		isUnread: () => false,
		lastReadAt: () => 0,
		onChange: () => () => {},
		changelogReader: { latestFor: async (path: string) => entries[path] ?? null },
	} as unknown as UnreadController;
}

function setup(entries: Record<string, { author: string; summary: string; at: number; urgency?: string; changeType?: string } | null>, options: Record<string, unknown> = {}, unreadPaths = Object.keys(entries)) {
	Object.defineProperty(TFile, Symbol.hasInstance, { value: (obj: unknown) => obj !== null && typeof obj === "object" && "path" in (obj as object), configurable: true });
	const files = Object.fromEntries(Object.keys(entries).map((path) => [path, { path, basename: path.split("/").pop(), stat: { mtime: entries[path]?.at ?? 1 }, parent: { path: "Notes" } }]));
	const app = { vault: { getAbstractFileByPath: (path: string) => files[path as keyof typeof files] ?? null }, workspace: { getLeaf: () => ({ openFile: async () => {} }) } } as unknown as App;
	const view = new InboxView({} as never, controller(entries, unreadPaths), { sectionsEnabled: () => true, ...options });
	(view as unknown as { app: App }).app = app;
	const root = new El();
	(view as unknown as { contentEl: El }).contentEl = root;
	return { view, root };
}

describe("sectioned inbox", () => {
	test("puts mixed rows into ordered Needs you and Reads sections", async () => {
		const { view, root } = setup({
			"a.md": { author: "A", summary: "decision", at: 10, urgency: "decision" },
			"b.md": { author: "B", summary: "action old", at: 5, urgency: "action" },
			"c.md": { author: "C", summary: "action new", at: 20, urgency: "action" },
			"d.md": { author: "D", summary: "read", at: 30, urgency: "fyi" },
		});
		await view.onOpen();
		expect(root.findText("Needs you (3)")).toBeDefined();
		expect(root.findText("Reads (1)")).toBeDefined();
		const titles = root.findAll("uc-inbox-title").map((el) => el.textContent);
		expect(titles).toEqual(["a.md", "c.md", "b.md", "d.md"]);
	});

	test("sends missing and malformed metadata to Reads", async () => {
		const { view, root } = setup({ "missing.md": null, "garbage.md": { author: "G", summary: "x", at: 2, urgency: "wat" } });
		await view.onOpen();
		expect(root.findText("Reads (2)")).toBeDefined();
		expect(root.findText("Needs you (0)")).toBeDefined();
	});

	test("uses the flat list when the flag is off", async () => {
		const { view, root } = setup({ "a.md": { author: "A", summary: "x", at: 1 } }, { sectionsEnabled: () => false });
		await view.onOpen();
		expect(root.findText("Needs you (1)")).toBeUndefined();
		expect(root.findAll("uc-inbox-item")).toHaveLength(1);
	});

	test("renders a capped, newest-first Trail", async () => {
		const entries: Record<string, { author: string; summary: string; at: number }> = {};
		for (let i = 0; i < 25; i++) entries[`read-${i}.md`] = { author: "A", summary: "x", at: i };
		const { view, root } = setup(entries, { recentlyRead: () => Object.keys(entries).map((path, i) => ({ path, readAt: i })) }, []);
		await view.onOpen();
		expect(root.findText("Trail (20)")).toBeDefined();
		expect(root.findAll("uc-inbox-trail")).toHaveLength(20);
	});

	test("bump callback receives the urgency transition", async () => {
		const calls: unknown[][] = [];
		const { view, root } = setup({ "a.md": { author: "A", summary: "x", at: 1, urgency: "fyi" } }, { onBump: (...args: unknown[]) => calls.push(args) });
		await view.onOpen();
		root.findText("a.md")?.parentElement?.findText("a.md");
		const button = root.findText("↑");
		expect(button).toBeDefined();
		button!.click();
		expect(calls).toEqual([["a.md", "fyi", "action"]]);
	});
});
