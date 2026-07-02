import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";
import { TemplatesService } from "./templates.service";
import { CurrentUser, JwtUser } from "../common/decorators";

class ExtractDto {
  @IsString() fileBase64: string;
  @IsOptional() @IsString() filename?: string;
}

class AnalyzeDto {
  @IsString() text: string;
}

@ApiTags("templates")
@ApiBearerAuth()
@Controller("templates")
export class TemplatesController {
  constructor(private templates: TemplatesService) {}

  @Get()
  list() {
    return this.templates.list();
  }

  // Extract raw text from an uploaded .docx (mammoth) for §8a ingestion.
  @Post("extract")
  extract(@Body() dto: ExtractDto) {
    return this.templates.extract(dto.fileBase64);
  }

  // AI-analyze raw template text (from docx or paste) into the section model.
  @Post("analyze")
  analyze(@Body() dto: AnalyzeDto) {
    return this.templates.analyze(dto.text);
  }

  @Post()
  save(@CurrentUser() u: JwtUser, @Body() body: any) {
    return this.templates.save(u.id, body);
  }
}
