import type { DiffModel, DiffRow } from "../core/unified-diff";

export interface DiffViewOptions { wrap?: boolean; onToggleWrap?: (wrap: boolean) => void; }

function renderRow(row: DiffRow, parent: HTMLElement): HTMLElement {
	const element = parent.createDiv({ cls: `uc-dv-row uc-dv-${row.kind}` });
	element.createSpan({ cls: "uc-dv-num-old", text: row.oldLine === undefined ? "" : String(row.oldLine) });
	element.createSpan({ cls: "uc-dv-num-new", text: row.newLine === undefined ? "" : String(row.newLine) });
	element.createSpan({ cls: "uc-dv-marker", text: row.kind === "added" ? "+" : row.kind === "removed" ? "-" : " " });
	const text = element.createSpan({ cls: "uc-dv-text" });
	if (row.segments) {
		for (const segment of row.segments) text.createSpan({ cls: segment.changed ? "uc-dv-seg uc-dv-seg-changed" : "uc-dv-seg", text: row.text.slice(segment.start, segment.end) });
	} else text.textContent = row.text;
	return element;
}

export function renderDiff(container: HTMLElement, model: DiffModel, options: DiffViewOptions = {}): void {
	container.empty();
	let wrap = options.wrap !== false;
	if (!wrap) container.classList.add("uc-dv-nowrap");
	const header = container.createDiv({ cls: "uc-dv-header" });
	header.createSpan({ cls: "uc-dv-counts", text: `+${model.added} −${model.removed}` });
	const toggle = header.createEl("button", { cls: "uc-dv-wrap-toggle", text: wrap ? "No wrap" : "Wrap lines" });
	toggle.addEventListener("click", () => {
		wrap = !wrap;
		if (wrap) container.classList.remove("uc-dv-nowrap");
		else container.classList.add("uc-dv-nowrap");
		toggle.textContent = wrap ? "No wrap" : "Wrap lines";
		options.onToggleWrap?.(wrap);
	});
	const rows = model.rows;
	const visible = rows.slice(0, 400);
	for (const row of visible) {
		if (row.kind === "collapsed") {
			const collapsed = renderRow({ ...row, text: `⋯ ${row.hiddenCount ?? 0} unchanged lines` }, container);
			collapsed.addEventListener("click", () => {
				const parent = collapsed.parentElement;
				if (!parent) return;
				for (const hidden of row.hidden ?? []) parent.insertBefore(renderRow(hidden, parent), collapsed);
				collapsed.remove();
			});
			container.appendChild(collapsed);
		} else renderRow(row, container);
	}
	if (rows.length > 400) container.createEl("button", { cls: "uc-dv-show-rest", text: "Show the rest" }).addEventListener("click", (event) => {
		const control = event.currentTarget as HTMLElement;
		for (const row of rows.slice(400)) container.insertBefore(renderRow(row, container), control);
		control.remove();
	});
}
