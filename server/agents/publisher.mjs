import { stat } from 'node:fs/promises';
import { probe, sanitizeCaption, validateReelsSpec } from '../media.mjs';
import { redactSecrets, sha256Hex } from '../security/vault.mjs';

export function computePartIdempotencyKey({ mediaId, start, end, headerLabel, igUserId = 'dry-run' }) {
  return sha256Hex(`${mediaId}:${Number(start).toFixed(3)}:${Number(end).toFixed(3)}:${headerLabel}:${igUserId}`);
}

export async function publishPipelinePart({
  pipeline,
  part,
  filePath,
  instagram,
  auditLog,
  dryRun = true,
  shareToFeed = true,
  signal,
  onUpdate = () => {},
  publishedKeys = new Set(),
  igBaseUrl,
}) {
  const caption = sanitizeCaption(part.caption || '');
  const meta = await probe(filePath);
  const info = await stat(filePath);
  const spec = validateReelsSpec(meta, info.size);
  if (!spec.ok) {
    const err = new Error(`Reels spec check failed: ${spec.errors.join(' ')}`);
    auditLog?.record(
      'publish_spec_failed',
      { pipelineId: pipeline.id, part: part.part, errors: spec.errors },
      'error',
    );
    throw err;
  }

  const igStatus = instagram.getStatus();
  const igUserId = dryRun ? 'dry-run' : igStatus.profile?.igUserId || 'unconnected';
  const idempotencyKey = computePartIdempotencyKey({
    mediaId: pipeline.mediaId,
    start: part.start,
    end: part.end,
    headerLabel: part.headerLabel,
    igUserId,
  });

  if (publishedKeys.has(idempotencyKey)) {
    auditLog?.record('publish_skipped_duplicate', {
      pipelineId: pipeline.id,
      part: part.part,
      idempotencyKey,
    });
    return {
      skippedDuplicate: true,
      idempotencyKey,
      dryRun,
      igMediaId: part.igMediaId || '',
      permalink: part.permalink || '',
    };
  }

  if (dryRun) {
    const fakeId = `dryrun_${idempotencyKey.slice(0, 12)}`;
    auditLog?.record('dry_run_completed', {
      pipelineId: pipeline.id,
      part: part.part,
      idempotencyKey,
      sizeBytes: info.size,
      duration: meta.duration,
      warnings: spec.warnings,
      captionLength: caption.length,
    });
    return {
      dryRun: true,
      idempotencyKey,
      igMediaId: fakeId,
      permalink: '',
      warnings: spec.warnings,
      publishedAt: new Date().toISOString(),
    };
  }

  // Live publish: verify connection & daily quota first.
  if (!igStatus.connected) {
    throw Object.assign(new Error('Connect an Instagram Professional account before publishing.'), { status: 401 });
  }
  const quota = await instagram.getQuota({ baseUrl: igBaseUrl });
  if (quota.quotaUsage >= quota.quotaTotal) {
    throw Object.assign(
      new Error(`Instagram daily publishing limit reached (${quota.quotaUsage}/${quota.quotaTotal}). Resume later.`),
      { status: 429, metaCode: 9, metaSubcode: 2207042 },
    );
  }

  auditLog?.record('upload_started', {
    pipelineId: pipeline.id,
    part: part.part,
    idempotencyKey,
    sizeBytes: info.size,
    quotaUsage: quota.quotaUsage,
    quotaTotal: quota.quotaTotal,
  });

  try {
    const result = await instagram.publishReel({
      filePath,
      caption,
      shareToFeed,
      signal,
      baseUrl: igBaseUrl,
      onStage: (stage) => onUpdate({ publishStage: stage }),
    });
    publishedKeys.add(idempotencyKey);
    auditLog?.record('publish_succeeded', {
      pipelineId: pipeline.id,
      part: part.part,
      idempotencyKey,
      igMediaId: result.igMediaId,
      username: result.username,
      permalink: result.permalink,
    });
    return {
      dryRun: false,
      idempotencyKey,
      igMediaId: result.igMediaId,
      permalink: result.permalink,
      containerId: result.containerId,
      warnings: spec.warnings,
      publishedAt: new Date().toISOString(),
    };
  } catch (err) {
    const safeMsg = redactSecrets(err.message, instagram.getSecrets());
    auditLog?.record(
      'publish_failed',
      {
        pipelineId: pipeline.id,
        part: part.part,
        idempotencyKey,
        status: err.status,
        metaCode: err.metaCode,
        metaSubcode: err.metaSubcode,
        error: safeMsg,
      },
      'error',
    );
    throw Object.assign(new Error(safeMsg), {
      status: err.status,
      metaCode: err.metaCode,
      metaSubcode: err.metaSubcode,
      fatalAuthOrQuota:
        err.status === 401 ||
        err.status === 403 ||
        err.metaCode === 190 ||
        (err.metaCode === 9 && err.metaSubcode === 2207042),
    });
  }
}
