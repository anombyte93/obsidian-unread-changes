import { describe, expect, test } from "vitest";
import {
	CHANGE_TYPES,
	 normaliseType,
	 normaliseUrgency,
	 sectionFor,
	 sortByUrgencyThenRecency,
	 typeClass,
} from "../src/ui/urgency";

describe("urgency helpers", () => {
	test("normalises missing and unknown urgency to FYI", () => {
		expect(normaliseUrgency(undefined)).toBe("fyi");
		expect(normaliseUrgency("surprise")).toBe("fyi");
		expect(normaliseUrgency("decision")).toBe("decision");
	});

	test("maps urgency to sections and exposes the supported types", () => {
		expect(sectionFor("decision")).toBe("needs-you");
		expect(sectionFor("action")).toBe("needs-you");
		expect(sectionFor("fyi")).toBe("reads");
		expect(CHANGE_TYPES).toEqual(["report", "canon", "todo", "uat", "client", "project", "system"]);
	});

	test("derives types from the writer path rules", () => {
		expect(normaliseType(undefined, "Reports/x.md")).toBe("report");
		expect(normaliseType(undefined, "AI-Context/x.md")).toBe("canon");
		expect(normaliseType(undefined, "Todo/x.md")).toBe("todo");
		expect(normaliseType("unknown", "Other/x.md")).toBe("system");
		expect(normaliseType("client", "Other/x.md")).toBe("client");
		expect(typeClass("unsafe type!")).toBe("uc-type-unsafe-type");
	});

	test("sorts stably by urgency then newest timestamp", () => {
		const rows = [
			{ id: "fyi", urgency: "fyi" as const, at: 30 },
			{ id: "action-old", urgency: "action" as const, at: 10 },
			{ id: "action-new", urgency: "action" as const, at: 20 },
			{ id: "decision", urgency: "decision" as const, at: 1 },
		];
		expect(sortByUrgencyThenRecency(rows, (row) => row.urgency, (row) => row.at).map((row) => row.id)).toEqual([
			"decision",
			"action-new",
			"action-old",
			"fyi",
		]);
	});
});
