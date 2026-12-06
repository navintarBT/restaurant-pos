import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "fs";

const SERVICE_ACCOUNT_PATH = "./scripts/service-account.json";

initializeApp({
  credential: cert(JSON.parse(readFileSync(SERVICE_ACCOUNT_PATH, "utf8"))),
});

const auth = getAuth();
const db = getFirestore();

const EMAIL    = "marketposshop@gmail.com";
// Never commit the password — pass it in when running the script:
//   PowerShell: $env:SUPERADMIN_PASSWORD="..."; node scripts/create-superadmin.mjs
//   Bash:       SUPERADMIN_PASSWORD="..." node scripts/create-superadmin.mjs
// Only needed when the account doesn't exist yet.
const PASSWORD = process.env.SUPERADMIN_PASSWORD;

async function run() {
  console.log("Creating superadmin...\n");

  let user;
  try {
    user = await auth.getUserByEmail(EMAIL);
    console.log(`  ✓ User already exists: ${EMAIL}`);
  } catch {
    if (!PASSWORD || PASSWORD.length < 8) {
      console.error("  ✗ Set SUPERADMIN_PASSWORD (at least 8 characters) to create the account.");
      process.exit(1);
    }
    user = await auth.createUser({ email: EMAIL, password: PASSWORD });
    console.log(`  ✓ Created user: ${EMAIL}`);
  }

  // เก็บ role ใน Firestore แทน custom claims
  await db.doc(`users/${user.uid}`).set({ role: "superadmin" }, { merge: true });
  console.log(`  ✓ Firestore users/${user.uid} → { role: "superadmin" }`);

  console.log(`
  ✅ Done!
  Log in to the Control Panel (control.minnyone.com) with:
  Email: ${EMAIL}
`);
}

run().catch((e) => { console.error(e); process.exit(1); });
