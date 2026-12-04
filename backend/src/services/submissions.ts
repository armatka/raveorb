import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export * from "../../../shared/src/services/submissions.js";

export function createSubmissionRateLimiter(windowMs = 60 * 60 * 1000, maximum = 5) {
  const requestsByIp = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    for (const [ip, timestamps] of requestsByIp) {
      const recentTimestamps = timestamps.filter((timestamp) => now - timestamp < windowMs);
      if (recentTimestamps.length) requestsByIp.set(ip, recentTimestamps);
      else requestsByIp.delete(ip);
    }
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const recent = requestsByIp.get(ip) ?? [];
    if (recent.length >= maximum) {
      requestsByIp.set(ip, recent);
      return res.status(429).json({ error: "Too many submissions. Please try again later." });
    }
    recent.push(now);
    requestsByIp.set(ip, recent);
    return next();
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const configuredToken = process.env.ADMIN_TOKEN;
  if (!configuredToken) {
    res.status(503).json({ error: "Admin review is not configured." });
    return;
  }
  const supplied = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!supplied) {
    res.status(401).json({ error: "Admin authorization required." });
    return;
  }
  const expectedDigest = createHash("sha256").update(configuredToken).digest();
  const suppliedDigest = createHash("sha256").update(supplied).digest();
  if (!timingSafeEqual(expectedDigest, suppliedDigest)) {
    res.status(401).json({ error: "Admin authorization required." });
    return;
  }
  next();
}
