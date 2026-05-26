import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { AppModule } from "./app.module";
import { appEnv } from "./config/env";
import { KioskGateway } from "./qr/kiosk.gateway";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.getHttpAdapter().getInstance().set("trust proxy", 1);

  app.use(
    pinoHttp({
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie", "req.body.password"],
        remove: true
      }
    })
  );
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(cookieParser());
  app.enableCors({
    origin: appEnv.frontendOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Accept", "Authorization", "X-CSRF-Token"]
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    })
  );

  if (appEnv.nodeEnv !== "production") {
    const config = new DocumentBuilder()
      .setTitle("CDS Backend")
      .setDescription("API segura para autenticacion, autorizacion y control de acceso")
      .setVersion("1.0.0")
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup("docs", app, document);
  }

  app.get(KioskGateway).attach(app.getHttpServer());
  await app.listen(appEnv.port, "0.0.0.0");
}

void bootstrap();
