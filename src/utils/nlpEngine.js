/**
 * Hybrid Intelligence & Grievance Generation Engine
 * Features:
 * - Local-language Citizen Grievance Slip (मराठी, हिन्दी, தமிழ், etc.)
 * - CPGRAMS Official English Escalation & Filing Document
 * - Zero API key offline NLP fallback
 */

import { ISSUE_NAMES, DETAIL_TEXT, LOC_DEFAULT } from '../data/languages.js';

export function generateReferenceNumber() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `CMP-${yyyy}${mm}${dd}-${randomSuffix}`;
}

/**
 * Map a complaint (issue text or detected issueType) to the responsible department.
 */
const TYPE_KEYWORDS = [
  ['pothole', ['pothole', 'खड्डा', 'खड्डे', 'गड्ढा', 'குழி', 'గుంత', 'গর্ত', 'road', 'सड़क', 'रस्ता']],
  ['garbage', ['garbage', 'कचरा', 'कचऱ्या', 'कचरे', 'குப்பை', 'చెత్త', 'আবর্জনা', 'waste']],
  ['streetlight', ['streetlight', 'street light', 'पथदिवे', 'स्ट्रीट', 'दिवा', 'बत्ती', 'தெருவிளக்கு', 'వీధి', 'বাতি', 'আলো']],
  ['water_leak', ['water', 'pipeline', 'leak', 'drain', 'पाणी', 'पाण्या', 'पानी', 'पाइप', 'गटार', 'குடிநீர்', 'నీటి', 'জল', 'ড্রেন', 'ঢাকনা']]
];

/**
 * Work out the issue type (pothole | garbage | streetlight | water_leak | other)
 * from a detected type and/or free issue text in ANY supported language.
 */
export function issueTypeOf(issueText = '', issueType = '') {
  if (issueType && issueType !== 'other') return issueType;
  const t = issueText.toLowerCase();
  for (const [type, keys] of TYPE_KEYWORDS) {
    if (keys.some(k => t.includes(k))) return type;
  }
  return 'other';
}

/**
 * Map a complaint to the responsible department (English key, localised at display time).
 */
export function departmentFor(issueText = '', issueType = '') {
  switch (issueTypeOf(issueText, issueType)) {
    case 'pothole': return 'Municipal Road Maintenance Cell';
    case 'garbage': return 'Solid Waste Management Dept';
    case 'streetlight': return 'Street Lighting & Electrical Dept';
    case 'water_leak': return 'Water Supply & Drainage Dept';
    default: return 'Ward Grievance Cell';
  }
}

export function isKeyAvailable() {
  const key = import.meta.env.VITE_LLM_API_KEY || '';
  return Boolean(key.trim() && key !== 'your_api_key_here');
}

/**
 * Offline Extraction Engine with high-precision regional linguistic keywords
 */
