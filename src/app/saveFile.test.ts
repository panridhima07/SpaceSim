import { beforeEach, describe, expect, it, vi } from 'vitest';

const { platform, fsWrite, share, fileSaverSave } = vi.hoisted(() => ({
  platform: { native: true, name: 'ios' },
  fsWrite: vi.fn(),
  share: vi.fn(),
  fileSaverSave: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => platform.native, getPlatform: () => platform.name },
  registerPlugin: () => ({ save: fileSaverSave }),
}));
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: fsWrite },
  Directory: { Cache: 'CACHE' },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: share } }));

import { saveBlob } from './saveFile';

class FakeReader {
  result = '';
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  error = null;
  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then((buf) => {
      this.result = 'data:application/octet-stream;base64,' + Buffer.from(buf).toString('base64');
      this.onload?.();
    });
  }
}
vi.stubGlobal('FileReader', FakeReader);

describe('saveBlob', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.native = true;
    platform.name = 'ios';
  });

  it('writes to cache and opens the share sheet on iOS', async () => {
    fsWrite.mockResolvedValue({ uri: 'file:///cache/a.ork' });
    share.mockResolvedValue({});
    const result = await saveBlob(new Blob(['hello']), 'a.ork');
    expect(result).toBe('saved');
    expect(fsWrite).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'a.ork', directory: 'CACHE', data: btoa('hello') }),
    );
    expect(share).toHaveBeenCalledWith({ files: ['file:///cache/a.ork'] });
    expect(fileSaverSave).not.toHaveBeenCalled();
  });

  it('reports cancelled when the share sheet is dismissed', async () => {
    fsWrite.mockResolvedValue({ uri: 'file:///cache/a.ork' });
    share.mockRejectedValue(new Error('Share canceled'));
    expect(await saveBlob(new Blob(['x']), 'a.ork')).toBe('cancelled');
  });

  it('uses FileSaver on Android', async () => {
    platform.name = 'android';
    fileSaverSave.mockResolvedValue({ saved: true });
    expect(await saveBlob(new Blob(['x']), 'a.ork')).toBe('saved');
    expect(share).not.toHaveBeenCalled();
  });
});
