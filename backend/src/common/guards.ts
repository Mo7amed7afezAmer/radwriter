import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import { IS_PUBLIC_KEY, PERMISSIONS_KEY, JwtUser } from "./decorators";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(private reflector: Reflector) {
    super();
  }
  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }
}

// RBAC: roles flatten to action:resource permissions. `manage:*` grants all.
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const user: JwtUser = context.switchToHttp().getRequest().user;
    if (!user) throw new ForbiddenException("No user");
    const perms = user.permissions || [];
    const ok = required.every((req) => hasPermission(perms, req));
    if (!ok) throw new ForbiddenException("Insufficient permissions");
    return true;
  }
}

export function hasPermission(perms: string[], required: string[] | string): boolean {
  const req = String(required);
  const [reqAction, reqResource] = req.split(":");
  return perms.some((p) => {
    const [action, resource] = p.split(":");
    const actionOk = action === "manage" || action === reqAction;
    const resourceOk = resource === "*" || resource === reqResource;
    return actionOk && resourceOk;
  });
}
