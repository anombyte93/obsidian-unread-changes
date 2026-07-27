import { MarkdownView, Menu, Notice, Platform, Plugin, TAbstractFile, TFile, TFolder, debounce, requestUrl } from "obsidian";
import { UnreadController } from "./controller";
import { CorrectionsStore, type CorrectionsIO, type Urgency } from "./core/corrections";
import { ChangelogReader } from "./services/changelog-reader";
import { LocalStore } from "./services/local-store";
import { StateSync } from "./services/state-sync";
import { DEFAULT_SETTINGS, UnreadChangesSettingTab, type UnreadChangesSettings } from "./settings";
import { BadgeManager } from "./ui/badges";
import { BannerManager } from "./ui/banner";
import { DiffModal } from "./ui/diff-modal";
import { INBOX_VIEW_TYPE, InboxView } from "./ui/inbox-view";
import { SendToAstraModal } from "./ui/send-to-astra-modal";

export default class UnreadChangesPlugin extends Plugin {
	settings: UnreadChangesSettings = { ...DEFAULT_SETTINGS };
	controller: UnreadController | null = null;
	private badges: BadgeManager | null = null;
	private banner: BannerManager | null = null;
	private store: LocalStore | null = null;
	private corrections: CorrectionsStore | null = null;
	private dwellTimer: number | null = null;

	async onload(): Promise<void> {
		this.store = new LocalStore(this.app);
		await this.loadSettings();

		const deviceId = this.store.getDeviceId();
		if (!this.store.getDeviceName()) {
			this.store.setDeviceName(Platform.isMobile ? "Mobile" : "Desktop");
		}

		const stateSync = new StateSync(this.app.vault, () => this.settings.stateFolder, deviceId);
		const changelogReader = new ChangelogReader(this.app.vault, () => this.settings.changelogFolder);
		this.controller = new UnreadController(
			this.app,
			() => this.settings,
			() => this.getDeviceName(),
			this.store,
			stateSync,
			changelogReader,
			deviceId,
		);
		this.corrections = new CorrectionsStore(this.correctionsIO(), deviceId, () => this.settings.correctionsFolder);

		this.badges = new BadgeManager(this.app, this.controller, () => this.settings, {
			typeFor: (path) => this.controller?.metaFor(path)?.changeType,
			urgencyFor: (path) => this.controller?.metaFor(path)?.urgency,
		});
		this.banner = new BannerManager(this.app, this.controller, this.store, () => this.settings, {
			onBump: (path, from, to) => this.handleBump(path, from, to),
		});

		this.registerView(
			INBOX_VIEW_TYPE,
			(leaf) =>
				new InboxView(leaf, this.controller!, {
					sectionsEnabled: () => this.settings.inboxSections,
					recentlyRead: () => this.controller?.recentReads(20) ?? [],
					onBump: (path, from, to) => this.handleBump(path, from, to),
				}),
		);
		this.addSettingTab(new UnreadChangesSettingTab(this.app, this));
		this.addRibbonIcon("inbox", "Unread changes", () => void this.activateInbox());
		this.registerCommands();
		this.registerFileMenu();

		this.controller.onChange(() => {
			this.badges?.schedule();
			void this.banner?.reconcile();
			// type/urgency for newly-unread notes is fetched async, then repainted DIRECTLY —
			// going back through emitChanged here would recurse into this same listener
			void this.controller?.refreshMeta().then((changed) => {
				if (changed) this.badges?.schedule();
			});
			// a note can turn unread WHILE focused (sync write) — re-arm the dwell timer
			this.handleFileFocus();
		});

		// Everything that reads vault state waits for layout-ready — this also
		// dodges the 'create'-event flood Obsidian fires for existing files at load.
		this.app.workspace.onLayoutReady(() => void this.startTracking());
	}

	/** Vault-adapter IO for the corrections log. Never throws: a half-synced file is "no data". */
	private correctionsIO(): CorrectionsIO {
		const adapter = this.app.vault.adapter;
		return {
			read: async (path) => {
				try {
					return (await adapter.exists(path)) ? await adapter.read(path) : null;
				} catch {
					return null;
				}
			},
			write: async (path, content) => {
				const folder = path.slice(0, path.lastIndexOf("/"));
				if (folder && !(await adapter.exists(folder))) await adapter.mkdir(folder);
				await adapter.write(path, content);
			},
			list: async (folder) => {
				try {
					return (await adapter.exists(folder)) ? (await adapter.list(folder)).files : [];
				} catch {
					return [];
				}
			},
		};
	}

	/** A human overruled an AI's urgency call: record it, then show their answer immediately. */
	private async handleBump(path: string, from: Urgency, to: Urgency): Promise<void> {
		this.controller?.setUrgencyOverride(path, to);
		this.controller?.emitChanged();
		try {
			await this.corrections?.record(path, from, to);
		} catch {
			new Notice("Could not save that urgency change.");
		}
	}

