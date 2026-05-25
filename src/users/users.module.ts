import { Module } from "@nestjs/common";
import { FilesModule } from "../files/files.module";
import { UsersController } from "./users.controller";

@Module({
  imports: [FilesModule],
  controllers: [UsersController]
})
export class UsersModule {}
