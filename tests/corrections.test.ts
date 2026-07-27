import { describe, expect, test } from "vitest";
import { CorrectionsStore, type CorrectionsIO, type CorrectionsFile } from "../src/core/corrections";

class FakeCorrectionsIO implements CorrectionsIO {
	files = new Map<string, string>();
	writes: string[] = [];

	async read(path: string): Promise<string | null> {
		return this.files.get(path) ?? null;
	}

	async write(path: string, content: string): Promise<void> {
		this.writes.push(path);
		this.files.set(path, content);
	}

	async list(folder: string): Promise<string[]> {
		return [...this.files.keys()].filter((path) => path.startsWith(`${folder}/`) && path.endsWith(".json"));
	}
}

function file(deviceId: string, events: CorrectionsFile["events"]): string {
	return JSON.stringify({ version: 1, deviceId, events });
}

describe("CorrectionsStore", () => {
	test("recording appends an event with the right shape and timestamp", async () => {
		const io = new FakeCorrectionsIO();
		const store = new CorrectionsStore(io, "laptop", () => "_unread/corrections");

		await store.record("Notes/one.md", null, "action", 1234);

		expect(JSON.parse(io.files.get("_unread/corrections/laptop.json")!)).toEqual({
			version: 1,
			deviceId: "laptop",
			events: [{ path: "Notes/one.md", at: 1234, from: null, to: "action", deviceId: "laptop" }],
		});
	});

	test("load merges device files newest first", async () => {
		const io = new FakeCorrectionsIO();
		io.files.set("_unread/corrections/a.json", file("a", [{ path: "a.md", at: 10, from: "fyi", to: "action", deviceId: "a" }]));
		io.files.set("_unread/corrections/b.json", file("b", [{ path: "b.md", at: 20, from: null, to: "decision", deviceId: "b" }]));

		expect(await new CorrectionsStore(io, "c", () => "_unread/corrections").load()).toEqual([
			{ path: "b.md", at: 20, from: null, to: "decision", deviceId: "b" },
			{ path: "a.md", at: 10, from: "fyi", to: "action", deviceId: "a" },
		]);
	});

	test("load skips corrupt files", async () => {
		const io = new FakeCorrectionsIO();
		io.files.set("_unread/corrections/bad.json", "{not json");
		io.files.set("_unread/corrections/good.json", file("good", [{ path: "good.md", at: 5, from: null, to: "fyi", deviceId: "good" }]));

		expect(await new CorrectionsStore(io, "local", () => "_unread/corrections").load()).toHaveLength(1);
	});

	test("record caps the device file at the newest 500 events", async () => {
		const io = new FakeCorrectionsIO();
		const events = Array.from({ length: 500 }, (_, i) => ({ path: `${i}.md`, at: i, from: null, to: "fyi" as const, deviceId: "local" }));
		io.files.set("_unread/corrections/local.json", file("local", events));

		await new CorrectionsStore(io, "local", () => "_unread/corrections").record("new.md", null, "action", 500);

		const stored = JSON.parse(io.files.get("_unread/corrections/local.json")!) as CorrectionsFile;
		expect(stored.events).toHaveLength(500);
		expect(stored.events[0]?.path).toBe("1.md");
		expect(stored.events.at(-1)?.path).toBe("new.md");
	});

	test("recentFor filters by prefix and respects the limit", async () => {
		const io = new FakeCorrectionsIO();
		io.files.set("_unread/corrections/local.json", file("local", [
			{ path: "Notes/one.md", at: 1, from: null, to: "fyi", deviceId: "local" },
			{ path: "Other/two.md", at: 2, from: null, to: "action", deviceId: "local" },
			{ path: "Notes/three.md", at: 3, from: "action", to: "decision", deviceId: "local" },
		]));
		const store = new CorrectionsStore(io, "local", () => "_unread/corrections");
		await store.load();

		expect(store.recentFor("Notes/", 1)).toEqual([{ path: "Notes/three.md", at: 3, from: "action", to: "decision", deviceId: "local" }]);
	});

	test("a device only writes its own file", async () => {
		const io = new FakeCorrectionsIO();
		io.files.set("_unread/corrections/other.json", file("other", []));

		await new CorrectionsStore(io, "local", () => "_unread/corrections").record("note.md", "fyi", "action", 1);

		expect(io.writes).toEqual(["_unread/corrections/local.json"]);
		expect(io.files.get("_unread/corrections/other.json")).toContain('"deviceId":"other"');
	});
});

describe("CorrectionsStore tolerance (orchestrator integration)", () => {
	test("one malformed event does not discard the rest of that device's history", async () => {
		const io = new FakeCorrectionsIO();
		io.files.set(
			"_unread/corrections/phone.json",
			JSON.stringify({
				version: 1,
				deviceId: "phone",
				events: [
					{ path: "Reports/a.md", at: 300, from: "fyi", to: "action", deviceId: "phone" },
					{ path: "Reports/b.md", at: 200, from: "fyi", to: "sideways", deviceId: "phone" },
					{ path: "Reports/c.md", at: 100, from: null, to: "decision", deviceId: "phone" },
				],
			}),
		);
		const store = new CorrectionsStore(io, "laptop", () => "_unread/corrections");

		const events = await store.load();

		// the bad middle event is dropped; a half-synced file must not erase real corrections
		expect(events.map((e) => e.path)).toEqual(["Reports/a.md", "Reports/c.md"]);
	});

	test("a file that is not valid JSON at all is still skipped whole", async () => {
		const io = new FakeCorrectionsIO();
		io.files.set("_unread/corrections/phone.json", "{ not json");
		io.files.set("_unread/corrections/laptop.json", file("laptop", [{ path: "x.md", at: 5, from: null, to: "fyi", deviceId: "laptop" }]));
		const store = new CorrectionsStore(io, "laptop", () => "_unread/corrections");

		expect((await store.load()).map((e) => e.path)).toEqual(["x.md"]);
	});
});
