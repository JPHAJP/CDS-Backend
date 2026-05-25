import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { CurrentUser, Public } from "../auth/decorators";
import { AdminGuard } from "../auth/roles.guard";
import { RequestWithUser } from "../common/types";
import { QRScanDto } from "./qr.dto";
import { QRService } from "./qr.service";

@Controller()
export class QRController {
  constructor(private readonly qr: QRService) {}

  @Get("qr/current")
  @UseGuards(AdminGuard)
  adminQr() {
    return this.qr.currentQrForAdmin();
  }

  @Post("qr/scan")
  scan(@Body() dto: QRScanDto, @CurrentUser() user: RequestWithUser["user"], @Req() request: Request) {
    return this.qr.scan(user!.id, dto.qr_code, dto.access_type, {
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"]
    });
  }

  @Public()
  @Get("public/qr/current")
  publicQr() {
    return this.qr.currentQrForPublic();
  }
}