	/** Replay saved corrections so a bump made on another device still shows here. */
	private async applyStoredCorrections(): Promise<void> {
		if (!this.corrections || !this.controller) return;
		let events;
		try {
			events = await this.corrections.load();
		} catch {
			return;
		}
		// load() is newest-first, so the first event seen for a path is the winning one
		const seen = new Set<string>();
		for (const event of events) {
			if (seen.has(event.path)) continue;
			seen.add(event.path);
			this.controller.setUrgencyOverride(event.path, event.to);
		}
	}

	private async startTracking(): Promise<void> {
		const controller = this.controller!;
		await controller.initialize();
		await this.applyStoredCorrections();
		await controller.refreshMeta();

		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file instanceof TFile) void controller.onVaultModify(file);
			}),
		);
		this.registerEvent(
			this.app.vault.on("create", (file) => {
				if (file instanceof TFile) void controller.onVaultCreate(file);
			}),
		);
		this.registerEvent(this.app.vault.on("delete", (file) => controller.onVaultDelete(file.path)));
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				if (file instanceof TFile) void controller.onVaultRename(file, oldPath);
			}),
		);
		this.registerEvent(
			this.app.workspace.on("editor-change", (_editor, info) => {
				const file = info.file;
				if (file) controller.noteEditorActivity(file.path);
			}),
		);

		const onActiveChange = debounce(
			() => {
				this.handleFileFocus();
				void this.banner?.reconcile();
			},
			250,
			true,
		);
		this.registerEvent(this.app.workspace.on("active-leaf-change", onActiveChange));
		this.registerEvent(this.app.workspace.on("file-open", onActiveChange));
		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				this.badges?.schedule();
				void this.banner?.reconcile();
			}),
		);

		// Post-sync catch-up when remotely-save is present (best-effort, internal API).
		const remotelySave = (this.app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins
			?.plugins?.["remotely-save"] as { syncEvent?: { on: (name: string, cb: () => void) => unknown } } | undefined;
		if (remotelySave?.syncEvent?.on) {
			remotelySave.syncEvent.on("SYNC_DONE", () => void controller.rescan());
		}

		this.badges?.schedule();
		void this.banner?.reconcile();
	}

	/** Dwell/instant mark-as-read for the newly focused note. */
	private handleFileFocus(): void {
		if (this.dwellTimer !== null) {
			window.clearTimeout(this.dwellTimer);
			this.dwellTimer = null;
		}
		const mode = this.settings.markReadMode;
		if (mode === "manual") return;
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const path = view?.file?.path;
		if (!path || !this.controller?.isUnread(path)) return;
		if (mode === "instant") {
			void this.controller.markRead(path);
			return;
		}
		this.dwellTimer = window.setTimeout(() => {
			this.dwellTimer = null;
			const stillActive = this.app.workspace.getActiveViewOfType(MarkdownView)?.file?.path === path;
			if (stillActive) void this.controller?.markRead(path);
		}, this.settings.dwellSeconds * 1000);
	}

	/**
	 * Hand a note to Astra with a comment. Everything she needs about the note is
	 * gathered here so the modal only has to collect what Hayden wants done.
	 */
	private async openSendToAstra(path: string): Promise<void> {
		const entry = await this.controller?.changelogReader.latestFor(path, 0).catch(() => null);
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const selection = view?.editor?.getSelection() || null;

		new SendToAstraModal(this.app, {
			context: {
				notePath: path,
				author: entry?.author ?? null,
				summary: entry?.summary ?? null,
				changedAtMs: entry?.at ?? null,
				nowMs: Date.now(),
				selection,
			},
			send: (message) => this.deliverToAstra(message),
		}).open();
	}

	/**
	 * POST to the local Moll-E daemon, which resolves the target and delivers into
	 * her live session.
	 *
	 * Every failure is turned into a sentence Hayden can act on. A generic
	 * "request failed" would leave him unsure whether his instruction landed, and
	 * an instruction he believes was delivered but wasn't is the worst outcome
	 * this feature can produce.
	 */
	private async deliverToAstra(message: string): Promise<void> {
		const base = this.settings.astraEndpoint.replace(/\/+$/, "");
		const target = this.settings.astraTarget;

		// requestUrl, not fetch: a plugin's fetch is subject to CORS and would be
		// blocked calling a local daemon. requestUrl goes through Obsidian's own
		// networking and works on every platform.
		let res: { status: number; json?: unknown };
		try {
			res = await requestUrl({
				url: `${base}/discord/prompt`,
				method: "POST",
				contentType: "application/json",
				body: JSON.stringify({ session: target, text: message }),
				throw: false,
			});
		} catch {
			// Almost always: the daemon is not running, or this is a device that
			// cannot reach it. Say which, rather than showing a network trace.
			throw new Error(`could not reach Moll-E at ${base}. Is it running on this machine?`);
		}

		if (res.status === 404) {
			const body = res.json as { hint?: string; error?: string } | undefined;
			throw new Error(body?.hint ?? body?.error ?? `no live session for "${target}"`);
		}
		if (res.status < 200 || res.status >= 300) {
			throw new Error(`Moll-E returned ${res.status}`);
		}
	}

	private registerCommands(): void {
		this.addCommand({
			id: "open-inbox",
			name: "Open unread inbox",
			callback: () => void this.activateInbox(),
		});
		this.addCommand({
			id: "mark-current-read",
			name: "Mark current note as read",
			checkCallback: (checking) => {
				const path = this.activeNotePath();
				if (!path) return false;
				if (!checking) void this.controller?.markRead(path);
				return true;
			},
		});
		this.addCommand({
			id: "mark-current-unread",
			name: "Mark current note as unread",
			checkCallback: (checking) => {
				const path = this.activeNotePath();
				if (!path) return false;
				if (!checking) this.controller?.markUnread(path);
				return true;
			},
		});
		this.addCommand({
			id: "mark-all-read",
			name: "Mark all notes as read",
			callback: () => {
				void this.controller?.markAllRead().then(() => new Notice("All notes marked read."));
			},
		});
		this.addCommand({
			id: "rescan",
			name: "Rescan vault for changes",
			callback: () => {
				void this.controller?.rescan().then(() => new Notice("Vault rescanned."));
			},
		});
		this.addCommand({
			id: "send-to-astra",
			name: "Send to Astra",
			checkCallback: (checking) => {
				const path = this.activeNotePath();
				if (!path) return false;
				if (!checking) void this.openSendToAstra(path);
				return true;
			},
		});
		this.addCommand({
			id: "show-diff",
			name: "Show changes since last read",
			checkCallback: (checking) => {
				const path = this.activeNotePath();
				if (!path) return false;
				if (!checking) new DiffModal(this.app, this.controller!, this.store!, path).open();
				return true;
			},
		});
		this.addCommand({
			id: "open-changelog",
			name: "Open changelog for current note",
			checkCallback: (checking) => {
				const path = this.activeNotePath();
				if (!path) return false;
				const file = this.controller?.changelogReader.changelogFile(path);
				if (!file) return false;
				if (!checking) void this.app.workspace.getLeaf(true).openFile(file);
				return true;
			},
		});
	}

	private registerFileMenu(): void {
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu: Menu, file: TAbstractFile) => {
				const controller = this.controller;
				if (!controller) return;
				// Offered on any markdown note, tracked or not: handing something to
				// Astra has nothing to do with whether it is being watched for changes.
				if (file instanceof TFile && file.extension === "md") {
					menu.addItem((item) =>
						item
							.setTitle("Send to Astra")
							.setIcon("send")
							.onClick(() => void this.openSendToAstra(file.path)),
					);
				}
				if (file instanceof TFile && controller.isTrackedNote(file.path)) {
					if (controller.isUnread(file.path)) {
						menu.addItem((item) =>
							item
								.setTitle("Mark as read")
								.setIcon("check")
								.onClick(() => void controller.markRead(file.path)),
						);
					} else {
						menu.addItem((item) =>
							item
								.setTitle("Mark as unread")
								.setIcon("dot")
								.onClick(() => controller.markUnread(file.path)),
						);
					}
				} else if (file instanceof TFolder) {
					menu.addItem((item) =>
						item
							.setTitle("Mark folder as read")
							.setIcon("check-check")
							.onClick(() => void controller.markFolderRead(file.path)),
					);
				}
			}),
		);
	}

	private activeNotePath(): string | null {
		const path = this.app.workspace.getActiveViewOfType(MarkdownView)?.file?.path ?? null;
		return path && this.controller?.isTrackedNote(path) ? path : null;
	}

	private async activateInbox(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(INBOX_VIEW_TYPE)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			return;
		}
		const leaf = this.app.workspace.getRightLeaf(false);
		if (!leaf) return;
		await leaf.setViewState({ type: INBOX_VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	getDeviceName(): string {
		return this.store?.getDeviceName() ?? "";
	}

	setDeviceName(name: string): void {
		this.store?.setDeviceName(name);
	}

	async loadSettings(): Promise<void> {
		const raw = ((await this.loadData()) ?? {}) as Record<string, unknown>;
		// deviceName used to live here; it is per-device and must not ride a synced data.json
		const legacyName = typeof raw.deviceName === "string" ? raw.deviceName : "";
		delete raw.deviceName;
		this.settings = { ...DEFAULT_SETTINGS, ...raw };
		if (legacyName && this.store && !this.store.getDeviceName()) this.store.setDeviceName(legacyName);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	onunload(): void {
		if (this.dwellTimer !== null) window.clearTimeout(this.dwellTimer);
		this.badges?.destroy();
		this.banner?.destroy();
		void this.controller?.flush();
	}
}
