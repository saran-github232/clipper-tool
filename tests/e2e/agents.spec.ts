import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

test('agents workspace runs heuristic analysis, renders PART 1/PART 2 above frame, runs dry-run and logs audit events', async ({ page }) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'clipper-e2e-agent-'));
  const sample = path.join(dir, 'sample.mp4');
  try {
    execFileSync(ffmpeg!, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x1b4f72:s=640x360:d=32:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=32',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      sample,
    ]);

    await page.goto('/agents');
    await expect(page.getByRole('heading', { name: /Agents & Instagram Publish/i })).toBeVisible();

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(sample);
    await expect(page.getByLabel('Agent source video')).toContainText('sample.mp4', { timeout: 20000 });

    const sampleValue = await page.getByLabel('Agent source video').evaluate((sel: HTMLSelectElement) => {
      const opt = [...sel.options].reverse().find((o) => o.textContent?.includes('sample.mp4'));
      return opt?.value || '';
    });
    expect(sampleValue).not.toBe('');
    await page.getByLabel('Agent source video').selectOption(sampleValue);
    await page.getByLabel('Video context prompt').fill('Demo talk about local video tools');
    await page.getByLabel('Custom clip length seconds').fill('16');
    const [createResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/agents/pipelines') && r.request().method() === 'POST'),
      page.getByRole('button', { name: /Start Agent 1 \+ Render Parts/i }).click(),
    ]);
    expect(createResp.ok()).toBe(true);
    const created = await createResp.json();
    await expect(page.getByLabel('Select pipeline run')).toHaveValue(created.id, { timeout: 15000 });

    await expect(page.locator('.pipeline-header .job-state.ready_for_review')).toBeVisible({ timeout: 60000 });
    await expect(page.getByRole('button', { name: /Run Dry-Run Check/i })).toBeEnabled({ timeout: 10000 });
    await expect(page.getByText('PART 1').first()).toBeVisible();
    await expect(page.getByText('PART 2').first()).toBeVisible();
    await expect(page.getByText('PART N above frame').first()).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: /Run Dry-Run Check/i }).click();
    await expect(page.locator('.part-card .job-state.dry_run_ok').first()).toBeVisible({ timeout: 30000 });

    await page.getByRole('tab', { name: /Audit log/i }).click();
    await expect(page.getByText('dry_run_completed').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('part_rendered').first()).toBeVisible();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('settings page displays Instagram publishing connection card', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Instagram publishing' })).toBeVisible();
  await expect(page.getByText(/Meta Graph API/i)).toBeVisible();
});
