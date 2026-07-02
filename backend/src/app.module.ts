import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import configuration from "./config/configuration";
import { PrismaModule } from "./prisma/prisma.module";
import { CommonModule } from "./common/common.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { AiModule } from "./ai/ai.module";
import { ReportsModule } from "./reports/reports.module";
import { TemplatesModule } from "./templates/templates.module";
import { PatientsModule } from "./patients/patients.module";
import { IntegrationsModule } from "./integrations/integrations.module";
import { JwtAuthGuard, PermissionsGuard } from "./common/guards";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    ThrottlerModule.forRoot([
      {
        ttl: parseInt(process.env.THROTTLE_TTL || "60", 10) * 1000,
        limit: parseInt(process.env.THROTTLE_LIMIT || "120", 10),
      },
    ]),
    PrismaModule,
    CommonModule,
    AuthModule,
    UsersModule,
    AiModule,
    ReportsModule,
    TemplatesModule,
    PatientsModule,
    IntegrationsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
