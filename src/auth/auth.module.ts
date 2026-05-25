import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuditModule } from "../audit/audit.module";
import { FilesModule } from "../files/files.module";
import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { CsrfGuard } from "./csrf.guard";
import { CsrfService } from "./csrf.service";
import { AdminGuard, AuthorizedUserGuard } from "./roles.guard";

@Module({
  imports: [JwtModule.register({}), AuditModule, FilesModule],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, CsrfGuard, CsrfService, AdminGuard, AuthorizedUserGuard],
  exports: [AuthService, AuthGuard, CsrfGuard, CsrfService, AdminGuard, AuthorizedUserGuard]
})
export class AuthModule {}

