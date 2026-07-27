import { diffLines, diffWordsWithSpace } from "diff";

export type RowKind = "context" | "added" | "removed" | "hunk" | "collapsed";

export interface DiffRow {
	kind: RowKind;
	oldLine?: number;
	newLine?: number;
	text: string;
	segments?: Array<{ start: number; end: number; changed: boolean }>;
	hiddenCount?: number;
	hidden?: DiffRow[];
}

export interface DiffModel { rows: DiffRow[]; added: number; removed: number; }

function lines(value: string): string[] {
	if (!value) return [];
	const result = value.replace(/\r\n/g, "\n").split("\n");
	if (result[result.length - 1] === "") result.pop();
	return result;
}

function changedSegments(before: string, after: string): [DiffRow["segments"], DiffRow["segments"]] {
	const oldSegments: NonNullable<DiffRow["segments"]> = [];
	const newSegments: NonNullable<DiffRow["segments"]> = [];
	let oldOffset = 0;
	let newOffset = 0;
	try {
		for (const part of diffWordsWithSpace(before, after)) {
			const length = part.value.length;
			if (part.added) newSegments.push({ start: newOffset, end: newOffset + length, changed: true });
			else if (part.removed) oldSegments.push({ start: oldOffset, end: oldOffset + length, changed: true });
			else {
				oldSegments.push({ start: oldOffset, end: oldOffset + length, changed: false });
				newSegments.push({ start: newOffset, end: newOffset + length, changed: false });
			}
			if (part.removed) oldOffset += length;
			else if (part.added) newOffset += length;
			else { oldOffset += length; newOffset += length; }
		}
		return [oldSegments, newSegments];
	} catch {
		return [undefined, undefined];
	}
}

function annotatePairs(rows: DiffRow[]): void {
	for (let index = 0; index < rows.length;) {
		if (rows[index]!.kind !== "removed" && rows[index]!.kind !== "added") { index++; continue; }
		const start = index;
		while (index < rows.length && (rows[index]!.kind === "removed" || rows[index]!.kind === "added")) index++;
		const block = rows.slice(start, index);
		const removed = block.filter((row) => row.kind === "removed");
		const added = block.filter((row) => row.kind === "added");
		if (removed.length === added.length) {
			for (let pair = 0; pair < removed.length; pair++) {
				const oldRow = removed[pair]!;
				const newRow = added[pair]!;
				const [oldSegments, newSegments] = changedSegments(oldRow.text, newRow.text);
				oldRow.segments = oldSegments;
				newRow.segments = newSegments;
			}
		}
	}
}

function modelFromParts(parts: Array<{ value: string; added?: boolean; removed?: boolean }>, oldStart = 1, newStart = 1): DiffModel {
	const rows: DiffRow[] = [];
	let oldLine = oldStart;
	let newLine = newStart;
	for (const part of parts) {
		for (const text of lines(part.value)) {
			if (part.added) { rows.push({ kind: "added", newLine: newLine++, text }); }
			else if (part.removed) { rows.push({ kind: "removed", oldLine: oldLine++, text }); }
			else { rows.push({ kind: "context", oldLine: oldLine++, newLine: newLine++, text }); }
		}
	}
	annotatePairs(rows);
	return { rows, added: rows.filter((row) => row.kind === "added").length, removed: rows.filter((row) => row.kind === "removed").length };
}

export function diffTexts(before: string, after: string): DiffModel {
	try { return modelFromParts(diffLines(before, after)); } catch { return { rows: [], added: 0, removed: 0 }; }
}

export function parseUnifiedDiff(text: string): DiffModel {
	try {
		const rows: DiffRow[] = [];
		let oldLine = 0;
		let newLine = 0;
		let inHunk = false;
		for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
			const hunk = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
			if (hunk) {
				// A unified diff carries no text between hunks, so mark the jump: without this the
				// line numbers leap silently and two separate edits read as one continuous block.
				if (inHunk) rows.push({ kind: "hunk", text: `⋯ skipped to line ${hunk[2]!}` });
				oldLine = Number(hunk[1]!);
				newLine = Number(hunk[2]!);
				inHunk = true;
				continue;
			}
			if (!inHunk || raw.startsWith("\\ No newline")) continue;
			const marker = raw[0];
			if (marker === " ") rows.push({ kind: "context", oldLine: oldLine++, newLine: newLine++, text: raw.slice(1) });
			else if (marker === "+") rows.push({ kind: "added", newLine: newLine++, text: raw.slice(1) });
			else if (marker === "-") rows.push({ kind: "removed", oldLine: oldLine++, text: raw.slice(1) });
		}
		annotatePairs(rows);
		return { rows, added: rows.filter((row) => row.kind === "added").length, removed: rows.filter((row) => row.kind === "removed").length };
	} catch { return { rows: [], added: 0, removed: 0 }; }
}

export function collapseContext(model: DiffModel, context = 3): DiffModel {
	const keep = Math.max(0, Math.floor(context));
	const rows: DiffRow[] = [];
	for (let index = 0; index < model.rows.length;) {
		if (model.rows[index]!.kind !== "context") { rows.push(model.rows[index++]!); continue; }
		const start = index;
		while (index < model.rows.length && model.rows[index]!.kind === "context") index++;
		const run = model.rows.slice(start, index);
		if (run.length > keep * 2) {
			const hidden = run.slice(keep, -keep);
			rows.push(...run.slice(0, keep), { kind: "collapsed", text: "", hiddenCount: hidden.length, hidden }, ...run.slice(-keep));
		} else rows.push(...run);
	}
	return { ...model, rows };
}
