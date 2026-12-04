import { useLayoutEffect, type RefObject } from "react";
import type { Entry } from "./history";

const RESTORE_TIMEOUT_MS = 2000;

/**
 * Remet `main` à la position rangée de l'entrée affichée quand on y arrive par retour / suivant
 * (le contenu se charge de façon asynchrone : on réessaie à chaque changement de taille, jusqu'à
 * l'atteindre ou 2 s) ; sinon remet `main` en haut.
 */
export function useScrollRestore(mainRef: RefObject<HTMLElement | null>, entry: Entry, nav: number, restoring: boolean): void {
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    if (!restoring || entry.scrollTop <= 0) {
      main.scrollTop = 0;
      return;
    }
    const target = entry.scrollTop;
    let done = false;
    const stop = () => {
      done = true;
      observer.disconnect();
      mutations.disconnect();
      window.clearTimeout(timer);
      main.removeEventListener("wheel", interrupt);
      main.removeEventListener("touchstart", interrupt);
      main.removeEventListener("pointerdown", interrupt);
      window.removeEventListener("keydown", interruptKey);
    };
    // L'utilisateur reprend la main : on cesse de lutter contre son défilement.
    const interrupt = () => stop();
    const interruptKey = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) stop();
    };
    const apply = () => {
      if (done) return;
      main.scrollTop = target;
      if (Math.abs(main.scrollTop - target) < 1) stop();
    };
    const observer = new ResizeObserver(apply);
    const watchChildren = () => {
      for (const child of Array.from(main.children)) observer.observe(child);
    };
    // Le contenu de `main` est remplacé quand les données arrivent : on suit aussi ses enfants directs.
    const mutations = new MutationObserver(() => {
      watchChildren();
      apply();
    });
    const timer = window.setTimeout(stop, RESTORE_TIMEOUT_MS);
    observer.observe(main);
    watchChildren();
    mutations.observe(main, { childList: true });
    main.addEventListener("wheel", interrupt, { passive: true });
    main.addEventListener("touchstart", interrupt, { passive: true });
    main.addEventListener("pointerdown", interrupt);
    window.addEventListener("keydown", interruptKey);
    apply();
    return stop;
    // Une seule exécution par navigation réelle (`nav`) : ni un `setTab` ni un autre rendu ne la relancent.
  }, [mainRef, nav]);
}
