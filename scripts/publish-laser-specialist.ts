import "dotenv/config";
import { PrismaClient } from "@prisma/client/index";
import { publishLaserSpecialist } from "../src/domain/specialist/publish-laser-specialist";

const prisma = new PrismaClient();

publishLaserSpecialist(prisma)
  .then((specialist) =>
    console.info(`Laser specialist published: ${specialist.firstName} ${specialist.lastName} (${specialist.slug})`)
  )
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
