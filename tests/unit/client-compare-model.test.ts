import { describe, expect, it } from 'vitest';
import {
  missingForTile,
  selectedTileId,
  TILE_DEFAULT_HEIGHT,
  TILE_MAX_HEIGHT,
  TILE_MIN_HEIGHT,
  tileFrameHeight,
} from '../../src/client/compare-model.js';

describe('tileFrameHeight', () => {
  it('uses the default until the canvas reports a height', () => {
    expect(tileFrameHeight(undefined)).toBe(TILE_DEFAULT_HEIGHT);
    expect(tileFrameHeight(Number.NaN)).toBe(TILE_DEFAULT_HEIGHT);
  });
  it('fits the reported height and clamps it', () => {
    expect(tileFrameHeight(240.2)).toBe(241);
    expect(tileFrameHeight(1)).toBe(TILE_MIN_HEIGHT);
    expect(tileFrameHeight(1e9)).toBe(TILE_MAX_HEIGHT);
  });
});

describe('missingForTile', () => {
  it('lists only required props the tile does not supply', () => {
    expect(missingForTile(['post', 'onOpen'], { props: { post: {} } })).toEqual(['onOpen']);
    expect(missingForTile([], { props: {} })).toEqual([]);
  });
});

describe('selectedTileId', () => {
  const tiles = [{ id: 'loading' }, { id: 'error' }];
  it('keeps a shown pick and falls back to the first tile', () => {
    expect(selectedTileId(tiles, 'error')).toBe('error');
    expect(selectedTileId(tiles, 'gone')).toBe('loading');
    expect(selectedTileId([], 'x')).toBe('');
  });
});
