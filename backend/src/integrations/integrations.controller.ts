import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IntegrationsService } from "./integrations.service";
import { CurrentUser, JwtUser } from "../common/decorators";

@ApiTags("integrations")
@ApiBearerAuth()
@Controller("integrations")
export class IntegrationsController {
  constructor(private integrations: IntegrationsService) {}

  @Get()
  list(@CurrentUser() u: JwtUser) {
    return this.integrations.list(u);
  }

  @Post()
  create(@CurrentUser() u: JwtUser, @Body() body: any) {
    return this.integrations.create(u, body);
  }

  @Patch(":id")
  update(@CurrentUser() u: JwtUser, @Param("id") id: string, @Body() body: any) {
    return this.integrations.update(u, id, body);
  }

  @Delete(":id")
  remove(@CurrentUser() u: JwtUser, @Param("id") id: string) {
    return this.integrations.remove(u, id);
  }

  @Post(":id/test")
  test(@CurrentUser() u: JwtUser, @Param("id") id: string) {
    return this.integrations.test(u, id);
  }
}
