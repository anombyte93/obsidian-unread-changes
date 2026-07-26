import { describe, expect, test } from "vitest";
import {
	changelogPathFor,
	entriesSince,
	formatEntry,
	notePathFor,
	parseChangelog,
} from "../src/core/changelog";

describe("changelog path mapping", () => {
	test("mirrors the note tree under the changelog folder", () => {
		expect(changelogPathFor("AtlasAI/Clients/Josh/Issues.md", "_changelog")).toBe(
			"_changelog/AtlasAI/Clients/Josh/Issues.md",
		);
		expect(changelogPathFor("Top.md", "_changelog")).toBe("_changelog/Top.md");
	});

	test("notePathFor inverts changelogPathFor", () => {
		expect(notePathFor("_changelog/A/B.md", "_changelog")).toBe("A/B.md");
		expect(notePathFor("Other/A.md", "_changelog")).toBeNull();
		expect(notePathFor("_changelog_x/A.md", "_changelog")).toBeNull();
	});
});

const SAMPLE = `---
target: "AtlasAI/Clients/Josh/Issues.md"
---
## 2026-07-09T12:45:39+08:00 — claude · agent
**Summary:** Added staging UAT feedback; reprioritised the fix wave.

<details><summary>Diff</summary>

\`\`\`diff
@@ -1,3 +1,4 @@
 # Issues
+## New section heading that looks like an entry
-old line
+new line
\`\`\`

</details>

## 2026-07-08T09:00:00+08:00 — Hayden (iPhone) · human
**Summary:** Manual edit on phone.
`;

describe("parseChangelog", () => {
	test("parses entries with author, role, timestamp, summary", () => {
		const entries = parseChangelog(SAMPLE);
		expect(entries).toHaveLength(2);
		expect(entries[0]).toMatchObject({
			timestamp: "2026-07-09T12:45:39+08:00",
			author: "claude",
			role: "agent",
			summary: "Added staging UAT feedback; reprioritised the fix wave.",
		});
		expect(entries[0]!.at).toBe(Date.parse("2026-07-09T12:45:39+08:00"));
		expect(entries[1]).toMatchObject({ author: "Hayden (iPhone)", role: "human" });
	});

	test("keeps v1 entries unchanged when Meta is absent", () => {
		const [entry] = parseChangelog(
			"## 2026-07-09T12:45:39+08:00 — claude · agent\n**Summary:** A v1 entry.\n",
		);
		expect(entry).toEqual({
			timestamp: "2026-07-09T12:45:39+08:00",
			at: Date.parse("2026-07-09T12:45:39+08:00"),
			author: "claude",
			role: "agent",
			summary: "A v1 entry.",
		});
	});

	test("parses v2 type and urgency", () => {
		const [entry] = parseChangelog(
			"## 2026-07-09T12:45:39+08:00 — claude · agent\n**Summary:** A v2 entry.\n**Meta:** type=uat urgency=decision\n",
		);
		expect(entry).toMatchObject({ changeType: "uat", urgency: "decision" });
	});

	test.each([
		["unknown urgency", "type=report urgency=maybe", { changeType: "report" }],
		["missing urgency key", "type=report", { changeType: "report" }],
		["missing type key", "urgency=action", { urgency: "action" }],
		["junk before valid keys", "junk type=canon nonsense urgency=fyi", { changeType: "canon", urgency: "fyi" }],
		["duplicate Meta lines", "type=bad urgency=decision\n**Meta:** type=canon urgency=action", { changeType: "bad", urgency: "decision" }],
	] as const)("ignores malformed Meta variants without throwing: %s", (_name, meta, expected) => {
		const [entry] = parseChangelog(
			`## 2026-07-09T12:45:39+08:00 — claude · agent\n**Summary:** A malformed v2 entry.\n**Meta:** ${meta}\n`,
		);
		expect(entry).toMatchObject(expected);
		expect(entry?.urgency).not.toBe("maybe");
	});

	test("ignores Meta lines inside a diff fence", () => {
		const [entry] = parseChangelog(
			"## 2026-07-09T12:45:39+08:00 — claude · agent\n**Summary:** A fenced entry.\n\n<details><summary>Diff</summary>\n\n```diff\n**Meta:** type=report urgency=action\n```\n\n</details>\n",
		);
		expect(entry).not.toHaveProperty("changeType");
		expect(entry).not.toHaveProperty("urgency");
	});

	test("parses stacked mixed v1 and v2 entries in one file", () => {
		const entries = parseChangelog(
			"## 2026-07-09T12:45:39+08:00 — claude · agent\n**Summary:** v2.\n**Meta:** urgency=fyi type=report\n\n## 2026-07-08T12:45:39+08:00 — Hayden · human\n**Summary:** v1.\n\n## 2026-07-07T12:45:39+08:00 — bot · automation\n**Summary:** v2 action.\n**Meta:** type=system urgency=action\n",
		);
		expect(entries).toHaveLength(3);
		expect(entries.map(({ summary, changeType, urgency }) => ({ summary, changeType, urgency }))).toEqual([
			{ summary: "v2.", changeType: "report", urgency: "fyi" },
			{ summary: "v1.", changeType: undefined, urgency: undefined },
			{ summary: "v2 action.", changeType: "system", urgency: "action" },
		]);
	});

	test("captures the diff body and is not fooled by ## lines inside fences", () => {
		const entries = parseChangelog(SAMPLE);
		expect(entries[0]!.diff).toContain("+## New section heading that looks like an entry");
		expect(entries[0]!.diff).toContain("+new line");
		expect(entries[1]!.diff).toBeUndefined();
	});

	test("returns empty for content without entries", () => {
		expect(parseChangelog("just some text\n## not an entry heading\n")).toEqual([]);
		expect(parseChangelog("")).toEqual([]);
	});
});

describe("formatEntry / round-trip", () => {
	test("formatEntry output parses back to the same entry", () => {
		const entry = {
			timestamp: "2026-07-09T13:00:00+08:00",
			at: Date.parse("2026-07-09T13:00:00+08:00"),
			author: "claude",
			role: "agent",
			summary: "Rewrote the intro.",
			diff: "@@ -1 +1 @@\n-a\n+b",
		};
		const [parsed] = parseChangelog(formatEntry(entry));
		expect(parsed).toEqual(entry);
	});

	test("entry without diff round-trips too", () => {
		const entry = {
			timestamp: "2026-07-09T13:00:00+08:00",
			at: Date.parse("2026-07-09T13:00:00+08:00"),
			author: "Hayden (desktop)",
			role: "human",
			summary: "Tidied headings.",
		};
		const [parsed] = parseChangelog(formatEntry(entry));
		expect(parsed).toEqual(entry);
	});
});

describe("entriesSince", () => {
	test("filters strictly newer entries", () => {
		const entries = parseChangelog(SAMPLE);
		const cutoff = Date.parse("2026-07-08T09:00:00+08:00");
		expect(entriesSince(entries, cutoff)).toHaveLength(1);
		expect(entriesSince(entries, 0)).toHaveLength(2);
	});
});
