import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadProgressionData, type ProgressionData } from "../../data/queries/progression";

export type ProgressionLoad =
  | { status: "loading" }
  | { status: "outdated" }
  | { status: "error" }
  | { status: "ready"; data: ProgressionData };

/** Données de progression ; « outdated » si la base n'a pas les tables de déblocage (schéma 5). */
export function useProgressionData(db: GameDb): ProgressionLoad {
  const [load, setLoad] = useState<ProgressionLoad>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setLoad({ status: "loading" });
    loadProgressionData(db)
      .then((data) => {
        if (!cancelled) setLoad(data ? { status: "ready", data } : { status: "outdated" });
      })
      .catch((e) => {
        void error(`Progression : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoad({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [db]);
  return load;
}
