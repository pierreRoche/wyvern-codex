import type { ForgeWeapon } from "./forgeTypes";

export interface LayoutNode { id: string; col: number; row: number }
export interface LayoutEdge { from: string; to: string }
export interface TreeLayout { rootId: string; nodes: LayoutNode[]; edges: LayoutEdge[]; rows: number; cols: number }

/** Un arbre par arme racine ; colonne = profondeur ; les branches s'empilent sous leur parent (comme en jeu). */
export function layoutTrees(weapons: Pick<ForgeWeapon, "id" | "parentId">[]): TreeLayout[] {
  const ids = new Set(weapons.map((w) => w.id));
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const w of weapons) {
    if (w.parentId && ids.has(w.parentId)) {
      const list = children.get(w.parentId) ?? [];
      list.push(w.id);
      children.set(w.parentId, list);
    } else roots.push(w.id);
  }
  return roots.map((rootId) => {
    const nodes: LayoutNode[] = [];
    const edges: LayoutEdge[] = [];
    let nextRow = 0;
    let cols = 0;
    const visit = (id: string, col: number): number => {
      cols = Math.max(cols, col + 1);
      const kids = children.get(id) ?? [];
      let row = nextRow;
      if (kids.length === 0) nextRow += 1;
      kids.forEach((kid, i) => {
        edges.push({ from: id, to: kid });
        const kidRow = visit(kid, col + 1);
        if (i === 0) row = kidRow;
      });
      nodes.push({ id, col, row });
      return row;
    };
    visit(rootId, 0);
    nodes.sort((a, b) => a.col - b.col || a.row - b.row);
    return { rootId, nodes, edges, rows: nextRow, cols };
  });
}
