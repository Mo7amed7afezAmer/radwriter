import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";
import { PatientsService } from "./patients.service";

class CreatePatientDto {
  @IsString() name: string;
  @IsString() mrn: string;
  @IsOptional() @IsString() dob?: string;
  @IsOptional() @IsString() sex?: string;
  @IsOptional() @IsString() accession?: string;
  @IsOptional() @IsString() studyDescription?: string;
  @IsOptional() @IsString() modality?: string;
  @IsOptional() @IsString() status?: string;
}

@ApiTags("patients")
@ApiBearerAuth()
@Controller("patients")
export class PatientsController {
  constructor(private patients: PatientsService) {}

  @Get()
  list(@Query("source") source?: string) {
    return this.patients.list(source);
  }

  @Post()
  create(@Body() dto: CreatePatientDto) {
    return this.patients.create(dto);
  }
}
