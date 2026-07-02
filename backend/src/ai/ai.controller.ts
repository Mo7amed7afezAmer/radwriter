import { Body, Controller, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AiService } from "./ai.service";
import { TranscribeDto, StructureDto } from "./dto";

@ApiTags("ai")
@ApiBearerAuth()
@Controller("ai")
export class AiController {
  constructor(private ai: AiService) {}

  @Post("transcribe")
  transcribe(@Body() dto: TranscribeDto) {
    return this.ai.transcribe(dto);
  }

  @Post("structure")
  structure(@Body() dto: StructureDto) {
    return this.ai.structure(dto);
  }
}
