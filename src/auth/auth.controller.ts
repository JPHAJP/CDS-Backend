import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { Request, Response } from "express";
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE, SESSION_HINT_COOKIE } from "../common/constants";
import { authCookieOptions, clearCookieOptions } from "../common/cookie-options";
import { RequestWithUser } from "../common/types";
import { appEnv } from "../config/env";
import { userResponse } from "../users/user.presenter";
import { CurrentUser, Public } from "./decorators";
import { ChangePasswordDto, LoginDto, RegisterDto } from "./dto";
import { AuthService } from "./auth.service";
import { CsrfService } from "./csrf.service";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly csrf: CsrfService
  ) {}

  @Public()
  @Post("register")
  @UseInterceptors(
    FileInterceptor("foto_identificacion", {
      storage: memoryStorage(),
      limits: { fileSize: appEnv.maxUploadBytes }
    })
  )
  async register(
    @Body() dto: RegisterDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request
  ) {
    return this.auth.register(dto, file, this.meta(request));
  }

  @Public()
  @Post("login")
  async login(@Body() dto: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const user = await this.auth.validateLogin(dto.email, dto.password, this.meta(request));
    const tokens = await this.auth.issueTokens(user, this.meta(request));
    this.setAuthCookies(response, tokens.accessToken, tokens.refreshToken);
    return { user: userResponse(user), token_type: "cookie" };
  }

  @Public()
  @Post("refresh")
  async refresh(@Req() request: RequestWithUser, @Res({ passthrough: true }) response: Response) {
    const tokens = await this.auth.refresh(request.cookies?.[REFRESH_COOKIE], this.meta(request));
    this.setAuthCookies(response, tokens.accessToken, tokens.refreshToken);
    return { user: userResponse(tokens.user), token_type: "cookie" };
  }

  @Post("logout")
  async logout(
    @Req() request: RequestWithUser,
    @CurrentUser() user: RequestWithUser["user"],
    @Res({ passthrough: true }) response: Response
  ) {
    await this.auth.logout(request.cookies?.[REFRESH_COOKIE], user?.id, this.meta(request));
    response.clearCookie(ACCESS_COOKIE, clearCookieOptions());
    response.clearCookie(REFRESH_COOKIE, clearCookieOptions());
    response.clearCookie(CSRF_COOKIE, { ...clearCookieOptions(), httpOnly: false });
    response.clearCookie(SESSION_HINT_COOKIE, { ...clearCookieOptions(), httpOnly: false });
    return { message: "Sesion cerrada" };
  }

  @Get("status")
  async status(@CurrentUser() user: RequestWithUser["user"]) {
    return this.auth.authStatus(user!.id);
  }

  @Post("change-password")
  async changePassword(@Body() dto: ChangePasswordDto, @CurrentUser() user: RequestWithUser["user"]) {
    return this.auth.changePassword(user!.id, dto);
  }

  @Public()
  @Get("csrf")
  csrfToken(@Res({ passthrough: true }) response: Response) {
    const token = this.csrf.createToken();
    response.cookie(CSRF_COOKIE, token, authCookieOptions(24 * 60 * 60 * 1000, false));
    return { csrf_token: token };
  }

  private setAuthCookies(response: Response, accessToken: string, refreshToken: string): void {
    response.cookie(ACCESS_COOKIE, accessToken, authCookieOptions(appEnv.accessTokenTtlSeconds * 1000));
    response.cookie(REFRESH_COOKIE, refreshToken, authCookieOptions(appEnv.refreshTokenTtlDays * 24 * 60 * 60 * 1000));
    response.cookie(SESSION_HINT_COOKIE, "1", authCookieOptions(appEnv.refreshTokenTtlDays * 24 * 60 * 60 * 1000, false));
    const csrfToken = this.csrf.createToken();
    response.cookie(CSRF_COOKIE, csrfToken, authCookieOptions(24 * 60 * 60 * 1000, false));
  }

  private meta(request: Request) {
    return {
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"]
    };
  }
}
