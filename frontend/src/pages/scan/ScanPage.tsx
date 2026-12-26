import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import * as faceapi from 'face-api.js';
import { Camera, CheckCircle, LogIn, LogOut, AlertTriangle, Loader2, User, Clock, MapPin, ScanFace, ShieldCheck, Bike, Package, ChevronRight, Globe, Sun, Moon, Building, Building2 } from 'lucide-react';
import toast from 'react-hot-toast';

type Language = 'EN' | 'HI' | 'MR';

const TRANSLATIONS = {
  EN: {
    who_are_you: 'Who are you?',
    security_guard: 'Security Guard',
    mark_attendance: 'Mark attendance with Guard ID',
    visitors: 'Visitors & Delivery',
    delivery_boy: 'Delivery Boy',
    enter_guard_id: 'Enter Your Guard ID',
    continue: 'Continue',
    back: 'Back',
    select_gate: 'Select Gate',
    select_wing: 'Select Wing',
    optional: '(optional)',
    select_shift: 'Select Shift',
    overtime_question: 'Is there Overtime?',
    no: 'No',
    yes: 'Yes',
    select_overtime_hours: 'Select Overtime Hours',
    hrs: 'hrs',
    take_photo: 'Take Check-in Photo',
    checkin_photo: 'Check-In Photo',
    checkout_photo: 'Check-Out Photo',
    mark_checkin: 'Mark Check-In',
    mark_checkout: 'Mark Check-Out',
    delivery_checkin: 'Delivery Check-In',
    delivery_company: 'Delivery Company',
    your_name: 'Your Name *',
    phone_number: 'Phone Number *',
    vehicle_number: 'Vehicle Number',
    mark_entry: 'Mark Entry',
    loading: 'Loading...',
    recording_attendance: 'Recording attendance...',
    recording_visit: 'Recording visit...',
    error: 'Error',
    getting_location: 'Getting Location...',
    allow_location: 'Please allow location access if prompted.',
    first_time_setup: 'First Time Face Setup',
    look_camera_register: 'Please look directly at the camera to register your face.',
    register_face: 'Register My Face',
    face_mismatch: 'Face Mismatch',
    face_verification: 'Face Verification',
    verification_failed: 'Verification Failed',
    verify_identity: 'Verify Your Identity',
    face_did_not_match: 'Your face did not match your registered photo.',
    look_camera_verify: 'Look straight at the camera. Press verify when ready.',
    try_again: 'Try Again',
    verify_my_face: 'Verify My Face',
    waiting_for_face: 'Waiting for face...',
    no_face_detected: 'No face detected',
    face_detected: 'Face Detected ✓',
    late_arrival: 'Late Arrival',
    checked_in: 'Checked In!',
    checked_out: 'Checked Out!',
    welcome: 'Welcome!',
    done: 'Done',
    invalid_qr: 'Invalid QR code',
    invalid_or_expired_qr: 'Invalid or expired QR code',
    guard_not_found: 'Guard not found',
    location_not_supported: 'Location services not supported.',
    location_denied: 'Location access denied. Please enable it in browser settings.',
    location_failed: 'Failed to get location. Please check your signal or GPS settings.',
    session_lost: 'Session lost. Please re-enter your Guard ID.',
    no_face_found_reg: 'No face found. Make sure your face is clearly visible.',
    face_registered_success: 'Face registered successfully!',
    failed_register_face: 'Failed to register face.',
    camera_denied: 'Camera access denied.',
    submission_failed: 'Submission failed.',
    name_phone_required: 'Name and phone are required',
    checkin_failed: 'Check-in failed',
    verify_context_lost: 'Verification context lost. Please rescan.',
    face_verified_success: 'Face Verified!',
    no_face_good_lighting: 'No face detected. Ensure good lighting.',
    checkin_photo_header: 'Check-In Photo',
    checkout_photo_header: 'Check-Out Photo',
    checked_in_at: 'Checked in at ',
    checkin_recorded_at: 'Check-in recorded at ',
    attendance_cannot_mark: 'Attendance cannot be marked. If this is a mistake, please try again in better lighting.',
    done_btn: 'Done'
  },
  HI: {
    who_are_you: 'आप कौन हैं?',
    security_guard: 'सुरक्षा रक्षक',
    mark_attendance: 'गार्ड आईडी से हाजिरी लगाएं',
    visitors: 'आगंतुक और डिलीवरी',
    delivery_boy: 'डिलीवरी बॉय',
    enter_guard_id: 'अपना गार्ड आईडी दर्ज करें',
    continue: 'आगे बढ़ें',
    back: 'पीछे',
    select_gate: 'गेट चुनें',
    select_wing: 'विंग चुनें',
    optional: '(वैकल्पिक)',
    select_shift: 'शिफ्ट चुनें',
    overtime_question: 'क्या ओवरटाइम है?',
    no: 'नहीं',
    yes: 'हाँ',
    select_overtime_hours: 'ओवरटाइम घंटे चुनें',
    hrs: 'घंटे',
    take_photo: 'चेक-इन फोटो लें',
    checkin_photo: 'चेक-इन फोटो',
    checkout_photo: 'चेक-आउट फोटो',
    mark_checkin: 'चेक-इन दर्ज करें',
    mark_checkout: 'चेक-आउट दर्ज करें',
    delivery_checkin: 'डिलीवरी चेक-इन',
    delivery_company: 'डिलीवरी कंपनी',
    your_name: 'आपका नाम *',
    phone_number: 'फ़ोन नंबर *',
    vehicle_number: 'वाहन नंबर',
    mark_entry: 'प्रवेश दर्ज करें',
    loading: 'लोड हो रहा है...',
    recording_attendance: 'हाजिरी दर्ज हो रही है...',
    recording_visit: 'प्रवेश दर्ज हो रहा है...',
    error: 'त्रुटि',
    getting_location: 'स्थान प्राप्त कर रहा है...',
    allow_location: 'कृपया स्थान एक्सेस की अनुमति दें।',
    first_time_setup: 'पहली बार चेहरा सेटअप',
    look_camera_register: 'कृपया चेहरा रजिस्टर करने के लिए सीधे कैमरे में देखें।',
    register_face: 'मेरा चेहरा रजिस्टर करें',
    face_mismatch: 'चेहरा मेल नहीं खाया',
    face_verification: 'चेहरा सत्यापन',
    verification_failed: 'सत्यापन विफल',
    verify_identity: 'अपनी पहचान सत्यापित करें',
    face_did_not_match: 'आपका चेहरा पंजीकृत फोटो से मेल नहीं खाता।',
    look_camera_verify: 'सीधे कैमरे में देखें। तैयार होने पर सत्यापित दबाएं।',
    try_again: 'पुनः प्रयास करें',
    verify_my_face: 'मेरा चेहरा सत्यापित करें',
    waiting_for_face: 'चेहरे की प्रतीक्षा है...',
    no_face_detected: 'कोई चेहरा नहीं मिला',
    face_detected: 'चेहरा मिल गया ✓',
    late_arrival: 'देर से आगमन',
    checked_in: 'चेक इन!',
    checked_out: 'चेक आउट!',
    welcome: 'स्वागत है!',
    done: 'हो गया',
    invalid_qr: 'अमान्य क्यूआर कोड',
    invalid_or_expired_qr: 'अमान्य या समाप्त क्यूआर कोड',
    guard_not_found: 'गार्ड नहीं मिला',
    location_not_supported: 'स्थान सेवाएँ समर्थित नहीं हैं।',
    location_denied: 'स्थान पहुँच अस्वीकृत। कृपया ब्राउज़र सेटिंग्स में सक्षम करें।',
    location_failed: 'स्थान प्राप्त करने में विफल। कृपया अपना सिग्नल या जीपीएस जांचें।',
    session_lost: 'सत्र खो गया। कृपया अपना गार्ड आईडी पुनः दर्ज करें।',
    no_face_found_reg: 'चेहरा नहीं मिला। सुनिश्चित करें कि आपका चेहरा स्पष्ट दिखाई दे रहा है।',
    face_registered_success: 'चेहरा सफलतापूर्वक पंजीकृत!',
    failed_register_face: 'चेहरा पंजीकृत करने में विफल।',
    camera_denied: 'कैमरा एक्सेस अस्वीकृत।',
    submission_failed: 'सबमिशन विफल।',
    name_phone_required: 'नाम और फोन आवश्यक हैं',
    checkin_failed: 'चेक-इन विफल',
    verify_context_lost: 'सत्यापन संदर्भ खो गया। कृपया फिर से स्कैन करें।',
    face_verified_success: 'चेहरा सत्यापित!',
    no_face_good_lighting: 'चेहरा नहीं मिला। अच्छी रोशनी सुनिश्चित करें।',
    checkin_photo_header: 'चेक-इन फोटो',
    checkout_photo_header: 'चेक-आउट फोटो',
    checked_in_at: 'चेक इन किया गया: ',
    checkin_recorded_at: 'चेक-इन दर्ज किया गया: ',
    attendance_cannot_mark: 'हाजिरी नहीं लगाई जा सकती। यदि यह कोई त्रुटि है, तो कृपया बेहतर रोशनी में पुनः प्रयास करें।',
    done_btn: 'हो गया'
  },
  MR: {
    who_are_you: 'तुम्ही कोण आहात?',
    security_guard: 'सुरक्षा रक्षक',
    mark_attendance: 'गार्ड आयडीने उपस्थिती नोंदवा',
    visitors: 'भेट देणारे आणि वितरण',
    delivery_boy: 'डिलिव्हरी बॉय',
    enter_guard_id: 'तुमचा गार्ड आयडी प्रविष्ट करा',
    continue: 'पुढे जा',
    back: 'मागे',
    select_gate: 'गेट निवडा',
    select_wing: 'विंग निवडा',
    optional: '(पर्यायी)',
    select_shift: 'शिफ्ट निवडा',
    overtime_question: 'ओव्हरटाइम आहे का?',
    no: 'नाही',
    yes: 'होय',
    select_overtime_hours: 'ओव्हरटाइम तास निवडा',
    hrs: 'तास',
    take_photo: 'चेक-इन फोटो घ्या',
    checkin_photo: 'चेक-इन फोटो',
    checkout_photo: 'चेक-आउट फोटो',
    mark_checkin: 'चेक-इन नोंदवा',
    mark_checkout: 'चेक-आउट नोंदवा',
    delivery_checkin: 'डिलिव्हरी चेक-इन',
    delivery_company: 'डिलिव्हरी कंपनी',
    your_name: 'तुमचे नाव *',
    phone_number: 'फोन नंबर *',
    vehicle_number: 'वाहन क्रमांक',
    mark_entry: 'प्रवेश नोंदवा',
    loading: 'लोड होत आहे...',
    recording_attendance: 'उपस्थिती नोंदवली जात आहे...',
    recording_visit: 'प्रवेश नोंदवला जात आहे...',
    error: 'त्रुटी',
    getting_location: 'स्थान मिळवत आहे...',
    allow_location: 'कृपया स्थान प्रवेशास अनुमती द्या.',
    first_time_setup: 'प्रथमच चेहरा सेटअप',
    look_camera_register: 'तुमचा चेहरा नोंदवण्यासाठी कृपया थेट कॅमेऱ्यात पहा.',
    register_face: 'माझा चेहरा नोंदवा',
    face_mismatch: 'चेहरा जुळत नाही',
    face_verification: 'चेहरा पडताळणी',
    verification_failed: 'पडताळणी अयशस्वी',
    verify_identity: 'तुमची ओळख पडताळा',
    face_did_not_match: 'तुमचा चेहरा नोंदणीकृत फोटोशी जुळला नाही.',
    look_camera_verify: 'कॅमेऱ्याकडे सरळ पहा. तयार झाल्यावर पडताळणी दाबा.',
    try_again: 'पुन्हा प्रयत्न करा',
    verify_my_face: 'माझा चेहरा पडताळा',
    waiting_for_face: 'चेहऱ्याची वाट पाहत आहे...',
    no_face_detected: 'चेहरा सापडला नाही',
    face_detected: 'चेहरा सापडला ✓',
    late_arrival: 'उशिरा आगमन',
    checked_in: 'चेक इन केले!',
    checked_out: 'चेक आउट केले!',
    welcome: 'स्वागत आहे!',
    done: 'पूर्ण',
    invalid_qr: 'अवैध क्यूआर कोड',
    invalid_or_expired_qr: 'अवैध किंवा कालबाह्य क्यूआर कोड',
    guard_not_found: 'गार्ड सापडला नाही',
    location_not_supported: 'स्थान सेवा समर्थित नाहीत.',
    location_denied: 'स्थान प्रवेश नाकारला. कृपया ब्राउझर सेटिंग्जमध्ये ते सक्षम करा.',
    location_failed: 'स्थान मिळविण्यात अयशस्वी. कृपया तुमचे सिग्नल किंवा जीपीएस तपासा.',
    session_lost: 'सत्र गमावले. कृपया तुमचा गार्ड आयडी पुन्हा प्रविष्ट करा.',
    no_face_found_reg: 'चेहरा सापडला नाही. तुमचा चेहरा स्पष्टपणे दिसत असल्याची खात्री करा.',
    face_registered_success: 'चेहरा यशस्वीरित्या नोंदणीकृत!',
    failed_register_face: 'चेहरा नोंदणी करण्यात अयशस्वी.',
    camera_denied: 'कॅमेरा प्रवेश नाकारला.',
    submission_failed: 'सबमिशन अयशस्वी.',
    name_phone_required: 'नाव आणि फोन आवश्यक आहेत',
    checkin_failed: 'चेक-इन अयशस्वी',
    verify_context_lost: 'पडताळणी संदर्भ गमावला. कृपया पुन्हा स्कॅन करा.',
    face_verified_success: 'चेहरा पडताळला!',
    no_face_good_lighting: 'चेहरा सापडला नाही. चांगली प्रकाशव्यवस्था सुनिश्चित करा.',
    checkin_photo_header: 'चेक-इन फोटो',
    checkout_photo_header: 'चेक-आउट फोटो',
    checked_in_at: 'चेक इन केले: ',
    checkin_recorded_at: 'चेक-इन नोंदवले: ',
    attendance_cannot_mark: 'उपस्थिती नोंदवता येत नाही. ही चूक असल्यास, कृपया चांगल्या प्रकाशात पुन्हा प्रयत्न करा.',
    done_btn: 'पूर्ण'
  }
};


