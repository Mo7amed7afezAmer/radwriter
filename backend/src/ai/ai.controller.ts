import { Body, Controller, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { AiService } from "./ai.service";
import { TranscribeDto, StructureDto, ImpressionDto } from "./dto";
import { CurrentUser, JwtUser } from "../common/decorators";

@ApiTags("ai")
@ApiBearerAuth()
// AI routes are the expensive ones — tighter limit than the global throttle.
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller("ai")
export class AiController {
  constructor(private ai: AiService) {}

  @Post("transcribe")
  transcribe(@CurrentUser() u: JwtUser, @Body() dto: TranscribeDto) {
    return this.ai.transcribe(dto, u.id);
  }

  @Post("structure")
  structure(@CurrentUser() u: JwtUser, @Body() dto: StructureDto) {
    return this.ai.structure(dto, u.id);
  }

  // Whole-report impression — called once, after all findings are dictated.
  @Post("impression")
  impression(@CurrentUser() u: JwtUser, @Body() dto: ImpressionDto) {
    return this.ai.impression(dto, u.id);
  }
}
