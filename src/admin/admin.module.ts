import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { FilesModule } from "../files/files.module";
import { QRModule } from "../qr/qr.module";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";

@Module({
  imports: [AuditModule, FilesModule, QRModule],
  controllers: [AdminController],
  providers: [AdminService]
})
export class AdminModule {}

