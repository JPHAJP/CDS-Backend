export const ACCESS_COOKIE = "cds_access";
export const REFRESH_COOKIE = "cds_refresh";
export const CSRF_COOKIE = "cds_csrf";
export const SESSION_HINT_COOKIE = "cds_session";
export const CSRF_HEADER = "x-csrf-token";

export const ROLE_VALUES = [
  "admin",
  "voluntarios",
  "personal",
  "servicio_social",
  "visitas",
  "familiares",
  "donantes",
  "proveedores"
] as const;

export const PUBLIC_ROLE_VALUES = ROLE_VALUES.filter((role) => role !== "admin");
