import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import * as faceapi from 'face-api.js';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Camera, MapPin, CheckCircle, AlertCircle, Building2,
  ScanFace, ShieldCheck, ChevronRight, User, Search, Clock, PlusCircle, Loader2
} from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '/api';
const scanHttp = axios.create({ baseURL: API, timeout: 20000 });
const MODELS_PATH = '/models';
const FACE_MATCH_THRESHOLD = 0.55;

type Step =
  | 'loading'
  | 'error'
  | 'enter_id'
  | 'face_registration'
  | 'select_society'
  | 'get_gps'
  | 'face_verification'
  | 'submitting'
  | 'success';

interface AgencyInfo {
  id: string;
  name: string;
  logo_url?: string | null;
  banner_url?: string | null;
  background_url?: string | null;
}

interface SocietyOption {
  id: string;
  name: string;
  address: string;
  latitude?: number;
  longitude?: number;
  geofence_radius?: number;
}

interface SupervisorInfo {
  id: string;
  full_name: string;
  employee_id: string;
  phone?: string | null;
  face_registered: boolean;
  face_descriptor?: number[] | null;
}

interface TodayVisit {
  id: string;
  society_id: string;
  society_name: string;
  visit_time: string;
}

export default function SupervisorScanPage() {
  const { token } = useParams<{ token: string }>();

  const [step, setStep] = useState<Step>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [agency, setAgency] = useState<AgencyInfo | null>(null);
  const [societies, setSocieties] = useState<SocietyOption[]>([]);
  const [societySearch, setSocietySearch] = useState('');

  const [employeeId, setEmployeeId] = useState(() => localStorage.getItem('last_supervisor_id') || '');
  const [supervisor, setSupervisor] = useState<SupervisorInfo | null>(null);
  const [todaysVisits, setTodaysVisits] = useState<TodayVisit[]>([]);
  const [selectedSociety, setSelectedSociety] = useState<SocietyOption | null>(null);
  const [notes, setNotes] = useState('');

  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [faceVerified, setFaceVerified] = useState<boolean | null>(null);
  const [gpsData, setGpsData] = useState<GeolocationCoordinates | null>(null);
  const [lastVisitResult, setLastVisitResult] = useState<any>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectionIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const verifySupRef = useRef<SupervisorInfo | null>(null);

  const stopCamera = useCallback(() => {
    if (detectionIntervalRef.current) {
      clearInterval(detectionIntervalRef.current);
      detectionIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, []);

  async function startCamera() {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      toast.error('Camera permission is required for face verification & selfie.');
    }
  }

  const videoCallbackRef = useCallback((el: HTMLVideoElement | null) => {
    (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
    if (el && streamRef.current) el.srcObject = streamRef.current;
  }, []);

  useEffect(() => {
    if (!token) {
      setStep('error');
      setErrorMsg('Invalid supervisor link');
      return;
    }

    scanHttp
      .get(`/supervisor-scan/${token}`)
      .then((r) => {
        setAgency(r.data.data.agency);
        setSocieties(r.data.data.societies || []);
        setStep('enter_id');
      })
      .catch((e) => {
        setStep('error');
        setErrorMsg(e.response?.data?.message || 'Invalid or inactive agency link');
      });

    async function loadModels() {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_PATH),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS_PATH),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_PATH),
        ]);
        setModelsLoaded(true);
      } catch (err) {
        console.error('Face models failed to load:', err);
      }
    }
    loadModels();
    return () => stopCamera();
  }, [token, stopCamera]);

  async function handleLookup() {
    if (!employeeId.trim() || !token) return;
    setStep('loading');
    setErrorMsg('');
    try {
      const r = await scanHttp.post('/supervisor-scan/lookup', {
        employee_id: employeeId.trim(),
        agency_token: token,
      });
      const { supervisor: sup, todays_visits } = r.data.data;
      localStorage.setItem('last_supervisor_id', sup.employee_id);
      setSupervisor(sup);
      setTodaysVisits(todays_visits || []);
      verifySupRef.current = sup;

      if (!sup.face_registered) {
        await startCamera();
        setStep('face_registration');
        startRegistrationDetection();
      } else {
        setStep('select_society');
      }
    } catch (e: any) {
      setStep('enter_id');
      setErrorMsg(e.response?.data?.message || 'Supervisor ID not found');
    }
  }

  function startRegistrationDetection() {
    detectionIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      const d = await faceapi.detectSingleFace(
        videoRef.current,
        new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 })
      );
      setFaceDetected(!!d);
    }, 300);
  }

  async function registerFace() {
    if (!videoRef.current || !token) return;
    const sup = verifySupRef.current;
    if (!sup) return;
    setStep('loading');
    if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);

    try {
      const detection = await faceapi
        .detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 }))
        .withFaceLandmarks(true)
        .withFaceDescriptor();
      if (!detection) {
        toast.error('No face detected. Please look straight into the camera.');
        setStep('face_registration');
        startRegistrationDetection();
        return;
      }

      await scanHttp.post('/supervisor-scan/register-face', {
        employee_id: sup.employee_id,
        agency_token: token,
        face_descriptor: Array.from(detection.descriptor),
      });

      toast.success('Face registered successfully!');
      const updatedSup: SupervisorInfo = {
        ...sup,
        face_registered: true,
        face_descriptor: Array.from(detection.descriptor),
      };
      setSupervisor(updatedSup);
      verifySupRef.current = updatedSup;
      stopCamera();
      setStep('select_society');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Face registration failed');
      setStep('face_registration');
      startRegistrationDetection();
    }
  }

  function handleSelectSocietyAndProceed() {
    if (!selectedSociety) {
      toast.error('Please select the society you are currently visiting');
      return;
    }
    setFaceVerified(null);
    setFaceDetected(false);
    setStep('get_gps');

    const proceedToFace = async (coords: GeolocationCoordinates | null) => {
      setGpsData(coords);
      await startCamera();
      setStep('face_verification');
      detectionIntervalRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        const d = await faceapi
          .detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 }))
          .withFaceLandmarks(true);
        setFaceDetected(!!d);
      }, 350);
    };

    if (!navigator.geolocation) {
      proceedToFace(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => proceedToFace(pos.coords),
      () => {
        proceedToFace(null);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
    );
  }

  async function verifyFaceAndCapture() {
    if (!videoRef.current || !verifySupRef.current) return;
    const sup = verifySupRef.current;
    setFaceVerified(null);

    const detection = await faceapi
      .detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 }))
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!detection) {
      toast.error('No face detected. Please ensure good lighting.');
      return;
    }

    if (sup.face_descriptor && sup.face_descriptor.length === 128) {
      const stored = new Float32Array(sup.face_descriptor);
      const distance = faceapi.euclideanDistance(Array.from(stored), Array.from(detection.descriptor));
      if (distance < FACE_MATCH_THRESHOLD) {
        if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);
        setFaceVerified(true);
        toast.success('Face verified!');
        captureAndSubmit(true, distance);
      } else {
        setFaceVerified(false);
        toast.error('Face did not match. Please try again.');
      }
    } else {
      if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);
      captureAndSubmit(false, undefined);
    }
  }

  async function captureAndSubmit(verified: boolean, score?: number) {
    if (!videoRef.current || !canvasRef.current || !selectedSociety || !supervisor || !token) return;
    const vw = videoRef.current.videoWidth || 640;
    const vh = videoRef.current.videoHeight || 480;
    const scale = Math.min(1, 640 / vw);
    canvasRef.current.width = Math.round(vw * scale);
    canvasRef.current.height = Math.round(vh * scale);
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(videoRef.current, 0, 0, canvasRef.current.width, canvasRef.current.height);
    const now = new Date();
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, canvasRef.current.height - 36, canvasRef.current.width, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.fillText(
      `${selectedSociety.name} • ${now.toLocaleDateString('en-IN')} ${now.toLocaleTimeString('en-IN')}`,
      12,
      canvasRef.current.height - 13
    );
    const photoUrl = canvasRef.current.toDataURL('image/jpeg', 0.78);

    stopCamera();
    setStep('submitting');

    try {
      const res = await scanHttp.post('/supervisor-scan/checkin', {
        employee_id: supervisor.employee_id,
        agency_token: token,
        society_id: selectedSociety.id,
        selfie_url: photoUrl,
        latitude: gpsData?.latitude,
        longitude: gpsData?.longitude,
        gps_accuracy: gpsData?.accuracy,
        face_verified: verified,
        face_match_score: score,
        notes: notes.trim() || undefined,
      });

      const visitData = res.data.data;
      setLastVisitResult(visitData);
      setTodaysVisits((prev) => [
        {
          id: visitData.visit_id,
          society_id: visitData.society_id,
          society_name: visitData.society_name,
          visit_time: visitData.visit_time,
        },
        ...prev,
      ]);
      setNotes('');
      setStep('success');
      toast.success(`Entry marked at ${selectedSociety.name}!`);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to mark supervisor entry');
      setStep('select_society');
    }
  }

  const filteredSocieties = societies.filter(
    (s) =>
      !societySearch.trim() ||
      s.name.toLowerCase().includes(societySearch.toLowerCase()) ||
      s.address?.toLowerCase().includes(societySearch.toLowerCase())
  );

  const currentTime = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return (
    <div className="flex flex-col font-sans relative h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#e6f0fa]">
      <canvas ref={canvasRef} className="hidden" />

      {/* ── Full Screen Background matching Watchman ScanPage ── */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        {agency?.background_url ? (
          <img src={agency.background_url} alt="Background" className="w-full h-full object-cover object-center" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-blue-900 via-blue-800 to-blue-700" />
        )}
      </div>

      {/* Main Content wrapper */}
      <div className="relative z-10 flex flex-col h-full max-h-[100dvh] overflow-hidden justify-between px-4 py-2 sm:py-3">
        {/* ── Brand Header: Top pill + Centered Agency Logo & Name ── */}
        <div className="shrink-0 w-full flex flex-col relative">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-1.5 bg-white/90 px-3 py-1.5 rounded-full shadow-xs border border-white/60 text-[#1a2a5e] font-bold text-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1a3db5]" />
              <span>Supervisor Portal</span>
            </div>
            <div className="text-white text-xs font-bold flex items-center gap-1.5 bg-[#1a2a5e]/75 px-3 py-1.5 rounded-full backdrop-blur-sm shadow-xs border border-white/20">
              <Clock className="w-3.5 h-3.5 text-white/90" /> {currentTime}
            </div>
          </div>

          <div className="flex items-center justify-center py-1">
            {agency?.logo_url ? (
              <img
                src={agency.logo_url}
                alt={agency.name || 'Agency Logo'}
                className="object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.2)] h-[9vh] max-h-[80px] min-h-[60px]"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-white/90 flex items-center justify-center border-2 border-white shadow-lg">
                <ShieldCheck className="w-8 h-8 text-[#1a3db5]" />
              </div>
            )}
          </div>

          <div className="text-center">
            {agency?.name && (
              <p className="text-[#1a2a5e] text-[20px] sm:text-[22px] font-black tracking-wide leading-tight mb-0.5 drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]">
                {agency.name}
              </p>
            )}
          </div>
        </div>

        {/* ── Center Content Card ── */}
        <div className="flex-1 min-h-0 overflow-y-auto px-1 pb-2 flex flex-col justify-center">
          <div className="w-full max-w-sm mx-auto my-auto">
            {(step === 'loading' || step === 'submitting') && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] px-6 py-10 shadow-[0_8px_30px_rgba(0,0,0,0.12)] text-center">
                <Loader2 className="w-9 h-9 text-[#1a3db5] animate-spin mx-auto" />
                <p className="text-[#1a2a5e] mt-3 font-bold text-sm">
                  {step === 'submitting' ? 'Recording Society Visit...' : 'Loading...'}
                </p>
              </div>
            )}

            {step === 'error' && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] px-6 py-10 shadow-[0_8px_30px_rgba(0,0,0,0.12)] text-center space-y-2">
                <AlertCircle className="w-11 h-11 text-red-600 mx-auto" />
                <h2 className="text-red-700 text-lg font-black">Link Unavailable</h2>
                <p className="text-[#4a5580] text-xs font-medium">{errorMsg}</p>
              </div>
            )}

            {step === 'enter_id' && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] px-5 pt-4 pb-4 shadow-[0_8px_30px_rgba(0,0,0,0.1)] text-center">
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center mx-auto mb-2 border border-blue-100">
                  <User className="w-5 h-5 text-[#1a3db5]" />
                </div>
                <h2 className="text-[#1a2a5e] text-[19px] font-black tracking-tight mb-0.5">
                  Supervisor Check-In
                </h2>
                <p className="text-[#4a5580] text-[11px] font-semibold mb-3.5 leading-snug px-2">
                  Enter your Supervisor ID to select your current society and mark your visit.
                </p>

                {errorMsg && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-2.5 rounded-xl mb-3 flex items-center justify-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
                  </div>
                )}

                <div className="relative mb-3">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2">
                    <svg className="w-4 h-4 text-[#1a3db5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <rect x="2" y="5" width="20" height="14" rx="2" strokeWidth="1.75" />
                      <path d="M8 10h8M8 14h4" strokeWidth="1.75" strokeLinecap="round" />
                    </svg>
                  </div>
                  <input
                    type="text"
                    placeholder="E.g. SUP-001"
                    value={employeeId}
                    onChange={(e) => {
                      setEmployeeId(e.target.value.toUpperCase());
                      setErrorMsg('');
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
                    autoFocus
                    className="w-full py-3 pl-10 pr-3.5 rounded-xl border-2 border-gray-200 bg-white text-[#1a2a5e] text-[14px] font-bold tracking-[0.12em] focus:border-[#1a3db5] focus:ring-4 focus:ring-blue-100 outline-none transition-all placeholder-gray-400 uppercase"
                  />
                </div>

                <button
                  onClick={handleLookup}
                  disabled={!employeeId.trim()}
                  className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-all text-[15px] mb-3.5 ${
                    employeeId.trim()
                      ? 'bg-[#1a3db5] hover:bg-[#1530a0] text-white shadow-md'
                      : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  Continue <ChevronRight className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-around border-t border-gray-100 pt-2.5">
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <Building2 className="w-4 h-4 text-[#1a3db5]" />
                    </div>
                    <span className="text-[9px] text-[#4a5580] font-semibold text-center leading-tight">
                      Multi-Society<br />Visits
                    </span>
                  </div>
                  <div className="w-px h-8 bg-gray-100" />
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <ScanFace className="w-4 h-4 text-[#1a3db5]" />
                    </div>
                    <span className="text-[9px] text-[#4a5580] font-semibold text-center leading-tight">
                      Face<br />Verified
                    </span>
                  </div>
                  <div className="w-px h-8 bg-gray-100" />
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <MapPin className="w-4 h-4 text-[#1a3db5]" />
                    </div>
                    <span className="text-[9px] text-[#4a5580] font-semibold text-center leading-tight">
                      GPS<br />Tagged
                    </span>
                  </div>
                </div>
              </div>
            )}

            {step === 'face_registration' && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] p-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)] space-y-3">
                <div className="text-center">
                  <h2 className="text-base font-black text-[#1a2a5e]">First-Time Face Setup</h2>
                  <p className="text-xs text-[#4a5580] font-medium">
                    Look straight at the camera to register your face
                  </p>
                </div>
                <div
                  className={`aspect-[3/4] max-h-[280px] mx-auto rounded-2xl overflow-hidden relative border-2 ${
                    faceDetected ? 'border-emerald-500' : 'border-gray-300'
                  }`}
                >
                  <video ref={videoCallbackRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                  {!faceDetected && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <span className="text-white text-xs font-semibold bg-black/60 px-3 py-1 rounded-full">
                        Position your face in frame...
                      </span>
                    </div>
                  )}
                </div>
                <button
                  onClick={registerFace}
                  disabled={!modelsLoaded || !faceDetected}
                  className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 text-white ${
                    faceDetected ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-600/40 cursor-not-allowed'
                  }`}
                >
                  <ScanFace className="w-4 h-4" /> Register Face
                </button>
              </div>
            )}

            {step === 'select_society' && supervisor && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] p-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)] space-y-3">
                {/* Supervisor Identity */}
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-[#1a3db5] text-white flex items-center justify-center font-bold shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-black text-xs text-[#1a2a5e]">{supervisor.full_name}</p>
                      <p className="text-[10px] font-mono font-bold text-[#1a3db5]">{supervisor.employee_id}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setSupervisor(null);
                      setSelectedSociety(null);
                      setStep('enter_id');
                    }}
                    className="text-xs font-bold text-[#1a3db5] hover:underline"
                  >
                    Switch ID
                  </button>
                </div>

                {/* Today's Visited Societies */}
                {todaysVisits.length > 0 && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                    <p className="text-[10px] font-extrabold text-emerald-900 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Today&apos;s Marked Visits ({todaysVisits.length})
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {todaysVisits.map((v) => (
                        <span
                          key={v.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-[10px] font-bold text-emerald-900"
                        >
                          <CheckCircle className="w-3 h-3 text-emerald-600" />
                          {v.society_name} (
                          {new Date(v.visit_time).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true,
                          })}
                          )
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Select Current Society */}
                <div>
                  <label className="block text-xs font-bold text-[#1a2a5e] mb-1.5">
                    Select Current Society ({societies.length})
                  </label>
                  <div className="relative mb-2">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={societySearch}
                      onChange={(e) => setSocietySearch(e.target.value)}
                      placeholder="Search society name..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 bg-white text-[#1a2a5e] text-xs font-semibold focus:outline-none focus:border-[#1a3db5]"
                    />
                  </div>

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {filteredSocieties.length === 0 ? (
                      <p className="text-center text-xs text-gray-500 py-4">No societies found</p>
                    ) : (
                      filteredSocieties.map((soc) => {
                        const active = selectedSociety?.id === soc.id;
                        return (
                          <button
                            key={soc.id}
                            onClick={() => setSelectedSociety(soc)}
                            className={`w-full text-left p-2.5 rounded-xl border-2 transition-all flex items-center gap-2.5 ${
                              active
                                ? 'border-[#1a3db5] bg-blue-50 shadow-xs'
                                : 'border-gray-200 bg-white hover:border-blue-300'
                            }`}
                          >
                            <Building2 className={`w-4 h-4 shrink-0 ${active ? 'text-[#1a3db5]' : 'text-gray-400'}`} />
                            <div className="min-w-0 flex-1">
                              <p className={`font-bold text-xs truncate ${active ? 'text-[#1a2a5e]' : 'text-gray-800'}`}>
                                {soc.name}
                              </p>
                              <p className="text-[10px] text-gray-500 truncate">{soc.address}</p>
                            </div>
                            {active && <CheckCircle className="w-4 h-4 text-[#1a3db5] shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#1a2a5e] mb-1">
                    Inspection Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. All guards on duty, register checked"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-[#1a2a5e] text-xs font-medium focus:outline-none focus:border-[#1a3db5]"
                  />
                </div>

                <button
                  onClick={handleSelectSocietyAndProceed}
                  disabled={!selectedSociety}
                  className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 text-sm transition-all ${
                    selectedSociety
                      ? 'bg-[#1a3db5] hover:bg-[#1530a0] text-white shadow-md'
                      : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  <Camera className="w-4 h-4" /> Scan Photo &amp; Mark Entry
                </button>
              </div>
            )}

            {step === 'get_gps' && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] px-6 py-10 shadow-[0_8px_30px_rgba(0,0,0,0.12)] text-center">
                <MapPin className="w-10 h-10 text-[#1a3db5] mx-auto mb-3 animate-bounce" />
                <h2 className="font-black text-base text-[#1a2a5e]">Getting Location...</h2>
                <p className="text-xs text-[#4a5580] font-medium mt-1">Verifying society GPS coordinates</p>
              </div>
            )}

            {step === 'face_verification' && selectedSociety && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] p-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)] space-y-3">
                <div className="text-center">
                  <span className="inline-block px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1a3db5] text-xs font-bold mb-1">
                    {selectedSociety.name}
                  </span>
                  <h2 className="text-base font-black text-[#1a2a5e]">
                    {faceVerified === false ? 'Face Mismatch - Retry' : 'Scan Photo to Mark Entry'}
                  </h2>
                  <p className="text-xs text-[#4a5580] font-medium">
                    Look into the camera to verify your identity &amp; capture selfie
                  </p>
                </div>

                <div
                  className={`aspect-[3/4] max-h-[260px] mx-auto rounded-2xl overflow-hidden relative border-4 ${
                    faceDetected ? 'border-emerald-500' : 'border-gray-300'
                  }`}
                >
                  <video ref={videoCallbackRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                  {faceDetected && (
                    <div className="absolute bottom-2 left-0 right-0 flex justify-center">
                      <span className="bg-emerald-600 text-white text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1 shadow">
                        <CheckCircle className="w-3.5 h-3.5" /> Face Detected
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      stopCamera();
                      setStep('select_society');
                    }}
                    className="px-4 py-3 rounded-xl border border-gray-300 bg-white font-bold text-xs text-[#1a2a5e]"
                  >
                    Back
                  </button>
                  <button
                    onClick={verifyFaceAndCapture}
                    disabled={!faceDetected}
                    className={`flex-1 py-3 rounded-xl font-bold flex items-center justify-center gap-2 text-white text-sm ${
                      faceDetected ? 'bg-emerald-600 hover:bg-emerald-700 shadow-md' : 'bg-emerald-600/40 cursor-not-allowed'
                    }`}
                  >
                    <ScanFace className="w-4 h-4" /> Verify &amp; Mark Entry
                  </button>
                </div>
              </div>
            )}

            {step === 'success' && lastVisitResult && (
              <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[1.5rem] p-6 shadow-[0_8px_30px_rgba(0,0,0,0.12)] text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle className="w-10 h-10" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-[#1a2a5e]">Entry Marked!</h2>
                  <p className="text-sm font-bold text-[#1a3db5] mt-1">{lastVisitResult.society_name}</p>
                  <p className="text-xs text-[#4a5580] font-medium mt-1">
                    {new Date(lastVisitResult.visit_time).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>

                <button
                  onClick={() => {
                    setSelectedSociety(null);
                    setStep('select_society');
                  }}
                  className="w-full py-3.5 rounded-xl bg-[#1a3db5] hover:bg-[#1530a0] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md"
                >
                  <PlusCircle className="w-4 h-4" /> Mark Next Society Visit
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
