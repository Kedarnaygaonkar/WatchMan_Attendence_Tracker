import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import * as faceapi from 'face-api.js';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Camera, MapPin, CheckCircle, AlertCircle, Building2,
  ScanFace, ShieldCheck, ChevronRight, User, Search, Clock, PlusCircle
} from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '/api';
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
  | 'take_photo'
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
  const [faceMatchScore, setFaceMatchScore] = useState<number | undefined>();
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

    axios
      .get(`${API}/supervisor-scan/${token}`)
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
      const r = await axios.post(`${API}/supervisor-scan/lookup`, {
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

      await axios.post(`${API}/supervisor-scan/register-face`, {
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
        // Fallback: allow proceeding even if GPS is unavailable on desktop/indoor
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
        setFaceMatchScore(distance);
        toast.success('Face verified!');
        captureAndSubmit(true, distance);
      } else {
        setFaceVerified(false);
        toast.error('Face did not match. Please try again.');
      }
    } else {
      // Fallback if no descriptor
      if (detectionIntervalRef.current) clearInterval(detectionIntervalRef.current);
      captureAndSubmit(false, undefined);
    }
  }

  async function captureAndSubmit(verified: boolean, score?: number) {
    if (!videoRef.current || !canvasRef.current || !selectedSociety || !supervisor || !token) return;
    canvasRef.current.width = videoRef.current.videoWidth || 640;
    canvasRef.current.height = videoRef.current.videoHeight || 480;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(videoRef.current, 0, 0);
    const now = new Date();
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, canvasRef.current.height - 44, canvasRef.current.width, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Inter, sans-serif';
    ctx.fillText(
      `${selectedSociety.name} • ${now.toLocaleDateString('en-IN')} ${now.toLocaleTimeString('en-IN')}`,
      12,
      canvasRef.current.height - 16
    );
    const photoUrl = canvasRef.current.toDataURL('image/jpeg', 0.8);

    stopCamera();
    setStep('submitting');

    try {
      const res = await axios.post(`${API}/supervisor-scan/checkin`, {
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

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-slate-100"
      style={
        agency?.background_url
          ? { backgroundImage: `url(${agency.background_url})`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : undefined
      }
    >
      <canvas ref={canvasRef} className="hidden" />

      <div className="w-full max-w-md bg-white/95 backdrop-blur-xl text-slate-900 rounded-3xl shadow-2xl border border-white/60 overflow-hidden">
        {/* Top Agency Header */}
        <div className="bg-gradient-to-r from-[#1e3a8a] to-[#312e81] px-5 py-4 text-white flex items-center gap-3">
          {agency?.logo_url ? (
            <img src={agency.logo_url} alt={agency.name} className="w-11 h-11 rounded-xl bg-white object-contain p-1 shrink-0" />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-widest font-bold text-indigo-200">Supervisor Portal</p>
            <h1 className="font-black text-base truncate">{agency?.name || 'Security Agency'}</h1>
          </div>
        </div>

        <div className="p-5">
          {step === 'loading' && (
            <div className="py-12 text-center">
              <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-600">Loading...</p>
            </div>
          )}

          {step === 'error' && (
            <div className="py-10 text-center space-y-3">
              <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
              <h2 className="font-bold text-lg text-slate-900">Link Unavailable</h2>
              <p className="text-sm text-slate-600">{errorMsg}</p>
            </div>
          )}

          {step === 'enter_id' && (
            <div className="space-y-4">
              <div className="text-center">
                <h2 className="text-xl font-black text-slate-900">Supervisor Check-In</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Enter your Supervisor ID to select your current society and mark your visit.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Supervisor ID</label>
                <input
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
                  placeholder="e.g. SUP-001"
                  className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-indigo-600 focus:outline-none font-mono font-bold text-base uppercase text-slate-900"
                />
              </div>

              <button
                onClick={handleLookup}
                disabled={!employeeId.trim()}
                className={`w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 text-sm transition-all ${
                  employeeId.trim()
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/25'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                Continue <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 'face_registration' && (
            <div className="space-y-3">
              <div className="text-center">
                <h2 className="text-lg font-black text-slate-900">First-Time Face Setup</h2>
                <p className="text-xs text-slate-600">Look straight at the camera to register your face</p>
              </div>
              <div className={`aspect-[3/4] max-h-[300px] mx-auto rounded-2xl overflow-hidden relative border-2 ${faceDetected ? 'border-emerald-500' : 'border-slate-300'}`}>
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
            <div className="space-y-4">
              {/* Supervisor Identity */}
              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-sm text-slate-900">{supervisor.full_name}</p>
                    <p className="text-[11px] font-mono font-semibold text-indigo-700">{supervisor.employee_id}</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSupervisor(null);
                    setSelectedSociety(null);
                    setStep('enter_id');
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Switch ID
                </button>
              </div>

              {/* Today's Visited Societies */}
              {todaysVisits.length > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Today&apos;s Marked Visits ({todaysVisits.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {todaysVisits.map((v) => (
                      <span
                        key={v.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-[11px] font-semibold text-emerald-900"
                      >
                        <CheckCircle className="w-3 h-3 text-emerald-600" />
                        {v.society_name} ({new Date(v.visit_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Select Current Society */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select Current Society ({societies.length})
                </label>
                <div className="relative mb-2">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={societySearch}
                    onChange={(e) => setSocietySearch(e.target.value)}
                    placeholder="Search society name..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {filteredSocieties.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-6">No societies found</p>
                  ) : (
                    filteredSocieties.map((soc) => {
                      const active = selectedSociety?.id === soc.id;
                      return (
                        <button
                          key={soc.id}
                          onClick={() => setSelectedSociety(soc)}
                          className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-2.5 ${
                            active
                              ? 'border-indigo-600 bg-indigo-50 shadow-sm'
                              : 'border-slate-200 bg-white hover:border-indigo-300'
                          }`}
                        >
                          <Building2 className={`w-5 h-5 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-400'}`} />
                          <div className="min-w-0 flex-1">
                            <p className={`font-bold text-sm truncate ${active ? 'text-indigo-950' : 'text-slate-800'}`}>
                              {soc.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{soc.address}</p>
                          </div>
                          {active && <CheckCircle className="w-5 h-5 text-indigo-600 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Inspection Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. All guards on duty, register checked"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                onClick={handleSelectSocietyAndProceed}
                disabled={!selectedSociety}
                className={`w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 text-sm transition-all ${
                  selectedSociety
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/25'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Camera className="w-4 h-4" /> Scan Photo &amp; Mark Entry
              </button>
            </div>
          )}

          {step === 'get_gps' && (
            <div className="py-10 text-center">
              <MapPin className="w-10 h-10 text-indigo-600 mx-auto mb-3 animate-bounce" />
              <h2 className="font-bold text-base text-slate-900">Getting Location...</h2>
              <p className="text-xs text-slate-500 mt-1">Verifying society GPS coordinates</p>
            </div>
          )}

          {step === 'face_verification' && selectedSociety && (
            <div className="space-y-3">
              <div className="text-center">
                <span className="inline-block px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-xs font-bold mb-1">
                  {selectedSociety.name}
                </span>
                <h2 className="text-lg font-black text-slate-900">
                  {faceVerified === false ? 'Face Mismatch - Retry' : 'Scan Photo to Mark Entry'}
                </h2>
                <p className="text-xs text-slate-600">Look into the camera to verify your identity &amp; capture selfie</p>
              </div>

              <div className={`aspect-[3/4] max-h-[300px] mx-auto rounded-2xl overflow-hidden relative border-4 ${faceDetected ? 'border-emerald-500' : 'border-slate-300'}`}>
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
                  className="px-4 py-3 rounded-xl border border-slate-300 font-semibold text-sm text-slate-700"
                >
                  Back
                </button>
                <button
                  onClick={verifyFaceAndCapture}
                  disabled={!faceDetected}
                  className={`flex-1 py-3 rounded-xl font-bold flex items-center justify-center gap-2 text-white ${
                    faceDetected ? 'bg-emerald-600 hover:bg-emerald-700 shadow-lg' : 'bg-emerald-600/40 cursor-not-allowed'
                  }`}
                >
                  <ScanFace className="w-5 h-5" /> Verify &amp; Mark Entry
                </button>
              </div>
            </div>
          )}

          {step === 'submitting' && (
            <div className="py-12 text-center">
              <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm font-bold text-slate-800">Recording Society Visit...</p>
            </div>
          )}

          {step === 'success' && lastVisitResult && (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle className="w-10 h-10" />
              </div>
              <div>
                <h2 className="text-xl font-black text-slate-900">Entry Marked!</h2>
                <p className="text-sm text-slate-600 mt-1">
                  <span className="font-bold text-indigo-700">{lastVisitResult.society_name}</span>
                </p>
                <p className="text-xs text-slate-500 mt-1">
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
                className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25"
              >
                <PlusCircle className="w-4 h-4" /> Mark Next Society Visit
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
