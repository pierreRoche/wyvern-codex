import { useEffect, useState } from "react";
import { sanitizeQuantity, type Inventory, type NeedLine } from "../../domain/inventory";

function Row({ line, onSet, onOpen }: { line: NeedLine; onSet: (itemId: string, qty: number) => void; onOpen: (id: string) => void }) {
  const [text, setText] = useState(String(line.owned));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setText(String(line.owned));
    setInvalid(false);
  }, [line.owned]);
  const commit = (raw: string) => {
    const v = sanitizeQuantity(raw, line.need);
    if (v === null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(String(v));
    if (v !== line.owned) onSet(line.itemId, v);
  };
  return (
    <li className={`farm-line ${line.missing === 0 ? "complete" : ""}`} data-testid="farm-line" data-id={line.itemId} data-need={line.need}>
      <button data-testid="entity-link" onClick={() => onOpen(line.itemId)}>{line.itemName}</button>
      <input data-testid="farm-qty" aria-label={`Quantité possédée : ${line.itemName}`} className={invalid ? "invalid" : ""} aria-invalid={invalid} inputMode="decimal" value={text}
        onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") commit((e.target as HTMLInputElement).value); }} />
      <span> / {line.need}</span>
      <span className="meta" data-testid="farm-line-status">{line.missing === 0 ? "✓ complet" : `il en manque ${line.missing}`}</span>
    </li>
  );
}

export function InventoryList({ lines, inventory, onInventory, onOpen }: {
  lines: NeedLine[]; inventory: Inventory; onInventory: (inv: Inventory) => void; onOpen: (id: string) => void;
}) {
  return (
    <ul className="farm-lines">
      {lines.map((l) => (
        <Row key={l.itemId} line={l} onOpen={onOpen} onSet={(id, qty) => onInventory({ ...inventory, [id]: qty })} />
      ))}
    </ul>
  );
}
