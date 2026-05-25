process.env.DATABASE_URL = "postgresql://user:password@localhost:5432/cds";
process.env.FRONTEND_ORIGINS = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "12345678901234567890123456789012";
process.env.JWT_REFRESH_SECRET = "12345678901234567890123456789012";
process.env.QR_SECRET = "12345678901234567890123456789012";
process.env.IDENTIFICATION_ENCRYPTION_KEY = "12345678901234567890123456789012";
process.env.UPLOAD_DIR = "./tmp-test-uploads";

import { BadRequestException } from "@nestjs/common";
import { promises as fs } from "fs";
import { FilesService } from "../src/files/files.service";

describe("FilesService", () => {
  it("rejects files whose magic bytes are not png or jpeg", async () => {
    const service = new FilesService();
    const file = {
      buffer: Buffer.from("not an image"),
      size: 12,
      originalname: "id.png"
    } as Express.Multer.File;

    await expect(service.saveIdentification(file)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("stores identification images encrypted and reads them decrypted", async () => {
    const service = new FilesService();
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("fake-png-body")
    ]);
    const file = {
      buffer: png,
      size: png.length,
      originalname: "id.png"
    } as Express.Multer.File;

    const path = await service.saveIdentification(file);
    const stored = await fs.readFile(path);

    expect(path.endsWith(".png.enc")).toBe(true);
    expect(stored.subarray(0, 8).equals(png.subarray(0, 8))).toBe(false);
    await expect(service.readPrivateFile(path)).resolves.toEqual(png);
    await service.removeIfExists(path);
  });
});
