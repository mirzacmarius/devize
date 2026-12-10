import { bindPersistentLayer } from "@ui-sdk/core";
import { bindPersistentElements } from "../../utils/top-layer";

/**
 * Binds the elements kept above popups (utils/top-layer.ts) with UI-SDK.
 * Every popup module calls it as it loads, before any popup can open.
 */
export function keepPersistentElementsUsable() {
  bindPersistentElements(bindPersistentLayer);
}
