/** Génère un PDF/imprimable via une fenêtre blank et window.print(). */
const PRINT_CSS = `
body { font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; color: #10251d; margin: 0; padding: 30px; }
h1 { font-size: 1.4rem; margin: 0 0 6px; }
h2 { font-size: 1.05rem; margin: 22px 0 8px; }
.print-summary { font-size: 0.85rem; line-height: 1.6; margin: 0 0 12px; }
table { width: 100%; border-collapse: collapse; font-size: 0.78rem; margin-bottom: 16px; }
th { text-align: left; font-size: 0.66rem; text-transform: uppercase; letter-spacing: 0.06em; color: #5d7569; border-bottom: 1px solid #cfe9d8; padding: 7px 9px; }
td { padding: 7px 9px; border-bottom: 1px solid #f0f4f1; vertical-align: top; }
td.text-right, th.text-right { text-align: right; }
.stat-list div { display: flex; justify-content: space-between; gap: 14px; padding: 6px 0; border-bottom: 1px dashed #e3eee6; font-size: 0.82rem; }
.stat-list strong { font-size: 0.95rem; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 0.68rem; background: #dff5e7; color: #0b6440; border: 1px solid #a5e0bb; }
.pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 0.7rem; background: #f0fbf3; color: #075437; border: 1px solid #a5e0bb; }
`;

export interface PrintCell {
  text: string;
  alignRight?: boolean;
}

export type PrintRow = Array<string | PrintCell>;

/** Construit le HTML d’une tableau simple. */
export function tableHtml(headers: string[], rows: PrintRow[]): string {
  const cellHtml = (cell: string | PrintCell): string =>
    typeof cell === 'string' ? `<td>${cell}</td>` : `<td class=${cell.alignRight ? '"text-right"' : ''}>${cell.text}</td>`;
  const headHtml = headers.map((h) => `<th>${h}</th>`).join('');
  const bodyHtml = rows.map((row) => `<tr>${row.map(cellHtml).join('')}</tr>`).join('');
  return `<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
}

/**
 * Ouvre une fenêtre de fabrication et déclenche l’impression.
 * Exemple : printDocument('Analyse ECOFORCE', `<h1>Titre</h1>${tableHtml(['Col'], [['Valeur']])}`);
 */
export function printDocument(title: string, body: string): void {
  const win = window.open('', '_blank', 'width=860,height=700');
  if (!win) return;
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`);
  win.document.close();
  win.print();
}