export function offlineExtract(transcript, langId = 'mr') {
  const text = transcript.toLowerCase();
  
  // 1. Issue Detection (names come from one table so output stays in the selected language only)
  const names = ISSUE_NAMES[langId] || ISSUE_NAMES.en;
  let issueType = 'other';

  if (text.includes('खड्डा') || text.includes('खड्डे') || text.includes('pothole') || text.includes('गड्ढा') || text.includes('குழி') || text.includes('గుంత') || text.includes('গর্ত')) {
    issueType = 'pothole';
  } else if (text.includes('कचरा') || text.includes('कचरे') || text.includes('कचऱ्या') || text.includes('कूड़ा') || text.includes('गंदगी') || text.includes('garbage') || text.includes('waste') || text.includes('குப்பை') || text.includes('చెత్త') || text.includes('আবর্জনা')) {
    issueType = 'garbage';
  } else if (text.includes('दिवा') || text.includes('लाईट') || text.includes('streetlight') || text.includes('street light') || text.includes('lamp') || text.includes('बत्ती') || text.includes('விளக்கு') || text.includes('లైట్') || text.includes('আলো')) {
    issueType = 'streetlight';
  } else if (text.includes('पाणी') || text.includes('पानी') || text.includes('leak') || text.includes('water') || text.includes('गळती') || text.includes('தண்ணீர்') || text.includes('నీరు') || text.includes('জল') || text.includes('డ్రైన్') || text.includes('drain') || text.includes('ড্রেন') || text.includes('ঢাকনা')) {
    issueType = 'water_leak';
  }
  const issue = names[issueType] || names.other;

  // 2. Location Detection
  let location = LOC_DEFAULT[langId] || LOC_DEFAULT.en;
  // Landmark-aware location: keep a few words BEFORE and AFTER the landmark keyword
  // (e.g. "मारुती मंदिराच्या जवळ", "Ward 12 main market"), instead of text that follows it.
  const landmarkRe = /(जवळ|समोर|सामने|कॉलनी|कॉलोनी|रोड|मेन|रोడ్డు|రోడ్డు|మెయిన్|সামনে|road|colony|नगर|street|गल्ली|lane|वार्ड|ward|मंडलम्?|மண்டலம்|நகர்|தெரு(?!விளக்)|నగర్|సెంటర్|রোড|পাড়া|চৌরাস্তা|चौक|सेंटर|बाजार|market|center|centre)/i;
  const tokens = transcript.trim().split(/\s+/).filter(Boolean);
  const hits = tokens.map((t, i) => (landmarkRe.test(t) ? i : -1)).filter(i => i !== -1);
  const cleanTok = (t) => t.replace(/[,.;:!?।]+$/g, '');
  if (hits.length) {
    // Use only the first cluster of nearby landmark words (ignore later mentions in the sentence)
    let lastHit = hits[0];
    for (const h of hits.slice(1)) {
      if (h - lastHit <= 5) lastHit = h; else break;
    }
    const from = Math.max(0, hits[0] - 2);
    const to = Math.min(tokens.length, lastHit + 1, from + 8);
    location = tokens.slice(from, to).map(cleanTok).join(' ').trim();
  } else if (tokens.length > 2) {
    location = tokens.slice(0, 4).map(cleanTok).join(' ');
  }

  // 3. Key Details / Urgency Detection
  const dt = DETAIL_TEXT[langId] || DETAIL_TEXT.en;
  let detail = dt.default;
  if (text.includes('पडले') || text.includes('fell') || text.includes('घसरून') || text.includes('जखमी') || text.includes('injured') || text.includes('गिर') || text.includes('விபத்து') || text.includes('గాయం') || text.includes('বিপদ')) {
    detail = dt.accident;
  } else if (text.includes('दुर्गंधी') || text.includes('smell') || text.includes('बीमार') || text.includes('रोगराई') || text.includes('நோய்') || text.includes('রোগ')) {
    detail = dt.health;
  } else if (text.includes('अंधार') || text.includes('dark') || text.includes('night') || text.includes('रात्री') || text.includes('பயம்')) {
    detail = dt.dark;
  }

  return { issue, location, detail, issueType };
}

/**
 * Generate 100% Native Local Language Citizen Grievance Slip
 */
