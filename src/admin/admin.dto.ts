import { IsBooleanString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from "class-validator";
import { Type } from "class-transformer";
import { PUBLIC_ROLE_VALUES, ROLE_VALUES } from "../common/constants";

const AUTHORIZATION_STATUS_VALUES = ["pending", "authorized", "unauthorized"];

export class PagingDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  per_page = 20;
}

export class PendingUsersDto extends PagingDto {
  @IsOptional()
  @IsIn(ROLE_VALUES)
  role?: string;

  @IsOptional()
  @IsIn(ROLE_VALUES)
  role_filter?: string;
}

export class SearchUsersDto extends PagingDto {
  @IsOptional()
  @IsIn(ROLE_VALUES)
  category?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  search?: string;

  @IsOptional()
  @IsBooleanString()
  include_pending?: string;

  @IsOptional()
  @IsIn(AUTHORIZATION_STATUS_VALUES)
  authorization_status?: string;
}

export class UnauthorizeDto {
  @IsString()
  @Length(10, 500)
  reason: string;
}

export class ManualExitDto {
  @IsOptional()
  @IsString()
  @Length(1, 500)
  notes?: string;
}

export class ManualAccessDto extends ManualExitDto {
  @IsIn(["entry", "exit"])
  access_type: "entry" | "exit";
}

export class PromoteAdminDto {
  @IsString()
  @Length(12, 200)
  password: string;
}

export class DemoteAdminDto extends PromoteAdminDto {
  @IsIn(PUBLIC_ROLE_VALUES)
  role: string;
}

export class AccessLogsDto extends PagingDto {
  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  date_from?: string;

  @IsOptional()
  @IsString()
  date_to?: string;

  @IsOptional()
  @IsIn(ROLE_VALUES)
  role?: string;

  @IsOptional()
  @IsIn(["entry", "exit"])
  access_type?: "entry" | "exit";
}

export class AccessLogsExportDto {
  @IsOptional()
  @IsString()
  date_from?: string;

  @IsOptional()
  @IsString()
  date_to?: string;

  @IsOptional()
  @IsIn(ROLE_VALUES)
  role?: string;

  @IsOptional()
  @IsIn(["entry", "exit"])
  access_type?: "entry" | "exit";

  @IsOptional()
  @IsBooleanString()
  include_pending?: string;
}
