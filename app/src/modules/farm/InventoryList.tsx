import { useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import { sanitizeQuantity, type Inventory, type NeedLine } from "../../domain/inventory";

const MAX_STOCK = 9999;

function Row({ line, note, onSet, onOpen }: { line: NeedLine; note?: string; onSet: (itemId: string, qty: number) => void; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  // Un matériau à donner garde son stock réel : après un échange, il peut dépasser le besoin.
  const max = line.uncapped ? MAX_STOCK : line.need;
  const [text, setText] = useState(String(line.owned));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setText(String(line.owned));
    setInvalid(false);
  }, [line.owned]);
  const commit = (raw: string) => {
    const v = sanitizeQuantity(raw, max);
    if (v === null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(String(v));
    if (v !== line.owned) onSet(line.itemId, v);
  };
  // Quantité d'avant « J'ai tout », rendue si on décoche aussitôt.
  const [before, setBefore] = useState<number | null>(null);
  const step = (delta: number) => {
    const v = Math.min(max, Math.max(0, line.owned + delta));
    setBefore(null);
    if (v !== line.owned) onSet(line.itemId, v);
  };
  const toggleAll = (all: boolean) => {
    if (all) {
      setBefore(line.owned);
      onSet(line.itemId, line.need);
    } else {
      onSet(line.itemId, before !== null && before < line.need ? before : 0);
      setBefore(null);
    }
  };
  return (
    <li className={`farm-line ${line.missing === 0 ? "complete" : ""}`} data-testid="farm-line" data-id={line.itemId} data-need={line.need}>
      <button data-testid="entity-link" onClick={() => onOpen(line.itemId)}>{line.itemName}</button>
      <input data-testid="farm-qty" aria-label={t.farm.inventory.ownedAria(line.itemName)} className={invalid ? "invalid" : ""} aria-invalid={invalid} inputMode="decimal" value={text}
        onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") commit((e.target as HTMLInputElement).value); }} />
      <span className="farm-steppers">
        <button data-testid="farm-qty-up" aria-label={t.farm.inventory.moreAria(line.itemName)} title="+1" disabled={line.owned >= max} onClick={() => step(1)}>▲</button>
        <button data-testid="farm-qty-down" aria-label={t.farm.inventory.lessAria(line.itemName)} title="−1" disabled={line.owned <= 0} onClick={() => step(-1)}>▼</button>
      </span>
      <span> / {line.need}</span>
      <label className="farm-all">
        <input type="checkbox" data-testid="farm-all" checked={line.missing === 0} onChange={(e) => toggleAll(e.target.checked)} /> {t.farm.inventory.haveAll}
      </label>
      <span className="meta" data-testid="farm-line-status">
        {line.missing > 0 ? t.farm.inventory.missing(line.missing)
          : line.owned > line.need ? t.farm.trade.surplus(line.owned - line.need) : t.farm.inventory.complete}
      </span>
      {note ? <span className="meta" data-testid="farm-line-note">{note}</span> : null}
    </li>
  );
}

export function InventoryList({ lines, inventory, onInventory, onOpen, notes }: {
  notes?: ReadonlyMap<string, string>;
  lines: NeedLine[]; inventory: Inventory; onInventory: (inv: Inventory) => void; onOpen: (id: string) => void;
}) {
  return (
    <ul className="farm-lines">
      {lines.map((l) => (
        <Row key={l.itemId} line={l} note={notes?.get(l.itemId)} onOpen={onOpen} onSet={(id, qty) => onInventory({ ...inventory, [id]: qty })} />
      ))}
    </ul>
  );
}
