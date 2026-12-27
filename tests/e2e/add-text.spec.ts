import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

test('Add text toggle burns continuous Part 1 / Part 2 above the frame in Trim Ranges', async ({ page }) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'clipper-addtext-'));
  const sample = path.join(dir, 'series-src.mp4');
  try {
    execFileSync(ffmpeg!, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x1e3a5f:s=320x180:d=12:r=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      sample,
    ]);

    await page.goto('/batch');
    await page.locator('input[type="file"][accept*="video"]').setInputFiles(sample);
    await expect(page.getByRole('combobox', { name: 'Source footage' })).toContainText('series-src.mp4', { timeout: 20000 });

    await page.getByLabel('Range 1 start').fill('00:00:00.000');
    await page.getByLabel('Range 1 end').fill('00:00:04.000');
    await page.getByRole('button', { name: 'Add range' }).click();
    await page.getByLabel('Range 2 start').fill('00:00:04.000');
    await page.getByLabel('Range 2 end').fill('00:00:08.000');

    await page.getByRole('checkbox', { name: 'Add text' }).check();
    await page.getByLabel('Clip text label').fill('Part 1');
    await expect(page.getByText('Part 1 · Part 2 · Part 3')).toBeVisible();

    await page.getByRole('button', { name: 'Render preview clips' }).click();
    const jobCard = page.locator('article.job').filter({ hasText: 'series-src.mp4' }).first();
    await expect(jobCard.locator('.job-state.completed')).toBeVisible({ timeout: 60000 });
    await expect(jobCard).toContainText('Part-0001.mp4 · Part 1');
    await expect(jobCard).toContainText('Part-0002.mp4 · Part 2');
    // Verify top header bar added height above 180px source (180 + 48 = 228px)
    await expect(jobCard).toContainText('320×228');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
