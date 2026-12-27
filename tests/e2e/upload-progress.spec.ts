import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

test('Batch clips displays live upload progress card (percent, size, speed, ETA) while importing footage', async ({ page }) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'clipper-upload-ui-'));
  const sample = path.join(dir, 'big-movie.mp4');
  try {
    execFileSync(ffmpeg!, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x112233:s=320x180:d=10:r=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      sample,
    ]);

    // Hold the server response briefly so the live UploadProgressCard is clearly visible & captured.
    await page.route('**/api/media', async (route) => {
      if (route.request().method() === 'POST') {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      } else {
        await route.continue();
      }
    });

    await page.goto('/batch');
    await page.locator('input[type="file"][accept*="video"]').setInputFiles(sample);
    const card = page.getByRole('status', { name: 'Footage upload progress' });
    await expect(card).toBeVisible({ timeout: 10000 });
    await expect(card).toContainText('big-movie.mp4');
    await expect(card).toContainText('Speed:');
    await expect(card.getByRole('progressbar')).toBeVisible();
    await page.screenshot({ path: 'test-results/upload-progress.png', fullPage: true });

    await expect(page.getByRole('combobox', { name: 'Source footage' })).toContainText('big-movie.mp4', { timeout: 20000 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
