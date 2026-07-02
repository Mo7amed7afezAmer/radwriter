import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

const RECENT_LIMIT = 50;

@Injectable()
export class UsageService {
  constructor(private prisma: PrismaService) {}

  record(userId: string, action: string, title: string) {
    return this.prisma.reportEvent.create({
      data: { userId, action, title },
      select: { id: true, action: true, title: true, createdAt: true },
    });
  }

  async summary(userId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [total, today, byActionRaw, recent] = await Promise.all([
      this.prisma.reportEvent.count({ where: { userId } }),
      this.prisma.reportEvent.count({ where: { userId, createdAt: { gte: startOfDay } } }),
      this.prisma.reportEvent.groupBy({
        by: ["action"],
        where: { userId },
        _count: { action: true },
      }),
      this.prisma.reportEvent.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: RECENT_LIMIT,
        select: { id: true, action: true, title: true, createdAt: true },
      }),
    ]);

    const byAction: Record<string, number> = {};
    for (const row of byActionRaw) byAction[row.action] = row._count.action;

    return { total, today, byAction, recent };
  }
}
