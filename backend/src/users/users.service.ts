import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { AssignableRole, CreateUserDto, UpdateUserDto } from "./dto";

const BCRYPT_ROUNDS = 12;

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  active: true,
  mustChangePassword: true,
  accountType: true,
  organizationName: true,
  createdAt: true,
  roles: { select: { role: { select: { name: true } } } },
} as const;

function toPublic(u: any) {
  const { roles, ...rest } = u;
  return { ...rest, role: roles?.[0]?.role?.name ?? "RADIOLOGIST" };
}

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private async roleId(name: AssignableRole): Promise<string> {
    const role = await this.prisma.role.findUnique({ where: { name } });
    if (!role) throw new BadRequestException(`Role ${name} is not seeded`);
    return role.id;
  }

  async list() {
    const users = await this.prisma.user.findMany({
      select: USER_SELECT,
      orderBy: { createdAt: "asc" },
    });
    return users.map(toPublic);
  }

  async create(dto: CreateUserDto, actorId: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException("A user with this email already exists");

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const roleId = await this.roleId(dto.role);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        name: dto.name,
        passwordHash,
        mustChangePassword: true,
        roles: { create: { roleId } },
      },
      select: USER_SELECT,
    });
    this.audit.log(actorId, "create", "user", { targetId: user.id, email: dto.email, role: dto.role });
    return toPublic(user);
  }

  async update(id: string, dto: UpdateUserDto, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("User not found");
    if (id === actorId && dto.active === false)
      throw new BadRequestException("You cannot deactivate your own account");

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.password !== undefined) {
      data.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
      data.mustChangePassword = true;
    }

    const ops: any[] = [
      this.prisma.user.update({ where: { id }, data, select: USER_SELECT }),
    ];
    if (dto.role !== undefined) {
      const roleId = await this.roleId(dto.role);
      ops.push(this.prisma.userRole.deleteMany({ where: { userId: id } }));
      ops.push(this.prisma.userRole.create({ data: { userId: id, roleId } }));
    }
    // password reset or deactivation kills every session for that user
    if (dto.password !== undefined || dto.active === false) {
      ops.push(
        this.prisma.refreshToken.updateMany({
          where: { userId: id, revoked: false },
          data: { revoked: true },
        })
      );
    }
    await this.prisma.$transaction(ops);

    this.audit.log(actorId, "update", "user", {
      targetId: id,
      fields: Object.keys(dto).filter((k) => (dto as any)[k] !== undefined),
    });
    const fresh = await this.prisma.user.findUnique({ where: { id }, select: USER_SELECT });
    return toPublic(fresh);
  }

  async remove(id: string, actorId: string) {
    if (id === actorId) throw new BadRequestException("You cannot delete your own account");
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("User not found");
    await this.prisma.user.delete({ where: { id } });
    this.audit.log(actorId, "delete", "user", { targetId: id, email: user.email });
    return { ok: true };
  }

  async getSettings(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { settings: true },
    });
    return { settings: user?.settings ?? null };
  }

  async updateSettings(userId: string, settings: Record<string, unknown>) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { settings: settings as any },
    });
    return { ok: true };
  }
}
