import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Role } from "@prisma/client";
import { ACCESS_COOKIE } from "../common/constants";
import { PrismaService } from "../common/prisma.service";
import { RequestWithUser } from "../common/types";
import { appEnv } from "../config/env";
import { IS_PUBLIC_KEY } from "./decorators";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.getToken(request);
    if (!token) throw new UnauthorizedException("Autenticacion requerida");

    try {
      const payload = await this.jwt.verifyAsync<{
        sub: string;
        email: string;
        role: Role;
        authorizationStatus: string;
        isAuthorized: boolean;
        type: string;
      }>(token, { secret: appEnv.jwtAccessSecret });
      if (payload.type !== "access") throw new UnauthorizedException("Token invalido");
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user) throw new UnauthorizedException("Usuario no encontrado");
      request.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        authorizationStatus: user.authorizationStatus,
        isAuthorized: user.isAuthorized
      };
      return true;
    } catch {
      throw new UnauthorizedException("Token invalido");
    }
  }

  private getToken(request: RequestWithUser): string | undefined {
    const cookieToken = request.cookies?.[ACCESS_COOKIE];
    if (cookieToken) return cookieToken;
    const authorization = request.headers.authorization;
    if (authorization?.startsWith("Bearer ")) return authorization.slice("Bearer ".length);
    return undefined;
  }
}