export function generateLocalCitizenSlip({
  lang = 'mr',
  refNumber,
  issue,
  location,
  detail,
  date,
  isAnonymous = false,
  citizenNameOverride = ''
}) {
  const NAMES = {
    en: ['Anonymous Citizen', 'Concerned Citizen'],
    hi: ['गोपनीय नागरिक', 'जागरूक नागरिक'],
    mr: ['गोपनीय नागरिक', 'सजग नागरिक'],
    ta: ['அநாமதேய குடிமகன்', 'விழிப்புள்ள குடிமகன்'],
    te: ['అనామక పౌరుడు', 'బాధ్యతగల పౌరుడు'],
    bn: ['গোপনীয় নাগরিক', 'সচেতন নাগরিক']
  };
  const citizenName = isAnonymous ? (NAMES[lang] || NAMES.en)[0] : (citizenNameOverride || (NAMES[lang] || NAMES.en)[1]);

  if (lang === 'mr') {
    return `📋 तक्रार मित्र - अधिकृत नागरिक पोचपावती
=========================================
तक्रार संदर्भ क्र. : ${refNumber}
नोंदणी दिनांक      : ${date}
नागरिकाचे नाव     : ${citizenName}
कायदेशीर स्थिती   : अधिकृतरीत्या प्रभाग कार्यालयाकडे वर्ग
-----------------------------------------
१. नागरी समस्या   : ${issue}
२. घटनेचे ठिकाण   : ${location}
३. गांभीर्य / तपशील : ${detail}
-----------------------------------------
⏱️ सेवा हमी कायदा: पुढील ७ कामकाजाच्या दिवसांत निवारण बंधनकारक.
🔔 तक्रार मित्र स्वयंचलित पाठपुरावा सक्रिय आहे. काम न झाल्यास २१ दिवसांनी थेट जिल्हाधिकाऱ्यांकडे वर्ग केले जाईल.`;
  }

  if (lang === 'hi') {
    return `📋 तकरार मित्र - आधिकारिक नागरिक शिकायत रसीद
=========================================
शिकायत संदर्भ सं. : ${refNumber}
पंजीकरण दिनांक   : ${date}
नागरिक का नाम    : ${citizenName}
स्थिति            : वार्ड कार्यालय में आधिकारिक रूप से दर्ज
-----------------------------------------
१. समस्या का नाम  : ${issue}
२. सटीक स्थान     : ${location}
३. विवरण व गंभीरता : ${detail}
-----------------------------------------
⏱️ नागरिक अधिकार पत्र: आगामी ७ कार्यदिवसों में समाधान अनिवार्य।
🔔 तकरार मित्र ऑटो-फॉलोअप सक्रिय है। समाधान न होने पर स्वतः उच्चाधिकारियों को सूचित किया जाएगा।`;
  }

  if (lang === 'ta') {
    return `📋 தக்ரார் மித்ரா - அதிகாரப்பூர்வ குடிமக்கள் ரசீது
=========================================
புகார் எண்        : ${refNumber}
பதிவு தேதி       : ${date}
குடிமகன் பெயர்    : ${citizenName}
நிலைமை           : வார்டு அலுவலகத்திற்கு அனுப்பப்பட்டது
-----------------------------------------
1. பிரச்சனை      : ${issue}
2. இருப்பிடம்      : ${location}
3. விபரம்          : ${detail}
-----------------------------------------
⏱️ தீர்வு காலக்கெடு: 7 வேலை நாட்களுக்குள் நடவடிக்கை கட்டாயம்.`;
  }

  if (lang === 'te') {
    return `📋 తక్రార్ మిత్ర - అధికారిక పౌర రసీదు
=========================================
రిఫరెన్స్ సంఖ్య     : ${refNumber}
నమోదు తేదీ       : ${date}
పౌరుడి పేరు       : ${citizenName}
స్థితి             : నమోదైంది
-----------------------------------------
1. సమస్య         : ${issue}
2. ప్రదేశం          : ${location}
3. తీవ్రత          : ${detail}
-----------------------------------------
⏱️ పరిష్కార గడువు: 7 పని దినాలు (సిటిజెన్ చార్టర్).`;
  }

  if (lang === 'bn') {
    return `📋 তকরার মিত্র - সরকারি নাগরিক অভিযোগ রসিদ
=========================================
রেফারেন্স ট্র্যাকিং : ${refNumber}
তারিখ            : ${date}
অভিযোগকারী       : ${citizenName}
বর্তমান অবস্থা    : নথিভুক্ত
-----------------------------------------
১. সমস্যার ধরন     : ${issue}
২. সঠিক স্থান      : ${location}
৩. বিবরণ ও ঝুঁকি    : ${detail}
-----------------------------------------
⏱️ সমাধান সময়সীমা: আগামী ৭ কার্যদিবসের মধ্যে প্রতিকার বাধ্যতামূলক।`;
  }

  return `CITIZEN GRIEVANCE RECEIPT:
Ref: ${refNumber}
Date: ${date}
Citizen: ${citizenName}
Issue: ${issue}
Location: ${location}
Detail: ${detail}
Status: Officially Filed under Civic Charter (7-day SLA)`;
}

