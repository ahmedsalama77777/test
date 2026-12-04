/**
 * ============================================================================
 *  PATRICK & BARDOCK AI ENGINE - محرك الذكاء المحلي والتحليل السلوكي
 *  مصمم خصيصاً للتسلية والذكاء العاطفي بدون أي API خارجي
 * ============================================================================
 */

const express = require('express');
const QRCode = require('qrcode');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} = require('@whiskeysockets/baileys');

const knowledgeBase1 = require('./knowledge_1');
const ALL_KNOWLEDGE = [...knowledgeBase1];

const CONFIG = {
    PORT: process.env.PORT || 3000,
    AUTH_DIR: path.join(__dirname, 'auth_info'),
    VIP_NUMBER: process.env.VIP_NUMBER || '',
    OWNER_NAME: 'أحمد'
};

if (!fs.existsSync(CONFIG.AUTH_DIR)) {
    fs.mkdirSync(CONFIG.AUTH_DIR, { recursive: true });
}

const BOT_STATE = {
    status: 'connecting',
    qr: null,
    number: null,
    messagesCount: 0
};

class TextAnalyzer {
    static normalize(text) {
        if (!text) return '';
        return text
            .toLowerCase()
            .replace(/[\u064B-\u065F\u0670]/g, '')
            .replace(/[أإآ]/g, 'ا')
            .replace(/ة/g, 'ه')
            .replace(/ى/g, 'ي')
            .replace(/(.)\1{2,}/g, '$1$1')
            .replace(/[^\w\s\u0600-\u06FF]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    static getTokens(text) {
        const normalized = this.normalize(text);
        const stopWords = new Set(['في', 'من', 'علي', 'الي', 'عن', 'هل', 'ما', 'هو', 'هي', 'انا', 'انت', 'يا', 'و', 'او', 'بس', 'يعني', 'ده', 'دي']);
        return normalized.split(' ').filter(w => w.length > 1 && !stopWords.has(w));
    }

    static calculateScore(userText, entry) {
        const normUser = this.normalize(userText);
        const userTokens = this.getTokens(userText);
        let maxScore = 0;

        for (const pattern of entry.patterns) {
            const normPattern = this.normalize(pattern);
            if (normUser === normPattern) return 1.0;

            if (normUser.includes(normPattern) && normPattern.length >= 4) {
                maxScore = Math.max(maxScore, 0.88);
            }

            const patternTokens = this.getTokens(pattern);
            if (patternTokens.length === 0) continue;

            let matches = 0;
            for (const pToken of patternTokens) {
                if (userTokens.some(uToken => uToken === pToken || (pToken.length > 3 && uToken.includes(pToken)))) {
                    matches++;
                }
            }

            const ratio = matches / Math.max(patternTokens.length, userTokens.length * 0.7);
            if (ratio > maxScore) {
                maxScore = ratio;
            }
        }

        return maxScore * (entry.weight || 1.0);
    }
}

class SessionManager {
    constructor() {
        this.sessions = new Map();
    }

    getSession(jid) {
        if (!this.sessions.has(jid)) {
            this.sessions.set(jid, {
                activeGame: null,
                gameStep: 0,
                gameData: {},
                lastTopic: null,
                mood: 'neutral',
                interactionCount: 0
            });
        }
        return this.sessions.get(jid);
    }
}

const sessions = new SessionManager();

class PatrickBardockBrain {
    static processMessage(jid, rawText) {
        const session = sessions.getSession(jid);
        session.interactionCount++;
        const cleanText = TextAnalyzer.normalize(rawText);

        if (session.activeGame) {
            return this.handleActiveGame(session, cleanText, rawText);
        }

        if (cleanText.includes('اقرا افكاري') || cleanText.includes('قراءه افكار') || cleanText.includes('سحر') || cleanText === '1') {
            return this.startMindReaderGame(session);
        }

        if (cleanText.includes('فزوره') || cleanText.includes('لغز') || cleanText.includes('حزوره') || cleanText === '2') {
            return this.startRiddleGame(session);
        }

        if (cleanText.includes('صراحه') || cleanText.includes('اسالني') || cleanText === '3') {
            return this.startTruthGame(session);
        }

        if (cleanText.includes('العب') || cleanText.includes('زهقانه') || cleanText.includes('ملل') || cleanText.includes('سليني')) {
            return `أهلاً بكِ في عيادة "باتريك جين" لتحليل العقول، برعاية خفة دم "باردوك" 😎✨\n\n` +
                `${CONFIG.OWNER_NAME} وصّاني قبل ما يمشي إني ما أسيبكيش تزهقي ثانية واحدة! اختاري نعمل إيه دلوقتي (اكتبي الرقم أو الاسم):\n\n` +
                `1️⃣ *اقرأ أفكاري* — خدعة نفسية على طريقة باتريك جين هتبهرك 🎩\n` +
                `2️⃣ *فزورة ذكاء* — ألغاز محتاجة تركيز عالي 🧠\n` +
                `3️⃣ *سؤال صراحة* — أسئلة تكشف شخصيتك الحقيقية 🔍\n` +
                `4️⃣ أو احكيلي أي حاجة حصلت في يومك وهحللها لك زي المحققين!`;
        }

        const mathMatch = rawText.match(/(?:احسب|كام)\s*([\d\s+\-*/().]+)/i);
        if (mathMatch) {
            try {
                const expr = mathMatch[1].replace(/[^0-9+\-*/().]/g, '');
                if (expr) {
                    const result = Function(`"use strict"; return (${expr})`)();
                    return `🧮 من نظرة واحدة بدون آلة حاسبة: الناتج هو *${result}*.\n(باتريك جين بيقولك: الأرقام عمرها ما بتكدب، عكس البشر 😉)`;
                }
            } catch (e) {}
        }

        let bestMatch = null;
        let highestScore = 0;

        for (const entry of ALL_KNOWLEDGE) {
            const score = TextAnalyzer.calculateScore(rawText, entry);
            if (score > highestScore) {
                highestScore = score;
                bestMatch = entry;
            }
        }

        if (bestMatch && highestScore >= 0.45) {
            session.lastTopic = bestMatch.category;
            const replies = bestMatch.replies;
            const selectedReply = replies[Math.floor(Math.random() * replies.length)];
            return selectedReply.replace(/\{OWNER\}/g, CONFIG.OWNER_NAME);
        }

        return this.generatePatrickDeduction(rawText, session);
    }

    static startMindReaderGame(session) {
        session.activeGame = 'mind_reader';
        session.gameStep = 1;
        return `🎩 *عرض قراءة الأفكار مع باتريك جين*\n\n` +
            `ركزي معايا كويس جداً، وما تكتبيش الرقم في الشات عشان ما تقوليش إني غشيت:\n\n` +
            `1. اختاري في سرك أي رقم من **1 لـ 10**.\n` +
            `2. اضربي الرقم ده في **2**.\n` +
            `3. زوّدي على الناتج **8**.\n` +
            `4. اقسمي الناتج كله على **2**.\n` +
            `5. اطرحي من الناتج **الرقم الأصلي** اللي اخترتيه في الأول.\n\n` +
            `لما تخلصي حساب، ابعتيلي كلمة *"تم"* وهقولك الرقم اللي في دماغك حالاً! 🔮`;
    }

    static startRiddleGame(session) {
        const riddles = [
            { q: 'حاجة كل ما بتاخد منها بتكبر، وكل ما بتحط فيها بتصغر.. إيه هي؟', a: ['الحفره', 'حفره'] },
            { q: 'بيمشي من غير رجلين، وبيعيط من غير عينين.. إيه هو؟', a: ['السحاب', 'سحاب', 'الغيم', 'المطر'] },
            { q: 'إيه الشيء اللي تقدر تمسكه بس مستحيل تلمسه؟', a: ['اعصابك', 'الاعصاب', 'نفسك', 'النفس'] },
            { q: 'موجود في القرن مرة، وفي الدقيقة مرتين، ومش موجود في الساعة خالص؟', a: ['حرف القاف', 'القاف', 'ق'] },
            { q: 'له أسنان كتير بس ما بيعضش أبداً.. إيه هو؟', a: ['المشط', 'مشط'] }
        ];
        const chosen = riddles[Math.floor(Math.random() * riddles.length)];
        session.activeGame = 'riddle';
        session.gameData = chosen;
        return `🧠 *لغز المحققين:*\n\n"${chosen.q}"\n\nمعاكي محاولتين.. ورّيني ذكاءك! (أو اكتبي *استسلم* لو صعبة 😉)`;
    }

    static startTruthGame(session) {
        const questions = [
            `🔍 *سؤال صراحة:* إيه أكتر حاجة بتعجبك في شخصية ${CONFIG.OWNER_NAME}، وإيه أكتر حاجة بتجننك منه؟ (سرك في بير، مش هقوله.. غالباً يعني 😂)`,
            `🔍 *سؤال صراحة:* لو تقدري تسافري أي مكان في العالم دلوقتي حالاً، هتروحي فين ومين أول حد هتاخديه معاكي؟`,
            `🔍 *سؤال صراحة:* إيه الموقف اللي كل ما تفتكريه بتموتي من الضحك لوحدك؟`,
            `🔍 *سؤال صراحة:* بتحكمي على الناس من أول نظرة زي باتريك جين، ولا بتديهم فرص كتير؟`
        ];
        const q = questions[Math.floor(Math.random() * questions.length)];
        session.activeGame = 'truth';
        return q;
    }

    static handleActiveGame(session, cleanText, rawText) {
        if (cleanText === 'خروج' || cleanText === 'الغاء' || cleanText === 'كفايه') {
            session.activeGame = null;
            return 'تمام، خرجنا من اللعبة! نرجع لدردشتنا العادية.. تحبي نتكلم في إيه؟ 😊';
        }

        if (session.activeGame === 'mind_reader') {
            session.activeGame = null;
            return `🔮 *بصي في عيني كويس...*\n\n` +
                `من طريقة كتابتك لكلمة "${rawText}" وسرعة ردك، عقلي الباطن بيقولي إن الرقم اللي في دماغك دلوقتي هو:\n\n` +
                `✨ **رقم 4** ✨\n\n` +
                `صح ولا باتريك جين عمره ما بيخيب؟ 😎🎩\n(لو عايزة لعبة تانية اكتبي *العب*)`;
        }

        if (session.activeGame === 'riddle') {
            const answers = session.gameData.a;
            if (cleanText.includes('استسلم') || cleanText.includes('معرفش') || cleanText.includes('مش عارفه')) {
                session.activeGame = null;
                return `بسيطة! الإجابة هي: *${answers[0]}* 😄\nتحبي فزورة تانية؟ اكتبي *فزورة*!`;
            }

            const isCorrect = answers.some(ans => cleanText.includes(TextAnalyzer.normalize(ans)));
            if (isCorrect) {
                session.activeGame = null;
                return `👏 برافو عليكي! إجابة صح 100% (*${answers[0]}*).\nده انتي طلعتي أذكى من باتريك جين شخصياً! 😎✨\nاكتبي *العب* لو عايزة تحدي تاني.`;
            } else {
                session.activeGame = null;
                return `قربتي جداً بس مش بالظبط! الإجابة الصح كانت: *${answers[0]}* 😉\nما تزعليش، حتى المحققين بيغلطوا ساعات. اكتبي *فزورة* للتعويض!`;
            }
        }

        if (session.activeGame === 'truth') {
            session.activeGame = null;
            return `🧐 *تحليل باتريك جين لإجابتك:*\n\n` +
                `إجابتك صريحة وعفوية جداً، وده بيدل إن شخصيتك واضحة وما بتحبيش اللف والدوران. بصراحة ${CONFIG.OWNER_NAME} محظوظ بيكي فعلاً! 💛\n\n` +
                `لو عايزة سؤال تاني اكتبي *صراحة* أو *العب*!`;
        }

        session.activeGame = null;
        return this.generatePatrickDeduction(rawText, session);
    }

    static generatePatrickDeduction(rawText, session) {
        const isQuestion = rawText.includes('؟') || rawText.includes('ليه') || rawText.includes('ازاي') || rawText.includes('امتي') || rawText.includes('فين');

        if (isQuestion) {
            const questionReplies = [
                `سؤال ذكي جداً.. خليني أفكر فيه زي باتريك جين: غالباً الإجابة بتكون في التفاصيل الصغيرة اللي ما حدش بياخد باله منها. انتي رأيك إيه في الموضوع ده؟ 🧐`,
                `هممم.. لو سألتي باردوك هيقولك "أكيد فيه مؤامرة في الموضوع"، بس أنا بقولك إن الحقيقة أبسط مما تتخيلي! احكيلي تفاصيل أكتر عشان أحللها صح 😉`,
                `بصراحة ده سؤال محتاج كوباية شاي وتركيز عالي ☕.. ${CONFIG.OWNER_NAME} لما يرجع لازم نناقشه في النقطة دي، بس قوليلي انتي بتميلي لأي رأي؟`
            ];
            return questionReplies[Math.floor(Math.random() * questionReplies.length)];
        }

        const smartReplies = [
            `من نبرة كلامك أقدر أستنتج إنك بتفكري في تفاصيل كتير النهاردة.. صح ولا أنا بيتهيألي؟ 🎩✨`,
            `كلامك لفت انتباهي جداً! على فكرة، طريقة صياغتك للجمل بتفكرني بناس ذكية ودمها خفيف في نفس الوقت 😎`,
            `بصي، أنا كمساعد ذكي مبرمج إني أراقب التفاصيل، وأقدر أقولك إن كلامك ده وراه قصة حلوة.. كمّلي، أنا سامعك كلي آذان صاغية! 👂💛`,
            `لو باردوك كان مكاني دلوقتي كان رمى نكتة تفصلك ضحك، بس أنا هقولك: كمّلي كلامك لأن واضح إن عندك وجهة نظر تستحق تتسمع 😄`,
            `عارف إن ${CONFIG.OWNER_NAME} سايبني هنا مخصوص عشان ما تحسيش بغيابه، وبصراحة الكلام معاكي مسلي جداً! تحبي نلعب لعبة قراءة أفكار ولا نكمل حكي؟ 🎲`
        ];

        return smartReplies[Math.floor(Math.random() * smartReplies.length)];
    }
}

async function startWhatsApp() {
    BOT_STATE.status = 'connecting';
    const { state, saveCreds } = await useMultiFileAuthState(CONFIG.AUTH_DIR);
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: true,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
        },
        browser: ['Patrick-Bardock Bot', 'Chrome', '120.0.0'],
        syncFullHistory: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
            BOT_STATE.qr = qr;
            BOT_STATE.status = 'qr_ready';
        }
        if (connection === 'close') {
            BOT_STATE.qr = null;
            BOT_STATE.status = 'disconnected';
            const code = lastDisconnect?.error?.output?.statusCode;
            if (code !== DisconnectReason.loggedOut) {
                setTimeout(startWhatsApp, 5000);
            } else {
                fs.rmSync(CONFIG.AUTH_DIR, { recursive: true, force: true });
                fs.mkdirSync(CONFIG.AUTH_DIR, { recursive: true });
                setTimeout(startWhatsApp, 3000);
            }
        } else if (connection === 'open') {
            BOT_STATE.qr = null;
            BOT_STATE.status = 'connected';
            BOT_STATE.number = sock.user?.id?.split(':')[0] || 'متصل';
        }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
            if (!msg.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') continue;

            const remoteJid = msg.key.remoteJid;
            if (remoteJid.endsWith('@g.us')) continue;

            if (CONFIG.VIP_NUMBER && !remoteJid.includes(CONFIG.VIP_NUMBER)) {
                continue;
            }

            const text =
                msg.message.conversation ||
                msg.message.extendedTextMessage?.text ||
                msg.message.imageMessage?.caption ||
                '';

            if (!text.trim()) continue;

            BOT_STATE.messagesCount++;

            await sock.presenceSubscribe(remoteJid);
            await sock.sendPresenceUpdate('composing', remoteJid);
            await new Promise(r => setTimeout(r, 1200));

            const reply = PatrickBardockBrain.processMessage(remoteJid, text);

            await sock.sendMessage(remoteJid, { text: reply }, { quoted: msg });
            await sock.sendPresenceUpdate('paused', remoteJid);
        }
    });
}

