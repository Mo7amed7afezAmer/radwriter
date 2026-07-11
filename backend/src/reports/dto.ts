import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ArrayMaxSize,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateReportDto {
  @IsString() @MaxLength(191) studyDescription: string;
  @IsString() @MaxLength(64) modality: string;
  @IsString() @MaxLength(64) bodyPart: string;
  @IsString() clinicalInfo: string;
  @IsOptional() @IsString() @MaxLength(64) patientId?: string;
  @IsOptional() @IsString() @MaxLength(64) templateId?: string;
}

export class UpdateReportDto {
  @IsOptional() @IsString() clinicalInfo?: string;
  @IsOptional() @IsString() @MaxLength(64) patientId?: string;
}

export class SectionInput {
  @IsString() sectionId: string;
  @IsString() @MaxLength(191) name: string;
  @IsString() kind: "PROSE" | "FINDINGS";
  @IsBoolean() grouped: boolean;
  @IsInt() orderIndex: number;
  @IsOptional() @IsString() html?: string;
}

export class SetSectionsDto {
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SectionInput)
  sections: SectionInput[];
}

export class ItemInput {
  @IsString() sectionId: string;
  @IsString() @MaxLength(191) region: string;
  @IsString() text: string;
  @IsString() impressionLine: string;
  @IsBoolean() abnormal: boolean;
  @IsOptional() @IsString() @MaxLength(64) score?: string;
  @IsOptional() images?: { id: string; src: string }[];
  @IsOptional() subpoints?: { id: string; text: string }[];
  @IsInt() orderIndex: number;
}

export class SetItemsDto {
  @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => ItemInput)
  items: ItemInput[];
}

// One-shot autosave payload: clinicalInfo + sections + items land in a single
// transaction, so a slow save can never interleave half-applied with another.
export class SetContentDto {
  @IsOptional() @IsString() clinicalInfo?: string;

  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SectionInput)
  sections: SectionInput[];

  @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => ItemInput)
  items: ItemInput[];
}

export class ListReportsQueryDto {
  // page size: 1..50, default 20
  @IsOptional() @Type(() => Number) @IsInt() take?: number;
  // cursor = last report id from the previous page
  @IsOptional() @IsString() @MaxLength(64) cursor?: string;
}
