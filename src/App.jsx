import React, { useState, useEffect, useRef } from 'react';
import {
  Mic, MicOff, Volume2, CheckCircle2, AlertTriangle, Clock, Share2, Copy,
  Send, RefreshCw, FileText, ChevronRight, UserCheck, Shield, Sparkles,
  HelpCircle, Camera, MapPin, PhoneCall, Award, Play, Check, Flame, MessageSquare,
  Lock, KeyRound, LogOut, User, Smartphone, Laptop, CheckCircle, ArrowRight,
  Printer, Download, Eye, ListFilter, Activity, ThumbsUp, CreditCard, AlertCircle, Link2, Mail, LayoutDashboard
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { LANGUAGES, UI_STRINGS, DEMO_PRESETS, ISSUE_NAMES, SEED_TEXT } from './data/languages';
import { VoiceAssistant } from './utils/voice';
import Dashboard from './Dashboard';
import { DASH_STRINGS } from './data/dashboardStrings';
import { llmEnabled, llmExtract, llmTranslate } from './utils/llm';
import { saveSecure, loadSecure } from './utils/secureStore';
import {
  generateReferenceNumber,
  offlineExtract,
  generateLocalCitizenSlip,
  generateFormalComplaint,
  generateEscalatedComplaint,
  translateOfficialReply,
  departmentFor,
  issueTypeOf
} from './utils/nlpEngine';

const LOGGED_OUT_USER = {
  isLoggedIn: false,
  phone: '',
  name: '',
  aadhaarMasked: '',
  authMethod: ''
};

// Spoken yes/no vocabulary for the voice confirmation step
const YES_WORDS = {
  en: ['yes', 'yeah', 'yep', 'ok', 'okay', 'sure', 'correct', 'submit', 'file'],
  hi: ['हाँ', 'हां', 'हा', 'जी', 'ठीक', 'सही', 'दर्ज'],
  mr: ['हो', 'होय', 'हां', 'बरोबर', 'ठीक', 'दाखल'],
  ta: ['ஆம்', 'ஆமா', 'சரி'],
  te: ['అవును', 'ఔను', 'సరే'],
  bn: ['হ্যাঁ', 'হ্যা', 'হাঁ', 'ঠিক', 'জি']
};
const NO_WORDS = {
  en: ['no', 'nope', 'cancel', 'wrong', 'change'],
  hi: ['नहीं', 'नही', 'ना', 'गलत', 'सुधारें'],
  mr: ['नाही', 'नको', 'चूक', 'बदला'],
  ta: ['இல்லை', 'இல்ல', 'வேண்டாம்'],
  te: ['కాదు', 'వద్దు', 'లేదు'],
  bn: ['না', 'নয়', 'ভুল']
};

const compressImage = (dataUrl, maxSide = 800) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

const formatDate = (iso, localeCode) =>
  new Date(iso).toLocaleDateString(localeCode, { day: '2-digit', month: 'short', year: 'numeric' });

const getDaysElapsed = (c) => {
  if (!c.createdAt) return c.daysAgo || 0;
  const diff = Math.floor((Date.now() - new Date(c.createdAt).getTime()) / 86400000);
  return Math.max(c.daysAgo || 0, diff);
};

const SEED_COMPLAINTS = [
    {
      id: 'CMP-20261107-8492',
      seed: 'pothole',
      date: '07 Nov 2026',
      createdAt: '2026-11-07T10:00:00',
      daysAgo: 21,
      lang: 'en',
      issue: '',
      location: '',
      detail: '',
      status: 'Escalated',
      department: 'Municipal Road Maintenance Cell',
      evidence: true,
      letter: 'Level-2 Statutory Grievance filed to District Collector.',
      localSlip: ''
    },
    {
      id: 'CMP-20261120-3194',
      seed: 'garbage',
      date: '20 Nov 2026',
      createdAt: '2026-11-20T10:00:00',
      daysAgo: 8,
      lang: 'en',
      issue: '',
      location: '',
      detail: '',
      status: 'Resolved',
      department: 'Solid Waste Management Dept',
      evidence: true,
      resolutionNote: 'resolved',
      letter: 'Official Resolution Certificate: Grievance resolved satisfactorily.',
      localSlip: ''
    }
  ];

// Read-only complaint snapshot from a shared tracking link (#track=...). Contains no personal details.
const readSharedFromHash = () => {
  try {
    const m = window.location.hash.match(/^#track=([\w-]+)$/);
    if (!m) return null;
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const o = JSON.parse(new TextDecoder().decode(bytes));
    const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const lg = ['en', 'hi', 'mr', 'ta', 'te', 'bn'].includes(o.lg) ? o.lg : 'en';
    const status = ['Filed', 'Escalated', 'Resolved'].includes(o.s) ? o.s : 'Filed';
    return { id: str(o.id, 40), issue: str(o.i, 120), location: str(o.l, 160), detail: str(o.d, 240), status, department: str(o.dp, 80), createdAt: str(o.t, 40), date: str(o.dt, 30), lang: lg };
  } catch {
    return null;
  }
};

export default function App() {
  // Navigation Screens: 'language' | 'auth' | 'portal'
  const [appScreen, setAppScreen] = useState(() => {
    return localStorage.getItem('takrar_screen') || 'language';
  });

  // Portal Navigation Tabs: 'voice' | 'form' | 'tracking' | 'translator' | 'emergency'
  const [portalTab, setPortalTab] = useState('voice');

  // Selected Language State (Default English first, then Hindi, Marathi, etc.)
  const [currentLang, setCurrentLang] = useState(() => {
    return localStorage.getItem('takrar_lang') || 'en';
  });

  // Authentication State
  const [user, setUser] = useState(LOGGED_OUT_USER);
  const [hydrated, setHydrated] = useState(false);
  const [sharedView, setSharedView] = useState(readSharedFromHash);
  const [typedText, setTypedText] = useState('');
  const [linkToast, setLinkToast] = useState(false);
  const processToken = useRef(0);
  const [loginMethod, setLoginMethod] = useState('mobile'); // 'mobile' | 'aadhaar'
  const [loginPhone, setLoginPhone] = useState('');
  const [loginAadhaar, setLoginAadhaar] = useState('');
  const [loginOtp, setLoginOtp] = useState('');
  const [loginName, setLoginName] = useState('');
  const [isDictatingName, setIsDictatingName] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);

  // Voice Interaction State
  const [flowState, setFlowState] = useState('idle'); // 'idle' | 'prompting' | 'recording' | 'extracted' | 'confirmed'
  const [transcript, setTranscript] = useState('');
  const [extractedData, setExtractedData] = useState({
    issue: '',
    location: '',
    detail: '',
    issueType: 'other'
  });
  const [hasPhotoEvidence, setHasPhotoEvidence] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [gpsCoords, setGpsCoords] = useState(null);
  const fileInputRef = useRef(null);

  // Active Submitted Slip View
  const [activeComplaint, setActiveComplaint] = useState(null);
  const [copiedToast, setCopiedToast] = useState(false);
  const [voiceStatusText, setVoiceStatusText] = useState('');
  const [isSpeakingOut, setIsSpeakingOut] = useState(false);

  // Complaints Store with all states: Resolved, Escalated, Filed
  // Starts with sample data; real data is loaded (decrypted) from secure storage after mount
  const [complaints, setComplaints] = useState(SEED_COMPLAINTS);

  // Reply translation card states
  const [replyInput, setReplyInput] = useState('');
  const [translatedReply, setTranslatedReply] = useState('');

  // Voice Assistant Ref
  const voiceRef = useRef(null);
  // Refs mirror the latest state so async speech callbacks never read stale values
  const flowRef = useRef('idle');
  const transcriptRef = useRef('');
  const confirmRef = useRef(null);
  const updateFlow = (next) => {
    flowRef.current = next;
    setFlowState(next);
  };

  useEffect(() => {
    voiceRef.current = new VoiceAssistant();
    return () => {
      if (voiceRef.current) {
        voiceRef.current.stopListening();
        voiceRef.current.stopSpeaking();
      }
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('takrar_screen', appScreen);
  }, [appScreen]);

  useEffect(() => {
    localStorage.setItem('takrar_lang', currentLang);
  }, [currentLang]);

  // Load personal data (AES-256-GCM encrypted at rest) once on startup
  useEffect(() => {
    let alive = true;
    (async () => {
      const [savedComplaints, savedUser] = await Promise.all([
        loadSecure('complaints_v4', null),
        loadSecure('user', null)
      ]);
      if (!alive) return;
      if (Array.isArray(savedComplaints)) setComplaints(savedComplaints);
      if (savedUser && typeof savedUser === 'object') setUser(savedUser);
      setHydrated(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (hydrated) saveSecure('complaints_v4', complaints);
  }, [complaints, hydrated]);

  useEffect(() => {
    if (hydrated) saveSecure('user', user);
  }, [user, hydrated]);

  const strings = UI_STRINGS[currentLang] || UI_STRINGS.en;
  // Citizen name is shown in the selected language (stored value stays language-neutral)
  const enteredName = user?.name && user.name !== 'Verified Citizen' && user.name !== 'Anonymous Citizen' ? user.name : '';
  const userDisplayName = user?.kind === 'anonymous' ? strings.anonymousCitizen : (enteredName || strings.verifiedCitizen);
  const currentLangObj = LANGUAGES.find(l => l.id === currentLang) || LANGUAGES[0];

  // Render a stored complaint in the ACTIVE language (seed samples and known issue types are translated)
  const DEPT_KEYS = {
    'Municipal Road Maintenance Cell': 'deptRoad',
    'Solid Waste Management Dept': 'deptWaste',
    'Street Lighting & Electrical Dept': 'deptLight',
    'Water Supply & Drainage Dept': 'deptWater',
    'Ward Grievance Cell': 'deptWard'
  };
  const localizeComplaint = (c) => {
    const out = {
      ...c,
      departmentKey: c.department,
      department: strings[DEPT_KEYS[c.department]] || c.department,
      date: c.createdAt ? formatDate(c.createdAt, currentLangObj.code) : c.date
    };
    const seedType = c.seed || (c.id === 'CMP-20261107-8492' ? 'pothole' : c.id === 'CMP-20261120-3194' ? 'garbage' : null);
    if (seedType) {
      const st = SEED_TEXT[currentLang] || SEED_TEXT.en;
      const names = ISSUE_NAMES[currentLang] || ISSUE_NAMES.en;
      out.issue = names[seedType];
      out.location = st[seedType].location;
      out.detail = st[seedType].detail;
      const base = generateLocalCitizenSlip({
        lang: currentLang,
        refNumber: c.id,
        issue: out.issue,
        location: out.location,
        detail: out.detail,
        date: out.date,
        isAnonymous: false
      });
      out.localSlip =
        c.status === 'Escalated' ? `${base}\n\n${strings.slipEscalatedNote}` :
        c.status === 'Resolved' ? `${base}\n\n${strings.slipResolvedNote}` : base;
    } else if (c.lang !== currentLang) {
      const type = c.issueKey || issueTypeOf(c.issue);
      if (type !== 'other') out.issue = (ISSUE_NAMES[currentLang] || ISSUE_NAMES.en)[type];
    }
    return out;
  };

  // Speak helper in strict native tongue
  const speakNative = (text, onFinished = null) => {
    setIsSpeakingOut(true);
    setVoiceStatusText(text);
    if (voiceRef.current) {
      voiceRef.current.speak(text, currentLangObj.code, () => {
        setIsSpeakingOut(false);
        if (onFinished) onFinished();
      });
    }
  };

  // Real Camera & Image capture handler
  const handlePhotoCapture = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        // Downscale so the evidence photo can be stored with the complaint in localStorage
        const small = await compressImage(event.target.result);
        setPhotoDataUrl(small);
        setHasPhotoEvidence(true);
      };
      reader.readAsDataURL(file);

      // Coarse (~1 km, ward-level) GPS tag; silently skipped if permission is denied
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            setGpsCoords({
              lat: Number(pos.coords.latitude.toFixed(2)),
              lng: Number(pos.coords.longitude.toFixed(2))
            }),
          () => setGpsCoords(null),
          { timeout: 8000, maximumAge: 60000 }
        );
      }
    }
  };

  const removePhoto = (e) => {
    e.stopPropagation();
    setPhotoDataUrl(null);
    setGpsCoords(null);
    setHasPhotoEvidence(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Start Voice Flow
  const handleStartRecording = () => {
    if (flowRef.current === 'processing') return; // AI is still reading the previous input
    if (flowState === 'recording') {
      handleStopRecording();
      return;
    }

    setTranscript('');
    transcriptRef.current = '';
    updateFlow('prompting');

    const greetingText = enteredName && !isAnonymous ? `${enteredName}, ${strings.greeting}` : strings.greeting;
    speakNative(greetingText, () => {
      // Ignore if the user cancelled/restarted while the greeting was playing
      if (voiceRef.current && flowRef.current === 'prompting') {
        voiceRef.current.playBeep();
        updateFlow('recording');
        setVoiceStatusText(strings.listening);

        voiceRef.current.startListening({
          langCode: currentLangObj.code,
          onResult: (text) => {
            transcriptRef.current = text;
            setTranscript(text);
          },
          onSilenceStop: (finalText) => processRecordedSpeech(finalText),
          onError: () => {
            setVoiceStatusText(strings.noiseError);
            updateFlow('idle');
          },
          // Browser ended the session by itself (long silence / no speech): don't hang in "recording"
          onEnd: () => {
            if (flowRef.current === 'recording') {
              processRecordedSpeech(transcriptRef.current);
            }
          }
        });
      }
    });
  };

  const handleStopRecording = () => {
    if (voiceRef.current) {
      voiceRef.current.stopListening();
    }
    processRecordedSpeech(transcriptRef.current || transcript);
  };

  const processRecordedSpeech = async (text, manual = false) => {
    // Voice path starts from recording/prompting; typed/dictated text may start from idle or re-analysis
    const allowed = manual ? ['idle', 'extracted'] : ['recording', 'prompting'];
    if (!allowed.includes(flowRef.current)) return; // already processed
    const cleanText = (text || transcriptRef.current || transcript).trim();
    if (!cleanText || cleanText.split(/\s+/).length < 2) {
      setVoiceStatusText(strings.noiseError);
      updateFlow('idle');
      return;
    }
    if (voiceRef.current) voiceRef.current.stopListening();
    transcriptRef.current = cleanText;
    setTranscript(cleanText);

    // Offline keyword understanding is always computed first (instant, free, no key)
    let extracted = offlineExtract(cleanText, currentLang);

    // Optional AI understanding; any failure silently keeps the offline result
    if (llmEnabled()) {
      const token = ++processToken.current;
      updateFlow('processing');
      setVoiceStatusText(strings.aiThinking);
      const ai = await llmExtract(cleanText, currentLang);
      if (token !== processToken.current || flowRef.current !== 'processing') return; // user reset meanwhile
      if (ai) {
        const names = ISSUE_NAMES[currentLang] || ISSUE_NAMES.en;
        extracted = {
          issueType: ai.issueType,
          issue: ai.issueType === 'other' && ai.issueTitle ? ai.issueTitle : names[ai.issueType],
          location: ai.location || extracted.location,
          detail: ai.detail || extracted.detail
        };
      } else {
        setVoiceStatusText(strings.aiFallback);
      }
    }

    setExtractedData(extracted);
    updateFlow('extracted');

    const confirmationText = strings.readbackConfirm
      .replace('{issue}', extracted.issue)
      .replace('{location}', extracted.location)
      .replace('{detail}', extracted.detail);

    // Read back, then listen for a spoken "yes" / "no" (buttons still work)
    speakNative(confirmationText, listenForConfirmation);
  };

  const listenForConfirmation = () => {
    const v = voiceRef.current;
    if (!v || flowRef.current !== 'extracted') return;
    const clean = (w) => w.toLowerCase().replace(/[.,!?।॥'"]/g, '');
    v.playBeep();
    setVoiceStatusText(strings.confirmListening);
    v.startListening({
      langCode: currentLangObj.code,
      onResult: () => {},
      onSilenceStop: (heard) => {
        if (flowRef.current !== 'extracted') return;
        const words = heard.split(/\s+/).map(clean);
        const saidNo = (NO_WORDS[currentLang] || NO_WORDS.en).some((w) => words.includes(w));
        const saidYes = (YES_WORDS[currentLang] || YES_WORDS.en).some((w) => words.includes(w));
        if (saidNo) {
          updateFlow('idle');
          setVoiceStatusText(strings.cancelNotice);
        } else if (saidYes && confirmRef.current) {
          confirmRef.current();
        }
      },
      onError: () => {}
    });
  };

  // One-click demo preset runner
  const runPresetDemo = (preset) => {
    setCurrentLang(preset.lang);
    setTranscript(preset.transcript);
    setExtractedData(preset.extracted);
    updateFlow('extracted');

    const targetStrings = UI_STRINGS[preset.lang] || strings;
    const targetLangObj = LANGUAGES.find(l => l.id === preset.lang) || currentLangObj;

    const confirmationText = targetStrings.readbackConfirm
      .replace('{issue}', preset.extracted.issue)
      .replace('{location}', preset.extracted.location)
      .replace('{detail}', preset.extracted.detail);

    if (voiceRef.current) {
      setIsSpeakingOut(true);
      setVoiceStatusText(confirmationText);
      voiceRef.current.speak(confirmationText, targetLangObj.code, () => {
        setIsSpeakingOut(false);
      });
    }
  };

  // Submit Complaint
  const handleConfirmSubmit = () => {
    if (voiceRef.current) voiceRef.current.stopListening();
    if (!extractedData.issue.trim() || !extractedData.location.trim()) {
      speakNative(strings.noiseError);
      return;
    }
    const newRef = generateReferenceNumber();
    const todayStr = formatDate(new Date().toISOString(), currentLangObj.code);

    const citizenSlip = generateLocalCitizenSlip({
      lang: currentLang,
      refNumber: newRef,
      issue: extractedData.issue,
      location: extractedData.location,
      detail: extractedData.detail,
      date: todayStr,
      isAnonymous,
      citizenNameOverride: enteredName
    });

    const formalDoc = generateFormalComplaint({
      refNumber: newRef,
      issue: extractedData.issue,
      location: extractedData.location,
      detail: extractedData.detail,
      isAnonymous,
      userName: isAnonymous ? 'Citizen Anonymous' : (user?.isLoggedIn && user.name ? user.name : 'Concerned Resident')
    });

    const newRecord = {
      id: newRef,
      date: todayStr,
      daysAgo: 0,
      lang: currentLang,
      issue: extractedData.issue,
      location: extractedData.location,
      detail: extractedData.detail,
      status: 'Filed',
      createdAt: new Date().toISOString(),
      issueKey: issueTypeOf(extractedData.issue, extractedData.issueType),
      department: departmentFor(extractedData.issue, extractedData.issueType),
      evidence: hasPhotoEvidence,
      photo: photoDataUrl,
      gps: gpsCoords,
      letter: formalDoc,
      localSlip: citizenSlip
    };

    setComplaints([newRecord, ...complaints]);
    setActiveComplaint(newRecord);
    updateFlow('confirmed');

    try {
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
    } catch {}

    const feedbackSpoken = strings.doneSpoken.replace('{refNumber}', newRef);
    speakNative(feedbackSpoken);
  };

  // Always call the latest submit handler from async speech callbacks
  useEffect(() => {
    confirmRef.current = handleConfirmSubmit;
  });

  // Manual Form Submission
  const handleManualFormSubmit = (e) => {
    e.preventDefault();
    if (!extractedData.issue.trim() || !extractedData.location.trim()) return;
    handleConfirmSubmit();
    // Clear the draft so the Voice tab starts fresh after a form submission
    updateFlow('idle');
    setExtractedData({ issue: '', location: '', detail: '', issueType: 'other' });
    setTranscript('');
    transcriptRef.current = '';
    setActiveComplaint(null);
    setPhotoDataUrl(null);
    setGpsCoords(null);
    setHasPhotoEvidence(false);
    setPortalTab('tracking');
  };

  // Follow-up Simulation for Demo
  const handleSimulateFollowUp = (comp) => {
    const escalatedDoc = generateEscalatedComplaint({
      refNumber: comp.id,
      originalDate: comp.createdAt ? formatDate(comp.createdAt, 'en-IN') : comp.date,
      issue: comp.issue,
      location: comp.location,
      detail: comp.detail
    });

    // Update the case immediately; narration must never block the state change
    setComplaints(prev => prev.map(c => {
      if (c.id === comp.id && c.status === 'Filed') {
        return {
          ...c,
          status: 'Escalated',
          letter: escalatedDoc,
          daysAgo: 21,
          localSlip: `${c.localSlip}\n\n${strings.slipEscalatedNote}`
        };
      }
      return c;
    }));

    speakNative(strings.reminderSpoken, () => {
      speakNative(strings.escalatedSuccess);
    });
  };

  // Mark Issue as Resolved
  const handleMarkResolved = (comp) => {
    setComplaints(prev => prev.map(c => {
      if (c.id === comp.id) {
        return {
          ...c,
          status: 'Resolved',
          resolutionNote: 'resolved',
          localSlip: `${c.localSlip}\n\n${strings.slipResolvedNote}`
        };
      }
      return c;
    }));

    try {
      confetti({ particleCount: 75, spread: 70 });
    } catch {}
    speakNative(strings.statusResolved);
  };

  // Speak the name instead of typing it (helps first-time smartphone users)
  const dictateName = () => {
    const v = voiceRef.current;
    if (!v) return;
    if (isDictatingName) {
      v.stopListening();
      setIsDictatingName(false);
      return;
    }
    setIsDictatingName(true);
    v.startListening({
      langCode: currentLangObj.code,
      onResult: (t) => setLoginName(t.replace(/[.,!?।]/g, '').slice(0, 40)),
      onSilenceStop: () => setIsDictatingName(false),
      onError: () => setIsDictatingName(false),
      onEnd: () => setIsDictatingName(false)
    });
  };

  const handleLogout = () => {
    if (voiceRef.current) {
      voiceRef.current.stopListening();
      voiceRef.current.stopSpeaking();
    }
    setUser(LOGGED_OUT_USER);
    setIsAnonymous(false);
    setOtpSent(false);
    setLoginPhone('');
    setLoginAadhaar('');
    setLoginOtp('');
    setLoginName('');
    setLoginError('');
    updateFlow('idle');
    setAppScreen('auth');
  };

  // Translate Department Reply
  const handleTranslateReply = async () => {
    if (!replyInput.trim()) return;
    let translated = translateOfficialReply(replyInput, currentLang); // offline fallback
    if (llmEnabled() && currentLang !== 'en') {
      setTranslatedReply(strings.aiThinking);
      const ai = await llmTranslate(replyInput, currentLang);
      if (ai) translated = ai;
    }
    setTranslatedReply(translated);
    speakNative(translated);
  };

  // ---------- Closing the loop: shareable link, email to authority, letter download ----------
  const rawComplaint = (comp) => complaints.find((c) => c.id === comp.id) || comp;

  const buildShareLink = (comp) => {
    const payload = {
      id: comp.id,
      i: comp.issue,
      l: comp.location,
      d: comp.detail,
      s: comp.status,
      dp: comp.departmentKey || comp.department,
      t: comp.createdAt || '',
      dt: comp.date,
      lg: currentLang
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${window.location.origin}${window.location.pathname}#track=${b64}`;
  };

  const shareTrackingLink = (comp) => {
    const link = buildShareLink(comp);
    const done = () => {
      setLinkToast(true);
      setTimeout(() => setLinkToast(false), 2500);
    };
    if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      navigator.share({ title: strings.appName, text: comp.id, url: link }).catch(() => {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(() => window.prompt(strings.shareLink, link));
    } else {
      window.prompt(strings.shareLink, link);
    }
  };

  const emailToAuthority = (comp) => {
    const raw = rawComplaint(comp);
    const subject = `Public grievance ${raw.id}`;
    const body = (raw.letter || '').slice(0, 1500);
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const downloadLetter = (comp) => {
    const raw = rawComplaint(comp);
    const blob = new Blob([raw.letter || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${raw.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copyToClipboard = (text) => {
    const done = () => {
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 2500);
    };
    const legacyCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch {
        // Copy not available
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(legacyCopy);
    } else {
      legacyCopy();
    }
  };

  const shareViaWhatsApp = (slipText) => {
    const text = `🚨 *${strings.appName}*\n\n${slipText}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  // ==========================================
  // SCREEN 1: LANGUAGE ONBOARDING WELCOME
  // ==========================================
  // Shared tracking link: read-only snapshot, no login, no personal data
  if (sharedView) {
    const sv = UI_STRINGS[sharedView.lang] || UI_STRINGS.en;
    const svDays = sharedView.createdAt
      ? Math.max(0, Math.floor((Date.now() - new Date(sharedView.createdAt).getTime()) / 86400000))
      : 0;
    const svStep = sharedView.status === 'Resolved' ? 3 : sharedView.status === 'Escalated' ? 2 : 1;
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 flex items-center justify-center font-black text-sm">TM</div>
            <div>
              <h1 className="text-base font-black">{sv.appName}</h1>
              <p className="text-[11px] text-slate-400">{sv.sharedTitle}</p>
            </div>
          </div>
          <div className="border border-slate-800 rounded-2xl p-4 space-y-2 bg-slate-950/60">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-indigo-400">{sharedView.id}</span>
              <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700">
                {sharedView.status === 'Resolved' ? sv.statusResolved : sharedView.status === 'Escalated' ? sv.statusEscalated : sv.statusFiled}
              </span>
            </div>
            <h2 className="text-sm font-bold">{sharedView.issue}</h2>
            <p className="text-xs text-slate-400">{sharedView.location}</p>
            {sharedView.detail && <p className="text-xs text-slate-300">{sharedView.detail}</p>}
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className={`h-full ${svStep === 3 ? 'bg-emerald-500 w-full' : svStep === 2 ? 'bg-red-500 w-4/5' : 'bg-amber-500 w-1/4'}`} />
            </div>
            <p className="text-[11px] text-slate-400">
              {sv.daysAgoText.replace('{days}', svDays)}{sharedView.date ? ` (${sharedView.date})` : ''}
            </p>
          </div>
          <p className="text-[11px] text-slate-400">{sv.sharedNote}</p>
          <button
            onClick={() => {
              window.history.replaceState(null, '', window.location.pathname);
              setSharedView(null);
            }}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-500 text-sm font-black"
          >
            {sv.openApp}
          </button>
        </div>
      </div>
    );
  }

  // Wait for encrypted data to be loaded so a saved session never flashes the login screen
  if (!hydrated) {
    return <div className="min-h-screen bg-slate-950" />;
  }

  // A stored 'portal' screen without a logged-in user falls back to login
  const screen = appScreen === 'portal' && !user?.isLoggedIn ? 'auth' : appScreen;

  if (screen === 'language') {
    return (
      <div className="min-h-screen civic-bg flex flex-col justify-between p-4 md:p-8">
        <div className="max-w-2xl mx-auto w-full pt-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-indigo-600 via-violet-500 to-sky-400 mx-auto flex items-center justify-center font-black text-3xl shadow-xl shadow-indigo-500/30 text-white">
            TM
          </div>
          <div>
            <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white">
              {strings.appName}
            </h1>
            <p className="text-sm md:text-base text-slate-300 font-medium mt-1">
              {strings.appSubtitle}
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 text-xs font-semibold mt-3">
              <Sparkles className="w-3.5 h-3.5" /> {strings.protoBadge}
            </div>
          </div>
        </div>

        {/* 6 Large Native Language Cards */}
        <div className="max-w-xl mx-auto w-full my-6 bg-slate-900/80 backdrop-blur-xl p-5 md:p-6 rounded-3xl border border-slate-800 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">
              {strings.selectLangTitle}
            </h3>
            <span className="text-xs text-indigo-400 font-mono font-semibold">{strings.stepOf.replace('{n}', '1')}</span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {LANGUAGES.map((lang) => {
              const isSelected = lang.id === currentLang;
              return (
                <button
                  key={lang.id}
                  onClick={() => {
                    setCurrentLang(lang.id);
                  }}
                  className={`flex flex-col items-center justify-center p-4 rounded-2xl border transition-all text-center ${
                    isSelected
                      ? 'bg-gradient-to-br from-indigo-600 to-violet-600 border-indigo-300 text-white font-black shadow-lg shadow-indigo-600/30 scale-102 ring-2 ring-indigo-400/50'
                      : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="text-xl font-black mb-1">{lang.label}</span>
                  <span className="text-xs text-slate-300/80">{lang.sub}</span>
                </button>
              );
            })}
          </div>

          <button
            onClick={() => setAppScreen('auth')}
            className="w-full mt-4 py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-500 hover:to-violet-400 font-black text-sm uppercase tracking-wider text-white flex items-center justify-center gap-2 shadow-xl shadow-indigo-600/30 transition transform active:scale-95"
          >
            <span>
              {strings.continueLogin}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <footer className="text-center text-xs text-slate-500 pb-4">
          {strings.footerLang}
        </footer>
      </div>
    );
  }

  // ==========================================
  // SCREEN 2: CITIZEN MOBILE / OTP AUTHENTICATION
  // ==========================================
  if (screen === 'auth') {
    return (
      <div className="min-h-screen civic-bg flex flex-col justify-between p-4 md:p-8">
        <div className="max-w-md mx-auto w-full pt-6 flex items-center justify-between">
          <button
            onClick={() => setAppScreen('language')}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1 bg-slate-900/80 px-3 py-1.5 rounded-xl border border-slate-800"
          >
            ← {strings.selectLangTitle}
          </button>
          <span className="text-xs font-mono font-bold text-indigo-400">{strings.stepOf.replace('{n}', '2')}</span>
        </div>

        <div className="max-w-md mx-auto w-full my-auto bg-slate-900/90 backdrop-blur-xl p-6 md:p-8 rounded-3xl border border-slate-800 shadow-2xl space-y-5">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 mx-auto flex items-center justify-center font-bold">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-black text-white">{strings.loginTitle}</h2>
            <p className="text-xs text-slate-400">{strings.authSubtitle}</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setLoginError('');

              if (!otpSent) {
                if (loginName.trim().replace(/\s+/g, '').length < 2) {
                  setLoginError(strings.errName);
                  return;
                }
                // Validation Step 1: Input Length Restriction
                if (loginMethod === 'mobile') {
                  const cleanedMobile = loginPhone.replace(/\D/g, '');
                  if (cleanedMobile.length !== 10) {
                    setLoginError(
                      strings.errMobile
                    );
                    return;
                  }
                } else {
                  const cleanedAadhaar = loginAadhaar.replace(/\D/g, '');
                  // Allow standard 12-digit Aadhaar UID or 16-digit VID
                  if (cleanedAadhaar.length !== 12 && cleanedAadhaar.length !== 16) {
                    setLoginError(
                      strings.errAadhaar
                    );
                    return;
                  }
                }
                setOtpSent(true);
              } else {
                // Validation Step 2: OTP Length Restriction (Exactly 6 Digits)
                const cleanedOtp = loginOtp.replace(/\D/g, '');
                if (cleanedOtp.length !== 6 || cleanedOtp !== '123456') {
                  setLoginError(
                    strings.errOtp
                  );
                  if (cleanedOtp.length === 6) setLoginError(strings.invalidOtp);
                  return;
                }

                setUser({
                  isLoggedIn: true,
                  phone: loginMethod === 'mobile' ? `+91 ${loginPhone}` : 'Aadhaar Verified',
                  name: loginName.trim(),
                  kind: 'verified',
                  aadhaarMasked: loginMethod === 'aadhaar' ? `XXXX-XXXX-${loginAadhaar.slice(-4)}` : 'Not provided',
                  authMethod: loginMethod === 'mobile' ? 'Mobile OTP Verified' : 'Aadhaar OTP Verified'
                });
                // Do not keep raw identifiers in memory after verification
                setLoginPhone('');
                setLoginAadhaar('');
                setLoginOtp('');
                setLoginName('');
                setOtpSent(false);
                setIsAnonymous(false);
                setAppScreen('portal');
                try {
                  confetti({ particleCount: 60, spread: 70 });
                } catch {}
              }
            }}
            className="space-y-4"
          >
            {/* Citizen name (typed or spoken) */}
            {!otpSent && (
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">{strings.labelName}</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    maxLength={40}
                    autoComplete="name"
                    placeholder={strings.placeholderName}
                    value={loginName}
                    onChange={(e) => {
                      setLoginName(e.target.value);
                      setLoginError('');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-12 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={dictateName}
                    title={strings.placeholderName}
                    className={`absolute right-1.5 top-1.5 p-1.5 rounded-lg border transition ${
                      isDictatingName
                        ? 'bg-red-600 border-red-300 text-white animate-pulse'
                        : 'bg-slate-800 border-slate-700 text-indigo-400 hover:text-indigo-300'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Dual Method Selector: Mobile Number vs Aadhaar Card */}
            {!otpSent && (
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-2xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('mobile');
                    setLoginError('');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    loginMethod === 'mobile'
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>
                    {strings.methodMobile}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('aadhaar');
                    setLoginError('');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    loginMethod === 'aadhaar'
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {strings.methodAadhaar}
                  </span>
                </button>
              </div>
            )}

            {/* Error Banner */}
            {loginError && (
              <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-500/50 text-red-200 text-xs font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            {/* Input Field: Mobile (Strictly 10 Digits) */}
            {loginMethod === 'mobile' && !otpSent && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">
                    {strings.labelMobile}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {loginPhone.replace(/\D/g, '').length} / 10
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-3 text-xs font-bold text-slate-400">+91</span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    placeholder="9876543210"
                    value={loginPhone}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setLoginPhone(val);
                      setLoginError('');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-12 pr-3.5 py-2.5 text-sm font-semibold tracking-wider text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>
            )}

            {/* Input Field: Aadhaar (Strictly 12 or 16 Digits) */}
            {loginMethod === 'aadhaar' && !otpSent && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">
                    {strings.labelAadhaar}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {loginAadhaar.replace(/\D/g, '').length} / 16
                  </span>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    required
                    maxLength={16}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    value={loginAadhaar}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 16);
                      setLoginAadhaar(val);
                      setLoginError('');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-semibold tracking-widest text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>
            )}

            {/* Input Field: OTP (Strictly 6 Digits) */}
            {otpSent && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">
                    {strings.labelOtp}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {loginOtp.replace(/\D/g, '').length} / 6
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="123456"
                  value={loginOtp}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setLoginOtp(val);
                    setLoginError('');
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-base text-center font-mono tracking-widest font-black text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-500 hover:to-violet-400 font-black text-sm uppercase tracking-wider text-white transition shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2"
            >
              <span>{otpSent ? strings.verifyOtpBtn : strings.sendOtpBtn}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Skip / Continue as Anonymous Guest option */}
          <div className="pt-2 border-t border-slate-800 text-center">
            <button
              onClick={() => {
                setIsAnonymous(true);
                setOtpSent(false);
                setLoginOtp('');
                setUser({
                  isLoggedIn: true,
                  phone: 'Anonymous User',
                  name: 'Anonymous Citizen',
                  kind: 'anonymous',
                  aadhaarMasked: 'Hidden',
                  authMethod: 'Anonymous Guest'
                });
                setAppScreen('portal');
              }}
              className="text-xs text-slate-400 hover:text-indigo-400 underline"
            >
              {strings.skipAndFile}
            </button>
          </div>

          <div className="text-[11px] text-slate-400 text-center flex items-center justify-center gap-1.5 pt-1">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span>{strings.securityNotice}</span>
          </div>
        </div>

        <footer className="text-center text-xs text-slate-500 pb-4">
          {strings.footerAuth}
        </footer>
      </div>
    );
  }

  // ==========================================
  // SCREEN 3: SYSTEMATIC CIVIC GRIEVANCE PORTAL
  // ==========================================
  return (
    <div className="min-h-screen civic-bg text-slate-100 font-sans pb-28 md:pb-12 selection:bg-indigo-500 selection:text-white">
      {/* Top Portal Header */}
      <header className="sticky top-0 z-50 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800 px-4 md:px-8 py-3.5 shadow-xl">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 via-violet-500 to-sky-400 flex items-center justify-center font-black text-xl shadow-lg shadow-indigo-500/25 text-white">
              TM
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl md:text-2xl font-black tracking-tight text-white">{strings.appName}</h1>
                <span className="text-[10px] md:text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                  {strings.protoBadgeShort}
                </span>
              </div>
              <p className="text-[11px] md:text-xs text-slate-400 font-medium leading-none mt-0.5">{strings.tagline}</p>
            </div>
          </div>

          {/* Top Controls: Switch Language, Auth Profile, Anonymous */}
          <div className="flex items-center gap-2 md:gap-3">
            {/* Quick Switch to Language screen */}
            <button
              onClick={() => setAppScreen('language')}
              className="text-xs font-bold bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-xl text-slate-300 hover:text-white flex items-center gap-1.5"
            >
              <span>{currentLangObj.flag} {currentLangObj.label}</span>
              <span className="text-[10px] text-indigo-400 font-semibold">{strings.changeLangBtn}</span>
            </button>

            {/* User Profile */}
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-xl text-xs max-w-[130px] sm:max-w-[220px]">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-bold text-slate-200 truncate">{userDisplayName}</span>
            </div>

            {/* Logout / Switch User */}
            <button
              onClick={handleLogout}
              title={strings.logout}
              className="p-2 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl text-slate-400 hover:text-red-400"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Status banner */}
        <div className="max-w-6xl mx-auto mt-2.5 flex items-center justify-between text-[11px] px-3.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-300">
          <span className="flex items-center gap-1.5 font-medium text-amber-300">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            {llmEnabled() ? strings.onlineMode : strings.offlineMode}
          </span>
          <span className="text-[10px] text-emerald-400 font-mono font-semibold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            {strings.bannerSim}
          </span>
        </div>
      </header>

      {/* Main Portal Dashboard Container */}
      <main className="max-w-6xl mx-auto px-4 md:px-8 pt-5">
        
        {/* Systematic Multi-Tab Portal Navigation Header */}
        <div className="bg-slate-900/90 backdrop-blur-xl p-2 rounded-2xl border border-slate-800 flex items-center gap-1 md:gap-2 mb-6 overflow-x-auto">
          <button
            onClick={() => setPortalTab('voice')}
            className={`flex-1 min-w-[130px] py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
              portalTab === 'voice'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Mic className="w-4 h-4" />
            <span>{strings.tabVoice}</span>
          </button>

          <button
            onClick={() => setPortalTab('form')}
            className={`flex-1 min-w-[130px] py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
              portalTab === 'form'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{strings.tabForm}</span>
          </button>

          <button
            onClick={() => setPortalTab('tracking')}
            className={`flex-1 min-w-[150px] py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
              portalTab === 'tracking'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{strings.tabTracking}</span>
          </button>

          <button
            onClick={() => setPortalTab('dashboard')}
            className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
              portalTab === 'dashboard'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>{(DASH_STRINGS[currentLang] || DASH_STRINGS.en).tabDashboard}</span>
          </button>

          <button
            onClick={() => setPortalTab('translator')}
            className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
              portalTab === 'translator'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-600/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>{strings.tabTranslator}</span>
          </button>

          <button
            onClick={() => setPortalTab('emergency')}
            className={`flex-1 min-w-[110px] py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
              portalTab === 'emergency'
                ? 'bg-red-600 text-white shadow-lg shadow-red-600/30'
                : 'text-slate-400 hover:text-red-400 hover:bg-slate-800/60'
            }`}
          >
            <PhoneCall className="w-4 h-4" />
            <span>{strings.tabSOS}</span>
          </button>
        </div>

        {/* ========================================================= */}
        {/* TAB 1: DEDICATED VOICE REPORTING WORKBENCH */}
        {/* ========================================================= */}
        {portalTab === 'voice' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Left 4 Cols: 1-Click Evaluation Presets */}
            <div className="md:col-span-4 space-y-4">
              <section className="bg-slate-900/80 backdrop-blur-xl rounded-3xl p-5 border border-indigo-500/30 shadow-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-indigo-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-400" />
                    {strings.demoSectionTitle}
                  </span>
                  <span className="text-[10px] bg-indigo-500/20 text-indigo-200 px-2 py-0.5 rounded-full font-bold">
                    {strings.oneClickBadge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {strings.demoSectionDesc}
                </p>
                <div className="space-y-2 pt-1">
                  {DEMO_PRESETS.filter((preset) => preset.lang === currentLang).map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => runPresetDemo(preset)}
                      className="w-full text-left text-xs bg-slate-950/90 hover:bg-indigo-950/60 active:scale-[0.99] border border-slate-800 hover:border-indigo-500/50 p-3 rounded-2xl transition flex items-center justify-between group"
                    >
                      <div className="truncate mr-2">
                        <div className="font-bold text-slate-200 group-hover:text-indigo-200 flex items-center gap-1.5">
                          {preset.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          "{preset.transcript}"
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 flex-shrink-0" />
                    </button>
                  ))}
                </div>
              </section>

              {/* Citizen Information Card */}
              <div className="bg-slate-900/70 p-4 rounded-3xl border border-slate-800 text-xs space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-300">
                  <span>{strings.citizenInfoLabel}</span>
                  <button
                    onClick={() => setIsAnonymous(!isAnonymous)}
                    className="text-[10px] text-purple-400 underline"
                  >
                    {isAnonymous ? strings.anonymousBadge : strings.publicBadge}
                  </button>
                </div>
                <p className="text-slate-400 text-[11px]">
                  {isAnonymous ? strings.anonymousActiveMsg : userDisplayName}
                </p>
              </div>
            </div>

            {/* Right 8 Cols: Giant Microphone & Verification */}
            <div className="md:col-span-8 space-y-4">
              <section className="bg-gradient-to-b from-slate-900/95 via-slate-900/90 to-slate-950 rounded-3xl p-6 md:p-8 border border-slate-800 shadow-2xl flex flex-col items-center text-center relative overflow-hidden">
                {/* Pulsing indicator */}
                {flowState === 'recording' && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-64 h-64 rounded-full bg-red-500/15 animate-ping" />
                    <div className="w-52 h-52 rounded-full bg-red-500/25 animate-pulse" />
                  </div>
                )}

                <div className="min-h-[28px] mb-3 flex items-center justify-center gap-2">
                  {isSpeakingOut && (
                    <span className="flex items-center gap-1.5 text-xs text-amber-400 font-bold animate-pulse bg-amber-500/10 px-3 py-1 rounded-full border border-amber-500/20">
                      <Volume2 className="w-4 h-4 text-amber-400" /> {strings.speakingStatus}
                    </span>
                  )}
                  {flowState === 'recording' && (
                    <span className="flex items-center gap-1.5 text-xs text-red-400 font-bold bg-red-500/10 px-3 py-1 rounded-full border border-red-500/30 animate-bounce">
                      <span className="w-2 h-2 rounded-full bg-red-500" /> {strings.listening}
                    </span>
                  )}
                  {flowState === 'idle' && !isSpeakingOut && (
                    <span className="text-xs text-slate-400 font-medium">
                      {strings.tapToSpeak}
                    </span>
                  )}
                </div>

                {/* GIANT MIC BUTTON */}
                <div className="relative z-10 my-3">
                  <button
                    onClick={handleStartRecording}
                    className={`w-36 h-36 md:w-40 md:h-40 rounded-full flex flex-col items-center justify-center transition-all duration-300 shadow-2xl active:scale-95 border-4 ${
                      flowState === 'recording'
                        ? 'bg-red-600 border-red-300 text-white shadow-red-600/50 scale-105 animate-pulse'
                        : flowState === 'prompting'
                        ? 'bg-amber-600 border-amber-300 text-white shadow-amber-600/40'
                        : 'bg-gradient-to-tr from-indigo-600 via-violet-500 to-indigo-500 border-indigo-300/80 text-white shadow-indigo-500/50 hover:shadow-indigo-500/70 hover:scale-105'
                    }`}
                  >
                    {flowState === 'recording' ? (
                      <>
                        <MicOff className="w-14 h-14 md:w-16 md:h-16 stroke-[2.5]" />
                        <span className="text-[11px] font-black uppercase mt-1.5 tracking-wider">
                          {strings.tapToStop}
                        </span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-14 h-14 md:w-16 md:h-16 stroke-[2.5]" />
                        <span className="text-[11px] font-black uppercase mt-1.5 tracking-wider">
                          {strings.tapToSpeak}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                <p className="mt-2 text-xs md:text-sm font-semibold text-slate-300 max-w-sm min-h-[36px] leading-relaxed">
                  {voiceStatusText || strings.greeting}
                </p>
                {!llmEnabled() && (
                  <span className="text-[10px] text-slate-500 font-medium">{strings.aiKeyNotSet}</span>
                )}

                {/* Type or dictate (works with WisprFlow / any voice keyboard) */}
                {(flowState === 'idle' || flowState === 'extracted') && (
                  <div className="mt-3 w-full max-w-md text-left">
                    <textarea
                      rows={2}
                      value={typedText}
                      onChange={(e) => setTypedText(e.target.value)}
                      placeholder={strings.typeOrDictate}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 resize-none"
                    />
                    <button
                      type="button"
                      disabled={typedText.trim().split(/\s+/).length < 2}
                      onClick={() => processRecordedSpeech(typedText, true)}
                      className="mt-1.5 w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{strings.analyseBtn}</span>
                    </button>
                  </div>
                )}

                {/* Real Camera Hardware Integration */}
                <div className="mt-3 flex flex-col items-center gap-2 pt-3 border-t border-slate-800/80 w-full justify-center">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoCapture}
                    className="hidden"
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current && fileInputRef.current.click()}
                      className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition shadow-md ${
                        hasPhotoEvidence
                          ? 'bg-emerald-950/90 border-emerald-500 text-emerald-300'
                          : 'bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Camera className="w-4 h-4 text-indigo-400" />
                      <span>{hasPhotoEvidence ? `✓ ${strings.evidenceAttached}` : strings.evidenceLabel}</span>
                    </button>

                    <div className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800/80 border border-slate-700 text-slate-300">
                      <MapPin className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{strings.gpsWard}</span>
                    </div>
                  </div>

                  {photoDataUrl && (
                    <div className="relative mt-2 p-1.5 bg-slate-950 border border-emerald-500/50 rounded-2xl shadow-lg flex items-center gap-3 pr-4">
                      <img
                        src={photoDataUrl}
                        alt={strings.evidenceLabel}
                        className="w-14 h-14 object-cover rounded-xl border border-slate-800"
                      />
                      <div className="text-left">
                        <span className="text-[11px] font-bold text-emerald-400 block">✓ {strings.evidenceAttached}</span>
                        <span className="text-[10px] text-slate-400">{strings.securityNotice}</span>
                      </div>
                      <button
                        onClick={removePhoto}
                        className="ml-auto text-xs text-red-400 hover:text-red-300 bg-red-950/60 p-1.5 rounded-lg border border-red-800/50"
                      >
                        {strings.removePhoto}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Transcript Display */}
              {transcript && (
                <div className="bg-slate-900/90 rounded-3xl p-4 border border-slate-800 shadow-md">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-black uppercase text-indigo-400 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" /> {strings.transcriptLabel}
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold">{currentLangObj.label}</span>
                  </div>
                  <p className="text-base font-bold text-slate-100 leading-relaxed font-sans">
                    "{transcript}"
                  </p>
                </div>
              )}

              {/* Extracted 3 Editable Verification Fields */}
              {(flowState === 'extracted' || flowState === 'confirmed') && (
                <section className="bg-slate-900/95 rounded-3xl p-5 border border-slate-800 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      {strings.understoodTitle}
                    </h3>
                    <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                      {strings.editableBadge}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-bold text-slate-400 block mb-1">
                        1. {strings.issueLabel}
                      </label>
                      <input
                        type="text"
                        value={extractedData.issue}
                        onChange={(e) => setExtractedData({ ...extractedData, issue: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-400 block mb-1">
                        2. {strings.locationLabel}
                      </label>
                      <input
                        type="text"
                        value={extractedData.location}
                        onChange={(e) => setExtractedData({ ...extractedData, location: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-400 block mb-1">
                        3. {strings.detailLabel}
                      </label>
                      <textarea
                        rows={2}
                        value={extractedData.detail}
                        onChange={(e) => setExtractedData({ ...extractedData, detail: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm font-medium text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {flowState === 'extracted' && (
                    <div className="pt-2 grid grid-cols-2 gap-3">
                      <button
                        onClick={() => {
                          updateFlow('idle');
                          setVoiceStatusText(strings.cancelNotice);
                        }}
                        className="py-3.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 font-bold text-sm text-slate-200 transition border border-slate-700"
                      >
                        {strings.no}
                      </button>
                      <button
                        onClick={handleConfirmSubmit}
                        className="py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 font-black text-sm text-white shadow-lg shadow-emerald-600/30 transition transform active:scale-95"
                      >
                        {strings.yes}
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* Success Submission & Local Slip */}
              {flowState === 'confirmed' && activeComplaint && (
                <section className="bg-slate-900 rounded-3xl p-5 border border-emerald-500/50 shadow-2xl space-y-4">
                  <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-emerald-500/30 pb-2">
                      <div>
                        <span className="text-xs font-black text-emerald-400 uppercase tracking-wider block">
                          ✓ {strings.statusFiled}
                        </span>
                        <span className="text-xs font-mono font-bold text-white">
                          {activeComplaint.id}
                        </span>
                      </div>
                      <button
                        onClick={() => speakNative(strings.doneSpoken.replace('{refNumber}', activeComplaint.id))}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/30 border border-emerald-500/50 text-[11px] font-bold text-emerald-300"
                      >
                        <Volume2 className="w-3.5 h-3.5" /> {strings.readReceiptSpoken}
                      </button>
                    </div>

                    <div>
                      <h4 className="text-xs font-black text-emerald-300 uppercase mb-1.5 flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-emerald-400" />
                        {strings.localCitizenSlip}
                      </h4>
                      <pre className="w-full bg-slate-950/90 p-3 rounded-xl text-xs font-mono text-emerald-100 whitespace-pre-wrap leading-relaxed border border-emerald-500/20 max-h-48 overflow-y-auto">
                        {activeComplaint.localSlip}
                      </pre>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        onClick={() => shareViaWhatsApp(activeComplaint.localSlip)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white transition shadow-lg shadow-emerald-600/20"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>{strings.shareWhatsApp}</span>
                      </button>

                      <button
                        onClick={() => copyToClipboard(activeComplaint.localSlip)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white transition border border-slate-700"
                      >
                        <Copy className="w-4 h-4" />
                        <span>{copiedToast ? strings.copied : strings.copy}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        onClick={() => shareTrackingLink(activeComplaint)}
                        className="flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white transition border border-slate-700"
                      >
                        <Link2 className="w-4 h-4 text-indigo-400" />
                        <span>{strings.shareLink}</span>
                      </button>
                      <button
                        onClick={() => emailToAuthority(activeComplaint)}
                        className="flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white transition border border-slate-700"
                      >
                        <Mail className="w-4 h-4 text-indigo-400" />
                        <span>{strings.emailAuthority}</span>
                      </button>
                      <button
                        onClick={() => downloadLetter(activeComplaint)}
                        className="flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white transition border border-slate-700"
                      >
                        <Download className="w-4 h-4 text-indigo-400" />
                        <span>{strings.downloadLetter}</span>
                      </button>
                    </div>

                    {/* New Complaint Reset Button */}
                    <div className="pt-2 border-t border-emerald-500/20">
                      <button
                        onClick={() => {
                          updateFlow('idle');
                          setTranscript('');
                          setExtractedData({ issue: '', location: '', detail: '', issueType: 'other' });
                          setHasPhotoEvidence(false);
                          setPhotoDataUrl(null);
                          setGpsCoords(null);
                          setActiveComplaint(null);
                          setVoiceStatusText('');
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition transform active:scale-95"
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>{strings.newComplaint}</span>
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 2: SYSTEMATIC MANUAL FORM APPLICATION SECTION */}
        {/* ========================================================= */}
        {portalTab === 'form' && (
          <div className="max-w-2xl mx-auto bg-slate-900/90 backdrop-blur-xl p-6 md:p-8 rounded-3xl border border-slate-800 shadow-2xl space-y-5">
            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-400" />
                {currentLang === 'hi'
                  ? 'शासकीय नागरिक शिकायत आवेदन पत्र'
                  : currentLang === 'mr'
                  ? 'शासकीय नागरी तक्रार अर्ज'
                  : currentLang === 'ta'
                  ? 'அதிகாரப்பூர்வ குடிமக்கள் புகார் விண்ணப்பம்'
                  : currentLang === 'te'
                  ? 'అధికారిక పౌర ఫిర్యాదు దరఖాస్తు'
                  : currentLang === 'bn'
                  ? 'সরকারি নাগরিক অভিযোগ পত্র'
                  : 'Official Citizen Grievance Form'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {currentLang === 'hi'
                  ? 'मैन्युअल रूप से आवेदन दर्ज करने हेतु नागरिक फॉर्म।'
                  : currentLang === 'mr'
                  ? 'प्रत्यक्ष अर्ज पद्धतीने तक्रार नोंदणीसाठी नागरी फॉर्म.'
                  : currentLang === 'ta'
                  ? 'நேரடியாக விண்ணப்பம் சமர்ப்பிக்க படிவம்.'
                  : currentLang === 'te'
                  ? 'ఫిర్యాదు నమోదు చేయడానికి ఫారమ్.'
                  : currentLang === 'bn'
                  ? 'অভিযোগ দায়েরের জন্য নাগরিক ফর্ম।'
                  : 'Standard administrative grievance filing for citizens.'}
              </p>
            </div>

            <form onSubmit={handleManualFormSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  1. {strings.issueLabel}
                </label>
                <select
                  required
                  value={extractedData.issue}
                  onChange={(e) => setExtractedData({ ...extractedData, issue: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 font-medium"
                >
                  <option value="" disabled>—</option>
                  <option
                    value={
                      currentLang === 'bn'
                        ? 'রাস্তার বিপজ্জনক গর্ত ও ভাঙা সড়ক'
                        : currentLang === 'te'
                        ? 'రహదారి గుంత మరియు ప్రమాదకరం'
                        : currentLang === 'ta'
                        ? 'சாலை குழி மற்றும் பள்ளம்'
                        : currentLang === 'hi'
                        ? 'खतरनाक गड्ढा व टूटी सड़क'
                        : currentLang === 'mr'
                        ? 'मोठा खड्डा व रस्ता नादुरुस्त'
                        : 'Severe Road Pothole Hazard'
                    }
                  >
                    {currentLang === 'bn'
                      ? 'রাস্তার বিপজ্জনক গর্ত ও ভাঙা সড়ক'
                      : currentLang === 'te'
                      ? 'రహదారి గుంత మరియు ప్రమాదకరం'
                      : currentLang === 'ta'
                      ? 'சாலை குழி மற்றும் பள்ளம்'
                      : currentLang === 'hi'
                      ? 'खतरनाक गड्ढा व टूटी सड़क'
                      : currentLang === 'mr'
                      ? 'मोठा खड्डा व रस्ता नादुरुस्त'
                      : 'Severe Road Pothole Hazard'}
                  </option>
                  <option
                    value={
                      currentLang === 'bn'
                        ? 'আবর্জনার স্তূপ ও দুর্গন্ধ'
                        : currentLang === 'te'
                        ? 'చెత్త కుప్పలు మరియు దుర్వాసన'
                        : currentLang === 'ta'
                        ? 'குப்பை மேடு மற்றும் துர்நாற்றம்'
                        : currentLang === 'hi'
                        ? 'कचरे का ढेर व दुर्गंध'
                        : currentLang === 'mr'
                        ? 'कचऱ्याचे साम्राज्य व दुर्गंधी'
                        : 'Garbage Dump & Public Sanitary Hazard'
                    }
                  >
                    {currentLang === 'bn'
                      ? 'আবর্জনার স্তূপ ও দুর্গন্ধ'
                      : currentLang === 'te'
                      ? 'చెత్త కుప్పలు మరియు దుర్వాసన'
                      : currentLang === 'ta'
                      ? 'குப்பை மேடு மற்றும் துர்நாற்றம்'
                      : currentLang === 'hi'
                      ? 'कचरे का ढेर व दुर्गंध'
                      : currentLang === 'mr'
                      ? 'कचऱ्याचे साम्राज्य व दुर्गंधी'
                      : 'Garbage Dump & Public Sanitary Hazard'}
                  </option>
                  <option
                    value={
                      currentLang === 'bn'
                        ? 'রাস্তার বাতি বিকল ও অন্ধকার'
                        : currentLang === 'te'
                        ? 'వీధి దీపం పనిచేయకపోవుట'
                        : currentLang === 'ta'
                        ? 'தெருவிளக்கு பழுது மற்றும் இருள்'
                        : currentLang === 'hi'
                        ? 'स्ट्रीट लाइट बंद व अंधेरा'
                        : currentLang === 'mr'
                        ? 'बंद पथदिवे व अंधार'
                        : 'Broken Streetlight & Darkness'
                    }
                  >
                    {currentLang === 'bn'
                      ? 'রাস্তার বাতি বিকল ও অন্ধকার'
                      : currentLang === 'te'
                      ? 'వీధి దీపం పనిచేయకపోవుట'
                      : currentLang === 'ta'
                      ? 'தெருவிளக்கு பழுது மற்றும் இருள்'
                      : currentLang === 'hi'
                      ? 'स्ट्रीट लाइट बंद व अंधेरा'
                      : currentLang === 'mr'
                      ? 'बंद पथदिवे व अंधार'
                      : 'Broken Streetlight & Darkness'}
                  </option>
                  <option
                    value={
                      currentLang === 'bn'
                        ? 'পানীয় জলের পাইপ লিক'
                        : currentLang === 'te'
                        ? 'తాగునీటి పైపులైన్ లీకేజీ'
                        : currentLang === 'ta'
                        ? 'குடிநீர் குழாய் கசிவு'
                        : currentLang === 'hi'
                        ? 'पीने के पानी की पाइपलाइन लीकेज'
                        : currentLang === 'mr'
                        ? 'पाण्याची पाईपलाईन गळती'
                        : 'Drinking Water Pipeline Leak'
                    }
                  >
                    {currentLang === 'bn'
                      ? 'পানীয় জলের পাইপ লিক'
                      : currentLang === 'te'
                      ? 'తాగునీటి పైపులైన్ లీకేజీ'
                      : currentLang === 'ta'
                      ? 'குடிநீர் குழாய் கசிவு'
                      : currentLang === 'hi'
                      ? 'पीने के पानी की पाइपलाइन लीकेज'
                      : currentLang === 'mr'
                      ? 'पाण्याची पाईपलाईन गळती'
                      : 'Drinking Water Pipeline Leak'}
                  </option>
                  <option value={strings.otherIssue}>{strings.otherIssue}</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  2. {strings.locationLabel}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    currentLang === 'bn'
                      ? 'যেমন: ওয়ার্ড ১২, প্রধান বাজার, মন্দিরের কাছে'
                      : currentLang === 'te'
                      ? 'ఉదా: వార్డ్ 12, మెయిన్ మార్కెట్, గుడి దగ్గర'
                      : currentLang === 'ta'
                      ? 'உதா: வார்டு 12, மெயின் மார்க்கெட்'
                      : currentLang === 'hi'
                      ? 'उदा. वार्ड १२, मुख्य बाजार, मंदिर के पास'
                      : currentLang === 'mr'
                      ? 'उदा. प्रभाग १२, मुख्य बाजार, मंदिराच्या जवळ'
                      : 'e.g. Ward 12 Main Market near temple'
                  }
                  value={extractedData.location}
                  onChange={(e) => setExtractedData({ ...extractedData, location: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  3. {strings.detailLabel}
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder={
                    currentLang === 'bn'
                      ? 'নাগরিকদের অসুবিধা, দুর্ঘটনার ঝুঁকি বা জরুরি বিবরণ লিখুন...'
                      : currentLang === 'te'
                      ? 'ప్రజలకు కలుగుతున్న ఇబ్బంది, ప్రమాద తీవ్రతను తెలపండి...'
                      : currentLang === 'ta'
                      ? 'பொதுமக்களுக்கு ஏற்படும் சிரமம் மற்றும் ஆபத்தை குறிப்பிடவும்...'
                      : currentLang === 'hi'
                      ? 'नागरिकों को हो रही परेशानी, दुर्घटना का खतरा या अन्य विवरण...'
                      : currentLang === 'mr'
                      ? 'नागरिकांना होणारा त्रास, अपघाताची भीती इत्यादी...'
                      : 'Describe the hazard impact, risk of injury or public distress...'
                  }
                  value={extractedData.detail}
                  onChange={(e) => setExtractedData({ ...extractedData, detail: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-500 hover:to-violet-400 font-black text-sm uppercase tracking-wider text-white shadow-xl shadow-indigo-600/30 transition transform active:scale-95"
              >
                {currentLang === 'hi'
                  ? 'शिकायत दर्ज करें'
                  : currentLang === 'mr'
                  ? 'अर्ज दाखल करा'
                  : currentLang === 'ta'
                  ? 'புகாரை சமர்ப்பிக்கவும்'
                  : currentLang === 'te'
                  ? 'ఫిర్యాదు సమర్పించండి'
                  : currentLang === 'bn'
                  ? 'অভিযোগ জমা দিন'
                  : 'Submit Grievance Document'}
              </button>
            </form>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 3: COMPLAINTS TRACKING, RESOLUTION & ESCALATION CASES */}
        {/* ========================================================= */}
        {portalTab === 'tracking' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-white">{strings.myComplaints}</h2>
                <p className="text-xs text-slate-400">{strings.trackingSubtitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setPortalTab('voice');
                    updateFlow('idle');
                    setTranscript('');
                    setExtractedData({ issue: '', location: '', detail: '', issueType: 'other' });
                    setHasPhotoEvidence(false);
                    setPhotoDataUrl(null);
                    setGpsCoords(null);
                    setActiveComplaint(null);
                    setVoiceStatusText('');
                  }}
                  className="py-1.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-xs text-white flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition transform active:scale-95"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>+ {strings.newComplaint}</span>
                </button>
                <span className="text-xs font-bold text-indigo-400 bg-indigo-500/10 px-3 py-1.5 rounded-xl border border-indigo-500/20">
                  {strings.recordsCount.replace('{count}', complaints.length)}
                </span>
              </div>
            </div>

            {/* List of All Cases */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {complaints.map(localizeComplaint).map((comp) => (
                <div
                  key={comp.id}
                  className="bg-slate-900/90 backdrop-blur-xl rounded-3xl p-5 border border-slate-800 shadow-xl space-y-3.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-black text-indigo-400">
                        {comp.id}
                      </span>
                      <span
                        className={`text-[11px] font-black px-3 py-1 rounded-full ${
                          comp.status === 'Resolved'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : comp.status === 'Escalated'
                            ? 'bg-red-500/20 text-red-300 border border-red-500/30 animate-pulse'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {comp.status === 'Resolved' ? '✓ ' + strings.statusResolved :
                         comp.status === 'Escalated' ? '🚨 ' + strings.statusEscalated : strings.statusFiled}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-white">{comp.issue}</h4>
                      <p className="text-xs text-slate-400 mt-0.5">{comp.location}</p>
                      {comp.photo && (
                        <div className="flex items-center gap-2 mt-2">
                          <img
                            src={comp.photo}
                            alt={strings.evidenceLabel}
                            className="w-12 h-12 object-cover rounded-lg border border-slate-700"
                          />
                          {comp.gps && (
                            <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-indigo-400" />
                              {comp.gps.lat}, {comp.gps.lng}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Progress Lifecycle Stepper */}
                    <div className="pt-2 border-t border-slate-800">
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold mb-1">
                        <span>
                          {currentLang === 'hi' ? 'पंजीकरण' : currentLang === 'mr' ? 'नोंदणी' : currentLang === 'ta' ? 'பதிவு' : currentLang === 'te' ? 'నమోదు' : currentLang === 'bn' ? 'নিবন্ধন' : 'Registered'}
                        </span>
                        <span>
                          {currentLang === 'hi' ? 'स्थल निरीक्षण' : currentLang === 'mr' ? 'प्रत्यक्ष पाहणी' : currentLang === 'ta' ? 'ஆய்வு' : currentLang === 'te' ? 'పరిశీలన' : currentLang === 'bn' ? 'পরিদর্শন' : 'Inspection'}
                        </span>
                        <span>
                          {currentLang === 'hi' ? 'कार्य आदेश' : currentLang === 'mr' ? 'दुरुस्ती आदेश' : currentLang === 'ta' ? 'பணி ஆணை' : currentLang === 'te' ? 'పని ఉత్తర్వులు' : currentLang === 'bn' ? 'কাজের আদেশ' : 'Work Order'}
                        </span>
                        <span>
                          {currentLang === 'hi' ? 'समाधान' : currentLang === 'mr' ? 'निवारण' : currentLang === 'ta' ? 'தீர்வு' : currentLang === 'te' ? 'పరిష్కారం' : currentLang === 'bn' ? 'সমাধান' : 'Resolved'}
                        </span>
                      </div>
                      <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden flex border border-slate-800">
                        <div
                          className={`h-full transition-all duration-500 ${
                            comp.status === 'Resolved'
                              ? 'w-full bg-emerald-500'
                              : comp.status === 'Escalated'
                              ? 'w-3/4 bg-red-500'
                              : 'w-1/4 bg-amber-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Clock className="w-3.5 h-3.5 text-indigo-400" />
                        {strings.daysAgoText.replace('{days}', getDaysElapsed(comp))} ({comp.date})
                      </span>
                      <span className="text-[10px] text-slate-300 bg-slate-950 px-2 py-0.5 rounded-md border border-slate-800">
                        {comp.department}
                      </span>
                    </div>

                    {/* Resolved case evidence */}
                    {comp.status === 'Resolved' && (
                      <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-3 text-xs text-emerald-200 space-y-1">
                        <span className="font-bold flex items-center gap-1.5">
                          <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                          {strings.resolvedOk}
                        </span>
                        <p className="text-[11px] text-slate-300">{strings.resolutionNote}</p>
                      </div>
                    )}

                    {/* Escalated case details */}
                    {comp.status === 'Escalated' && (
                      <div className="bg-red-950/40 border border-red-800/60 rounded-2xl p-3 text-xs space-y-1.5 text-red-200">
                        <div className="font-bold flex items-center gap-1.5 text-red-300">
                          <AlertTriangle className="w-4 h-4 text-red-400" />
                          {strings.escalatedTitle}
                        </div>
                        <ul className="list-disc list-inside text-[11px] space-y-0.5 text-slate-300">
                          <li>
                            {strings.escalatedLine1}
                          </li>
                          <li>
                            {strings.escalatedLine2}
                          </li>
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Actions for Case */}
                  <div className="pt-2 flex items-center gap-2">
                    {comp.status !== 'Resolved' && (
                      <>
                        {comp.status === 'Filed' && (
                          <button
                            onClick={() => handleSimulateFollowUp(comp)}
                            className="flex-1 py-2 px-3 rounded-xl bg-indigo-600/80 hover:bg-indigo-600 text-xs font-bold text-white transition flex items-center justify-center gap-1.5 shadow-md"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{strings.simulate3Weeks}</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleMarkResolved(comp)}
                          className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition flex items-center justify-center gap-1 shadow-md"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{strings.statusResolved}</span>
                        </button>
                      </>
                    )}

                    <button
                      onClick={() => copyToClipboard(comp.localSlip || comp.letter)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                      title={strings.copySlipTitle}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => shareTrackingLink(comp)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                      title={strings.shareLink}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => emailToAuthority(comp)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                      title={strings.emailAuthority}
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {linkToast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-full shadow-2xl">
            ✓ {strings.linkCopied}
          </div>
        )}

        {portalTab === 'dashboard' && (
          <Dashboard
            strings={strings}
            lang={currentLang}
            langCode={currentLangObj.code}
            userComplaints={complaints.map(localizeComplaint)}
            onOpenTracking={() => setPortalTab('tracking')}
            onFileNew={() => setPortalTab('voice')}
          />
        )}

        {/* ========================================================= */}
        {/* TAB 4: OFFICIAL GOVERNMENT REPLY TRANSLATOR */}
        {/* ========================================================= */}
        {portalTab === 'translator' && (
          <div className="max-w-2xl mx-auto bg-slate-900/90 backdrop-blur-xl p-6 md:p-8 rounded-3xl border border-slate-800 shadow-2xl space-y-4">
            <div>
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-400" />
                {strings.pasteReplyTitle}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {strings.translatorSubtitle}
              </p>
            </div>

            <textarea
              rows={4}
              value={replyInput}
              onChange={(e) => setReplyInput(e.target.value)}
              placeholder={strings.translatorPlaceholder}
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-3.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            />

            <button
              onClick={handleTranslateReply}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-500 hover:to-violet-400 font-black text-xs uppercase tracking-wider text-white transition shadow-lg shadow-indigo-600/30"
            >
              {strings.translateBtn}
            </button>

            {translatedReply && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3 mt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400">
                    {strings.translatedReply}
                  </span>
                  <button
                    onClick={() => speakNative(translatedReply)}
                    className="text-xs text-slate-300 hover:text-white flex items-center gap-1 bg-slate-800 px-2.5 py-1 rounded-lg"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-indigo-400" /> {strings.audioReplay}
                  </button>
                </div>
                <p className="text-sm font-bold text-slate-100 leading-relaxed">
                  {translatedReply}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 5: EMERGENCY SOS & STATUTORY HELPLINES */}
        {/* ========================================================= */}
        {portalTab === 'emergency' && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className="bg-red-950/40 border border-red-700/60 rounded-3xl p-6 space-y-3 shadow-xl">
              <div className="flex items-center gap-2 text-red-400 font-black text-lg">
                <Flame className="w-6 h-6 text-red-500 animate-pulse" />
                {strings.emergencySOS}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {strings.emergencyDesc}
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <a
                  href="tel:112"
                  className="flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-black text-sm shadow-lg shadow-red-600/30"
                >
                  <PhoneCall className="w-4 h-4" /> {strings.nationalEmergency}
                </a>
                <a
                  href="tel:108"
                  className="flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-black text-sm shadow-lg shadow-amber-600/30"
                >
                  <PhoneCall className="w-4 h-4" /> {strings.ambulance}
                </a>
              </div>
            </div>

            <div className="bg-slate-900/90 rounded-3xl p-6 border border-slate-800 space-y-2">
              <h3 className="text-sm font-bold text-white">{strings.cpgramsCharterTitle}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {strings.cpgramsCharterDesc}
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
