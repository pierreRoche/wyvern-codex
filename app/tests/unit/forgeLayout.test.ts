import { describe, expect, it } from "vitest";
import { layoutTrees } from "../../src/domain/forgeLayout";

describe("mise en page des arbres", () => {
  it("branches empilées sous le parent, profondeur en colonnes", () => {
    const trees = layoutTrees([
      { id: "A", parentId: null }, { id: "B", parentId: "A" }, { id: "C", parentId: "A" }, { id: "D", parentId: "B" },
      { id: "E", parentId: null },
    ]);
    expect(trees.map((t) => t.rootId)).toEqual(["A", "E"]);
    const a = trees[0];
    const pos = Object.fromEntries(a.nodes.map((n) => [n.id, [n.col, n.row]]));
    expect(pos).toEqual({ A: [0, 0], B: [1, 0], D: [2, 0], C: [1, 1] });
    expect(a.edges).toEqual([{ from: "A", to: "B" }, { from: "B", to: "D" }, { from: "A", to: "C" }]);
    expect([a.cols, a.rows]).toEqual([3, 2]);
    expect(trees[1]).toEqual({ rootId: "E", nodes: [{ id: "E", col: 0, row: 0 }], edges: [], rows: 1, cols: 1 });
  });
  it("parent absent de la liste (masqué) : l'arme devient racine", () => {
    expect(layoutTrees([{ id: "B", parentId: "X" }]).map((t) => t.rootId)).toEqual(["B"]);
  });
});
