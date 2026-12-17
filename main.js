// BLACK SHADOW WhatsApp Bot
// Creator: Mozim Ali Chaudhry
// Brand: Momi Sarkar
// WhatsApp: 03363958385
// Website: https://momi-sarkar.web.app

require('./settings')
const http = require('http')
const pino = require('pino')
const { Boom } = require('@hapi/boom')
const fs = require('fs')
const chalk = require('chalk')
const FileType = require('file-type')
const path = require('path')
const axios = require('axios')
const PhoneNumber = require('awesome-phonenumber')
const { imageToWebp, videoToWebp, writeExifImg, writeExifVid } = require('./lib/exif')
const { smsg, isUrl, generateMessageTag, getBuffer, getSizeMedia, fetch, await: awaitHelper, sleep, reSize } = require('./lib/myfunc')
const {
    default: XeonBotIncConnect,
    delay,
    makeCacheableSignalKeyStore,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateForwardMessageContent,
    prepareWAMessageMedia,
    generateWAMessageFromContent,
    generateMessageID,
    downloadContentFromMessage,
    makeInMemoryStore,
    jidDecode,
    jidNormalizedUser,
    proto,
    Browsers
} = require("@whiskeysockets/baileys")
const NodeCache = require("node-cache")
const Pino = require("pino")
const readline = require("readline")
const { parsePhoneNumber } = require("libphonenumber-js")
const makeWASocket = require("@whiskeysockets/baileys").default

function createFallbackStore() {
    const contacts = {}
    const messages = new Map()
    const MAX_CACHED_MESSAGES = 500
    return {
        contacts,
        bind(ev) {
            ev.on('contacts.upsert', (list = []) => {
                for (const c of list) {
                    if (c?.id) contacts[c.id] = { ...(contacts[c.id] || {}), ...c }
                }
            })
            ev.on('contacts.update', (updates = []) => {
                for (const c of updates) {
                    if (c?.id) contacts[c.id] = { ...(contacts[c.id] || {}), ...c }
                }
            })
            ev.on('messages.upsert', ({ messages: msgs = [] } = {}) => {
                for (const msg of msgs) {
                    const jid = msg?.key?.remoteJid
                    const id = msg?.key?.id
                    if (jid && id) {
                        if (messages.size >= MAX_CACHED_MESSAGES) {
                            const oldestKey = messages.keys().next().value
                            if (oldestKey) messages.delete(oldestKey)
                        }
                        messages.set(`${jid}:${id}`, msg)
                    }
                }
            })
        },
        async loadMessage(jid, id) {
            return messages.get(`${jid}:${id}`)
        }
    }
}

const store = typeof makeInMemoryStore === 'function'
    ? makeInMemoryStore({
        logger: pino().child({
            level: 'silent',
            stream: 'store'
        })
    })
    : createFallbackStore()

let owner = JSON.parse(fs.readFileSync('./database/owner.json'))

const useQR = process.argv.includes("--qr")
const pairingCode = !useQR
const useMobile = process.argv.includes("--mobile")

function getArgNumber() {
    const flag = process.argv.find((arg) => arg.startsWith("--number="))
    if (flag) return flag.slice("--number=".length)
    const idx = process.argv.indexOf("--number")
    if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]
    return process.env.PAIRING_NUMBER || process.env.PHONE_NUMBER || process.env.WA_NUMBER || ""
}

function normalizePhoneNumber(rawInput) {
    if (!rawInput || typeof rawInput !== "string") return null
    const digits = rawInput.replace(/[^0-9]/g, "")
    if (!digits || digits.length < 7 || digits.length > 15) return null
    try {
        const parsed = parsePhoneNumber("+" + digits)
        if (parsed && parsed.isValid()) {
            return parsed.number.replace(/[^0-9]/g, "")
        }
    } catch (_) {
        // fallback below if libphonenumber-js throws on partial input
    }
    return null
}

const botState = {
    status: 'initializing',
    connected: false,
    registered: false,
    pairingCode: null,
    lastError: null
}

let activeSocket = null
let pendingPairingNumber = normalizePhoneNumber(getArgNumber())
let isStarting = false

function askQuestion(text) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    return new Promise((resolve) => {
        rl.question(text, (answer) => {
            rl.close()
            resolve(answer)
        })
    })
}

async function waitForWsOpen(sock, timeoutMs = 8000) {
    if (sock?.ws?.isOpen) return true
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
        if (!sock || sock.ws?.isClosed || sock.ws?.isClosing) return false
        if (sock.ws?.isOpen) return true
        await delay(250)
    }
    return Boolean(sock?.ws?.isOpen)
}