const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';
const scanHttp = axios.create({ baseURL: API, timeout: 25000 });

// Automatically retry transient 502/503/504 or network blips on safe/idempotent scan endpoints
scanHttp.interceptors.response.use(undefined, async (error) => {
  const cfg = error.config as (typeof error.config & { _retryCount?: number }) | undefined;
  const status = error.response?.status;
  const isTransient = !error.response || status === 502 || status === 503 || status === 504;
  const url = String(cfg?.url || '');
  const isSafeRetry = cfg?.method === 'get' || url.includes('/scan/lookup');

  if (cfg && isTransient && isSafeRetry && (cfg._retryCount ?? 0) < 2) {
    cfg._retryCount = (cfg._retryCount ?? 0) + 1;
    const delayMs = 350 * cfg._retryCount + Math.floor(Math.random() * 250);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return scanHttp(cfg);
  }
  return Promise.reject(error);
});
const MODELS_PATH = '/models';
const FACE_MATCH_THRESHOLD = 0.45;

const DELIVERY_COMPANIES = ['Zomato', 'Swiggy', 'Amazon', 'Flipkart', 'DTDC', 'BlueDart', 'FedEx', 'Meesho', 'Other'] as const;
const COMPANY_COLORS: Record<string, string> = {
  Zomato: '#e23744',
  Swiggy: '#fc8019',
  Amazon: '#ff9900',
  Flipkart: '#2874f0',
  Other: '#64748b',
};

