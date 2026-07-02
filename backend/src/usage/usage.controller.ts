import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsIn, IsString, MaxLength } from "class-validator";
import { UsageService } from "./usage.service";
import { CurrentUser, JwtUser } from "../common/decorators";

class RecordUsageDto {
  @IsIn(["copy", "extract", "send"])
  action: "copy" | "extract" | "send";

  @IsString()
  @MaxLength(191)
  title: string;
}

@ApiTags("usage")
@ApiBearerAuth()
@Controller("usage")
export class UsageController {
  constructor(private usage: UsageService) {}

  // Called by the Finish modal (Copy / Extract / Send).
  @Post()
  record(@CurrentUser() u: JwtUser, @Body() dto: RecordUsageDto) {
    return this.usage.record(u.id, dto.action, dto.title);
  }

  // Powers the Analytics page (per-user, cross-device).
  @Get("summary")
  summary(@CurrentUser() u: JwtUser) {
    return this.usage.summary(u.id);
  }
}
