import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IntegrationsService } from "./integrations.service";

@ApiTags("integrations")
@ApiBearerAuth()
@Controller("integrations")
export class IntegrationsController {
  constructor(private integrations: IntegrationsService) {}

  @Get()
  list() {
    return this.integrations.list();
  }

  @Post()
  create(@Body() body: any) {
    return this.integrations.create(body);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: any) {
    return this.integrations.update(id, body);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.integrations.remove(id);
  }

  @Post(":id/test")
  test(@Param("id") id: string) {
    return this.integrations.test(id);
  }
}
