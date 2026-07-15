import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

// ~50 MB of audio as base64 (matches the /api/ai body limit in main.ts)
const AUDIO_BASE64_MAX = 70_000_000;
const TRANSCRIPT_MAX = 200_000;
const TEXT_MAX = 20_000;

export class TranscribeDto {
  @IsString()
  @MaxLength(AUDIO_BASE64_MAX)
  audioBase64: string;

  @IsString()
  @MaxLength(100)
  mimeType: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  reportId?: string;
}

// Mirrors ai.api's CurrentFindingDescriptor — the payload is interpolated into
// the LLM prompt, so every field is typed and bounded.
export class FindingDescriptorDto {
  @IsString() @MaxLength(64) findingId: string;
  @IsString() @MaxLength(191) region: string;
  @IsString() @MaxLength(TEXT_MAX) text: string;
  @IsBoolean() abnormal: boolean;
}

export class SubpointDescriptorDto {
  @IsString() @MaxLength(64) subpointId: string;
  @IsString() @MaxLength(191) region: string;
  @IsString() @MaxLength(TEXT_MAX) text: string;
}

export class SectionDescriptorDto {
  @IsString() @MaxLength(64) id: string;
  @IsString() @MaxLength(191) name: string;
  @IsIn(["prose", "findings"]) kind: "prose" | "findings";
  @IsBoolean() grouped: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(300)
  @IsString({ each: true })
  @MaxLength(191, { each: true })
  regions?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => FindingDescriptorDto)
  findings?: FindingDescriptorDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => SubpointDescriptorDto)
  subpoints?: SubpointDescriptorDto[];
}

// The complete report as plain text — the impression is generated from the
// WHOLE report once the radiologist finishes dictating, not per take.
export class ImpressionDto {
  @IsString()
  @MaxLength(TRANSCRIPT_MAX)
  report: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  reportId?: string;
}

export class StructureDto {
  @IsString()
  @MaxLength(TRANSCRIPT_MAX)
  transcript: string;

  @IsString()
  @MaxLength(32)
  mode: string;

  // dynamic section list {id,name,kind,grouped,regions?,findings?,subpoints?}
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SectionDescriptorDto)
  sections?: SectionDescriptorDto[];

  // legacy back-compat
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(300)
  @IsString({ each: true })
  regions?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  reportId?: string;
}