async function requestPairingForSocket(sock, rawDigits) {
    if (!sock || sock.authState?.creds?.registered) {
        throw new Error('WhatsApp account is already paired.')
    }
    const clean = normalizePhoneNumber(rawDigits)
    if (!clean) {
        throw new Error('Invalid phone number. Include country code without + (e.g. 923363958385).')
    }
    const isOpen = await waitForWsOpen(sock)
    if (!isOpen) {
        throw new Error('WhatsApp socket is not connected yet. Please wait a few seconds and try again.')
    }
    let code = await sock.requestPairingCode(clean)
    code = code?.match(/.{1,4}/g)?.join("-") || code
    botState.pairingCode = code
    botState.status = 'waiting_for_pairing'
    botState.lastError = null
    console.log(chalk.black(chalk.bgGreen(` Your Pairing Code : `)), chalk.black(chalk.white(` ${code} `)))
    return code
}

function renderDashboardHtml() {
    const passcodeRequired = Boolean(process.env.PAIRING_PASSCODE)
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>BLACK SHADOW — Momi Sarkar</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    background: #0a0b0f;
    color: #eef1f6;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .card {
    width: 100%;
    max-width: 480px;
    background: #12151e;
    border: 1px solid #242a3a;
    border-radius: 14px;
    padding: 28px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
  }
  .eyebrow { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #8c96ab; margin: 0 0 6px; }
  h1 { margin: 0 0 6px; font-size: 26px; letter-spacing: 0.04em; }
  .sub { margin: 0 0 20px; color: #9ea7ba; font-size: 14px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px; }
  .meta-box { background: #171b26; border: 1px solid #252b3b; border-radius: 10px; padding: 10px 12px; }
  .meta-label { font-size: 11px; color: #7e889c; text-transform: uppercase; letter-spacing: 0.06em; }
  .meta-val { font-size: 13px; margin-top: 4px; font-weight: 600; word-break: break-word; }
  .meta-val a { color: #67d49c; text-decoration: none; }
  .status-row {
    display: flex; align-items: center; justify-content: space-between;
    background: #171b26; border: 1px solid #252b3b; border-radius: 10px;
    padding: 12px 14px; margin-bottom: 18px; font-size: 14px;
  }
  .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 8px; background: #eab308; }
  .dot.ok { background: #22c55e; }
  .dot.err { background: #ef4444; }
  label { display: block; font-size: 13px; color: #c7cfdf; margin-bottom: 6px; }
  input {
    width: 100%; padding: 11px 13px; border-radius: 9px;
    border: 1px solid #2d3548; background: #0c0e14; color: #fff;
    font-size: 15px; margin-bottom: 12px;
  }
  button {
    width: 100%; padding: 12px 16px; border: 0; border-radius: 9px;
    background: #22c55e; color: #06140c; font-weight: 700; font-size: 15px; cursor: pointer;
  }
  button:disabled { opacity: 0.55; cursor: not-allowed; }
  .code-box {
    margin-top: 16px; padding: 16px; border-radius: 10px;
    background: #0d1d14; border: 1px solid #1f5c39; text-align: center;
  }
  .code { font-size: 28px; font-weight: 800; letter-spacing: 0.14em; color: #4ade80; margin: 6px 0; font-family: monospace; }
  .msg { margin-top: 12px; font-size: 13px; color: #f87171; }
  .hint { font-size: 12px; color: #8c96ab; line-height: 1.5; margin-top: 8px; }
</style>
</head>
<body>
  <div class="card">
    <p class="eyebrow">Momi Sarkar</p>
    <h1>BLACK SHADOW</h1>
    <p class="sub">Created by Mozim Ali Chaudhry</p>

    <div class="meta">
      <div class="meta-box">
        <div class="meta-label">WhatsApp</div>
        <div class="meta-val"><a href="https://wa.me/923363958385" target="_blank" rel="noopener">03363958385</a></div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Website</div>
        <div class="meta-val"><a href="https://momi-sarkar.web.app" target="_blank" rel="noopener">momi-sarkar.web.app</a></div>
      </div>
    </div>

    <div class="status-row">
      <span><span id="dot" class="dot"></span><strong id="statusText">Checking...</strong></span>
      <span id="regText" style="font-size:12px;color:#8c96ab;"></span>
    </div>

    <form id="pairForm" style="display:none;">
      <label for="phone">Owner WhatsApp Number (with country code)</label>
      <input id="phone" name="phone" type="text" placeholder="e.g. 923363958385" autocomplete="tel" required />
      ${passcodeRequired ? '<label for="passcode">Pairing Passcode</label><input id="passcode" name="passcode" type="password" placeholder="Enter PAIRING_PASSCODE" required />' : ''}
      <button id="pairBtn" type="submit">Generate Pairing Code</button>
      <p class="hint">Open WhatsApp &rarr; Linked Devices &rarr; Link a Device &rarr; Link with phone number instead.</p>
    </form>

    <div id="codeBox" class="code-box" style="display:none;">
      <div style="font-size:12px;color:#9ee6ba;">Enter this code in WhatsApp Linked Devices</div>
      <div id="codeVal" class="code">----</div>
    </div>

    <div id="msg" class="msg"></div>
  </div>
<script>
  async function refresh() {
    try {
      const r = await fetch('/api/status');
      const d = await r.json();
      const dot = document.getElementById('dot');
      const st = document.getElementById('statusText');
      const rt = document.getElementById('regText');
      const form = document.getElementById('pairForm');
      dot.className = 'dot ' + (d.connected ? 'ok' : (d.status === 'logged_out' ? 'err' : ''));
      st.textContent = d.connected ? 'Connected' : (d.status === 'waiting_for_pairing' ? 'Waiting for Pairing' : d.status.replace(/_/g, ' '));
      rt.textContent = d.registered ? 'Paired' : 'Not Paired';
      form.style.display = d.registered ? 'none' : 'block';
      if (d.registered) {
        document.getElementById('codeBox').style.display = 'none';
      }
    } catch (e) {}
  }
  document.getElementById('pairForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById('pairBtn');
    const msg = document.getElementById('msg');
    msg.textContent = '';
    btn.disabled = true;
    try {
      const phone = document.getElementById('phone').value;
      const pcEl = document.getElementById('passcode');
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: phone, passcode: pcEl ? pcEl.value : '' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Pairing failed');
      document.getElementById('codeVal').textContent = data.code;
      document.getElementById('codeBox').style.display = 'block';
      refresh();
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  refresh();
  setInterval(refresh, 5000);
</script>
</body>
</html>`
}

let serverStarted = false
function startHttpServer() {
    if (serverStarted) return
    serverStarted = true
    const port = Number(process.env.PORT) || 3000
    const server = http.createServer((req, res) => {
        const urlPath = (req.url || '/').split('?')[0]

        if (req.method === 'GET' && urlPath === '/health') {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            return res.end(JSON.stringify({ ok: true, bot: 'BLACK SHADOW', status: botState.status, connected: botState.connected }))
        }

        if (req.method === 'GET' && urlPath === '/api/status') {
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
            return res.end(JSON.stringify({
                botName: 'BLACK SHADOW',
                creator: 'Mozim Ali Chaudhry',
                brand: 'Momi Sarkar',
                contact: '03363958385',
                website: 'https://momi-sarkar.web.app',
                status: botState.status,
                connected: botState.connected,
                registered: botState.registered
            }))
        }

        if (req.method === 'POST' && urlPath === '/api/pair') {
            let body = ''
            req.on('data', (chunk) => {
                body += chunk
                if (body.length > 4096) req.destroy()
            })
            req.on('end', async () => {
                try {
                    if (botState.registered || activeSocket?.authState?.creds?.registered) {
                        res.writeHead(403, { 'Content-Type': 'application/json' })
                        return res.end(JSON.stringify({ error: 'Bot is already paired. Clear the session folder on the server to re-pair.' }))
                    }
                    const parsed = JSON.parse(body || '{}')
                    if (process.env.PAIRING_PASSCODE && parsed.passcode !== process.env.PAIRING_PASSCODE) {
                        res.writeHead(401, { 'Content-Type': 'application/json' })
                        return res.end(JSON.stringify({ error: 'Invalid pairing passcode.' }))
                    }
                    if (!activeSocket) {
                        res.writeHead(503, { 'Content-Type': 'application/json' })
                        return res.end(JSON.stringify({ error: 'WhatsApp socket is still starting. Please try again in a moment.' }))
                    }
                    const code = await requestPairingForSocket(activeSocket, parsed.phoneNumber)
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
                    return res.end(JSON.stringify({ code }))
                } catch (err) {
                    res.writeHead(400, { 'Content-Type': 'application/json' })
                    return res.end(JSON.stringify({ error: err.message || 'Could not generate pairing code.' }))
                }
            })
            return
        }

        if (req.method === 'GET' && urlPath === '/') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            return res.end(renderDashboardHtml())
        }

        res.writeHead(404, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Not found' }))
    })

    server.on('error', (err) => {
        console.warn('HTTP server warning:', err.message)
    })

    server.listen(port, '0.0.0.0', () => {
        console.log(chalk.cyan(`🌐 BLACK SHADOW web pairing & status panel running on http://0.0.0.0:${port}`))
    })
}

async function startXeonBotInc() {
    if (isStarting) return
    isStarting = true
    try {
        startHttpServer()
        fs.mkdirSync('./session', { recursive: true, mode: 0o700 })

        let version
        try {
            const latest = await fetchLatestBaileysVersion()
            version = latest.version
        } catch (err) {
            console.warn('Could not fetch latest Baileys WA version, using default:', err.message)
        }

        const { state, saveCreds } = await useMultiFileAuthState(`./session`)
        const msgRetryCounterCache = new NodeCache()

        botState.registered = Boolean(state.creds?.registered)
        botState.connected = false
        botState.status = botState.registered ? 'connecting' : 'awaiting_pairing'

        if (pairingCode && !state.creds?.registered) {
            if (useMobile) throw new Error('Cannot use pairing code with mobile api')

            if (!pendingPairingNumber && process.stdin.isTTY) {
                const entered = await askQuestion(chalk.bgBlack(chalk.greenBright(`\nBLACK SHADOW — Enter WhatsApp number with country code (or press Enter to use web panel)\nFor example: +923363958385 : `)))
                if (entered && entered.trim()) {
                    pendingPairingNumber = normalizePhoneNumber(entered)
                    if (!pendingPairingNumber) {
                        console.log(chalk.bgBlack(chalk.redBright("Start with country code of your WhatsApp Number, Example : +923363958385")))
                        const retryEntered = await askQuestion(chalk.bgBlack(chalk.greenBright(`Please enter your WhatsApp number with country code\nFor example: +923363958385 : `)))
                        pendingPairingNumber = normalizePhoneNumber(retryEntered)
                        if (!pendingPairingNumber) {
                            console.log(chalk.redBright("Invalid phone number. You can pair via the web panel on port " + (process.env.PORT || 3000) + "."))
                        }
                    }
                }
            } else if (!pendingPairingNumber) {
                console.log(chalk.yellow("ℹ️ No PAIRING_NUMBER set in non-interactive mode. Open the web pairing panel on port " + (process.env.PORT || 3000) + " to enter your WhatsApp number."))
            }
        }

        const XeonBotInc = makeWASocket({
            ...(version ? { version } : {}),
            logger: pino({ level: 'silent' }),
            printQRInTerminal: !pairingCode,
            browser: Browsers.ubuntu('Chrome'),
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, Pino({ level: "fatal" }).child({ level: "fatal" })),
            },
            markOnlineOnConnect: true,
            generateHighQualityLinkPreview: true,
            getMessage: async (key) => {
                try {
                    let jid = jidNormalizedUser(key.remoteJid)
                    let msg = await store.loadMessage(jid, key.id)
                    return msg?.message || undefined
                } catch (_) {
                    return undefined
                }
            },
            msgRetryCounterCache,
            defaultQueryTimeoutMs: undefined,
        })

        activeSocket = XeonBotInc
        store.bind(XeonBotInc.ev)

        let pairingRequested = false
        let pairingTimer = null

        if (pairingCode && !XeonBotInc.authState.creds.registered && pendingPairingNumber) {
            pairingTimer = setTimeout(async () => {
                if (pairingRequested || XeonBotInc.authState.creds.registered) return
                pairingRequested = true
                try {
                    await requestPairingForSocket(XeonBotInc, pendingPairingNumber)
                } catch (err) {
                    pairingRequested = false
                    botState.lastError = err.message
                    console.error(chalk.redBright('Pairing code request failed:'), err.message)
                }
            }, 3000)
        }

        XeonBotInc.ev.on('messages.upsert', async chatUpdate => {
            try {
                const mek = chatUpdate.messages[0]
                if (!mek.message) return
                mek.message = (Object.keys(mek.message)[0] === 'ephemeralMessage') ? mek.message.ephemeralMessage.message : mek.message
                if (mek.key && mek.key.remoteJid === 'status@broadcast')
                if (!XeonBotInc.public && !mek.key.fromMe && chatUpdate.type === 'notify') return
                if (mek.key.id.startsWith('BAE5') && mek.key.id.length === 16) return
                const m = smsg(XeonBotInc, mek, store)
                require("./Stinger-V1")(XeonBotInc, m, chatUpdate, store)
            } catch (err) {
                console.log(err)
            }
        })

        // autostatus view
        XeonBotInc.ev.on('messages.upsert', async chatUpdate => {
            if (global.autoswview) {
                const mek = chatUpdate.messages[0]
                if (mek?.key && mek.key.remoteJid === 'status@broadcast') {
                    await XeonBotInc.readMessages([mek.key])
                }
            }
        })

        XeonBotInc.decodeJid = (jid) => {
            if (!jid) return jid
            if (/:\d+@/gi.test(jid)) {
                let decode = jidDecode(jid) || {}
                return decode.user && decode.server && decode.user + '@' + decode.server || jid
            } else return jid
        }

        XeonBotInc.ev.on('contacts.update', update => {
            for (let contact of update) {
                let id = XeonBotInc.decodeJid(contact.id)
                if (store && store.contacts) store.contacts[id] = {
                    id,
                    name: contact.notify
                }
            }
        })

        XeonBotInc.getName = (jid, withoutContact = false) => {
            const id = XeonBotInc.decodeJid(jid)
            withoutContact = XeonBotInc.withoutContact || withoutContact
            let v
            if (id.endsWith("@g.us")) return new Promise(async (resolve) => {
                v = store.contacts[id] || {}
                if (!(v.name || v.subject)) v = await XeonBotInc.groupMetadata(id).catch(() => ({})) || {}
                resolve(v.name || v.subject || PhoneNumber('+' + id.replace('@s.whatsapp.net', '')).getNumber('international'))
            })
            else v = id === '0@s.whatsapp.net' ? {
                    id,
                    name: 'WhatsApp'
                } : id === XeonBotInc.decodeJid(XeonBotInc.user?.id) ?
                (XeonBotInc.user || {}) :
                (store.contacts[id] || {})
            return (withoutContact ? '' : v.name) || v.subject || v.verifiedName || PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international')
        }

        XeonBotInc.public = true

        XeonBotInc.serializeM = (m) => smsg(XeonBotInc, m, store)

        XeonBotInc.ev.on("connection.update", async (s) => {
            const { connection, lastDisconnect, qr } = s

            if (qr && pairingCode && pendingPairingNumber && !pairingRequested && !XeonBotInc.authState.creds.registered) {
                if (pairingTimer) {
                    clearTimeout(pairingTimer)
                    pairingTimer = null
                }
                pairingRequested = true
                try {
                    await requestPairingForSocket(XeonBotInc, pendingPairingNumber)
                } catch (err) {
                    pairingRequested = false
                    botState.lastError = err.message
                    console.error(chalk.redBright('Pairing code request failed:'), err.message)
                }
            }

            if (connection == "open") {
                if (pairingTimer) {
                    clearTimeout(pairingTimer)
                    pairingTimer = null
                }
                botState.connected = true
                botState.registered = true
                botState.pairingCode = null
                botState.status = 'connected'
                botState.lastError = null
                console.log(chalk.magenta(` `))
                console.log(chalk.yellow(`⚡Connected to => ` + (XeonBotInc.user?.id || 'WhatsApp')))
                await delay(1999)
                console.log(chalk.yellow(`\n\n                  ${chalk.bold.blue(`[ ${global.botname || 'BLACK SHADOW'} ]`)}\n\n`))
                console.log(chalk.cyan(`< ================================================== >`))
                console.log(chalk.magenta(`\n${global.themeemoji} BOT NAME: BLACK SHADOW`))
                console.log(chalk.magenta(`${global.themeemoji} CREATOR: Mozim Ali Chaudhry`))
                console.log(chalk.magenta(`${global.themeemoji} BRAND: Momi Sarkar`))
                console.log(chalk.magenta(`${global.themeemoji} WHATSAPP: 03363958385`))
                console.log(chalk.magenta(`${global.themeemoji} WEBSITE: https://momi-sarkar.web.app\n`))
            }

            if (connection === "close") {
                if (pairingTimer) {
                    clearTimeout(pairingTimer)
                    pairingTimer = null
                }
                botState.connected = false
                const statusCode = lastDisconnect?.error?.output?.statusCode
                if (statusCode === DisconnectReason.loggedOut) {
                    botState.status = 'logged_out'
                    botState.registered = false
                    console.log(chalk.redBright('Session logged out (401). Delete ./session auth files and pair again.'))
                    process.exit(2)
                } else {
                    botState.status = 'reconnecting'
                    setTimeout(() => startXeonBotInc(), 2000)
                }
            }
        })

        XeonBotInc.ev.on('creds.update', async () => {
            botState.registered = Boolean(XeonBotInc.authState.creds?.registered)
            await saveCreds()
        })
        XeonBotInc.ev.on("messages.upsert", () => { })

        XeonBotInc.sendText = (jid, text, quoted = '', options) => XeonBotInc.sendMessage(jid, {
            text: text,
            ...options
        }, {
            quoted,
            ...options
        })
        XeonBotInc.sendTextWithMentions = async (jid, text, quoted, options = {}) => XeonBotInc.sendMessage(jid, {
            text: text,
            mentions: [...text.matchAll(/@(\d{0,16})/g)].map(v => v[1] + '@s.whatsapp.net'),
            ...options
        }, {
            quoted
        })
        XeonBotInc.sendImageAsSticker = async (jid, path, quoted, options = {}) => {
            let buff = Buffer.isBuffer(path) ? path : /^data:.*?\/.*?;base64,/i.test(path) ? Buffer.from(path.split`,`[1], 'base64') : /^https?:\/\//.test(path) ? await (await getBuffer(path)) : fs.existsSync(path) ? fs.readFileSync(path) : Buffer.alloc(0)
            let buffer
            if (options && (options.packname || options.author)) {
                buffer = await writeExifImg(buff, options)
            } else {
                buffer = await imageToWebp(buff)
            }

            await XeonBotInc.sendMessage(jid, {
                sticker: {
                    url: buffer
                },
                ...options
            }, {
                quoted
            })
            return buffer
        }
        XeonBotInc.sendVideoAsSticker = async (jid, path, quoted, options = {}) => {
            let buff = Buffer.isBuffer(path) ? path : /^data:.*?\/.*?;base64,/i.test(path) ? Buffer.from(path.split`,`[1], 'base64') : /^https?:\/\//.test(path) ? await (await getBuffer(path)) : fs.existsSync(path) ? fs.readFileSync(path) : Buffer.alloc(0)
            let buffer
            if (options && (options.packname || options.author)) {
                buffer = await writeExifVid(buff, options)
            } else {
                buffer = await videoToWebp(buff)
            }

            await XeonBotInc.sendMessage(jid, {
                sticker: {
                    url: buffer
                },
                ...options
            }, {
                quoted
            })
            return buffer
        }
        XeonBotInc.downloadAndSaveMediaMessage = async (message, filename, attachExtension = true) => {
            let quoted = message.msg ? message.msg : message
            let mime = (message.msg || message).mimetype || ''
            let messageType = message.mtype ? message.mtype.replace(/Message/gi, '') : mime.split('/')[0]
            const stream = await downloadContentFromMessage(quoted, messageType)
            let buffer = Buffer.from([])
            for await (const chunk of stream) {
                buffer = Buffer.concat([buffer, chunk])
            }
            let type = await FileType.fromBuffer(buffer)
            const trueFileName = attachExtension ? (filename + '.' + type.ext) : filename
            fs.writeFileSync(trueFileName, buffer)
            return trueFileName
        }

        XeonBotInc.downloadMediaMessage = async (message) => {
            let mime = (message.msg || message).mimetype || ''
            let messageType = message.mtype ? message.mtype.replace(/Message/gi, '') : mime.split('/')[0]
            const stream = await downloadContentFromMessage(message, messageType)
            let buffer = Buffer.from([])
            for await (const chunk of stream) {
                buffer = Buffer.concat([buffer, chunk])
            }

            return buffer
        }
    } finally {
        isStarting = false
    }
}

startXeonBotInc().catch((err) => {
    console.error('Fatal startup error:', err)
})

let file = require.resolve(__filename)
fs.watchFile(file, () => {
    fs.unwatchFile(file)
    console.log(chalk.redBright(`Update ${__filename}`))
    delete require.cache[file]
    require(file)
})

process.on('uncaughtException', function (err) {
    let e = String(err)
    if (e.includes("conflict")) return
    if (e.includes("Socket connection timeout")) return
    if (e.includes("not-authorized")) return
    if (e.includes("already-exists")) return
    if (e.includes("rate-overlimit")) return
    if (e.includes("Connection Closed")) return
    if (e.includes("Timed Out")) return
    if (e.includes("Value not found")) return
    console.log('Caught exception: ', err)
})
