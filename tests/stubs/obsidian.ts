// Minimal stub of the 'obsidian' module for unit tests.
// Core logic modules are pure and must not need this; it exists so files that
// transitively import 'obsidian' types still resolve under vitest.

export class Plugin {}
export class ItemView {
	app: unknown;
	containerEl: unknown;
	contentEl: unknown;
	constructor(leaf?: unknown) {
		this.app = {};
		this.containerEl = {};
		this.contentEl = {};
	}
}
export class Modal {
	constructor(_app: unknown) {}
	open(): void {}
	close(): void {}
}
export class Notice {
	static messages: string[] = [];
	constructor(message: string) {
		Notice.messages.push(message);
	}
	static reset(): void {
		Notice.messages = [];
	}
}
export class PluginSettingTab {}
export class Setting {}
export class TFile {}
export class TFolder {}
export class MarkdownView {
	static readonly __isMarkdownView = true;
}
export const Platform = { isMobile: false, isDesktopApp: true, isIosApp: false };
export function normalizePath(p: string): string {
	return p.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
}
// BannerManager.render calls `createDiv(...)` as a bare global.  Obsidian
// injects this onto the global scope at runtime; tests must do the same.
// The actual factory is installed by the test harness (see read-controls.test.ts
// `installDomGlobals`) so that created elements are inspectable FakeEl nodes.
export function createDiv(_o?: unknown): unknown {
	return createDivFactory();
}
export function createEl(_tag: string, _o?: unknown): unknown {
	return createDivFactory();
}
export function createSpan(_o?: unknown): unknown {
	return createDivFactory();
}
// indirection so the test harness can swap in a real FakeEl factory
export let createDivFactory: () => unknown = () => ({
	classList: { add: () => {}, remove: () => {}, contains: () => false },
	empty: () => {},
	remove: () => {},
	createEl: () => createDivFactory(),
	createDiv: () => createDivFactory(),
	createSpan: () => createDivFactory(),
	addEventListener: () => {},
	insertBefore: (n: unknown) => n,
	textContent: "",
});
export function _setCreateDivFactory(fn: () => unknown): void {
	(createDivFactory as () => unknown) = fn;
}
(globalThis as Record<string, unknown>).createDiv = createDiv;
(globalThis as Record<string, unknown>).createEl = createEl;
(globalThis as Record<string, unknown>).createSpan = createSpan;
export function debounce<T extends (...args: never[]) => void>(fn: T): T {
	return fn;
}
export function requireApiVersion(_v: string): boolean {
	return true;
}
