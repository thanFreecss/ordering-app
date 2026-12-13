require("dotenv").config();

const bcrypt = require("bcrypt");
const db = require("../db");
const { emailOrPhone, password, text } = require("../middleware/validate");

async function main() {
  const name = text(process.env.ADMIN_NAME, "ADMIN_NAME", 100);
  const credentials = emailOrPhone(process.env.ADMIN_IDENTIFIER);
  const adminPassword = password(process.env.ADMIN_PASSWORD);
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await db.execute(
    "INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'admin')",
    [name, credentials.email, credentials.phone, passwordHash]
  );
  console.log("Admin account created.");
}

main()
  .catch(error => {
    if (error.code === "ER_DUP_ENTRY") {
      console.error("An account already uses that email or phone number.");
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  })
  .finally(() => db.end());
