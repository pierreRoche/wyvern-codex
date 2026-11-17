import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadCanteenData, type CanteenData } from "../../data/queries/canteen";

export type CanteenLoad =
  | { status: "loading" }
  | { status: "outdated" }
  | { status: "error" }
  | { status: "ready"; data: CanteenData };

/** Données de la cantine ; « outdated » si la base n'a pas les tables de cantine (schéma 5 ou 6). */
export function useCanteenData(db: GameDb): CanteenLoad {
  const [load, setLoad] = useState<CanteenLoad>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setLoad({ status: "loading" });
    loadCanteenData(db)
      .then((data) => {
        if (!cancelled) setLoad(data ? { status: "ready", data } : { status: "outdated" });
      })
      .catch((e) => {
        void error(`Cantine : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoad({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [db]);
  return load;
}
