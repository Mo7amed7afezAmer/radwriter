import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from "class-validator";

export class TemplateFindingInput {
  @IsString()
  region: string; // '' = headingless / flat

  @IsString()
  normalText: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subpoints?: string[];

  // nested finding rows from AI template analysis (builder-only, stored as JSON)
  @IsOptional()
  @IsArray()
  children?: unknown[];
}

export class TemplateSectionInput {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @MinLength(1)
  name: string;

  @IsIn(["prose", "findings"])
  kind: "prose" | "findings";

  @IsOptional()
  @IsBoolean()
  grouped?: boolean;

  @IsOptional()
  @IsString()
  defaultProse?: string;

  @IsOptional()
  @IsString()
  normalImpression?: string;

  @IsOptional()
  @IsBoolean()
  isConclusion?: boolean;

  @IsOptional()
  @IsString()
  bulletStyle?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateFindingInput)
  findings?: TemplateFindingInput[];
}

export class SaveTemplateDto {
  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  modality: string;

  @IsString()
  bodyPart: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateSectionInput)
  sections: TemplateSectionInput[];
}

export class ExtractDto {
  @IsString()
  fileBase64: string;

  @IsOptional()
  @IsString()
  filename?: string;
}

export class AnalyzeDto {
  @IsString()
  text: string;
}
