import { describe, expect, test } from "vitest";
import { collapseContext, diffTexts, parseUnifiedDiff } from "../src/core/unified-diff";

const sample = `--- a/Todo/Today/Today.md
+++ b/Todo/Today/Today.md
@@ -20,4 +20,5 @@
 ## Astra Queue
 
+- [ ] new item
 - [ ] existing item`;

describe("unified diff model", () => {
	test("parses hunk headers and advances each side's line numbers", () => {
		const model = parseUnifiedDiff(sample);
		expect(model.added).toBe(1);
		expect(model.removed).toBe(0);
		expect(model.rows.map((row) => [row.kind, row.oldLine, row.newLine, row.text])).toEqual([
			["context", 20, 20, "## Astra Queue"],
			["context", 21, 21, ""],
			["added", undefined, 22, "- [ ] new item"],
			["context", 22, 23, "- [ ] existing item"],
		]);
	});

	test("parses multiple hunks and a diff without a trailing newline", () => {
		const model = parseUnifiedDiff(`${sample}\n@@ -40,1 +41,1 @@\n-old\n+new`);
		expect(model.rows.filter((row) => row.kind === "removed")).toHaveLength(1);
		expect(model.rows.filter((row) => row.kind === "added")).toHaveLength(2);
		expect(model.rows.at(-1)?.text).toBe("new");
	});

	test("classifies changes and ignores malformed or non-diff text", () => {
		expect(parseUnifiedDiff("not a diff")).toEqual({ rows: [], added: 0, removed: 0 });
		expect(() => parseUnifiedDiff("@@ nonsense\n+half-written")).not.toThrow();
		const model = diffTexts("same\nold", "same\nnew");
		expect(model.rows.map((row) => row.kind)).toEqual(["context", "removed", "added"]);
	});

	test("collapses only long context runs and preserves hidden rows", () => {
		const model = diffTexts("a\nb\nc\nd\ne\nf\ng\nchange", "a\nb\nc\nd\ne\nf\ng\nchanged");
		const collapsed = collapseContext(model, 2);
		const row = collapsed.rows.find((candidate) => candidate.kind === "collapsed");
		expect(row?.hiddenCount).toBe(3);
		expect(row?.hidden?.map((hidden) => hidden.text)).toEqual(["c", "d", "e"]);
		expect(collapseContext(diffTexts("a\nb\nc", "a\nb\nchanged"), 2).rows.some((r) => r.kind === "collapsed")).toBe(false);
	});

	test("adds word segments for balanced edits, but not lopsided blocks", () => {
		const balanced = diffTexts("before old value", "before new value");
		expect(balanced.rows.find((row) => row.kind === "removed")?.segments?.some((segment) => segment.changed)).toBe(true);
		expect(balanced.rows.find((row) => row.kind === "added")?.segments?.some((segment) => segment.changed)).toBe(true);
		const lopsided = diffTexts("one\ntwo", "one\nnew\nextra");
		expect(lopsided.rows.filter((row) => row.kind === "removed")[0]?.segments).toBeUndefined();
	});
});

describe("hunk boundaries (orchestrator integration)", () => {
	test("a jump between hunks is marked, so line numbers never leap silently", () => {
		const model = parseUnifiedDiff(
			[
				"--- a/Notes.md",
				"+++ b/Notes.md",
				"@@ -1,2 +1,3 @@",
				" first",
				"+inserted near the top",
				" second",
				"@@ -80,2 +81,3 @@",
				" eighty",
				"+inserted much later",
				" eighty one",
			].join("\n"),
		);

		const hunks = model.rows.filter((row) => row.kind === "hunk");
		expect(hunks).toHaveLength(1); // between the two hunks, never before the first
		expect(hunks[0]!.text).toContain("81");

		// numbering restarts from the second hunk header rather than continuing
		const added = model.rows.filter((row) => row.kind === "added");
		expect(added.map((row) => row.newLine)).toEqual([2, 82]);
		expect(model.added).toBe(2);
	});

	test("a single-hunk diff gets no separator row", () => {
		const model = parseUnifiedDiff(["@@ -1,1 +1,2 @@", " keep", "+add"].join("\n"));
		expect(model.rows.some((row) => row.kind === "hunk")).toBe(false);
	});
});
