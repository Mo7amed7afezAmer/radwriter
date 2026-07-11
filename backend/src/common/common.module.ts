import { Global, Module } from "@nestjs/common";
import { AuditService } from "./audit.service";
import { CleanupService } from "./cleanup.service";

@Global()
@Module({
  providers: [AuditService, CleanupService],
  exports: [AuditService],
})
export class CommonModule {}
