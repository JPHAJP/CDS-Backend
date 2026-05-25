import { BadRequestException, Injectable } from "@nestjs/common";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "crypto";
import { promises as fs } from "fs";
import { dirname, extname, join, resolve } from "path";
import { appEnv } from "../config/env";

const allowedMimeToExt = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"]
]);

const allowedProfileMimeToExt = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

const encryptedFileMagic = Buffer.from("CDSENC1");
const ivLength = 12;
const tagLength = 16;

@Injectable()
export class FilesService {
  private readonly root = resolve(appEnv.uploadDir);
  private readonly encryptionKey = this.loadEncryptionKey(appEnv.identificationEncryptionKey);

  async saveIdentification(file?: Express.Multer.File): Promise<string> {
    if (!file) throw new BadRequestException("La fotografia de identificacion es requerida");
    if (file.size > appEnv.maxUploadBytes) throw new BadRequestException("El archivo excede el tamano maximo");

    const detectedMime = this.detectImageMime(file.buffer);
    if (!detectedMime || !allowedMimeToExt.has(detectedMime)) {
      throw new BadRequestException("Formato de archivo no valido. Solo se permiten JPG y PNG");
    }

    await fs.mkdir(this.root, { recursive: true });
    const extension = allowedMimeToExt.get(detectedMime) || extname(file.originalname).toLowerCase();
    const filePath = join(this.root, `${randomUUID()}${extension}.enc`);
    await fs.writeFile(filePath, this.encrypt(file.buffer), { flag: "wx" });
    return filePath;
  }

  async saveProfilePhoto(file?: Express.Multer.File): Promise<string> {
    if (!file) throw new BadRequestException("La foto de perfil es requerida");
    if (file.size > appEnv.maxUploadBytes) throw new BadRequestException("El archivo excede el tamano maximo");

    const detectedMime = this.detectImageMime(file.buffer);
    if (!detectedMime || !allowedProfileMimeToExt.has(detectedMime)) {
      throw new BadRequestException("Formato de archivo no valido. Solo se permiten JPG, PNG y WEBP");
    }

    await fs.mkdir(this.root, { recursive: true });
    const extension = allowedProfileMimeToExt.get(detectedMime) || extname(file.originalname).toLowerCase();
    const filePath = join(this.root, "profiles", `${randomUUID()}${extension}.enc`);
    await fs.mkdir(dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, this.encrypt(file.buffer), { flag: "wx" });
    return filePath;
  }

  async removeIfExists(path?: string | null): Promise<void> {
    if (!path) return;
    try {
      await fs.unlink(path);
    } catch {
      return;
    }
  }

  async assertPrivateFile(path: string): Promise<string> {
    const resolved = resolve(path);
    if (!resolved.startsWith(this.root)) {
      throw new BadRequestException("Ruta de archivo invalida");
    }
    try {
      await fs.access(resolved);
      return resolved;
    } catch (error) {
      const encryptedResolved = `${resolved}.enc`;
      if (!resolved.endsWith(".enc") && encryptedResolved.startsWith(this.root)) {
        await fs.access(encryptedResolved);
        return encryptedResolved;
      }
      throw error;
    }
  }

  async readPrivateFile(path: string): Promise<Buffer> {
    const resolved = await this.assertPrivateFile(path);
    const file = await fs.readFile(resolved);
    if (!this.isEncrypted(file)) {
      throw new BadRequestException("El archivo de identificacion no esta cifrado");
    }
    return this.decrypt(file);
  }

  async encryptPlainFileIfNeeded(path: string): Promise<string> {
    const resolved = await this.assertPrivateFile(path);
    const file = await fs.readFile(resolved);
    if (this.isEncrypted(file)) return resolved;

    const detectedMime = this.detectImageMime(file);
    if (!detectedMime) throw new BadRequestException("Archivo de identificacion no valido");

    const extension = allowedMimeToExt.get(detectedMime) || extname(resolved).toLowerCase();
    const encryptedPath = resolved.endsWith(".enc") ? resolved : `${resolved}${extension && resolved.endsWith(extension) ? "" : extension}.enc`;
    await fs.writeFile(encryptedPath, this.encrypt(file), { flag: "wx" });
    await fs.unlink(resolved);
    return encryptedPath;
  }

  contentType(path: string): string {
    const normalized = path.endsWith(".enc") ? path.slice(0, -4) : path;
    const ext = extname(normalized).toLowerCase();
    if (ext === ".png") return "image/png";
    if (ext === ".webp") return "image/webp";
    return "image/jpeg";
  }

  async ensureDirectory(): Promise<void> {
    await fs.mkdir(dirname(join(this.root, "placeholder")), { recursive: true });
  }

  private detectImageMime(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      return "image/png";
    }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return "image/jpeg";
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).equals(Buffer.from("RIFF")) &&
      buffer.subarray(8, 12).equals(Buffer.from("WEBP"))
    ) {
      return "image/webp";
    }
    return null;
  }

  private encrypt(buffer: Buffer): Buffer {
    const iv = randomBytes(ivLength);
    const cipher = createCipheriv("aes-256-gcm", this.encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([encryptedFileMagic, iv, tag, ciphertext]);
  }

  private decrypt(buffer: Buffer): Buffer {
    if (!this.isEncrypted(buffer)) {
      throw new BadRequestException("El archivo de identificacion no esta cifrado");
    }
    const ivStart = encryptedFileMagic.length;
    const tagStart = ivStart + ivLength;
    const ciphertextStart = tagStart + tagLength;
    const iv = buffer.subarray(ivStart, tagStart);
    const tag = buffer.subarray(tagStart, ciphertextStart);
    const ciphertext = buffer.subarray(ciphertextStart);
    const decipher = createDecipheriv("aes-256-gcm", this.encryptionKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  private isEncrypted(buffer: Buffer): boolean {
    return buffer.length > encryptedFileMagic.length + ivLength + tagLength && buffer.subarray(0, encryptedFileMagic.length).equals(encryptedFileMagic);
  }

  private loadEncryptionKey(secret: string): Buffer {
    const decoded = Buffer.from(secret, "base64");
    if (decoded.length === 32) return decoded;
    return createHash("sha256").update(secret).digest();
  }
}
