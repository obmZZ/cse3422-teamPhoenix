import fs from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { config } from '../src/config.js';
import { initImageStorage, processImage, removeMediaFiles } from '../src/lib/images.js';

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 64,
      height: 48,
      channels: 3,
      background: { r: 30, g: 80, b: 120 },
    },
  })
    .png()
    .toBuffer();
}

async function generatedWebpFiles(): Promise<Set<string>> {
  await initImageStorage();
  const entries = await fs.readdir(config.uploadDir);
  return new Set(entries.filter((entry) => entry.endsWith('.webp')));
}

describe('image storage failure handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes and can remove both generated variants on success', async () => {
    const before = await generatedWebpFiles();
    const processed = await processImage(await makePng(), 'diagram.png');
    const after = await generatedWebpFiles();

    expect(after.has(processed.storageKey)).toBe(true);
    expect(after.has(processed.thumbKey)).toBe(true);
    expect(processed.width).toBe(64);
    expect(processed.height).toBe(48);

    await removeMediaFiles(processed.storageKey, processed.thumbKey);
    const cleaned = await generatedWebpFiles();
    expect(cleaned.has(processed.storageKey)).toBe(false);
    expect(cleaned.has(processed.thumbKey)).toBe(false);

    // Remove only files this test introduced, leaving other suites' fixtures.
    const introduced = [...cleaned].filter((file) => !before.has(file));
    expect(introduced).toEqual([]);
  });

  it('removes the main image when the thumbnail write fails', async () => {
    const before = await generatedWebpFiles();
    const original = fs.writeFile.bind(fs);
    vi.spyOn(fs, 'writeFile').mockImplementation((async (
      file: Parameters<typeof fs.writeFile>[0],
      data: Parameters<typeof fs.writeFile>[1],
      options?: Parameters<typeof fs.writeFile>[2],
    ) => {
      if (String(file).endsWith('-thumb.webp')) throw new Error('thumbnail write failed');
      return original(file, data, options);
    }) as typeof fs.writeFile);

    await expect(processImage(await makePng(), 'diagram.png')).rejects.toThrow(
      'thumbnail write failed',
    );

    const after = await generatedWebpFiles();
    expect([...after].filter((file) => !before.has(file))).toEqual([]);
  });

  it('removes the thumbnail when the main image write fails', async () => {
    const before = await generatedWebpFiles();
    const original = fs.writeFile.bind(fs);
    let calls = 0;
    vi.spyOn(fs, 'writeFile').mockImplementation((async (
      file: Parameters<typeof fs.writeFile>[0],
      data: Parameters<typeof fs.writeFile>[1],
      options?: Parameters<typeof fs.writeFile>[2],
    ) => {
      calls += 1;
      if (calls === 1) throw new Error('main write failed');
      return original(file, data, options);
    }) as typeof fs.writeFile);

    await expect(processImage(await makePng(), 'diagram.png')).rejects.toThrow('main write failed');

    const after = await generatedWebpFiles();
    expect([...after].filter((file) => !before.has(file))).toEqual([]);
  });
});
