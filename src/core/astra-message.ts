export interface AstraContext {
	notePath: string;
	comment: string;
	author?: string | null;
	summary?: string | null;
	changedAtMs?: number | null;
	nowMs: number;
	selection?: string | null;
}

function collapseNewlines(value: string): string {
	return value.replace(/\r\n?|\n/g, " ");
}

function hasContent(value: string | null | undefined): value is string {
	return value !== null && value !== undefined && value.trim().length > 0;
}

export function validateComment(comment: string): { ok: true } | { ok: false; reason: string } {
	if (comment.trim().length === 0) return { ok: false, reason: "Add a comment so Astra knows what you want." };
	if (comment.length > 2000) return { ok: false, reason: "Comment is too long (max 2000 characters)." };
	return { ok: true };
}

export function describeAge(changedAtMs: number, nowMs: number): string {
	if (!Number.isFinite(changedAtMs) || !Number.isFinite(nowMs)) throw new TypeError("Timestamps must be finite numbers.");
	const elapsedMs = Math.max(0, nowMs - changedAtMs);
	if (elapsedMs < 60_000) return "just now";
	const minutes = Math.floor(elapsedMs / 60_000);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(elapsedMs / 3_600_000);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(elapsedMs / 86_400_000);
	return `${days}d ago`;
}

export function buildAstraMessage(ctx: AstraContext): string {
	if (ctx.notePath.trim().length === 0) throw new TypeError("notePath is required.");
	if (!Number.isFinite(ctx.nowMs)) throw new TypeError("nowMs must be finite.");

	const metadata = [`note: ${ctx.notePath}`];
	const author = hasContent(ctx.author) ? ctx.author : undefined;
	const summary = hasContent(ctx.summary) ? collapseNewlines(ctx.summary) : undefined;
	if (author || summary) {
		const age = ctx.changedAtMs === undefined || ctx.changedAtMs === null ? undefined : describeAge(ctx.changedAtMs, ctx.nowMs);
		const parts = [age, author ? `by ${author}` : undefined, summary ? `— "${summary}"` : undefined].filter(Boolean);
		metadata.push(`changed: ${parts.join(" ")}`);
	}

	if (hasContent(ctx.selection)) {
		const selection = collapseNewlines(ctx.selection);
		metadata.push(`selected: "${selection.length > 500 ? `${selection.slice(0, 500)}…` : selection}"`);
	}

	return ["Hayden sent this from Obsidian.", metadata.join("\n"), ctx.comment].join("\n\n");
}
