import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@krikbuzz.live';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
  const adminName = process.env.SEED_ADMIN_NAME || 'Match Admin';

  const passwordHash = await bcrypt.hash(adminPassword, 10);
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: { name: adminName, role: 'admin' },
    create: {
      email: adminEmail,
      name: adminName,
      passwordHash,
      role: 'admin',
    },
  });

  const fanHash = await bcrypt.hash('Fan@12345', 10);
  await prisma.user.upsert({
    where: { email: 'fan@krikbuzz.live' },
    update: {},
    create: {
      email: 'fan@krikbuzz.live',
      name: 'Rohit Fan',
      passwordHash: fanHash,
      role: 'fan',
    },
  });

  const demoMatchId = process.env.DEMO_MATCH_ID || 'demo';
  const oversPerInnings = Number(process.env.DEMO_OVERS_PER_INNINGS || 20);

  await prisma.match.upsert({
    where: { id: demoMatchId },
    update: {},
    create: {
      id: demoMatchId,
      title: 'India vs Australia — 1st T20I',
      series: 'Bilateral T20I Series',
      venue: 'Wankhede Stadium, Mumbai',
      format: 'T20',
      oversPerInnings,
      status: 'live',
      teamA: 'India',
      teamAShort: 'IND',
      teamB: 'Australia',
      teamBShort: 'AUS',
      tossWinner: 'India',
      tossDecision: 'bat',
      currentInnings: 1,
      lastSeq: 0,
      loopCount: 1,
      simulatorRunning: true,
    },
  });

  console.log(`Seeded admin (${adminEmail}), fan (fan@krikbuzz.live), and match (${demoMatchId}).`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
