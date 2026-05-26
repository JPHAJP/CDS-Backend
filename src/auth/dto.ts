import { IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, MinLength } from "class-validator";
import { Type } from "class-transformer";
import { PUBLIC_ROLE_VALUES } from "../common/constants";

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(12)
  password: string;
}

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(12)
  password: string;

  @IsString()
  @Length(1, 100)
  nombre_completo: string;

  @IsString()
  @Length(1, 100)
  apellidos: string;

  @IsString()
  @Length(1, 255)
  direccion: string;

  @IsInt()
  @Min(18)
  @Max(120)
  @Type(() => Number)
  edad: number;

  @IsString()
  @Matches(/^\+?[0-9]{10,15}$/)
  telefono: string;

  @IsIn(PUBLIC_ROLE_VALUES)
  role: (typeof PUBLIC_ROLE_VALUES)[number];

  @IsOptional()
  @IsString()
  accepted_documents?: string;
}

export class RefreshDto {
  @IsOptional()
  @IsString()
  unused?: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(12)
  current_password: string;

  @IsString()
  @MinLength(12)
  new_password: string;
}
