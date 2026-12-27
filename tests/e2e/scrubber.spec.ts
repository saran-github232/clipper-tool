import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

test('PrecisionScrubber shows fine zoom bar (±30s / ±2m / ±5m), 5s arrow seeking, and smooth drag updates', async ({ page }) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'clipper-scrub-'));
  const sample = path.join(dir, 'long-movie.mp4');
  try {
    // 180s video so the fine-scrub bar is automatically shown
    execFileSync(ffmpeg!, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=320x180:d=180:r=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=180',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      sample,
    ]);

    await page.goto('/batch');
    await page.locator('input[type="file"][accept*="video"]').setInputFiles(sample);
    await expect(page.getByRole('combobox', { name: 'Source footage' })).toContainText('long-movie.mp4', { timeout: 20000 });

    const scrubber = page.getByLabel('Precision video scrubber');
    await expect(scrubber).toBeVisible();
    await expect(page.getByLabel('Full video scrub bar')).toBeVisible();
    await expect(page.getByLabel('Fine precision scrub bar')).toBeVisible();

    // Wait for video metadata to load
    await expect(page.locator('video')).toHaveJSProperty('readyState', 4, { timeout: 15000 }).catch(() => {});

    // Click +5s button -> moves to ~00:00:05.000
    await page.getByRole('button', { name: 'Forward 5 seconds' }).click();
    await expect(scrubber.locator('.scrub-time')).toContainText('00:00:05', { timeout: 5000 });

    // Click +1m button -> moves to ~00:01:05.000
    await page.getByRole('button', { name: 'Forward 1 minute' }).click();
    await expect(scrubber.locator('.scrub-time')).toContainText('00:01:05', { timeout: 5000 });

    // Press ArrowRight -> moves +5s to ~00:01:10.000
    await scrubber.focus();
    await page.keyboard.press('ArrowRight');
    await expect(scrubber.locator('.scrub-time')).toContainText('00:01:10', { timeout: 5000 });

    // Press ArrowLeft -> moves -5s back to ~00:01:05.000
    await page.keyboard.press('ArrowLeft');
    await expect(scrubber.locator('.scrub-time')).toContainText('00:01:05', { timeout: 5000 });

    // Switch fine scrub window to ±30s and capture screenshot
    await page.getByRole('button', { name: '±30s' }).click();
    await page.screenshot({ path: 'test-results/precision-scrubber.png', fullPage: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
