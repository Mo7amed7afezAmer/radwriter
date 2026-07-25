import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, JwtUser, RequirePermissions } from "../common/decorators";
import { AdminBillingService } from "./admin-billing.service";
import { UpdatePlanDto, UpdateSubscriptionDto, UsageAdjustmentDto } from "./dto";

@ApiTags("admin-billing")
@ApiBearerAuth()
@RequirePermissions("manage:billing")
@Controller("admin")
export class AdminBillingController {
  constructor(private billing: AdminBillingService) {}

  @Get("billing/users")
  users(@Query("query") query = "") {
    return this.billing.searchUsers(query);
  }

  @Get("users/:id/subscription")
  subscription(@Param("id") id: string) {
    return this.billing.getUserSubscription(id);
  }

  @Patch("users/:id/subscription")
  updateSubscription(@CurrentUser() actor: JwtUser, @Param("id") id: string, @Body() dto: UpdateSubscriptionDto) {
    return this.billing.updateUserSubscription(id, dto, actor.id);
  }

  @Post("users/:id/usage-adjustments")
  adjust(@CurrentUser() actor: JwtUser, @Param("id") id: string, @Body() dto: UsageAdjustmentDto) {
    return this.billing.adjustUsage(id, dto, actor.id);
  }

  @Get("users/:id/usage-events")
  events(@Param("id") id: string) {
    return this.billing.events(id);
  }

  @Get("users/:id/usage-history")
  history(@Param("id") id: string) {
    return this.billing.history(id);
  }

  @Patch("plans/:code")
  updatePlan(@CurrentUser() actor: JwtUser, @Param("code") code: string, @Body() dto: UpdatePlanDto) {
    return this.billing.updatePlan(code, dto, actor.id);
  }
}