const app = express();
app.get('/', async (req, res) => {
    let body = '';
    if (BOT_STATE.status === 'qr_ready' && BOT_STATE.qr) {
        const img = await QRCode.toDataURL(BOT_STATE.qr);
        body = `<h3>📱 امسح الكود لربط البوت</h3><img src="${img}" style="width:240px;border-radius:12px;border:5px solid #fff;"/>`;
    } else if (BOT_STATE.status === 'connected') {
        body = `<h2 style="color:#4ade80;">✅ البوت متصل وجاهز للتسلية! (${BOT_STATE.number})</h2>`;
    } else {
        body = `<h2 style="color:#facc15;">⏳ جاري تحضير البوت... حدث الصفحة بعد ثوانٍ</h2>`;
    }

    res.send(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta http-equiv="refresh" content="8"><title>Patrick & Bardock Bot</title></head><body style="background:#0f172a;color:#fff;font-family:Tahoma;text-align:center;padding:40px;"><div style="max-width:450px;margin:auto;background:#1e293b;padding:25px;border-radius:16px;"><h1>🎩 مساعد باتريك & باردوك</h1>${body}<p>الرسائل المعالجة: <b>${BOT_STATE.messagesCount}</b></p></div></body></html>`);
});

app.listen(CONFIG.PORT, () => {
    console.log(`Server running on ${CONFIG.PORT}`);
    startWhatsApp();
});