/**
 * Generate formal official English complaint letter (CPGRAMS / Municipal standard format)
 */
export function generateFormalComplaint({
  refNumber,
  issue,
  location,
  detail,
  isAnonymous = false,
  userName = 'Concerned Resident'
}) {
  const today = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  return `TO:
The Municipal Commissioner / Ward Executive Engineer,
Public Grievance Redressal Cell & Municipal Engineering Division.

DATE: ${today}
REFERENCE NO: ${refNumber}
SUBJECT: URGENT STATUTORY CITIZEN GRIEVANCE: ${issue.toUpperCase()} AT ${location.toUpperCase()}

Respected Sir/Madam,

I am writing this formal grievance to bring to your urgent attention a serious civic infrastructure hazard that is severely impacting public safety and mobility:

1. REPORTED HAZARD: ${issue}
2. CIVIC JURISDICTION & LOCATION: ${location}
3. SEVERITY & IMPACT RECORDED: ${detail}
4. STATUTORY MANDATE: Under the Citizen Charter, public safety hazards demand priority site inspection and mitigation within 48-72 hours.

CITIZEN RELIEF SOUGHT:
a) Immediate site inspection and safety barricading.
b) Emergency repair under municipal maintenance discretionary funds.
c) Direct status reporting against Reference Tracking ID: ${refNumber}.

Yours sincerely,
${isAnonymous ? 'A Vigilant Citizen (Identity withheld under privacy clause)' : userName}
Lodged via: Takrar Mitra Voice Companion (Voice-Verified Indian Citizen Redressal)
Audit SLA: 7 Working Days`;
}

/**
 * Generate escalated formal complaint letter after 21 days of inaction
 */
export function generateEscalatedComplaint({
  refNumber,
  originalDate,
  issue,
  location,
  detail
}) {
  const today = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  return `TO:
The District Collector & Chief Vigilance Officer,
Apex Public Grievance Redressal Directorate.

DATE: ${today}
ESCALATION REFERENCE: ESC-${refNumber}
ORIGINAL FILING REF: ${refNumber}
DAYS UNRESOLVED: 21 Days Elapsed

SUBJECT: LEVEL-2 STATUTORY ESCALATION - ADMINISTRATIVE INACTION ON GRIEVANCE ${refNumber}

Respected Higher Authorities,

This is a formal LEVEL-2 ESCALATION regarding grievance ${refNumber}, originally submitted on ${originalDate || '3 weeks ago'}, concerning: ${issue} at ${location}.

Despite 21 days elapsed:
- No physical resolution has been completed on site.
- Ongoing safety hazard: ${detail}.
- Violation of Public Services Guarantee turnaround commitment.

PRAYER FOR RELIEF:
1. Direct accountability inquiry into the jurisdictional ward office for non-compliance.
2. Immediate execution of repair works under emergency discretionary powers.
3. Escalation copy dispatched to the District Collectorate and Lokayukta Public Portal.

Yours faithfully,
Aggrieved Residents via Takrar Mitra Collective Escalation`;
}

/**
 * Translate official English department reply into citizen's native tongue
 */
