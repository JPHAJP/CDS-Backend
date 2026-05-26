import { AccessLog, User } from "@prisma/client";

type LastAccessLog = AccessLog & {
  manualByAdmin?: Pick<User, "id" | "nombreCompleto" | "apellidos" | "email"> | null;
};

export function accessStatus(user: Pick<User, "isInside">) {
  return user.isInside ? "in" : "out";
}

export function accessLogResponse(log?: LastAccessLog | null) {
  if (!log) return null;
  return {
    id: log.id,
    access_type: log.accessType,
    timestamp: log.timestamp,
    notes: log.notes,
    is_manual: log.isManual,
    manual_by_admin_id: log.manualByAdminId,
    manual_by_admin_name: log.manualByAdmin ? `${log.manualByAdmin.nombreCompleto} ${log.manualByAdmin.apellidos}` : null
  };
}

export function userResponse(user: User, lastAccessLog?: LastAccessLog | null) {
  return {
    id: user.id,
    email: user.email,
    nombre_completo: user.nombreCompleto,
    apellidos: user.apellidos,
    direccion: user.direccion,
    edad: user.edad,
    telefono: user.telefono,
    role: user.role,
    is_super_admin: user.isSuperAdmin,
    is_authorized: user.isAuthorized,
    password_change_required: user.passwordChangeRequired,
    profile_photo_url: user.profilePhotoPath ? `/profile/photo/${user.id}` : null,
    access_status: accessStatus(user),
    authorization_status: user.authorizationStatus,
    authorization_info: user.authorizationInfo,
    created_at: user.createdAt,
    authorized_at: user.authorizedAt,
    unauthorized_at: user.unauthorizedAt,
    last_access_log: accessLogResponse(lastAccessLog)
  };
}

export function detailedUserResponse(
  user: User,
  names: { authorizedByName?: string | null; unauthorizedByName?: string | null } = {}
) {
  const userWithLogs = user as User & { accessLogs?: LastAccessLog[] };
  return {
    ...userResponse(user, userWithLogs.accessLogs?.[0]),
    foto_identificacion_path: undefined,
    authorized_by_id: user.authorizedById,
    authorized_by_name: names.authorizedByName ?? null,
    unauthorized_by_id: user.unauthorizedById,
    unauthorized_by_name: names.unauthorizedByName ?? null
  };
}
