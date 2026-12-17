# BLACK SHADOW WhatsApp Bot

- **Bot Name:** BLACK SHADOW
- **Creator:** Mozim Ali Chaudhry
- **Brand:** Momi Sarkar
- **WhatsApp Contact:** [03363958385](https://wa.me/923363958385)
- **Website:** [https://momi-sarkar.web.app](https://momi-sarkar.web.app)

## Requirements

- Node.js `>= 18.0.0` (Node 20 or 22 recommended)
- `npm`
- `ffmpeg` and `imagemagick` (for sticker/media commands)

## Installation & Startup

```bash
npm install
npm start
```

## Pairing Your WhatsApp Account

You can connect your own WhatsApp account using any of these methods:

1. **Interactive Terminal (Local / Panel Console / Termux):**
   Run `npm start` and enter your WhatsApp number with country code when prompted (for example `923363958385`). A pairing code will be printed in the console.
2. **Environment Variable (Render / Koyeb / Railway / Cloud Hosting):**
   Set `PAIRING_NUMBER=923363958385` (your WhatsApp number with country code, digits only) and start the app.
3. **Web Pairing Panel:**
   Open `http://localhost:3000` (or your host URL) while unpaired, enter your WhatsApp number with country code, and click **Generate Pairing Code**.
   Optionally set `PAIRING_PASSCODE` in your environment variables to protect the web pairing form.

In WhatsApp on your phone: **Linked Devices -> Link a Device -> Link with phone number instead**, then enter the 8-character code.

> **Security Note:** Never share or commit files inside the `session/` folder (`creds.json` and key files).