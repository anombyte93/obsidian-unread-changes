import { App, PluginSettingTab, Setting, TFile } from "obsidian";
import type UnreadChangesPlugin from "./main";

export type MarkReadMode = "dwell" | "instant" | "manual";

export interface UnreadChangesSettings {
	/** vault folder holding per-device read-state JSON files */
	stateFolder: string;
	/** vault folder holding per-note changelog notes */
	changelogFolder: string;
	correctionsFolder: string;
	inboxSections: boolean;
	outputTemplatesFolder: string;
	markReadMode: MarkReadMode;
	dwellSeconds: number;
	/** extra folders to never track (state/changelog folders are always excluded) */
	excludedFolders: string[];
	showFolderCounts: boolean;
	showBanner: boolean;
	diffWrapLines: boolean;
	/** Local Moll-E daemon that delivers "Send to Astra" into her live session. */
	astraEndpoint: string;
	/**
	 * Who to send to. An alias like "astra" is resolved by the daemon to whichever
	 * generation is currently alive, so this never needs updating when she is
	 * reincarnated. A literal session name also works.
	 */
	astraTarget: string;
}

export const DEFAULT_SETTINGS: UnreadChangesSettings = {
	stateFolder: "_unread/state",
	changelogFolder: "_changelog",
	correctionsFolder: "_unread/corrections",
	inboxSections: false,
	outputTemplatesFolder: "AI-Context/Templates/Output",
	markReadMode: "dwell",
	dwellSeconds: 3,
	excludedFolders: [],
	showFolderCounts: true,
	showBanner: true,
	diffWrapLines: true,
	astraEndpoint: "http://127.0.0.1:3100",
	astraTarget: "astra",
};

/** Folders that must never be tracked: the exact state + changelog folders, plus user extras. */
export function effectiveExclusions(settings: UnreadChangesSettings): string[] {
	const folders = new Set<string>();
	for (const folder of [settings.stateFolder, settings.changelogFolder, settings.correctionsFolder, ...settings.excludedFolders]) {
		const trimmed = folder.trim().replace(/\/+$/, "");
		if (trimmed) folders.add(trimmed);
	}
	return [...folders];
}

