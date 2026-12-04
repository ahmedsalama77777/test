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

// استدعاء ملفات المعرفة (يمكنك إضافة knowledge_2.js و knowledge_3.js لاحقاً بنفس الطريقة)
const knowledgeBase1 = require('./knowledge_1');
const ALL_KNOWLEDGE = [...knowledgeBase1];

// ============================================================================
// 1. الإعدادات العامة (خصص رقم حبيبتك هنا ليعاملها معاملة ملكية خاصة!)
// ============================================================================
const CONFIG = {
    PORT: process.env.PORT || 3000,
    AUTH_DIR: path.join(__dirname, 'auth_info'),
    // ضع رقمها هنا بصيغة دولية بدون + (مثال لمصر: 2010xxxxxxxx) أو اتركه فارغاً ليرد على الجميع بنفس الذكاء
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

// ============================================================================
// 2. معالج النصوص العربية الذكي (Arabic NLP Normalizer)
// ============================================================================
class TextAnalyzer {
    static normalize(text) {
        if (!text) return '';
        return text
            .toLowerCase()
            .replace(/[\u064B-\u065F\u0670]/g, '') // إزالة التشكيل
            .replace(/[أإآ]/g, 'ا')
            .replace(/ة/g, 'ه')
            .replace(/ى/g, 'ي')
            .replace(/(.)\1{2,}/g, '$1$1') // تقليل الحروف المكررة مثل: ههههههه -> هه
            .replace(/[^\w\s\u0600-\u06FF]/g, ' ') // إزالة الرموز الغريبة
            .replace(/\s+/g, ' ')
            .trim();
    }

    static getTokens(text) {
        const normalized = this.normalize(text);
        const stopWords = new Set(['في', 'من', 'علي', 'الي', 'عن', 'هل', 'ما', 'هو', 'هي', 'انا', 'انت', 'يا', 'و', 'او', 'بس', 'يعني', 'ده', 'دي']);
        return normalized.split(' ').filter(w => w.length > 1 && !stopWords.has(w));
    }

    // حساب نسبة التشابه بين جملتين
    static calculateScore(userText, entry) {
        const normUser = this.normalize(userText);
        const userTokens = this.getTokens(userText);
        let maxScore = 0;

        for (const pattern of entry.patterns) {
            const normPattern = this.normalize(pattern);

            // تطابق تام
            if (normUser === normPattern) return 1.0;

            // احتواء الجملة على العبارة المفتاحية
            if (normUser.includes(normPattern) && normPattern.length >= 4) {
                maxScore = Math.max(maxScore, 0.88);
            }

            // حساب تشابه الكلمات (Jaccard + Overlap)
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

// ============================================================================
// 3. إدارة الألعاب التفاعلية وحالة الجلسة لكل محادثة
// ============================================================================
class SessionManager {
    constructor() {
        this.sessions = new Map();
    }

    getSession(jid) {
        if (!this.sessions.has(jid)) {
            this.sessions.set(jid, {
                activeGame: null, // 'mind_reader' | 'riddle' | 'truth'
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

// ============================================================================
// 4. عقل باتريك جين وباردوك (The Brain & Games Engine)
// ============================================================================
class PatrickBardockBrain {
    static processMessage(jid, rawText) {
        const session = sessions.getSession(jid);
        session.interactionCount++;
        const cleanText = TextAnalyzer.normalize(rawText);

        // 1. التحقق إذا كان هناك لعبة نشطة حالياً
        if (session.activeGame) {
            return this.handleActiveGame(session, cleanText, rawText);
        }

        // 2. أوامر بدء الألعاب التفاعلية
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

        // 3. تحليل العمليات الحسابية السريعة (مثال: احسب 25 * 4)
        const mathMatch = rawText.match(/(?:احسب|كام)\s*([\d\s+\-*/().]+)/i);
        if (mathMatch) {
            try {
                const expr = mathMatch[1].replace(/[^0-9+\-*/().]/g, '');
                if (expr) {
                    const result = Function(`"use strict"; return (${expr})`)();
                    return `🧮 من نظرة واحدة بدون آلة حاسبة: الناتج هو *${result}*.\n(باتريك جين بيقولك: الأرقام عمرها ما بتكدب، عكس البشر 😉)`;
                }
            } catch (e) { /* تجاهل */ }
        }

        // 4. البحث في قاعدة المعرفة الضخمة (Knowledge Base)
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

        // 5. رد ذكي استنتاجي على طريقة باتريك جين عند عدم وجود تطابق مباشر
        return this.generatePatrickDeduction(rawText, session);
    }

    // --- لعبة قراءة الأفكار على طريقة باتريك جين ---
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

    // --- لعبة الفوازير ---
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

    // --- لعبة الصراحة ---
    static startTruthGame(session) {
        const questions = [
            `🔍 *سؤال صراحة:* إيه أكتر حاجة بتعجبك في شخصية ${CONFIG.OWNER_NAME}، وإيه أكتر حاجة بتجننك منه؟ (سرك في بير، مش هقوله.. غالباً يعني 😂)`,
            `🔍 *سؤال صراحة:* لو تقدري تسافري أي مكان في العالم دلوقتي حالاً، هتروحي فين ومين أول حد هتاخديه معاكي؟`,
            `🔍 *سؤال صراحة:* إيه الموقف اللي كل ما تفتكريه بتموتي من الضحك لوحدك؟`,
