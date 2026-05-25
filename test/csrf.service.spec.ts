process.env.DATABASE_URL = "postgresql://user:password@localhost:5432/cds";
process.env.FRONTEND_ORIGINS = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "12345678901234567890123456789012";
process.env.JWT_REFRESH_SECRET = "12345678901234567890123456789012";
process.env.QR_SECRET = "12345678901234567890123456789012";
process.env.IDENTIFICATION_ENCRYPTION_KEY = "12345678901234567890123456789012";

import { CsrfService } from "../src/auth/csrf.service";

describe("CsrfService", () => {
  it("validates generated tokens", () => {
    const service = new CsrfService();
    const token = service.createToken();

    expect(service.verifyToken(token)).toBe(true);
  });

  it("rejects tampered tokens", () => {
    const service = new CsrfService();
    const token = service.createToken();

    expect(service.verifyToken(`${token}x`)).toBe(false);
  });
});
