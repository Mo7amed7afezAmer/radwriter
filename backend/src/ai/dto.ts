import { IsArray, IsOptional, IsString } from "class-validator";

export class TranscribeDto {
  @IsString()
  audioBase64: string;

  @IsString()
  mimeType: string;

  @IsOptional()
  @IsString()
  reportId?: string;
}

export class StructureDto {
  @IsString()
  transcript: string;

  @IsString()
  mode: string;

  // dynamic section list {id,name,kind,grouped,regions?}
  @IsOptional()
  @IsArray()
  sections?: any[];

  // legacy back-compat
  @IsOptional()
  @IsArray()
  regions?: string[];

  @IsOptional()
  @IsString()
  reportId?: string;
}
