import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

test('Auto split supports exact From/To timeframe to skip intros and credits', async ({ page }) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'clipper-autosplit-'));
  const sample = path.join(dir, 'movie-intro.mp4');
  try {
    // 180s tiny synthetic video: 0-20s intro, 20-160s main (140s -> 2 clips of 1.5 min = 90s + 50s), 160-180s credits
    execFileSync(ffmpeg!, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=320x180:d=180:r=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=180',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      sample,
    ]);

    await page.goto('/batch');
    await page.locator('input[type="file"][accept*="video"]').setInputFiles(sample);
    await expect(page.getByRole('combobox', { name: 'Source footage' })).toContainText('movie-intro.mp4', { timeout: 20000 });

    await page.getByRole('button', { name: 'Auto split' }).click();
    await expect(page.getByText('Auto split timeframe')).toBeVisible();
    await page.getByLabel('Auto split start').fill('00:00:20.000');
    await page.getByLabel('Auto split end').fill('00:02:40.000');
    await page.getByLabel('Clip length').selectOption('90');
    await expect(page.getByText('Will create 2 clips of 1.5 min each')).toBeVisible();
    await page.screenshot({ path: 'test-results/auto-split-window.png', fullPage: true });

    await page.getByRole('button', { name: 'Render preview clips' }).click();
    const jobCard = page.locator('article.job').filter({ hasText: 'movie-intro.mp4' }).first();
    await expect(jobCard.locator('.job-state.completed')).toBeVisible({ timeout: 60000 });
    await expect(jobCard).toContainText('00:00:20.000 → 00:02:40.000');
    await expect(jobCard.getByRole('button', { name: 'Review' })).toHaveCount(2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
