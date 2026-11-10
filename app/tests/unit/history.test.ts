import { describe, expect, it } from "vitest";
import { back, current, forward, push, type History, type Route } from "../../src/shell/history";

const home: Route = { view: "home" };
const a: Route = { view: "entity", id: "mh4u:monster:1" };
const b: Route = { view: "entity", id: "mh4u:item:2" };
const c: Route = { view: "list", kind: "quest" };

function start(): History {
  return { entries: [home], index: 0 };
}

describe("history", () => {
  it("push ×3, back ×2, forward ×1", () => {
    let h = push(push(push(start(), a), b), c);
    expect(current(h)).toEqual(c);
    h = back(back(h));
    expect(current(h)).toEqual(a);
    h = forward(h);
    expect(current(h)).toEqual(b);
  });

  it("un push après un back coupe l'avenir", () => {
    let h = push(push(start(), a), b);
    h = back(h);
    h = push(h, c);
    expect(h.entries).toEqual([home, a, c]);
    expect(forward(h)).toEqual(h);
  });

  it("back au début et forward à la fin ne bougent pas", () => {
    const h = start();
    expect(back(h).index).toBe(0);
    const e = push(h, a);
    expect(forward(e).index).toBe(1);
  });
});
