import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AuthGuard } from "./auth/auth.guard";
import { AuthModule } from "./auth/auth.module";
import { CsrfGuard } from "./auth/csrf.guard";
import { PrismaModule } from "./common/prisma.module";
import { appEnv } from "./config/env";
import { FilesModule } from "./files/files.module";
import { HealthController } from "./health.controller";
import { QRModule } from "./qr/qr.module";
import { UsersModule } from "./users/users.module";
import { AdminModule } from "./admin/admin.module";

@Module({
  imports: [
    PrismaModule,
    JwtModule.register({}),
    ThrottlerModule.forRoot([
      {
        ttl: appEnv.rateLimitTtlSeconds * 1000,
        limit: appEnv.rateLimitMax
      }
    ]),
    FilesModule,
    AuthModule,
    UsersModule,
    QRModule,
    AdminModule
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard }
  ]
})
export class AppModule {}
