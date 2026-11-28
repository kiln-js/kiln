import { createAppHandler, type KilnAssets } from "@kiln-js/server";

export function createHandler(assets: KilnAssets) {
  return createAppHandler({ assets });
}