export class UnreadChangesSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: UnreadChangesPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Device name")
			.setDesc("Shown in attribution for reads/edits from this device (stored on this device only).")
			.addText((text) =>
				text.setValue(this.plugin.getDeviceName()).onChange((value) => {
					this.plugin.setDeviceName(value);
				}),
			);

		new Setting(containerEl)
			.setName("Mark as read")
			.setDesc("How a note gets marked read when you view it.")
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({ dwell: "After viewing a few seconds", instant: "As soon as opened", manual: "Only manually" })
					.setValue(this.plugin.settings.markReadMode)
					.onChange(async (value) => {
						this.plugin.settings.markReadMode = value as MarkReadMode;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Dwell time (seconds)")
			.setDesc("Seconds a note must stay open before it counts as read (dwell mode).")
			.addSlider((slider) =>
				slider
					.setLimits(1, 30, 1)
					.setValue(this.plugin.settings.dwellSeconds)
					.onChange(async (value) => {
						this.plugin.settings.dwellSeconds = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Show folder unread counts")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showFolderCounts).onChange(async (value) => {
					this.plugin.settings.showFolderCounts = value;
					await this.plugin.saveSettings();
					this.plugin.controller?.emitChanged();
				}),
			);

		new Setting(containerEl)
			.setName("Show banner on changed notes")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showBanner).onChange(async (value) => {
					this.plugin.settings.showBanner = value;
					await this.plugin.saveSettings();
					this.plugin.controller?.emitChanged();
				}),
			);

		new Setting(containerEl)
			.setName("Wrap diff lines")
			.setDesc("Wrap long diff lines for easier reading on a phone.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.diffWrapLines).onChange(async (value) => {
					this.plugin.settings.diffWrapLines = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Group the inbox into sections")
			.setDesc("Splits the inbox into three parts instead of one flat list: what needs you, what to read, and what you have already seen.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.inboxSections).onChange(async (value) => {
					this.plugin.settings.inboxSections = value;
					await this.plugin.saveSettings();
					this.plugin.controller?.emitChanged();
				}),
			);

		new Setting(containerEl)
			.setName("Excluded folders")
			.setDesc("One folder per line; notes inside are never tracked. The state and changelog folders are always excluded.")
			.addTextArea((text) =>
				text
					.setValue(this.plugin.settings.excludedFolders.join("\n"))
					.onChange(async (value) => {
						this.plugin.settings.excludedFolders = value
							.split("\n")
							.map((s) => s.trim())
							.filter(Boolean);
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Changelog folder")
			.setDesc("Vault folder where per-note changelogs live.")
			.addText((text) =>
				text.setValue(this.plugin.settings.changelogFolder).onChange(async (value) => {
					this.plugin.settings.changelogFolder = value.replace(/\/+$/, "") || "_changelog";
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Read-state folder")
			.setDesc("Vault folder where per-device read-state files live. Must be a visible folder (outside the config folder) so it syncs.")
			.addText((text) =>
				text.setValue(this.plugin.settings.stateFolder).onChange(async (value) => {
					this.plugin.settings.stateFolder = value.replace(/\/+$/, "") || "_unread/state";
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Corrections folder")
			.setDesc("Vault folder where urgency corrections are stored.")
			.addText((text) =>
				text.setValue(this.plugin.settings.correctionsFolder).onChange(async (value) => {
					this.plugin.settings.correctionsFolder = value.replace(/\/+$/, "") || "_unread/corrections";
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl).setName("Send to Astra").setHeading();
		containerEl.createEl("p", {
			text: "Hand a note to your assistant with a comment, from the note itself. Desktop only: it talks to a daemon running on this machine.",
		});
		new Setting(containerEl)
			.setName("Send to")
			.setDesc('An alias like "astra" is resolved to whichever generation is running, so this keeps working when she is restarted. A session name also works.')
			.addText((text) =>
				text.setValue(this.plugin.settings.astraTarget).onChange(async (value) => {
					this.plugin.settings.astraTarget = value.trim() || "astra";
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Moll-E address")
			.setDesc("The local daemon that delivers the message. Change this only if you moved it.")
			.addText((text) =>
				text.setValue(this.plugin.settings.astraEndpoint).onChange(async (value) => {
					this.plugin.settings.astraEndpoint = value.trim().replace(/\/+$/, "") || "http://127.0.0.1:3100";
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl).setName("Output templates").setHeading();
		containerEl.createEl("p", { text: "These are ordinary notes in your vault. Edit them and every AI write follows the new shape." });
		new Setting(containerEl)
			.setName("Output templates folder")
			.setDesc("Vault folder containing the templates used by AI writers.")
			.addText((text) =>
				text.setValue(this.plugin.settings.outputTemplatesFolder).onChange(async (value) => {
					this.plugin.settings.outputTemplatesFolder = value.replace(/\/+$/, "") || "AI-Context/Templates/Output";
					await this.plugin.saveSettings();
					this.display();
				}),
			);

		for (const name of ["report", "debrief", "decision", "log", "plan", "uat-wave", "STYLE"]) {
			const path = `${this.plugin.settings.outputTemplatesFolder}/${name}.md`;
			const exists = this.app.vault.getAbstractFileByPath(path) instanceof TFile;
			new Setting(containerEl)
				.setName(name)
				.setDesc(exists ? "Open the template note." : "Not found in this vault.")
				.addButton((button) =>
					button.setButtonText("Open").setDisabled(!exists).onClick(() => {
						if (exists) void this.app.workspace.openLinkText(path, "", true);
					}),
				);
		}
	}
}
