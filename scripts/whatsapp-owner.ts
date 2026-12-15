import { db } from "../src/lib/db";
import { bootstrapOwner } from "../src/lib/whatsapp/access";

const account = process.argv[2]?.trim();
if (!account) throw new Error("Usage: npx tsx scripts/whatsapp-owner.ts <admin-email-or-id>");
bootstrapOwner(db, account)
  .then(() => console.log("WhatsApp Owner set. Sign in again to access the team."))
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
