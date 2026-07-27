export type Urgency = "decision" | "action" | "fyi";

export const URGENCY_ORDER: Record<Urgency, number> = { decision: 0, action: 1, fyi: 2 };
export const URGENCY_MARKER: Record<Urgency, string> = { decision: "🔴", action: "🟡", fyi: "🔵" };
export const URGENCY_LABEL: Record<Urgency, string> = {
	decision: "Needs your decision",
	action: "Needs your action",
	fyi: "FYI",
};

export function normaliseUrgency(raw: string | undefined): Urgency {
	return raw === "decision" || raw === "action" || raw === "fyi" ? raw : "fyi";
}

export const CHANGE_TYPES: readonly string[] = ["report", "canon", "todo", "uat", "client", "project", "system"];

export function normaliseType(raw: string | undefined, path: string): string {
	if (raw && CHANGE_TYPES.includes(raw)) return raw;
	// These path rules are copied from vault_write.py, the writer-side source of truth.
	if (path.startsWith("Reports/")) return "report";
	if (path.startsWith("AI-Context/")) return "canon";
	if (path.startsWith("Todo/")) return "todo";
	if (path.includes("/UAT/")) return "uat";
	if (path.startsWith("AtlasAI/Clients/") || path.startsWith("Atlas_AI/Clients/")) return "client";
	if (path.startsWith("Atlas_AI/Software/")) return "project";
	return "system";
}

export function sectionFor(urgency: Urgency): "needs-you" | "reads" {
	return urgency === "fyi" ? "reads" : "needs-you";
}

export function typeClass(type: string): string {
	const safe = type.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "system";
	return `uc-type-${safe}`;
}

export function sortByUrgencyThenRecency<T>(rows: T[], urgencyOf: (r: T) => Urgency, atOf: (r: T) => number): T[] {
	return rows
		.map((row, index) => ({ row, index }))
		.sort((a, b) => URGENCY_ORDER[urgencyOf(a.row)] - URGENCY_ORDER[urgencyOf(b.row)] || atOf(b.row) - atOf(a.row) || a.index - b.index)
		.map(({ row }) => row);
}