interface GateInfo {
  gate: { id: string; name: string };
  society: { id: string; name: string; address: string; wings: string[]; gates: string[]; latitude: number; longitude: number; geofence_radius: number };
  shifts: { id: string; name: string; start_time: string; end_time: string }[];
  agency?: { logo_url: string | null; name: string | null; banner_url?: string | null; footer_url?: string | null; background_url?: string | null };
}

interface WatchmanInfo {
  id: string;
  full_name: string;
  employee_id: string;
  wing?: string;
  face_registered: boolean;
  face_descriptor: number[] | null;
}

type Step = 'loading' | 'error' | 'mode_select' | 'enter_id' | 'get_gps' | 'face_registration' | 'face_verification' | 'select_location' | 'select_shift' | 'take_photo' | 'submitting' | 'success'
  | 'delivery_form' | 'delivery_submitting' | 'delivery_success';

export default function ScanPage() {
  const { token } = useParams<{ token: string }>();
  const [gateInfo, setGateInfo] = useState<GateInfo | null>(null);
  const [watchman, setWatchman] = useState<WatchmanInfo | null>(null);
  const [existingRecord, setExistingRecord] = useState<any>(null);
  const [mode, setMode] = useState<'checkin' | 'checkout'>('checkin');
  const [step, setStep] = useState<Step>('loading');
  const [lang, setLang] = useState<Language>('EN');
  const t = TRANSLATIONS[lang];
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [selectedShiftId, setSelectedShiftId] = useState('');
  const [gpsData, setGpsData] = useState<GeolocationCoordinates | null>(null);
  const [faceVerified, setFaceVerified] = useState<boolean | null>(null);
  const [faceMatchScore, setFaceMatchScore] = useState<number | null>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [selectedGate, setSelectedGate] = useState('');
  const [selectedWing, setSelectedWing] = useState('');
  const [hasOvertime, setHasOvertime] = useState(false);
  const [overtimeHours, setOvertimeHours] = useState(2);

  const [deliveryForm, setDeliveryForm] = useState({
    visitor_name: '',
    visitor_phone: '',
    vehicle_number: '',
    delivery_company: 'Zomato' as typeof DELIVERY_COMPANIES[number],
    other_company: '',
  });
  const [deliveryResult, setDeliveryResult] = useState<any>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectionIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const verifyWatchmanRef = useRef<{ wm: WatchmanInfo; detectedMode: 'checkin' | 'checkout' } | null>(null);

  useEffect(() => {
    if (!token) { setStep('error'); setErrorMsg(t.invalid_qr); return; }

    scanHttp.get(`/scan/${token}`)
      .then(r => {
        setGateInfo(r.data.data);
        const modeParam = new URLSearchParams(window.location.search).get('mode');
        if (modeParam === 'delivery') setStep('delivery_form');
        else setStep('enter_id');
      })
      .catch(e => { setStep('error'); setErrorMsg(e.response?.data?.message || t.invalid_or_expired_qr); });

    async function loadModels() {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_PATH),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS_PATH),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_PATH),
        ]);
        setModelsLoaded(true);
      } catch (err) { console.error('Face models failed to load:', err); }
    }
    loadModels();
    return () => stopCamera();
  }, [token]);

  const videoCallbackRef = useCallback((el: HTMLVideoElement | null) => {
    (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
    if (el && streamRef.current) el.srcObject = streamRef.current;
  }, []);

  async function handleLookup() {
    if (!employeeId.trim()) return;
    setHasOvertime(false);
    setOvertimeHours(2);
    setStep('loading');
    try {
      const r = await scanHttp.post('/scan/lookup', { employee_id: employeeId.trim(), gate_token: token });
      const { watchman: wm, existing_record, mode: detectedMode } = r.data.data;
      setWatchman(wm); setExistingRecord(existing_record); setMode(detectedMode);
      verifyWatchmanRef.current = { wm, detectedMode };
      if (!wm.face_registered) { await startCamera(); setStep('face_registration'); startRegistrationDetection(); }
      else requestGPS(wm, detectedMode);
    } catch (e: any) { setStep('enter_id'); setErrorMsg(e.response?.data?.message || t.guard_not_found); }
  }

  function requestGPS(wm: WatchmanInfo, detectedMode: 'checkin' | 'checkout') {
    setStep('get_gps');
    if (!navigator.geolocation) { toast.error(t.location_not_supported); setStep('enter_id'); return; }
    
    const successCallback = (pos: GeolocationPosition) => {
      setGpsData(pos.coords);
      startFaceVerificationFlow(wm, detectedMode);
    };

    const fallbackToLowAccuracy = () => {
      navigator.geolocation.getCurrentPosition(
        successCallback,
        (err) => {
          console.error("GPS Fallback Error:", err);
          if (err.code === 1) {
            toast.error(t.location_denied);
          } else {
            toast.error(t.location_failed);
          }
          setStep('enter_id');
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
      );
    };

    navigator.geolocation.getCurrentPosition(
      successCallback,
      (err) => {
        console.error("GPS High Accuracy Error:", err);
        if (err.code === 1) {
          toast.error(t.location_denied);
          setStep('enter_id');
        } else {
          // If high accuracy fails (Timeout or Unavailable), try low accuracy
          fallbackToLowAccuracy();
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  }

  async function startFaceVerificationFlow(wm: WatchmanInfo, detectedMode: 'checkin' | 'checkout') {
    await startCamera(); setStep('face_verification');
    detectionIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      const d = await faceapi.detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 })).withFaceLandmarks(true);
      setFaceDetected(!!d);
    }, 400);
    verifyWatchmanRef.current = { wm, detectedMode };
  }

  function startRegistrationDetection() {
    detectionIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      const d = await faceapi.detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 }));
      setFaceDetected(!!d);
    }, 300);
  }

  async function registerFace() {
    if (!videoRef.current) return;
    const regCtx = verifyWatchmanRef.current;
    if (!regCtx) { toast.error(t.session_lost); return; }
    setStep('loading');
    if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);
    try {
      const detection = await faceapi.detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 })).withFaceLandmarks(true).withFaceDescriptor();
      if (!detection) { toast.error(t.no_face_found_reg); setStep('face_registration'); startRegistrationDetection(); return; }
      await scanHttp.post('/scan/register-face', { employee_id: employeeId.trim(), gate_token: token, face_descriptor: Array.from(detection.descriptor) });
      toast.success(t.face_registered_success);
      const updatedWm: WatchmanInfo = { ...regCtx.wm, face_registered: true, face_descriptor: Array.from(detection.descriptor) };
      setWatchman(updatedWm); stopCamera();
      verifyWatchmanRef.current = { wm: updatedWm, detectedMode: regCtx.detectedMode };
      requestGPS(updatedWm, regCtx.detectedMode);
    } catch (e: any) { toast.error(e.response?.data?.message || t.failed_register_face); setStep('face_registration'); startRegistrationDetection(); }
  }

  async function startCamera() {
    if (streamRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      streamRef.current = stream;
    } catch { toast.error(t.camera_denied); }
  }

  function stopCamera() {
    if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
  }

  function capturePhoto() {
    if (!videoRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d')!;
    const vw = videoRef.current.videoWidth || 640;
    const vh = videoRef.current.videoHeight || 480;
    // Cap width to 640px for fast 3G uploads & low storage without losing verification clarity
    const scale = Math.min(1, 640 / vw);
    canvasRef.current.width = Math.round(vw * scale);
    canvasRef.current.height = Math.round(vh * scale);
    ctx.drawImage(videoRef.current, 0, 0, canvasRef.current.width, canvasRef.current.height);
    const now = new Date();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, canvasRef.current.height - 34, canvasRef.current.width, 34);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px Inter, sans-serif';
    ctx.fillText(`${now.toLocaleDateString('en-IN')} ${now.toLocaleTimeString('en-IN')}`, 10, canvasRef.current.height - 12);
    const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.78);
    stopCamera(); setStep('submitting'); handleSubmit(dataUrl);
  }

  async function handleSubmit(photoUrl: string) {
    try {
      const endpoint = mode === 'checkin' ? '/scan/checkin' : '/scan/checkout';
      const body: any = { employee_id: employeeId.trim(), gate_token: token, selfie_url: photoUrl, latitude: gpsData?.latitude, longitude: gpsData?.longitude, gps_accuracy: gpsData?.accuracy, face_verified: faceVerified, face_match_score: faceMatchScore };
      if (mode === 'checkin') {
        body.shift_id = selectedShiftId;
        if (selectedGate) body.selected_gate = selectedGate;
        if (selectedWing) body.selected_wing = selectedWing;
      } else {
        body.has_overtime = hasOvertime;
        body.overtime_hours = hasOvertime ? overtimeHours : 0;
      }
      const r = await scanHttp.post(endpoint, body);
      setSuccessMsg(r.data.message); setStep('success');
    } catch (e: any) { toast.error(e.response?.data?.message || (e.code === 'ECONNABORTED' ? 'Request timed out. Please retry.' : t.submission_failed)); setStep('take_photo'); startCamera(); }
  }

  async function handleDeliveryCheckin() {
    const { visitor_name, visitor_phone, delivery_company, other_company } = deliveryForm;
    if (!visitor_name.trim() || !visitor_phone.trim()) { toast.error(t.name_phone_required); return; }
    setStep('delivery_submitting');
    try {
      const finalCompany = delivery_company === 'Other' && other_company.trim() ? other_company.trim() : delivery_company;
      const r = await axios.post(`${API}/delivery/checkin`, {
        gate_token: token,
        visitor_name: visitor_name.trim(),
        visitor_phone: visitor_phone.trim(),
        vehicle_number: deliveryForm.vehicle_number.trim() || undefined,
        delivery_company: finalCompany,
      });
      setDeliveryResult(r.data.data); setStep('delivery_success');
    } catch (e: any) { toast.error(e.response?.data?.message || t.checkin_failed); setStep('delivery_form'); }
  }

  const currentTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  return (
    <div className="flex flex-col font-sans relative h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#e6f0fa]">
      {/* ── Full Screen Background ── */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        {gateInfo?.agency?.background_url ? (
          <img src={gateInfo.agency.background_url} alt="Background" className="w-full h-full object-cover object-center" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-blue-900 via-blue-800 to-blue-700" />
        )}
      </div>

      {/* Main Content wrapper */}
      <div className="relative z-10 flex flex-col h-full max-h-[100dvh] overflow-hidden justify-between px-4 py-2 sm:py-3">
        {/* ── Brand header: Logo + Society info ── */}
        <div className="shrink-0 w-full flex flex-col relative">
          
          {/* Language + Time at top */}
          <div className="flex items-center justify-between mb-1">
            <button
              onClick={() => setLang(l => l === 'EN' ? 'HI' : l === 'HI' ? 'MR' : 'EN')}
              className="flex items-center gap-1.5 bg-white/90 px-3 py-1.5 rounded-full shadow-xs border border-white/60 text-[#1a2a5e] font-bold text-xs"
            >
              <Globe className="w-3.5 h-3.5 text-[#3b5bdb]" />
              <span>{lang === 'EN' ? 'EN' : lang === 'HI' ? 'HI' : 'MR'}</span>
            </button>
            <div className="text-white text-xs font-bold flex items-center gap-1.5 bg-[#1a2a5e]/60 px-3 py-1.5 rounded-full backdrop-blur-sm shadow-xs border border-white/20">
              <Clock className="w-3.5 h-3.5 text-white/90" /> {currentTime}
            </div>
          </div>

          {/* Logo centered */}
          <div className="flex items-center justify-center py-1">
            {gateInfo?.agency?.logo_url ? (
              <img
                src={gateInfo.agency.logo_url}
                alt="Agency Logo"
                className="object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.2)] h-[9.5vh] max-h-[85px] min-h-[64px]"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center border-2 border-white/40 shadow-lg">
                <ShieldCheck className="w-8 h-8 text-white" />
              </div>
            )}
          </div>

          {/* Text info below the logo */}
          <div className="text-center">
            {gateInfo?.agency?.name && (
              <p className="text-[#1a2a5e] text-[20px] sm:text-[22px] font-black tracking-wide leading-tight mb-0.5">
                {gateInfo.agency.name}
              </p>
            )}
            {gateInfo && step !== 'error' && (
              <>
                <h1 className="text-[#1a2a5e] text-2xl font-black leading-tight mb-0.5">{gateInfo.society.name}</h1>
                <p className="text-[#4a5580] text-xs font-semibold leading-tight flex items-center justify-center gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="line-clamp-1">{gateInfo.society.address}</span>
                </p>
              </>
            )}
          </div>
        </div>

      {/* ── Content area fills remaining height ── */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-2 flex flex-col justify-center">
        <div className="w-full max-w-sm mx-auto my-auto">

          {(step === 'loading' || step === 'submitting' || step === 'delivery_submitting') && (
            <div className="text-center py-10">
              <Loader2 className="w-8 h-8 text-brand-500 animate-spin mx-auto" />
              <p className="text-slate-500 mt-3 font-medium text-sm">
                {step === 'delivery_submitting' ? t.recording_visit : step === 'submitting' ? t.recording_attendance : t.loading}
              </p>
            </div>
          )}

          {step === 'error' && (
            <div className="text-center py-10">
              <AlertTriangle className="w-10 h-10 text-danger-400 mx-auto mb-2" />
              <h2 className="text-danger-400 text-base font-bold">{t.error}</h2>
              <p className="text-slate-500 text-xs mt-1">{errorMsg}</p>
            </div>
          )}

          {step === 'enter_id' && (
            <div className="pt-1">
              <div className="bg-white/92 backdrop-blur-xl border border-white/70 rounded-[1.5rem] px-5 pt-4 pb-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.08)] text-center">
                {/* Person icon */}
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center mx-auto mb-2">
                  <User className="w-5 h-5 text-blue-500" />
                </div>
                <h2 className="text-[#1a2a5e] text-[18px] font-black tracking-tight mb-0.5">{t.enter_guard_id}</h2>
                <p className="text-[#4a5580] text-[11px] font-medium mb-3 leading-snug px-2">Use the Guard ID provided by your supervisor to continue.</p>
                {errorMsg && <div className="bg-red-50 text-red-500 text-xs p-2.5 rounded-xl mb-2.5">{errorMsg}</div>}
                
                {/* Input with ID icon */}
                <div className="relative mb-3">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2">
                    <svg className="w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><rect x="2" y="5" width="20" height="14" rx="2" strokeWidth="1.5"/><path d="M8 10h8M8 14h4" strokeWidth="1.5" strokeLinecap="round"/></svg>
                  </div>
                  <input
                    type="text"
                    placeholder="E.g. EMP001"
                    value={employeeId}
                    onChange={e => { setEmployeeId(e.target.value.toUpperCase()); setErrorMsg(''); }}
                    onKeyDown={e => e.key === 'Enter' && handleLookup()}
                    autoFocus
                    className="w-full py-3 pl-10 pr-3.5 rounded-xl border border-gray-200 bg-white text-[#1a2a5e] text-[14px] font-bold tracking-[0.15em] focus:border-blue-400 focus:ring-4 focus:ring-blue-100 outline-none transition-all placeholder-gray-400 uppercase shadow-xs"
                  />
                </div>
                
                {/* Continue button — solid blue */}
                <button
                  onClick={handleLookup}
                  disabled={!employeeId.trim()}
                  className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-all text-[15px] mb-3.5 ${
                    employeeId.trim()
                      ? 'bg-[#1a3db5] hover:bg-[#1530a0] text-white shadow-md'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {t.continue} <ChevronRight className="w-4 h-4" />
                </button>
                
                {/* 3 feature icons */}
                <div className="flex items-center justify-around border-t border-gray-100 pt-2.5">
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4 text-blue-600" />
                    </div>
                    <span className="text-[9px] text-[#4a5580] font-semibold text-center leading-tight">Secure<br />Attendance</span>
                  </div>
                  <div className="w-px h-8 bg-gray-100" />
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <svg className="w-4 h-4 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" /></svg>
                    </div>
                    <span className="text-[9px] text-[#4a5580] font-semibold text-center leading-tight">Trained<br />Personnel</span>
                  </div>
                  <div className="w-px h-8 bg-gray-100" />
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <svg className="w-4 h-4 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                    </div>
                    <span className="text-[9px] text-[#4a5580] font-semibold text-center leading-tight">Trusted<br />Service</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 'get_gps' && (
            <div className="text-center py-10">
              <MapPin className="w-10 h-10 text-brand-500 mx-auto mb-3 animate-bounce" />
              <h2 className="text-[#1a2a5e] text-base font-bold">{t.getting_location}</h2>
              <p className="text-[#4a5580] text-xs mt-1">{t.allow_location}</p>
            </div>
          )}

          {step === 'face_registration' && (
            <div className="space-y-2 pt-1">
              <div className="text-center">
                <div className="flex items-center justify-center gap-1.5 mb-0.5">
                  <ShieldCheck className="w-4 h-4 text-[#1a2a5e]" />
                  <h2 className="text-[#1a2a5e] text-base font-bold">{t.first_time_setup}</h2>
                </div>
                <p className="text-[#4a5580] text-xs">{t.look_camera_register}</p>
              </div>
              <div className={`h-[36vh] min-h-[240px] max-h-[320px] aspect-[3/4] mx-auto rounded-xl overflow-hidden relative border-2 ${faceDetected ? 'border-success-500 shadow-md shadow-success-500/20' : 'border-white/50'}`}>
                <video ref={videoCallbackRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                {!faceDetected && <div className="absolute inset-0 flex items-center justify-center bg-black/40"><p className="text-white font-medium bg-black/60 px-2.5 py-0.5 rounded-full text-xs backdrop-blur-sm">{t.no_face_detected}</p></div>}
              </div>
              <button onClick={registerFace} disabled={!modelsLoaded || !faceDetected} className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 text-white shadow-md transition-all text-sm sm:text-base ${faceDetected ? 'bg-[#16a34a] hover:bg-[#15803d]' : 'bg-[#16a34a]/40 text-white/60 cursor-not-allowed border border-green-500/20'}`}>
                <ScanFace className="w-4 h-4" /> {t.register_face}
              </button>
            </div>
          )}

          {step === 'face_verification' && (
            <div className="space-y-2 pt-0.5">
              <div className="text-center">
                <div className="bg-[#ede9fe]/90 text-[#4f46e5] border border-[#c7d2fe]/60 mx-auto inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold tracking-wide mb-1 shadow-xs">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {faceVerified === false ? t.face_mismatch : t.face_verification}
                </div>
                <h2 className="text-[#0f172a] text-[22px] sm:text-[24px] font-black tracking-tight leading-tight mb-0.5">{faceVerified === false ? t.verification_failed : t.verify_identity}</h2>
                <p className="text-[#475569] text-xs sm:text-[13px] font-medium leading-tight">{faceVerified === false ? t.face_did_not_match : t.look_camera_verify}</p>
              </div>
              {faceVerified === false ? (
                <div className="bg-danger-500/10 border border-danger-500/30 rounded-xl p-4 flex flex-col items-center gap-2">
                  <div className="w-10 h-10 rounded-full bg-danger-500/20 border-2 border-danger-500 flex items-center justify-center"><AlertTriangle className="w-5 h-5 text-danger-400" /></div>
                  <p className="text-danger-500 font-bold text-sm">{t.face_mismatch} ✕</p>
                  <p className="text-[#4a5580] text-xs text-center">{t.attendance_cannot_mark}</p>
                  <button onClick={() => { const ctx = verifyWatchmanRef.current; if (!ctx) return; setFaceVerified(null); startFaceVerificationFlow(ctx.wm, ctx.detectedMode); }} className="w-full py-3.5 rounded-2xl font-bold bg-danger-600 hover:bg-danger-500 text-white shadow-md transition-all text-sm">{t.try_again}</button>
                </div>
              ) : (
                <>
                  <div className="h-[38vh] min-h-[260px] max-h-[340px] aspect-[3/4] mx-auto rounded-[2rem] overflow-hidden bg-[#0a1128] relative border-[3.5px] border-[#121c3b] shadow-2xl">
                    <video ref={videoCallbackRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                    <div className="absolute inset-0 pointer-events-none p-3.5">
                      <div className="w-full h-full border-[2px] border-brand-500/30 rounded-[1.6rem] relative">
                        <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-brand-500 rounded-tl-[1.6rem] -mt-0.5 -ml-0.5"></div>
                        <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-brand-500 rounded-tr-[1.6rem] -mt-0.5 -mr-0.5"></div>
                        <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-brand-500 rounded-bl-[1.6rem] -mb-0.5 -ml-0.5"></div>
                        <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-brand-500 rounded-br-[1.6rem] -mb-0.5 -mr-0.5"></div>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className={`w-[70%] h-[78%] rounded-[50%] border-2 transition-colors duration-300 ${faceDetected ? 'border-brand-400/80 shadow-[0_0_15px_rgba(59,130,246,0.3)]' : 'border-white/10'}`} />
                        </div>
                      </div>
                    </div>
                    {faceDetected && (
                      <div className="absolute bottom-2 left-0 right-0 flex justify-center">
                        <span className="bg-success-500 text-white text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1.5 shadow-lg"><CheckCircle className="w-3.5 h-3.5" /> Face Detected ✓</span>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={async () => {
                      if (!videoRef.current) return;
                      const ctx = verifyWatchmanRef.current;
                      if (!ctx) { toast.error(t.verify_context_lost); return; }
                      setFaceVerified(null);
                      const detection = await faceapi.detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 })).withFaceLandmarks(true).withFaceDescriptor();
                      if (detection && ctx.wm.face_descriptor) {
                        const stored = new Float32Array(ctx.wm.face_descriptor);
                        const distance = faceapi.euclideanDistance(Array.from(stored), Array.from(detection.descriptor));
                        if (distance < FACE_MATCH_THRESHOLD) {
                          if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);
                          setFaceVerified(true); setFaceMatchScore(distance);
                          toast.success(t.face_verified_success);
                          if (ctx.detectedMode === 'checkin') { stopCamera(); setStep('select_shift'); }
                          else setStep('take_photo');
                        } else { setFaceVerified(false); }
                      } else { toast.error(t.no_face_good_lighting); }
                    }}
                    disabled={!faceDetected}
                    className={`w-full py-3.5 px-6 rounded-2xl font-black flex items-center justify-center gap-2.5 transition-all text-[15px] sm:text-base shadow-xl ${
                      faceDetected
                        ? 'bg-[#16a34a] hover:bg-[#15803d] text-white shadow-lg shadow-green-600/30 active:scale-[0.98]'
                        : 'bg-[#16a34a]/40 text-white/70 cursor-not-allowed border border-green-500/20'
                    }`}
                  >
                    <ScanFace className="w-5 h-5 text-white" /> {faceDetected ? t.verify_my_face : t.waiting_for_face}
                  </button>
                </>
              )}
            </div>
          )}

          {step === 'select_shift' && watchman && (
            <div className="pt-1 pb-1">
              <div className="bg-white/95 backdrop-blur-2xl border border-white rounded-[1.25rem] p-3 shadow-[0_8px_30px_rgba(0,0,0,0.12)]">
                
                {/* Watchman identity card */}
                <div className="bg-white border border-gray-100 rounded-lg p-2 shadow-xs flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-blue-50 flex items-center justify-center shrink-0 border border-blue-100">
                      <User className="w-3.5 h-3.5 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-[#1a2a5e] font-black text-xs leading-tight tracking-tight">{watchman.full_name}</p>
                      <p className="text-[#4a5580] font-medium text-[9px] leading-tight">ID: {watchman.employee_id}</p>
                    </div>
                  </div>
                  <div className="bg-green-50 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1 border border-green-100">
                    <CheckCircle className="w-3 h-3" />
                    <span className="text-[9px] font-bold">Verified</span>
                  </div>
                </div>

                {/* Gates Section */}
                {gateInfo?.society.gates && gateInfo.society.gates.length > 0 && (
                  <div className="mb-2">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Building2 className="w-3.5 h-3.5 text-[#1a2a5e]" />
                      <label className="text-[#1a2a5e] text-xs font-bold block leading-tight">
                        {t.select_gate}
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {gateInfo.society.gates.map(g => {
                        const active = selectedGate === g;
                        return (
                          <button key={g} onClick={() => setSelectedGate(selectedGate === g ? '' : g)}
                            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border transition-all text-left ${active ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-blue-200'}`}>
                            <div className={`w-3 h-3 rounded-full border-2 flex items-center justify-center shrink-0 ${active ? 'border-blue-500' : 'border-gray-300'}`}>
                              {active && <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                            </div>
                            <Building2 className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-600' : 'text-[#1a2a5e]'}`} />
                            <span className={`text-[11px] font-bold line-clamp-1 ${active ? 'text-blue-900' : 'text-[#1a2a5e]'}`}>{g}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Wings Section */}
                {gateInfo?.society.wings && gateInfo.society.wings.length > 0 && (
                  <div className="mb-2">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Building className="w-3.5 h-3.5 text-[#1a2a5e]" />
                      <label className="text-[#1a2a5e] text-xs font-bold block leading-tight">
                        {t.select_wing}
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {gateInfo.society.wings.map(w => {
                        const active = selectedWing === w;
                        return (
                          <button key={w} onClick={() => setSelectedWing(selectedWing === w ? '' : w)}
                            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border transition-all text-left ${active ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-blue-200'}`}>
                            <div className={`w-3 h-3 rounded-full border-2 flex items-center justify-center shrink-0 ${active ? 'border-blue-500' : 'border-gray-300'}`}>
                              {active && <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                            </div>
                            <span className={`text-[11px] font-bold line-clamp-1 ${active ? 'text-blue-900' : 'text-[#1a2a5e]'}`}>{w} Wing</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Shifts Section */}
                <div className="mb-2">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Clock className="w-3.5 h-3.5 text-[#1a2a5e]" />
                    <label className="text-[#1a2a5e] text-xs font-bold block leading-tight">{t.select_shift}</label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {gateInfo?.shifts.map(s => {
                      const active = selectedShiftId === s.id;
                      const isDay = s.name.toLowerCase().includes('day') || parseInt(s.start_time.split(':')[0]) >= 6 && parseInt(s.start_time.split(':')[0]) < 18;
                      const activeColors = isDay 
                        ? 'border-amber-400 bg-amber-50' 
                        : 'border-[#1a2a5e] bg-slate-50';
                      const radioColor = isDay ? 'border-amber-500 bg-amber-500' : 'border-[#1a2a5e] bg-[#1a2a5e]';
                      const textColor = isDay ? 'text-amber-900' : 'text-[#1a2a5e]';
                      const iconColor = isDay ? 'text-amber-500' : 'text-[#1a2a5e]';
                      
                      return (
                        <button key={s.id} onClick={() => setSelectedShiftId(s.id)}
                          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border transition-all text-left ${active ? activeColors : 'border-gray-200 bg-white hover:border-gray-300'}`}>
                          <div className={`w-3 h-3 rounded-full border-2 flex items-center justify-center shrink-0 ${active ? radioColor.split(' ')[0] : 'border-gray-300'}`}>
                            {active && <div className={`w-1.5 h-1.5 rounded-full ${radioColor.split(' ')[1]}`} />}
                          </div>
                          {isDay ? <Sun className={`w-4 h-4 shrink-0 ${active ? iconColor : 'text-amber-500'}`} /> : <Moon className={`w-4 h-4 shrink-0 ${active ? iconColor : 'text-[#1a2a5e]'}`} />}
                          <div>
                            <span className={`block text-[11px] font-bold leading-tight ${active ? textColor : 'text-[#1a2a5e]'}`}>{s.name}</span>
                            <span className={`block text-[8px] font-medium leading-tight mt-0.5 ${active ? textColor : 'text-[#4a5580]'}`}>{s.start_time}&ndash;{s.end_time}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-0.5">
                  <button
                    onClick={async () => { await startCamera(); setStep('take_photo'); }}
                    disabled={(() => {
                      if (!selectedShiftId) return true;
                      const hasGates = !!(gateInfo?.society.gates && gateInfo.society.gates.length > 0);
                      const hasWings = !!(gateInfo?.society.wings && gateInfo.society.wings.length > 0);
                      // If only gates, gate is required
                      if (hasGates && !hasWings) return !selectedGate;
                      // If only wings, wing is required
                      if (hasWings && !hasGates) return !selectedWing;
                      // If both, at least one must be selected
                      if (hasGates && hasWings) return !selectedGate && !selectedWing;
                      return false;
                    })()}
                    className={`w-full py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 transition-all text-sm ${(
                      (() => {
                        if (!selectedShiftId) return false;
                        const hasGates = !!(gateInfo?.society.gates && gateInfo.society.gates.length > 0);
                        const hasWings = !!(gateInfo?.society.wings && gateInfo.society.wings.length > 0);
                        if (hasGates && !hasWings) return !!selectedGate;
                        if (hasWings && !hasGates) return !!selectedWing;
                        if (hasGates && hasWings) return !!(selectedGate || selectedWing);
                        return true;
                      })()
                    ) ? 'bg-[#0b5cda] hover:bg-[#094bb8] text-white shadow-md' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}>
                    <Camera className="w-3.5 h-3.5" /> {t.take_photo} <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'take_photo' && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-center gap-2">
                {mode === 'checkin' ? <LogIn className="w-4 h-4 text-success-600" /> : <LogOut className="w-4 h-4 text-warning-600" />}
                <h2 className="text-[#1a2a5e] text-base font-bold">{mode === 'checkin' ? t.checkin_photo_header : t.checkout_photo_header}</h2>
              </div>
              {mode === 'checkout' && existingRecord && (
                <div className="bg-warning-500/10 border border-warning-500/20 rounded-lg p-2 text-warning-700 text-xs text-center">
                  {t.checked_in_at}{new Date(existingRecord.check_in_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
                </div>
              )}
              <div className={`${mode === 'checkout' ? 'h-[30vh] min-h-[200px] max-h-[260px]' : 'h-[36vh] min-h-[240px] max-h-[320px]'} aspect-[3/4] mx-auto rounded-xl overflow-hidden bg-slate-900 relative border-2 border-white/70 shadow-lg`}>
                <video ref={videoCallbackRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
              </div>
              <canvas ref={canvasRef} className="hidden" />
              {mode === 'checkout' && (
                <div className="bg-white/95 backdrop-blur-xl border border-white rounded-xl p-2.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[#1a2a5e] text-xs font-bold flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-emerald-600" />
                      {t.overtime_question}
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setHasOvertime(false)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                          !hasOvertime
                            ? 'border-[#1a2a5e] bg-[#1a2a5e] text-white'
                            : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                        }`}
                      >
                        {t.no}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHasOvertime(true);
                          if (!overtimeHours || overtimeHours < 1) setOvertimeHours(2);
                        }}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                          hasOvertime
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-gray-200 bg-white text-gray-600 hover:border-emerald-300'
                        }`}
                      >
                        {t.yes}
                      </button>
                    </div>
                  </div>

                  {hasOvertime && (
                    <div className="mt-2 bg-emerald-50 border border-emerald-200 rounded-xl p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-emerald-900">
                          {t.select_overtime_hours}
                        </span>
                        <span className="text-[10px] font-black text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                          {overtimeHours} {t.hrs}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {[1, 2, 3, 4, 6, 8].map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setOvertimeHours(h)}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all ${
                              overtimeHours === h
                                ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                : 'bg-white border-emerald-200 text-emerald-900 hover:border-emerald-400'
                            }`}
                          >
                            {h}h
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={24}
                          value={overtimeHours}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(24, parseInt(e.target.value) || 1));
                            setOvertimeHours(v);
                          }}
                          className="w-12 ml-auto py-0.5 px-1.5 text-center rounded-md border border-emerald-300 bg-white text-[#1a2a5e] text-xs font-bold focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
              <button onClick={capturePhoto} className={`w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 text-white shadow-md transition-all text-sm sm:text-base ${mode === 'checkin' ? 'bg-[#16a34a] hover:bg-[#15803d]' : 'bg-warning-600 hover:bg-warning-500'}`}>
                {mode === 'checkin' ? <><LogIn className="w-4 h-4" /> {t.mark_checkin}</> : <><LogOut className="w-4 h-4" /> {t.mark_checkout}</>}
              </button>
            </div>
          )}

          {step === 'success' && (
            <div className="text-center py-10">
              <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3 ${successMsg.includes('LATE') ? 'bg-warning-500/10 text-warning-500' : 'bg-success-500/10 text-success-500'}`}>
                <CheckCircle className="w-8 h-8" />
              </div>
              <h2 className="text-[#1a2a5e] text-xl font-bold mb-1">{successMsg.includes('LATE') ? t.late_arrival : mode === 'checkin' ? t.checked_in : t.checked_out}</h2>
              <p className="text-[#4a5580] text-xs leading-relaxed">{successMsg}</p>
            </div>
          )}

          {step === 'delivery_form' && (
            <div className="pt-1">
              <div className="bg-white/92 backdrop-blur-xl border border-white/70 rounded-[1.25rem] p-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.08)] space-y-2.5">
                <div className="flex items-center gap-2 mb-0.5">
                  <div className="w-7 h-7 rounded-full bg-orange-100 flex items-center justify-center shrink-0">
                    <Bike className="w-4 h-4 text-orange-600" />
                  </div>
                  <h2 className="text-[#1a2a5e] text-base font-black tracking-tight">{t.delivery_checkin}</h2>
                </div>
                <div>
                  <label className="text-[#4a5580] text-[9px] font-bold uppercase tracking-wider block mb-1">{t.delivery_company}</label>
                  <div className="flex flex-wrap gap-1">
                    {DELIVERY_COMPANIES.map(c => (
                      <button key={c} onClick={() => setDeliveryForm(f => ({ ...f, delivery_company: c }))}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all shadow-xs ${deliveryForm.delivery_company === c ? 'border-transparent text-white' : 'border-gray-200 text-gray-600 bg-white hover:border-orange-400'}`}
                        style={deliveryForm.delivery_company === c ? { backgroundColor: COMPANY_COLORS[c] || '#64748b' } : {}}
                      >{c}</button>
                    ))}
                  </div>
                  {deliveryForm.delivery_company === 'Other' && (
                    <div className="mt-1.5 animate-fade-in">
                      <input type="text" placeholder="Specify company name" value={deliveryForm.other_company} onChange={e => setDeliveryForm(f => ({ ...f, other_company: e.target.value }))} className="w-full p-2.5 rounded-lg border border-gray-200 bg-white text-[#1a2a5e] font-medium focus:border-orange-500 focus:ring-1 focus:ring-orange-100 outline-none transition-all placeholder-gray-400 shadow-xs text-xs" />
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-[#4a5580] text-[9px] font-bold uppercase tracking-wider block mb-0.5">{t.your_name}</label>
                  <input type="text" placeholder="Full name" value={deliveryForm.visitor_name} onChange={e => setDeliveryForm(f => ({ ...f, visitor_name: e.target.value }))} className="w-full p-2.5 rounded-lg border border-gray-200 bg-white text-[#1a2a5e] font-medium focus:border-orange-500 focus:ring-1 focus:ring-orange-100 outline-none transition-all placeholder-gray-400 shadow-xs text-xs" />
                </div>
                <div>
                  <label className="text-[#4a5580] text-[9px] font-bold uppercase tracking-wider block mb-0.5">{t.phone_number}</label>
                  <input type="tel" maxLength={10} placeholder="10-digit mobile number" value={deliveryForm.visitor_phone} onChange={e => {
                    const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setDeliveryForm(f => ({ ...f, visitor_phone: val }));
                  }} className="w-full p-2.5 rounded-lg border border-gray-200 bg-white text-[#1a2a5e] font-medium focus:border-orange-500 focus:ring-1 focus:ring-orange-100 outline-none transition-all placeholder-gray-400 shadow-xs text-xs" />
                </div>
                <div>
                  <label className="text-[#4a5580] text-[9px] font-bold uppercase tracking-wider block mb-0.5">{t.vehicle_number} <span className="font-normal normal-case">{t.optional}</span></label>
                  <input type="text" placeholder="e.g. MH01AB1234" value={deliveryForm.vehicle_number} onChange={e => setDeliveryForm(f => ({ ...f, vehicle_number: e.target.value.toUpperCase() }))} className="w-full p-2.5 rounded-lg border border-gray-200 bg-white text-[#1a2a5e] font-mono uppercase font-bold tracking-wider focus:border-orange-500 focus:ring-1 focus:ring-orange-100 outline-none transition-all placeholder-gray-400 shadow-xs text-xs" />
                </div>
                <button onClick={handleDeliveryCheckin} disabled={!deliveryForm.visitor_name.trim() || deliveryForm.visitor_phone.length !== 10} className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-all mt-1 text-sm ${deliveryForm.visitor_name.trim() && deliveryForm.visitor_phone.length === 10 ? 'bg-orange-600 hover:bg-orange-500 text-white shadow-md' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}>
                  <LogIn className="w-4 h-4" /> {t.mark_entry}
                </button>
              </div>
            </div>
          )}

          {step === 'delivery_success' && deliveryResult && (
            <div className="text-center py-10">
              <div className="w-16 h-16 rounded-full bg-success-500/10 flex items-center justify-center mx-auto mb-3">
                <CheckCircle className="w-8 h-8 text-success-500" />
              </div>
              <h2 className="text-[#1a2a5e] text-xl font-bold mb-1">{t.welcome}</h2>
              <p className="text-[#4a5580] text-xs mb-3">
                {`${t.checkin_recorded_at}${new Date(deliveryResult.check_in_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}.`}
              </p>
              <button onClick={() => window.location.reload()} className="w-full py-2.5 rounded-xl font-bold bg-white/80 hover:bg-white text-slate-700 transition-all text-xs border border-gray-200 shadow-xs">
                {t.done_btn}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
    </div>
  );
}
