// Server functions for the file storage plane. Thin wrappers: the implementation lives in
// service.server.js and is loaded only inside a handler, so no server-only code reaches the
// browser bundle.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";

const service = () => import("@/lib/storage/service.server");

function adminOnly(user) {
  if (!isOwner(user)) throw new Error("Only the workspace owner can change storage.");
}

export const getUploadLimits = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const svc = await service();
    return svc.uploadLimits({ base44: context.getBase44(), service: context.getBase44().asServiceRole });
  });

export const createMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      name: z.string().min(1).max(240),
      mime: z.string().min(1).max(120),
      size: z.number().int().positive(),
    }),
  )
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.createUpload({
      base44: context.getBase44(),
      service: context.getBase44().asServiceRole,
      data,
    });
  });

export const signUploadPart = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ sessionId: z.string().min(1), partNumber: z.number().int().min(1).max(10000) }))
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.signPartUrl({
      base44: context.getBase44(),
      service: context.getBase44().asServiceRole,
      data,
    });
  });

export const completeMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      sessionId: z.string().min(1),
      parts: z
        .array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1) }))
        .max(10000)
        .optional(),
      checksum: z.string().max(128).optional(),
      durationSeconds: z.number().nonnegative().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      fps: z.number().positive().optional(),
      kind: z.enum(["video", "audio", "image"]).optional(),
      waveform: z.array(z.number()).max(600).optional(),
      silences: z.array(z.object({ start: z.number(), end: z.number() })).max(200).optional(),
      sceneCuts: z.array(z.number()).max(200).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.finishUpload({
      base44: context.getBase44(),
      service: context.getBase44().asServiceRole,
      data,
    });
  });

export const abortMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ sessionId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.cancelUpload({ base44: context.getBase44(), data });
  });

export const signMediaUrl = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ mediaId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.mediaUrl({
      base44: context.getBase44(),
      service: context.getBase44().asServiceRole,
      data,
    });
  });

export const signMediaUri = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1), uri: z.string().min(1).max(2000) }))
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.signOwnedUri({
      base44: context.getBase44(),
      service: context.getBase44().asServiceRole,
      data,
    });
  });

export const signProjectOutput = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.outputUrl({
      base44: context.getBase44(),
      service: context.getBase44().asServiceRole,
      data,
    });
  });

export const recordDeliveryDownload = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const svc = await service();
    return svc.recordDeliveryDownload({ base44: context.getBase44(), data });
  });

export const getStorageOverview = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const svc = await service();
    return svc.storageOverview({ service: context.getBase44().asServiceRole });
  });

export const saveStorageSettings = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      max_file_bytes: z.number().int().positive().optional(),
      max_project_bytes: z.number().int().positive().optional(),
      max_files_per_project: z.number().int().min(1).max(1000).optional(),
      max_output_bytes: z.number().int().positive().optional(),
      max_customer_bytes: z.number().int().positive().optional(),
      signed_url_seconds: z.number().int().min(60).max(3600).optional(),
      part_size_bytes: z.number().int().min(5 * 1024 * 1024).max(512 * 1024 * 1024).optional(),
      retention_days: z.number().int().min(1).max(3650).optional(),
      provider_override: z.string().max(60).optional(),
      bucket_override: z.string().max(120).optional(),
      endpoint_override: z.string().max(240).optional(),
      region_override: z.string().max(60).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const svc = await service();
    return svc.persistSettings({ service: context.getBase44().asServiceRole, data });
  });

export const testStorageConnection = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const svc = await service();
    return svc.checkConnection({ service: context.getBase44().asServiceRole });
  });

export const sweepUploadSessions = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const svc = await service();
    return svc.sweepUploads({ service: context.getBase44().asServiceRole });
  });