import { CookieOptions } from "express";
import { appEnv } from "../config/env";

export function authCookieOptions(maxAgeMs: number, httpOnly = true): CookieOptions {
  const production = appEnv.nodeEnv === "production";
  return {
    httpOnly,
    secure: production,
    sameSite: production ? "none" : "lax",
    domain: appEnv.cookieDomain,
    path: "/",
    maxAge: maxAgeMs
  };
}

export function clearCookieOptions(): CookieOptions {
  const production = appEnv.nodeEnv === "production";
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    domain: appEnv.cookieDomain,
    path: "/"
  };
}

