import { BadRequestException, Controller, ForbiddenException, Get, Header, Param, Post, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { Response } from "express";
import { PrismaService } from "../common/prisma.service";
import { RequestWithUser } from "../common/types";
import { appEnv } from "../config/env";
import { FilesService } from "../files/files.service";
import { CurrentUser } from "../auth/decorators";
import { userResponse } from "./user.presenter";

@Controller()
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService
  ) {}

  @Get("profile")
  @Header("Cache-Control", "no-store")
  async profile(@CurrentUser() user: RequestWithUser["user"]) {
    const found = await this.prisma.user.findUniqueOrThrow({
      where: { id: user!.id },
      include: {
        accessLogs: {
          orderBy: { timestamp: "desc" },
          take: 1,
          include: { manualByAdmin: true }
        }
      }
    });
    return userResponse(found, found.accessLogs[0]);
  }

  @Post("profile/photo")
  @UseInterceptors(
    FileInterceptor("foto_perfil", {
      storage: memoryStorage(),
      limits: { fileSize: appEnv.maxUploadBytes }
    })
  )
  async uploadProfilePhoto(@CurrentUser() user: RequestWithUser["user"], @UploadedFile() file: Express.Multer.File | undefined) {
    const current = await this.prisma.user.findUniqueOrThrow({ where: { id: user!.id } });
    if (current.authorizationStatus !== "authorized") {
      throw new ForbiddenException("Solo usuarios autorizados pueden subir foto de perfil");
    }
    const filePath = await this.files.saveProfilePhoto(file);
    const updated = await this.prisma.user.update({
      where: { id: current.id },
      data: { profilePhotoPath: filePath },
      include: {
        accessLogs: {
          orderBy: { timestamp: "desc" },
          take: 1,
          include: { manualByAdmin: true }
        }
      }
    });
    await this.files.removeIfExists(current.profilePhotoPath);
    return userResponse(updated, updated.accessLogs[0]);
  }

  @Get("profile/photo/:userId")
  async profilePhoto(@Param("userId") userId: string, @CurrentUser() current: RequestWithUser["user"], @Res() response: Response) {
    const requester = await this.prisma.user.findUniqueOrThrow({ where: { id: current!.id } });
    const canView = requester.id === userId || (requester.role === "admin" && requester.authorizationStatus === "authorized");
    if (!canView) throw new ForbiddenException("No tienes permiso para ver esta foto de perfil");

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.profilePhotoPath) throw new BadRequestException("Foto de perfil no encontrada");
    const file = await this.files.readPrivateFile(user.profilePhotoPath);
    response.setHeader("Content-Type", this.files.contentType(user.profilePhotoPath));
    response.setHeader("Cache-Control", "private, max-age=60");
    response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    response.send(file);
  }
}
