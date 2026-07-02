import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateReportDto {
  @IsString() studyDescription: string;
  @IsString() modality: string;
  @IsString() bodyPart: string;
  @IsString() clinicalInfo: string;
  @IsOptional() @IsString() patientId?: string;
  @IsOptional() @IsString() templateId?: string;
}

export class UpdateReportDto {
  @IsOptional() @IsString() clinicalInfo?: string;
  @IsOptional() @IsString() patientId?: string;
}

export class SectionInput {
  @IsString() sectionId: string;
  @IsString() name: string;
  @IsString() kind: "PROSE" | "FINDINGS";
  @IsBoolean() grouped: boolean;
  @IsInt() orderIndex: number;
  @IsOptional() @IsString() html?: string;
}

export class SetSectionsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => SectionInput)
  sections: SectionInput[];
}

export class ItemInput {
  @IsString() sectionId: string;
  @IsString() region: string;
  @IsString() text: string;
  @IsString() impressionLine: string;
  @IsBoolean() abnormal: boolean;
  @IsOptional() @IsString() score?: string;
  @IsOptional() images?: { id: string; src: string }[];
  @IsOptional() subpoints?: { id: string; text: string }[];
  @IsInt() orderIndex: number;
}

export class SetItemsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ItemInput)
  items: ItemInput[];
}
