import { Controller, Get, Param, Post, Query, Req, Res, Body, UseGuards } from "@nestjs/common";
import { Request, Response } from "express";
import { User } from "@prisma/client";
import { CurrentUser } from "../auth/decorators";
import { AdminGuard } from "../auth/roles.guard";
import { PrismaService } from "../common/prisma.service";
import { RequestWithUser } from "../common/types";
import { AccessLogsDto, AccessLogsExportDto, DemoteAdminDto, ManualAccessDto, ManualExitDto, PendingUsersDto, PromoteAdminDto, SearchUsersDto, UnauthorizeDto } from "./admin.dto";
import { AdminService } from "./admin.service";

@Controller("admin")
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly prisma: PrismaService
  ) {}

  @Get("users/pending")
  pendingUsers(@Query() query: PendingUsersDto) {
    return this.admin.pendingUsers(query);
  }

  @Get("users/search")
  searchUsers(@Query() query: SearchUsersDto) {
    return this.admin.searchUsers(query);
  }

  @Post("users/:userId/authorize")
  async authorize(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"], @Req() request: Request) {
    return this.admin.authorizeUser(userId, await this.adminUser(current!.id), this.meta(request));
  }

  @Post("users/:userId/reauthorize")
  async reauthorize(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"], @Req() request: Request) {
    return this.admin.authorizeUser(userId, await this.adminUser(current!.id), this.meta(request), true);
  }

  @Post("users/:userId/unauthorize")
  async unauthorize(
    @Param("userId") userId: string,
    @Body() dto: UnauthorizeDto,
    @CurrentUser() current: RequestWithUser["user"],
    @Req() request: Request
  ) {
    return this.admin.unauthorizeUser(userId, dto, await this.adminUser(current!.id), this.meta(request));
  }

  @Post("users/:userId/reject")
  async reject(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"], @Req() request: Request) {
    return this.admin.rejectUser(userId, await this.adminUser(current!.id), this.meta(request));
  }

  @Post("users/:userId/promote-admin")
  async promoteAdmin(
    @Param("userId") userId: string,
    @Body() dto: PromoteAdminDto,
    @CurrentUser() current: RequestWithUser["user"],
    @Req() request: Request
  ) {
    return this.admin.promoteAdmin(userId, dto, await this.adminUser(current!.id), this.meta(request));
  }

  @Post("users/:userId/demote-admin")
  async demoteAdmin(
    @Param("userId") userId: string,
    @Body() dto: DemoteAdminDto,
    @CurrentUser() current: RequestWithUser["user"],
    @Req() request: Request
  ) {
    return this.admin.demoteAdmin(userId, dto, await this.adminUser(current!.id), this.meta(request));
  }

  @Post("users/:userId/reset-password")
  async resetPassword(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"]) {
    return this.admin.resetUserPassword(userId, await this.adminUser(current!.id));
  }

  @Get("users/:userId/identification")
  async identification(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"], @Req() request: Request, @Res() response: Response) {
    return this.admin.identificationFile(userId, await this.adminUser(current!.id), response, this.meta(request));
  }

  @Get("users/:userId/identification-file")
  async identificationFile(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"], @Req() request: Request, @Res() response: Response) {
    return this.admin.identificationFile(userId, await this.adminUser(current!.id), response, this.meta(request));
  }

  @Get("stats")
  stats() {
    return this.admin.stats();
  }

  @Get("access-logs")
  accessLogs(@Query() query: AccessLogsDto) {
    return this.admin.accessLogs(query);
  }

  @Get("access-logs/export.csv")
  async accessLogsCsv(@Query() query: AccessLogsExportDto, @Res() response: Response) {
    const csv = await this.admin.accessLogsCsv(query);
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", `inline; filename="cds-access-logs.csv"`);
    response.send(csv);
  }

  @Get("users-inside")
  usersInside() {
    return this.admin.usersInside();
  }

  @Post("users/:userId/manual-exit")
  async manualExit(
    @Param("userId") userId: string,
    @Body() dto: ManualExitDto,
    @CurrentUser() current: RequestWithUser["user"],
    @Req() request: Request
  ) {
    return this.admin.manualExit(userId, dto, await this.adminUser(current!.id), this.meta(request));
  }

  @Post("users/:userId/manual-access")
  async manualAccess(
    @Param("userId") userId: string,
    @Body() dto: ManualAccessDto,
    @CurrentUser() current: RequestWithUser["user"],
    @Req() request: Request
  ) {
    return this.admin.manualAccess(userId, dto, await this.adminUser(current!.id), this.meta(request));
  }

  private async adminUser(id: string): Promise<User> {
    return this.prisma.user.findUniqueOrThrow({ where: { id } });
  }

  private meta(request: Request) {
    return {
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"]
    };
  }
}
