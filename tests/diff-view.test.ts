import { describe, expect, test } from "vitest";
import { _setCreateDivFactory } from "./stubs/obsidian";
import { diffTexts, collapseContext } from "../src/core/unified-diff";
import { renderDiff } from "../src/ui/diff-view";

class El {
	children: El[] = [];
	parentElement: El | null = null;
	classList = new Set<string>();
	textContent = "";
	private listeners = new Map<string, () => void>();
	constructor(public tag = "div", opts: { cls?: string; text?: string } = {}) {
		for (const cls of opts.cls?.split(/\s+/) ?? []) if (cls) this.classList.add(cls);
		this.textContent = opts.text ?? "";
	}
	empty(): void { this.children = []; }
	createEl(tag: string, opts: { cls?: string; text?: string } = {}): El { const child = new El(tag, opts); child.parentElement = this; this.children.push(child); return child; }
	createDiv(opts?: { cls?: string; text?: string }): El { return this.createEl("div", opts); }
	createSpan(opts?: { cls?: string; text?: string }): El { return this.createEl("span", opts); }
	addEventListener(event: string, cb: () => void): void { this.listeners.set(event, cb); }
	click(): void { this.listeners.get("click")?.(); }
	appendChild(node: El): El { node.parentElement = this; this.children.push(node); return node; }
	insertBefore(node: El, ref: El | null): El { if (node.parentElement) node.parentElement.children = node.parentElement.children.filter((child) => child !== node); node.parentElement = this; const index = ref ? this.children.indexOf(ref) : this.children.length; this.children.splice(index < 0 ? this.children.length : index, 0, node); return node; }
	remove(): void { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((child) => child !== this); }
	findAll(cls: string): El[] { return [this, ...this.children.flatMap((child) => child.findAll(cls))].filter((el) => el.classList.has(cls)); }
}

describe("diff view", () => {
	test("renders rows with gutters and markers", () => {
		const root = new El();
		_setCreateDivFactory(() => new El());
		renderDiff(root as unknown as HTMLElement, diffTexts("old", "new"));
		const rows = root.findAll("uc-dv-row");
		expect(rows.map((row) => [...row.classList])).toEqual([["uc-dv-row", "uc-dv-removed"], ["uc-dv-row", "uc-dv-added"]]);
		expect(rows[1].findAll("uc-dv-num-new")[0].textContent).toBe("1");
		expect(rows[1].findAll("uc-dv-num-old")[0].textContent).toBe("");
	});

	test("expands collapsed rows in place", () => {
		const root = new El();
		const model = collapseContext(diffTexts("a\nb\nc\nd\ne\nf\nold", "a\nb\nc\nd\ne\nf\nnew"), 2);
		renderDiff(root as unknown as HTMLElement, model);
		const collapsed = root.findAll("uc-dv-collapsed")[0];
		expect(collapsed.findAll("uc-dv-text")[0].textContent).toContain("2 unchanged lines");
		collapsed.click();
		expect(root.findAll("uc-dv-collapsed")).toHaveLength(0);
		expect(root.findAll("uc-dv-row")).toHaveLength(8);
	});

	test("caps initial rendering at 400 rows", () => {
		const root = new El();
		const before = Array.from({ length: 401 }, (_, i) => `line ${i}`).join("\n");
		renderDiff(root as unknown as HTMLElement, diffTexts(before, `${before}\nlast`));
		expect(root.findAll("uc-dv-row")).toHaveLength(400);
		expect(root.findAll("uc-dv-show-rest")).toHaveLength(1);
	});

	test("does not use innerHTML or outerHTML", async () => {
		const source = await import.meta.glob("../src/ui/diff-view.ts", { query: "?raw", import: "default", eager: true });
		expect(Object.values(source)[0] as string).not.toMatch(/innerHTML|outerHTML/);
	});
});
