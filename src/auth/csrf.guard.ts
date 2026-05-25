import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { CSRF_COOKIE, CSRF_HEADER } from "../common/constants";
import { RequestWithUser } from "../common/types";
import { CsrfService } from "./csrf.service";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const csrfExemptPaths = new Set(["/auth/login", "/auth/register", "/auth/refresh", "/auth/csrf"]);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly csrf: CsrfService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (safeMethods.has(request.method) || csrfExemptPaths.has(request.path)) return true;
    if (!request.cookies?.cds_access && !request.cookies?.cds_refresh) return true;

    const cookieToken = request.cookies?.[CSRF_COOKIE];
    const headerToken = request.headers[CSRF_HEADER] as string | undefined;
    if (!cookieToken || !headerToken || cookieToken !== headerToken || !this.csrf.verifyToken(headerToken)) {
      throw new ForbiddenException("CSRF token invalido");
    }
    return true;
  }
}

