import {
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcryptjs";
import { createHash } from "crypto";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService
  ) {}

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private async userClaims(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      },
    });
    if (!user) throw new UnauthorizedException();
    const roles = user.roles.map((ur) => ur.role.name);
    const permissions = Array.from(
      new Set(
        user.roles.flatMap((ur) =>
          ur.role.permissions.map((rp) => `${rp.permission.action}:${rp.permission.resource}`)
        )
      )
    );
    return { user, roles, permissions };
  }

  async issueTokens(userId: string, email: string, roles: string[], permissions: string[]) {
    const accessSecret = this.config.get<string>("jwt.accessSecret");
    const refreshSecret = this.config.get<string>("jwt.refreshSecret");
    const accessToken = await this.jwt.signAsync(
      { sub: userId, email, roles, permissions, type: "access" },
      { secret: accessSecret, expiresIn: this.config.get<string>("jwt.accessTtl") } as any
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: userId, email, type: "refresh" },
      { secret: refreshSecret, expiresIn: this.config.get<string>("jwt.refreshTtl") } as any
    );

    // store hashed refresh token (rotation)
    const decoded: any = this.jwt.decode(refreshToken);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date((decoded?.exp || 0) * 1000),
      },
    });

    return { accessToken, refreshToken };
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new UnauthorizedException("Invalid credentials");
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException("Invalid credentials");

    const { roles, permissions } = await this.userClaims(user.id);
    const tokens = await this.issueTokens(user.id, user.email, roles, permissions);
    return {
      ...tokens,
      user: { id: user.id, email: user.email, name: user.name, role: roles[0] || "USER" },
    };
  }

  async refresh(refreshToken: string) {
    const refreshSecret = this.config.get<string>("jwt.refreshSecret");
    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findFirst({
      where: { userId: payload.sub, tokenHash, revoked: false },
    });
    if (!stored) throw new UnauthorizedException("Refresh token revoked");

    // rotate: revoke the used token, issue a fresh pair
    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revoked: true } });
    const { roles, permissions } = await this.userClaims(payload.sub);
    return this.issueTokens(payload.sub, payload.email, roles, permissions);
  }

  async me(userId: string) {
    const { user, roles } = await this.userClaims(userId);
    return { id: user.id, email: user.email, name: user.name, role: roles[0] || "USER" };
  }
}
