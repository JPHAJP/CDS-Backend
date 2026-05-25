import { Controller, Get } from "@nestjs/common";
import { Public } from "./auth/decorators";

@Controller()
export class HealthController {
  @Public()
  @Get("health")
  health() {
    return {
      status: "ok",
      time: new Date().toISOString(),
      version: "1.0.0"
    };
  }
}

