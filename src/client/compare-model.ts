import { missingRequired } from './canvas-props.js';
import type { CompareTile } from './states-detect.js';

/** Height of a tile frame before the canvas reports its content height. */
export const TILE_DEFAULT_HEIGHT = 160;
export const TILE_MIN_HEIGHT = 96;
/** Mirrors the protocol clamp so a bad value never makes a tile taller than this. */
export const TILE_MAX_HEIGHT = 2000;

/** Frame height for a reported content height; undefined (not reported yet) gives the default. */
export function tileFrameHeight(reported: number | undefined): number {
  if (reported === undefined || !Number.isFinite(reported)) return TILE_DEFAULT_HEIGHT;
  return Math.min(TILE_MAX_HEIGHT, Math.max(TILE_MIN_HEIGHT, Math.ceil(reported)));
}

/**
 * Required props that no layer supplies for this tile. `unfilled` should
 * already account for defaults, fixtures, story args and overrides; the
 * tile's own state props are the last layer.
 */
export function missingForTile(
  unfilled: readonly string[],
  tile: Pick<CompareTile, 'props'>,
): string[] {
  return missingRequired(unfilled, { tile: tile.props });
}

/** The picked tile when it is still shown, else the first tile. */
export function selectedTileId(tiles: readonly Pick<CompareTile, 'id'>[], picked: string): string {
  return tiles.some((tile) => tile.id === picked) ? picked : (tiles[0]?.id ?? '');
}