export function translateOfficialReply(englishText, targetLang = 'mr') {
  const text = englishText.toLowerCase();

  const isUnderReview = text.includes('review') || text.includes('forwarded') || text.includes('assigned');
  const isWorkOrder = text.includes('tender') || text.includes('contractor') || text.includes('work order') || text.includes('budget');
  const isResolved = text.includes('resolved') || text.includes('fixed') || text.includes('completed') || text.includes('repaired');

  if (targetLang === 'mr') {
    if (isResolved) {
      return `कार्यालयीन मराठी उत्तर: "तुमची तक्रार यशस्वीरित्या सोडवण्यात आली आहे. संबंधित प्रभागातील अभियंत्यांनी दुरुस्तीचे काम पूर्ण केले असून अहवाल सादर केला आहे. कृपया खात्री करा."`;
    }
    if (isWorkOrder) {
      return `कार्यालयीन मराठी उत्तर: "सदर कामासाठी वर्क ऑर्डर (कार्य आदेश) जारी करण्यात आली आहे. कंत्राटदाराला ७ कामकाजाच्या दिवसांत काम पूर्ण करण्याचे निर्देश दिले आहेत."`;
    }
    return `कार्यालयीन मराठी उत्तर: "तुमची तक्रार प्राप्त झाली असून संबंधित विभागाच्या कनिष्ठ अभियंत्याकडे प्रत्यक्ष पाहणीसाठी वर्ग करण्यात आली आहे. लवकरच कारवाई होईल."`;
  }

  if (targetLang === 'hi') {
    if (isResolved) {
      return `विभागीय हिंदी उत्तर: "आपकी शिकायत का सफलतापूर्वक समाधान कर दिया गया है। वार्ड इंजीनियर ने स्थल पर जाकर कार्य पूर्ण कर दिया है।"`;
    }
    if (isWorkOrder) {
      return `विभागीय हिंदी उत्तर: "इस कार्य हेतु वर्क आर्डर जारी किया जा चुका है। संबंधित ठेकेदार को ७ दिनों के भीतर कार्य समाप्त करने के निर्देश हैं।"`;
    }
    return `विभागीय हिंदी उत्तर: "आपकी शिकायत दर्ज कर ली गई है और जांच हेतु संबंधित क्षेत्र के सहायक अभियंता को भेजी गई है।"`;
  }

  if (targetLang === 'ta') {
    if (isResolved) {
      return `அலுவலக தமிழ் பதில்: "உங்கள் புகார் வெற்றிகரமாக தீர்க்கப்பட்டது. சம்பந்தப்பட்ட பொறியாளர் மூலம் பழுதுபார்க்கும் பணி முடிக்கப்பட்டுள்ளது."`;
    }
    return `அலுவலக தமிழ் பதில்: "உங்கள் புகார் பெறப்பட்டு ஆய்வுக்கு அனுப்பப்பட்டுள்ளது. விரைவில் தகுந்த நடவடிக்கை எடுக்கப்படும்."`;
  }

  if (targetLang === 'te') {
    if (isResolved) {
      return `కార్యాలయ తెలుగు సమాధానం: "మీ ఫిర్యాదు విజయవంతంగా పరిష్కరించబడింది. ఇంజనీరింగ్ విభాగం మరమ్మతు పనులను పూర్తి చేసింది."`;
    }
    return `కార్యాలయ తెలుగు సమాధానం: "మీ ఫిర్యాదు నమోదు చేయబడింది మరియు పరిశీలన కోసం వార్డ్ అధికారికి పంపబడింది. త్వరలోనే చర్యలు చేపట్టబడతాయి."`;
  }

  if (targetLang === 'bn') {
    if (isResolved) {
      return `সরকারি বাংলা উত্তর: "আপনার অভিযোগের সফল সমাধান করা হয়েছে। সংশ্লিষ্ট ইঞ্জিনিয়ার মেরামত কাজ সম্পন্ন করেছেন।"`;
    }
    return `সরকারি বাংলা উত্তর: "আপনার অভিযোগটি নথিভুক্ত করা হয়েছে এবং পরিদর্শনের জন্য সহকারী ইঞ্জিনিয়ারের কাছে পাঠানো হয়েছে।"`;
  }

  return `Official Response: "Your grievance has been acknowledged and assigned to the Ward Inspection Team. Priority action is underway."`;
}
