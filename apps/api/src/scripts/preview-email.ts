import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderEmail, type RenderedEmail } from "../emails/index.ts";
import { otpEmail } from "../emails/templates/otp.ts";

const which = process.argv[2] ?? "new-sign-in";

const email: RenderedEmail =
  which === "otp"
    ? otpEmail({
        name: "Gael Balekage",
        code: "482913",
        purpose: "sign-in",
        expiresInMinutes: 10,
      })
    : renderEmail({
        template: "new-sign-in",
        to: "test@example.com",
        data: {
          name: "Gael Balekage",
          device: "Windows",
          activityUrl: "https://swiftgoma.com",
        },
      });

// Written to the system temp folder, not the repo.
const file = join(tmpdir(), `swiftgoma-email-${which}.html`);
writeFileSync(file, email.html);
console.log(`Subject: ${email.subject}\nHTML: ${file}\n\n${email.text}`);
