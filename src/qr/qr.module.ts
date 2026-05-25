import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { KioskGateway } from "./kiosk.gateway";
import { QRController } from "./qr.controller";
import { QRService } from "./qr.service";

@Module({
  imports: [AuditModule],
  controllers: [QRController],
  providers: [QRService, KioskGateway],
  exports: [QRService]
})
export class QRModule {}

