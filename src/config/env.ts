import "dotenv/config";

export type AppEnv = {
  databaseUrl: string;
  port: number;
  nodeEnv: string;
  frontendOrigins: string[];
  cookieDomain?: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  qrSecret: string;
  qrLoginUrl: string;
  identificationEncryptionKey: string;
  uploadDir: string;
  maxUploadBytes: number;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  qrTtlSeconds: number;
  rateLimitTtlSeconds: number;
  rateLimitMax: number;
};

const minSecretLength = 32;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

function strongSecret(name: string): string {
  const value = required(name);
  if (value.length < minSecretLength || value.startsWith("replace-with")) {
    throw new Error(`${name} must be a real secret with at least ${minSecretLength} characters`);
  }
  return value;
}

export function loadEnv(): AppEnv {
  const nodeEnv = process.env.NODE_ENV || "development";
  const frontendOrigins = (process.env.FRONTEND_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (frontendOrigins.length === 0) {
    throw new Error("FRONTEND_ORIGINS must include at least one origin");
  }

  return {
    databaseUrl: required("DATABASE_URL"),
    port: numberEnv("APP_PORT", 8000),
    nodeEnv,
    frontendOrigins,
    cookieDomain: process.env.COOKIE_DOMAIN?.trim() || undefined,
    jwtAccessSecret: strongSecret("JWT_ACCESS_SECRET"),
    jwtRefreshSecret: strongSecret("JWT_REFRESH_SECRET"),
    qrSecret: strongSecret("QR_SECRET"),
    qrLoginUrl: process.env.QR_LOGIN_URL?.trim() || "https://cdslogin.jphajp.com/login",
    identificationEncryptionKey: strongSecret("IDENTIFICATION_ENCRYPTION_KEY"),
    uploadDir: process.env.UPLOAD_DIR?.trim() || "./uploads/identifications",
    maxUploadBytes: numberEnv("MAX_UPLOAD_BYTES", 5 * 1024 * 1024),
    accessTokenTtlSeconds: numberEnv("ACCESS_TOKEN_TTL_SECONDS", 900),
    refreshTokenTtlDays: numberEnv("REFRESH_TOKEN_TTL_DAYS", 7),
    qrTtlSeconds: numberEnv("QR_TTL_SECONDS", 300),
    rateLimitTtlSeconds: numberEnv("RATE_LIMIT_TTL_SECONDS", 60),
    rateLimitMax: numberEnv("RATE_LIMIT_MAX", 120)
  };
}

export const appEnv = loadEnv();
