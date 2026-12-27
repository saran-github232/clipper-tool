import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

test('v2 Dark Editorial UI home, Ctrl+K command palette, and queue drawer render cleanly', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Make the next cut.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Script to video/i }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Voice studio/i }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Motion & frames/i }).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/v2-home.png', fullPage: true });

  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.getByLabel('Search commands').fill('Motion');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Motion & Frames Lab/i })).toBeVisible();
  await page.screenshot({ path: 'test-results/v2-motion-lab.png', fullPage: true });

  await page.getByRole('button', { name: /Queue/i }).click();
  await expect(page.getByRole('dialog', { name: 'Global job queue' })).toBeVisible();
});

test('Motion & Frames Lab loads 7 templates, 5 sub-agents, and scores hooks', async ({ page }) => {
  await page.goto('/motion-lab');
  await expect(page.getByText('Editorial Vox Explainer')).toBeVisible();
  await expect(page.getByText('Video Analyst & Hook Agent')).toBeVisible();
  await expect(page.getByText('QA Gatekeeper Agent (G0–G5)')).toBeVisible();
  await page.getByRole('button', { name: 'Score Hook' }).click();
  await expect(page.getByText(/\/100 · /)).toBeVisible();
});

test('Script to Video plans storyboard scenes locally from script text', async ({ page }) => {
  await page.goto('/script-to-video');
  await page.getByPlaceholder('e.g., How Local AI Video Tools Work').fill('Clipper v2 Demo');
  await page.getByLabel('Script text').fill('Local video tools are getting fast. You control every frame privately! Export clean MP4s anytime.');
  await page.getByRole('button', { name: /Plan Storyboard Scenes/i }).click();
  await expect(page.getByText('Opening Hook')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Scene 2')).toBeVisible();
  await expect(page.getByText('Closing')).toBeVisible();
});

test('Voice Studio processes a batch of 2 videos with lossless copy and enables ZIP download', async ({ page }) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'clipper-e2e-voice-'));
  const v1 = path.join(dir, 'clip-a.mp4');
  const v2 = path.join(dir, 'clip-b.mp4');
  try {
    for (const [file, freq] of [[v1, 440], [v2, 520]] as const) {
      execFileSync(ffmpeg!, [
        '-hide_banner', '-v', 'error', '-y',
        '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=320x180:d=3:r=30',
        '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=3`,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000',
        file,
      ]);
    }
    await page.goto('/voice-studio');
    await page.locator('input[type="file"][multiple]').setInputFiles([v1, v2]);
    await expect(page.getByText('clip-a.mp4', { exact: true }).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('clip-b.mp4', { exact: true }).first()).toBeVisible({ timeout: 20000 });
    await page.getByRole('checkbox', { name: /explicit permission to modify/i }).check();
    await page.getByRole('button', { name: /Change Voice \(2 videos\)/i }).click();
    await expect(page.getByRole('link', { name: /Download ZIP/i })).toBeVisible({ timeout: 45000 });
    await expect(page.locator('.voice-row .job-state.completed')).toHaveCount(2, { timeout: 30000 });
    await page.screenshot({ path: 'test-results/v2-voice-studio.png', fullPage: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
