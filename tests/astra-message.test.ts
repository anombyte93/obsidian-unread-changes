import { describe, expect, test } from "vitest";
import { buildAstraMessage, describeAge, validateComment } from "../src/core/astra-message";

describe("buildAstraMessage", () => {
	test("builds the full message with every field present", () => {
		const message = buildAstraMessage({
			notePath: "Projects/Launch.md",
			comment: "Please turn this into the next implementation step.",
			author: "codex-foo",
			summary: "recorded the approval gate",
			changedAtMs: 1_000,
			nowMs: 91_000,
			selection: "## Approval\nThe gate is ready.",
		});

		expect(message).toBe(
			'Hayden sent this from Obsidian.\n\nnote: Projects/Launch.md\nchanged: 1m ago by codex-foo — "recorded the approval gate"\nselected: "## Approval The gate is ready."\n\nPlease turn this into the next implementation step.',
		);
	});

	test("omits changed when author and summary are both absent", () => {
		const message = buildAstraMessage({ notePath: "Inbox/Idea.md", comment: "Review this.", nowMs: 0 });

		expect(message).toBe("Hayden sent this from Obsidian.\n\nnote: Inbox/Idea.md\n\nReview this.");
	});

	test("supports an author-only changed line", () => {
		const message = buildAstraMessage({
			notePath: "Inbox/Idea.md",
			comment: "Check the owner.",
			author: "codex-foo",
			changedAtMs: 0,
			nowMs: 7_200_000,
		});

		expect(message).toContain("changed: 2h ago by codex-foo");
	});

	test("supports a summary-only changed line", () => {
		const message = buildAstraMessage({
			notePath: "Inbox/Idea.md",
			comment: "Check the decision.",
			summary: "recorded the approval gate",
			changedAtMs: 0,
			nowMs: 7_200_000,
		});

		expect(message).toContain('changed: 2h ago — "recorded the approval gate"');
	});

	test("drops the age when changedAtMs is missing", () => {
		const message = buildAstraMessage({
			notePath: "Inbox/Idea.md",
			comment: "Check this.",
			author: "codex-foo",
			summary: "recorded the approval gate",
			nowMs: 7_200_000,
		});

		expect(message).toContain('changed: by codex-foo — "recorded the approval gate"');
		expect(message).not.toContain("undefined");
	});

	test.each([undefined, "", "   "])("omits selected for %j", (selection) => {
		const message = buildAstraMessage({ notePath: "Inbox/Idea.md", comment: "Read this.", nowMs: 0, selection });

		expect(message).not.toContain("selected:");
	});

	test("truncates a 600-character selection to 500 characters plus an ellipsis", () => {
		const message = buildAstraMessage({
			notePath: "Inbox/Idea.md",
			comment: "Use the selected context.",
			nowMs: 0,
			selection: "x".repeat(600),
		});

		expect(message).toContain(`selected: "${"x".repeat(500)}…"`);
		expect(message).not.toContain("x".repeat(501));
	});

	test("preserves newlines in the comment", () => {
		const comment = "First instruction.\nSecond instruction.";
		const message = buildAstraMessage({ notePath: "Inbox/Idea.md", comment, nowMs: 0 });

		expect(message.endsWith(comment)).toBe(true);
	});

	test("collapses newlines in the summary to one line", () => {
		const message = buildAstraMessage({
			notePath: "Inbox/Idea.md",
			comment: "Use this context.",
			nowMs: 0,
			summary: "first line\nsecond line\r\nthird line",
		});

		expect(message).toContain('changed: — "first line second line third line"');
	});

	test("keeps the comment as the final block", () => {
		const comment = "Act on this exact instruction.";
		const message = buildAstraMessage({
			notePath: "Inbox/Idea.md",
			comment,
			nowMs: 0,
			author: "codex-foo",
			selection: "context",
		});

		expect(message.split("\n\n").at(-1)).toBe(comment);
	});

	test("throws on an empty notePath", () => {
		expect(() => buildAstraMessage({ notePath: "", comment: "Do this.", nowMs: 0 })).toThrow(TypeError);
	});
});

describe("validateComment", () => {
	test.each(["", "   "])("rejects %j", (comment) => {
		expect(validateComment(comment)).toEqual({ ok: false, reason: "Add a comment so Astra knows what you want." });
	});

	test("rejects a comment above 2000 characters", () => {
		expect(validateComment("x".repeat(2001))).toEqual({ ok: false, reason: "Comment is too long (max 2000 characters)." });
	});

	test("accepts a normal comment", () => {
		expect(validateComment("Please review this note.")).toEqual({ ok: true });
	});
});

describe("describeAge", () => {
	test.each([
		[30_000, "just now"],
		[90_000, "1m ago"],
		[7_200_000, "2h ago"],
		[259_200_000, "3d ago"],
		[-1, "just now"],
	])("describes %d milliseconds as %s", (elapsed, expected) => {
		expect(describeAge(1_000, 1_000 + elapsed)).toBe(expected);
	});

	test("throws on non-finite input", () => {
		expect(() => describeAge(Number.NaN, 0)).toThrow(TypeError);
		expect(() => describeAge(0, Number.POSITIVE_INFINITY)).toThrow(TypeError);
	});
});
