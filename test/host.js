// What the tests run on. test/cloudflare.test.js swaps this for the Cloudflare version and runs the same tests again.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb as open } from '../src/db.js';
import { diskAssets, diskFiles } from '../src/disk.js';

export const openDb = () => open(':memory:');
export const openFiles = () => diskFiles(mkdtempSync(join(tmpdir(), 'good-terms-')));
export const assets = diskAssets();
