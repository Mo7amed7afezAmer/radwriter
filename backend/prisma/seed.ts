import { PrismaClient, SectionKind } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

interface SeedSection {
  name: string;
  kind: SectionKind;
  grouped?: boolean;
  defaultProse?: string;
  normalImpression?: string;
  isConclusion?: boolean;
  findings?: { region: string; normalText: string }[];
}
interface SeedTemplate {
  slug: string;
  name: string;
  modality: string;
  bodyPart: string;
  sections: SeedSection[];
}

const TEMPLATES: SeedTemplate[] = [
  {
    slug: "ct-chest",
    name: "CT Chest without contrast",
    modality: "CT",
    bodyPart: "Chest",
    sections: [
      { name: "Technique", kind: "PROSE", defaultProse: "<p>Helical CT of the chest was performed without intravenous contrast. Images were reconstructed in axial, coronal, and sagittal planes.</p>" },
      {
        name: "Findings", kind: "FINDINGS", grouped: true,
        findings: [
          { region: "Lungs and Airways", normalText: "The lungs are clear without consolidation, mass, or suspicious nodule. The airways are patent." },
          { region: "Pleura", normalText: "No pleural effusion or pneumothorax." },
          { region: "Mediastinum", normalText: "No mediastinal or hilar lymphadenopathy. No pericardial effusion." },
          { region: "Heart and Vessels", normalText: "Heart size is normal. The thoracic aorta is normal in caliber." },
          { region: "Bones and Soft Tissues", normalText: "No aggressive osseous lesion. The visualized soft tissues are unremarkable." },
          { region: "Upper Abdomen", normalText: "The visualized upper abdomen is unremarkable." },
        ],
      },
      { name: "Impression", kind: "PROSE", isConclusion: true, normalImpression: "No acute cardiopulmonary process.", defaultProse: "<p>No acute cardiopulmonary process.</p>" },
    ],
  },
  {
    slug: "ct-abdomen",
    name: "CT Abdomen & Pelvis with contrast",
    modality: "CT",
    bodyPart: "Abdomen & Pelvis",
    sections: [
      { name: "Examination", kind: "PROSE", defaultProse: "<p>Contrast-enhanced CT of the abdomen and pelvis was performed in the portal venous phase following administration of intravenous and oral contrast.</p>" },
      {
        name: "Findings", kind: "FINDINGS", grouped: true,
        findings: [
          { region: "Liver", normalText: "The liver is normal in size and attenuation without focal lesion." },
          { region: "Gallbladder and Biliary", normalText: "The gallbladder is unremarkable. No biliary ductal dilatation." },
          { region: "Pancreas", normalText: "The pancreas enhances homogeneously without mass or ductal dilatation." },
          { region: "Spleen", normalText: "The spleen is normal in size without focal lesion." },
          { region: "Adrenals", normalText: "The adrenal glands are normal." },
          { region: "Kidneys and Ureters", normalText: "The kidneys enhance and excrete symmetrically. No hydronephrosis or calculus." },
          { region: "Bowel", normalText: "No bowel obstruction or wall thickening. The appendix is normal." },
          { region: "Upper Abdomen", normalText: "No free air or free fluid. No lymphadenopathy." },
        ],
      },
      { name: "Conclusion", kind: "PROSE", isConclusion: true, normalImpression: "No acute abdominal or pelvic abnormality.", defaultProse: "<p>No acute abdominal or pelvic abnormality.</p>" },
    ],
  },
  {
    slug: "xr-chest",
    name: "Chest X-Ray (PA and Lateral)",
    modality: "XR",
    bodyPart: "Chest",
    sections: [
      { name: "Technique", kind: "PROSE", defaultProse: "<p>PA and lateral views of the chest were obtained.</p>" },
      {
        name: "Findings", kind: "FINDINGS", grouped: true,
        findings: [
          { region: "Lungs", normalText: "The lungs are clear without focal consolidation, effusion, or pneumothorax." },
          { region: "Heart and Mediastinum", normalText: "The cardiomediastinal silhouette is within normal limits." },
          { region: "Bones and Soft Tissues", normalText: "No acute osseous abnormality." },
        ],
      },
      { name: "Opinion", kind: "PROSE", isConclusion: true, normalImpression: "No acute cardiopulmonary abnormality.", defaultProse: "<p>No acute cardiopulmonary abnormality.</p>" },
    ],
  },
  {
    slug: "mri-brain",
    name: "MRI Brain without contrast",
    modality: "MRI",
    bodyPart: "Brain",
    sections: [
      {
        name: "Findings", kind: "FINDINGS", grouped: true,
        findings: [
          { region: "Parenchyma", normalText: "No acute infarct, hemorrhage, mass, or abnormal enhancement. Normal gray-white differentiation." },
          { region: "Ventricles and CSF Spaces", normalText: "The ventricles and sulci are normal in size and configuration." },
          { region: "Vascular", normalText: "Normal flow voids in the major intracranial vessels." },
          { region: "Sella and Orbits", normalText: "The sella, orbits, and skull base are unremarkable." },
          { region: "Paranasal Sinuses and Mastoids", normalText: "The visualized paranasal sinuses and mastoid air cells are clear." },
        ],
      },
      { name: "Impression", kind: "PROSE", defaultProse: "<p>Normal MRI of the brain.</p>" },
    ],
  },
  {
    slug: "xr-portable",
    name: "Portable Chest X-Ray (bulleted)",
    modality: "XR",
    bodyPart: "Chest",
    sections: [
      { name: "Technique", kind: "PROSE", defaultProse: "<p>Single portable AP view of the chest.</p>" },
      {
        name: "Findings", kind: "FINDINGS", grouped: false, // FLAT
        findings: [
          { region: "", normalText: "Support lines and tubes, where present, are in standard position." },
          { region: "", normalText: "The lungs are clear without focal consolidation or effusion." },
          { region: "", normalText: "The cardiomediastinal silhouette is unremarkable." },
          { region: "", normalText: "No pneumothorax." },
        ],
      },
    ],
  },
];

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
  for (const t of TEMPLATES) {
    // Non-destructive: seed templates are created once and never overwritten,
    // so operator/user edits to them survive redeploys.
    const existing = await prisma.template.findUnique({ where: { slug: t.slug } });
    if (existing) continue;
    await prisma.template.create({
      data: {
        slug: t.slug,
        name: t.name,
        modality: t.modality,
        bodyPart: t.bodyPart,
        sections: {
          create: t.sections.map((s, i) => ({
            name: s.name,
            kind: s.kind,
            grouped: !!s.grouped,
            orderIndex: i,
            defaultProse: s.defaultProse ?? null,
            normalImpression: s.normalImpression ?? null,
            isConclusion: !!s.isConclusion,
            findings: {
              create: (s.findings || []).map((f, fi) => ({
                region: f.region,
                normalText: f.normalText,
                orderIndex: fi,
              })),
            },
          })),
        },
      },
    });
    console.log(`Seeded template: ${t.name}`);
  }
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
