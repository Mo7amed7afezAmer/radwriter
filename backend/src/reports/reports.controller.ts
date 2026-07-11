import { Body, Controller, Get, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ReportsService } from "./reports.service";
import {
  CreateReportDto,
  UpdateReportDto,
  SetSectionsDto,
  SetItemsDto,
  SetContentDto,
  ListReportsQueryDto,
} from "./dto";
import { CurrentUser, JwtUser } from "../common/decorators";

@ApiTags("reports")
@ApiBearerAuth()
@Controller("reports")
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Post()
  create(@CurrentUser() u: JwtUser, @Body() dto: CreateReportDto) {
    return this.reports.create(u.id, dto);
  }

  @Get()
  list(@CurrentUser() u: JwtUser, @Query() query: ListReportsQueryDto) {
    return this.reports.list(u.id, query);
  }

  @Get(":id")
  get(@CurrentUser() u: JwtUser, @Param("id") id: string) {
    return this.reports.get(u.id, id);
  }

  @Patch(":id")
  update(@CurrentUser() u: JwtUser, @Param("id") id: string, @Body() dto: UpdateReportDto) {
    return this.reports.update(u.id, id, dto);
  }

  @Put(":id/sections")
  setSections(@CurrentUser() u: JwtUser, @Param("id") id: string, @Body() dto: SetSectionsDto) {
    return this.reports.setSections(u.id, id, dto);
  }

  @Put(":id/items")
  setItems(@CurrentUser() u: JwtUser, @Param("id") id: string, @Body() dto: SetItemsDto) {
    return this.reports.setItems(u.id, id, dto);
  }

  // Atomic autosave: clinicalInfo + sections + items in one transaction.
  @Put(":id/content")
  setContent(@CurrentUser() u: JwtUser, @Param("id") id: string, @Body() dto: SetContentDto) {
    return this.reports.setContent(u.id, id, dto);
  }

  @Post(":id/sign")
  sign(@CurrentUser() u: JwtUser, @Param("id") id: string) {
    return this.reports.sign(u.id, id);
  }
}
