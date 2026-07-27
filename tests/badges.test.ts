import type { App } from "obsidian";
import { describe, expect, test } from "vitest";
import type { UnreadController } from "../src/controller";
import type { UnreadChangesSettings } from "../src/settings";
import { BadgeManager } from "../src/ui/badges";

class FakeClassList {
	private classes: Set<string>;

	constructor(classes: string[]) {
		this.classes = new Set(classes);
	}

	contains(cls: string): boolean {
		return this.classes.has(cls);
	}

	toggle(cls: string, force?: boolean): boolean {
		const shouldHave = force ?? !this.classes.has(cls);
		if (shouldHave) this.classes.add(cls);
		else this.classes.delete(cls);
		return shouldHave;
	}

	remove(...classes: string[]): void {
		for (const cls of classes) this.classes.delete(cls);
	}
}

class FakeElement {
	classList: FakeClassList;
	private attrs = new Map<string, string>();

	constructor(...classes: string[]) {
		this.classList = new FakeClassList(classes);
	}

	hasClass(cls: string): boolean {
		return this.classList.contains(cls);
	}

	setAttribute(name: string, value: string): void {
		this.attrs.set(name, value);
	}

	getAttribute(name: string): string | null {
		return this.attrs.get(name) ?? null;
	}

	removeAttribute(name: string): void {
		this.attrs.delete(name);
	}
}

class StubMutationObserver {
	constructor(_callback: MutationCallback) {}
	observe(): void {}
	disconnect(): void {}
	takeRecords(): MutationRecord[] {
		return [];
	}
}

globalThis.MutationObserver = StubMutationObserver as unknown as typeof MutationObserver;

function el(...classes: string[]): HTMLElement {
	return new FakeElement(...classes) as unknown as HTMLElement;
}

function managerFor(
	fileItems: Record<string, { selfEl: HTMLElement }>,
	showFolderCounts: boolean,
): BadgeManager {
	const controller = {
		unreadPaths: () => new Set(["Projects/Alpha/Status.md"]),
		folderCounts: () =>
			new Map([
				["Projects", 1],
				["Projects/Alpha", 1],
			]),
	} as unknown as UnreadController;
	const view = { containerEl: el("nav-files-container"), fileItems };
	const leaf = { view, loadIfDeferred: async () => undefined };
	const app = {
		workspace: {
			getLeavesOfType: (type: string) => (type === "file-explorer" ? [leaf] : []),
		},
	} as unknown as App;
	const settings = () => ({ showFolderCounts }) as UnreadChangesSettings;
	return new BadgeManager(app, controller, settings);
}

describe("BadgeManager", () => {
	test("keeps folder unread markers visible when numeric counts are disabled", async () => {
		const projects = el("nav-folder-title");
		const alpha = el("nav-folder-title");
		const status = el("nav-file-title");
		const manager = managerFor(
			{
				Projects: { selfEl: projects },
				"Projects/Alpha": { selfEl: alpha },
				"Projects/Alpha/Status.md": { selfEl: status },
			},
			false,
		);

		await manager.refresh();

		expect((projects as unknown as FakeElement).hasClass("uc-has-unread")).toBe(true);
		expect((alpha as unknown as FakeElement).hasClass("uc-has-unread")).toBe(true);
		expect((projects as unknown as FakeElement).getAttribute("data-uc-count")).toBe(null);
		expect((status as unknown as FakeElement).hasClass("uc-unread")).toBe(true);
	});

	test("normalizes trailing slash folder keys from Obsidian private fileItems", async () => {
		const projects = el("nav-folder-title");
		const alpha = el("nav-folder-title");
		const manager = managerFor(
			{
				"Projects/": { selfEl: projects },
				"Projects/Alpha/": { selfEl: alpha },
			},
			true,
		);

		await manager.refresh();

		expect((projects as unknown as FakeElement).hasClass("uc-has-unread")).toBe(true);
		expect((projects as unknown as FakeElement).getAttribute("data-uc-count")).toBe("1");
		expect((alpha as unknown as FakeElement).hasClass("uc-has-unread")).toBe(true);
		expect((alpha as unknown as FakeElement).getAttribute("data-uc-count")).toBe("1");
	});
});
