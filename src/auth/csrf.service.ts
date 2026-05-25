import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { Injectable } from "@nestjs/common";
import { appEnv } from "../config/env";

@Injectable()
export class CsrfService {
  createToken(): string {
    const nonce = randomBytes(24).toString("base64url");
    const signature = this.sign(nonce);
    return `${nonce}.${signature}`;
  }

  verifyToken(token?: string): boolean {
    if (!token) return false;
    const [nonce, signature] = token.split(".");
    if (!nonce || !signature) return false;
    const expected = this.sign(nonce);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private sign(nonce: string): string {
    return createHmac("sha256", appEnv.jwtAccessSecret).update(nonce).digest("base64url");
  }
}

