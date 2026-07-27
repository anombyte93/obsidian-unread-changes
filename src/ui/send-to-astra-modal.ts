import { App, Modal, Notice, Setting } from "obsidian";
import { buildAstraMessage, validateComment, type AstraContext } from "../core/astra-message";

export interface SendToAstraDeps {
	/** Everything about the note. The comment is what this modal collects. */
	context: Omit<AstraContext, "comment">;
	/** Deliver the built message. Rejects with a human-readable reason. */
	send: (message: string) => Promise<void>;
}

/**
 * Hand the current note to Astra with a comment, without leaving Obsidian.
 *
 * The comment is mandatory: a bare note reference forces her to guess what was
 * wanted, and guessing is how the wrong thing gets actioned. The Send button
 * stays disabled until there is something to say.
 */
export class SendToAstraModal extends Modal {
	private comment = "";
	private sending = false;
	private sendButton: HTMLButtonElement | null = null;

	constructor(app: App, private deps: SendToAstraDeps) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.addClass("uc-astra-modal");
		contentEl.createEl("h3", { text: "Send to Astra" });

		const ctx = this.deps.context;
		const meta = contentEl.createDiv({ cls: "uc-astra-context" });
		meta.createDiv({ cls: "uc-astra-note", text: ctx.notePath });
		if (ctx.author || ctx.summary) {
			const parts = [ctx.author, ctx.summary ? `"${ctx.summary}"` : null].filter(Boolean);
			meta.createDiv({ cls: "uc-astra-meta", text: parts.join(" — ") });
		}
		if (ctx.selection && ctx.selection.trim()) {
			meta.createDiv({ cls: "uc-astra-meta", text: `selection: ${ctx.selection.trim().slice(0, 120)}` });
		}

		const input = contentEl.createEl("textarea", {
			cls: "uc-astra-comment",
			attr: { placeholder: "What do you want her to do?", rows: "4" },
		});
		input.addEventListener("input", () => {
			this.comment = input.value;
			this.refreshSendButton();
		});
		// Ctrl/Cmd+Enter sends, because this is a two-second interaction and
		// reaching for the mouse defeats the point.
		input.addEventListener("keydown", (ev) => {
			if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
				ev.preventDefault();
				void this.submit();
			}
		});

		new Setting(contentEl)
			.addButton((b) => {
				b.setButtonText("Send").setCta().onClick(() => void this.submit());
				this.sendButton = b.buttonEl;
			})
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()));

		this.refreshSendButton();
		window.setTimeout(() => input.focus(), 0);
	}

	private refreshSendButton(): void {
		if (!this.sendButton) return;
		const check = validateComment(this.comment);
		this.sendButton.disabled = this.sending || !check.ok;
		this.sendButton.title = check.ok ? "" : check.reason;
	}

	private async submit(): Promise<void> {
		if (this.sending) return;
		const check = validateComment(this.comment);
		if (!check.ok) {
			new Notice(check.reason);
			return;
		}

		this.sending = true;
		this.refreshSendButton();
		const message = buildAstraMessage({ ...this.deps.context, comment: this.comment });

		try {
			await this.deps.send(message);
			// Say where it went. A silent success is indistinguishable from a
			// silent failure, and this fires into another process.
			new Notice("Sent to Astra.");
			this.close();
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			// Stay open with the comment intact so the text is never lost.
			new Notice(`Could not send to Astra: ${reason}`, 8000);
			this.sending = false;
			this.refreshSendButton();
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
