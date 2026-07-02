import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import * as fs from "fs";
import * as path from "path";

const prisma = new PrismaClient();

// Shape of prisma/seed-templates.json (exported from the frontend SEED_TEMPLATES —
// the 25 starter templates, seeded as GLOBAL templates with ownerId null).
interface SeedFinding {
  region: string;
  normalText: string;
  subpoints?: string[];
}
interface SeedSection {
  id?: string;
  name: string;
  kind: "prose" | "findings";
  grouped?: boolean;
  defaultProse?: string;
  normalImpression?: string;
  isConclusion?: boolean;
  bulletStyle?: string;
  findings?: SeedFinding[];
}
interface SeedTemplate {
  id: string; // becomes the slug
  name: string;
  modality: string;
  bodyPart: string;
  sections: SeedSection[];
}

function loadSeedTemplates(): SeedTemplate[] {
  // works both compiled (dist/prisma/seed.js) and via ts-node (prisma/seed.ts)
  const candidates = [
    path.join(__dirname, "seed-templates.json"),
    path.join(__dirname, "..", "..", "prisma", "seed-templates.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
  }
  throw new Error("seed-templates.json not found next to seed script or in prisma/");
}

async function seedRolesAndAdmin() {
  const manageAll = await prisma.permission.upsert({
    where: { action_resource: { action: "manage", resource: "*" } },
    update: {},
    create: { action: "manage", resource: "*" },
  });
  const adminRole = await prisma.role.upsert({
    where: { name: "ADMIN" },
    update: {},
    create: { name: "ADMIN", description: "Full access" },
  });
  await prisma.rolePermission.upsert({
    where: { roleId_permissionId: { roleId: adminRole.id, permissionId: manageAll.id } },
    update: {},
    create: { roleId: adminRole.id, permissionId: manageAll.id },
  });

  // Radiologists get regular app access (services scope data by user id);
  // they do NOT get manage:users.
  await prisma.role.upsert({
    where: { name: "RADIOLOGIST" },
    update: {},
    create: { name: "RADIOLOGIST", description: "Reporting radiologist" },
  });

  const adminEmail = process.env.ADMIN_EMAIL || "admin@radscribe.local";
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin123!";
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  const user = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: "Dr. Admin",
      passwordHash,
      // force a rotation when the operator didn't set an explicit password
      mustChangePassword: !process.env.ADMIN_PASSWORD,
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: adminRole.id } },
    update: {},
    create: { userId: user.id, roleId: adminRole.id },
  });
  console.log(`Seeded admin: ${adminEmail}${process.env.ADMIN_PASSWORD ? "" : " (default password — must change on first login)"}`);
}

async function seedTemplates() {
  const templates = loadSeedTemplates();
  let created = 0;
  for (const t of templates) {
    // Non-destructive: seed templates are created once and never overwritten,
    // so operator/user edits to them survive redeploys.
    const existing = await prisma.template.findUnique({ where: { slug: t.id } });
    if (existing) continue;
    await prisma.template.create({
      data: {
        slug: t.id,
        name: t.name,
        modality: t.modality,
        bodyPart: t.bodyPart,
        ownerId: null, // global starter template, visible to every user
        sections: {
          create: t.sections.map((s, i) => ({
            // keep the seed's stable section ids (e.g. "ct-chest-findings-1")
            ...(s.id ? { id: s.id } : {}),
            name: s.name,
            kind: s.kind === "findings" ? ("FINDINGS" as const) : ("PROSE" as const),
            grouped: !!s.grouped,
            orderIndex: i,
            defaultProse: s.defaultProse ?? null,
            normalImpression: s.normalImpression ?? null,
            isConclusion: !!s.isConclusion,
            bulletStyle: s.bulletStyle ?? null,
            findings: {
              create: (s.findings || []).map((f, fi) => ({
                region: f.region,
                normalText: f.normalText,
                subpoints: f.subpoints && f.subpoints.length ? f.subpoints : undefined,
                orderIndex: fi,
              })),
            },
          })),
        },
      },
    });
    created++;
  }
  console.log(`Seeded templates: ${created} created, ${templates.length - created} already present`);
}

async function main() {
  await seedRolesAndAdmin();
  await seedTemplates();
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
