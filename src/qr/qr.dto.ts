import { IsIn, IsString, Length } from "class-validator";

export class QRScanDto {
  @IsString()
  @Length(32, 256)
  qr_code: string;

  @IsIn(["entry", "exit"])
  access_type: "entry" | "exit";
}

