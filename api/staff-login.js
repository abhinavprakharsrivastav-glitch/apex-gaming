// Vercel serverless function — runs on the server, never shipped to the browser.
// The real passcode lives only here, read from an environment variable.
//
// Local testing: create a file called .env.local in your project root (same
// folder as package.json) with a line like:
//   STAFF_PASSCODE=apex2026
// Then run `vercel dev` (instead of `npm run dev`) so this /api route works.
//
// Production: in your Vercel project dashboard, go to Settings > Environment
// Variables and add STAFF_PASSCODE there with whatever passcode you want staff
// to use. Never commit .env.local to git — add it to .gitignore.

export default function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, message: "Method not allowed." });
  }

  const staffPasscode = process.env.STAFF_PASSCODE;
  if (!staffPasscode) {
    return res.status(500).json({ ok: false, message: "Staff passcode isn't configured on the server yet." });
  }

  const { passcode } = req.body || {};
  if (typeof passcode !== "string" || passcode !== staffPasscode) {
    return res.status(401).json({ ok: false, message: "Incorrect passcode." });
  }

  return res.status(200).json({ ok: true });
}