import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { RequestWithUser } from "../common/types";

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (request.user?.role !== "admin") {
      throw new ForbiddenException("Se requieren permisos de administrador");
    }
    if (request.user.authorizationStatus !== "authorized") {
      throw new ForbiddenException("La cuenta administradora debe estar autorizada");
    }
    return true;
  }
}

@Injectable()
export class AuthorizedUserGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (request.user?.authorizationStatus !== "authorized") {
      throw new ForbiddenException("La cuenta no esta autorizada para esta accion");
    }
    return true;
  }
}
