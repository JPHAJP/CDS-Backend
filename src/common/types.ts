import { Request } from "express";
import { Role } from "@prisma/client";

export type AuthUser = {
  id: string;
  email: string;
  role: Role;
  authorizationStatus: string;
  isAuthorized: boolean;
};

export type RequestWithUser = Request & {
  user?: AuthUser;
  cookies: Record<string, string | undefined>;
};

