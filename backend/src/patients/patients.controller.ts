import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PatientsService } from "./patients.service";
import { CreatePatientDto } from "./dto";
import { CurrentUser, JwtUser } from "../common/decorators";

@ApiTags("patients")
@ApiBearerAuth()
@Controller("patients")
export class PatientsController {
  constructor(private patients: PatientsService) {}

  @Get()
  list(@CurrentUser() u: JwtUser, @Query("source") source?: string) {
    return this.patients.list(u, source);
  }

  @Post()
  create(@CurrentUser() u: JwtUser, @Body() dto: CreatePatientDto) {
    return this.patients.create(u, dto);
  }
}
