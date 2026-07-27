export type Urgency = "decision" | "action" | "fyi";

export interface CorrectionEvent {
	path: string;
	at: number;
	from: Urgency | null;
	to: Urgency;
	deviceId: string;
}

export interface CorrectionsFile {
	version: 1;
	deviceId: string;
	events: CorrectionEvent[];
}

export interface CorrectionsIO {
	read(path: string): Promise<string | null>;
	write(path: string, content: string): Promise<void>;
	list(folder: string): Promise<string[]>;
}

const URGENCIES = new Set<Urgency>(["decision", "action", "fyi"]);
const MAX_EVENTS = 500;
const DEFAULT_LIMIT = 20;

function isUrgency(value: unknown): value is Urgency {
	return typeof value === "string" && URGENCIES.has(value as Urgency);
}

function isCorrectionEvent(value: unknown): value is CorrectionEvent {
	if (!value || typeof value !== "object") return false;
	const event = value as Record<string, unknown>;
	return typeof event.path === "string" &&
		typeof event.at === "number" && Number.isFinite(event.at) &&
		(event.from === null || isUrgency(event.from)) &&
		isUrgency(event.to) && typeof event.deviceId === "string";
}

function parseFile(content: string): CorrectionsFile | null {
	try {
		const value: unknown = JSON.parse(content);
		if (!value || typeof value !== "object") return null;
		const file = value as Record<string, unknown>;
		if (file.version !== 1 || typeof file.deviceId !== "string" || !Array.isArray(file.events)) return null;
		// One malformed event must not discard a device's whole history: this file rides
		// Nextcloud sync and can be read mid-write, so keep every event that parses.
		return { version: 1, deviceId: file.deviceId, events: file.events.filter(isCorrectionEvent) };
	} catch {
		return null;
	}
}

export class CorrectionsStore {
	private loaded: CorrectionEvent[] = [];

	constructor(
		private io: CorrectionsIO,
		private deviceId: string,
		private folder: () => string,
	) {}

	private filePath(): string {
		const folder = this.folder().trim().replace(/\/+$/, "");
		return folder ? `${folder}/${this.deviceId}.json` : `${this.deviceId}.json`;
	}

	async record(path: string, from: Urgency | null, to: Urgency, now = Date.now()): Promise<void> {
		let events: CorrectionEvent[] = [];
		try {
			const content = await this.io.read(this.filePath());
			if (content !== null) events = parseFile(content)?.events ?? [];
		} catch {
			// A missing or half-synced file is treated as an empty append-only log.
		}
		events = [...events, { path, at: now, from, to, deviceId: this.deviceId }].slice(-MAX_EVENTS);
		const file: CorrectionsFile = { version: 1, deviceId: this.deviceId, events };
		await this.io.write(this.filePath(), JSON.stringify(file, null, 2));
	}

	async load(): Promise<CorrectionEvent[]> {
		let paths: string[] = [];
		try {
			paths = await this.io.list(this.folder().trim().replace(/\/+$/, ""));
		} catch {
			this.loaded = [];
			return [];
		}

		const events: CorrectionEvent[] = [];
		for (const path of paths) {
			if (!path.endsWith(".json")) continue;
			try {
				const content = await this.io.read(path);
				if (content === null) continue;
				const file = parseFile(content);
				if (file) events.push(...file.events);
			} catch {
				// Skip files that are unavailable while syncing.
			}
		}
		this.loaded = events.sort((a, b) => b.at - a.at);
		return [...this.loaded];
	}

	recentFor(prefix: string, limit = DEFAULT_LIMIT): CorrectionEvent[] {
		return this.loaded.filter((event) => event.path.startsWith(prefix)).slice(0, Math.max(0, limit));
	}
}
