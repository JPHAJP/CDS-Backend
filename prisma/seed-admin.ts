import "dotenv/config";
import * as argon2 from "argon2";
import { PrismaClient, Role, AuthorizationStatus } from "@prisma/client";
import { FilesService } from "../src/files/files.service";

const prisma = new PrismaClient();
const files = new FilesService();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const nombre = process.env.ADMIN_NOMBRE || "Administrador";
  const apellidos = process.env.ADMIN_APELLIDOS || "Sistema";
  const superAdminEmail = (process.env.SUPERADMIN_EMAIL || "jose.pablo@test.local").trim().toLowerCase();
  const superAdminPassword = process.env.SUPERADMIN_PASSWORD || password;
  const superAdminNombre = process.env.SUPERADMIN_NOMBRE || "José Pablo";
  const superAdminApellidos = process.env.SUPERADMIN_APELLIDOS || "Hernández Alonso";

  if (!email || !password || password.length < 12) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD with at least 12 characters are required");
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const admin = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
      nombreCompleto: nombre,
      apellidos,
      role: Role.admin,
      isAuthorized: true,
      isSuperAdmin: false,
      authorizationStatus: AuthorizationStatus.authorized,
      authorizationInfo: "Administrador inicial",
      authorizedAt: new Date(),
      unauthorizedAt: null,
      unauthorizedById: null
    },
    create: {
      email,
      passwordHash,
      nombreCompleto: nombre,
      apellidos,
      direccion: "Cuenta administrativa",
      edad: 18,
      telefono: "+520000000000",
      role: Role.admin,
      isAuthorized: true,
      isSuperAdmin: false,
      authorizationStatus: AuthorizationStatus.authorized,
      authorizationInfo: "Administrador inicial",
      authorizedAt: new Date()
    }
  });
  console.log(`Admin ready: ${admin.email}`);

  if (!superAdminPassword || superAdminPassword.length < 12) {
    throw new Error("SUPERADMIN_PASSWORD or ADMIN_PASSWORD with at least 12 characters is required");
  }

  const superAdminPasswordHash = await argon2.hash(superAdminPassword, { type: argon2.argon2id });
  const superAdmin = await prisma.user.upsert({
    where: { email: superAdminEmail },
    update: {
      passwordHash: superAdminPasswordHash,
      nombreCompleto: superAdminNombre,
      apellidos: superAdminApellidos,
      role: Role.admin,
      isAuthorized: true,
      isSuperAdmin: true,
      authorizationStatus: AuthorizationStatus.authorized,
      authorizationInfo: "Superadministrador inicial",
      authorizedAt: new Date()
    },
    create: {
      email: superAdminEmail,
      passwordHash: superAdminPasswordHash,
      nombreCompleto: superAdminNombre,
      apellidos: superAdminApellidos,
      direccion: "Cuenta superadministradora",
      edad: 18,
      telefono: "+520000000001",
      role: Role.admin,
      isAuthorized: true,
      isSuperAdmin: true,
      authorizationStatus: AuthorizationStatus.authorized,
      authorizationInfo: "Superadministrador inicial",
      authorizedAt: new Date()
    }
  });
  console.log(`Superadmin ready: ${superAdmin.email}`);

  const usersWithIdentification = await prisma.user.findMany({
    where: { identificationFilePath: { not: null } },
    select: { id: true, identificationFilePath: true }
  });
  let encryptedCount = 0;
  for (const user of usersWithIdentification) {
    if (!user.identificationFilePath) continue;
    try {
      const encryptedPath = await files.encryptPlainFileIfNeeded(user.identificationFilePath);
      if (encryptedPath !== user.identificationFilePath) {
        await prisma.user.update({ where: { id: user.id }, data: { identificationFilePath: encryptedPath } });
        encryptedCount += 1;
      }
    } catch (error) {
      console.warn(`Could not encrypt identification for user ${user.id}:`, error);
    }
  }
  console.log(`Encrypted identification files migrated: ${encryptedCount}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
