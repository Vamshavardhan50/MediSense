import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  Activity, Upload, Mic, ShieldAlert, FileText, Stethoscope, User, 
  Settings, AlertCircle, CheckCircle2, Loader2, Plus, Trash2, Download, 
  QrCode, ChevronRight, Info, Smartphone, Menu, X, HeartPulse, Camera,
  Calendar, Clock, Globe, Users, MapPin, PhoneCall, TrendingUp, HelpCircle, LogOut
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import Webcam from "react-webcam";
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import 'regenerator-runtime/runtime';

import { auth, db, signIn, logOut, handleFirestoreError, OperationType } from "./firebase";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { collection, onSnapshot, doc, setDoc, getDoc, query, where } from "firebase/firestore";

// --- Types & Constants ---
type Tab = "dashboard" | "medications" | "emergency" | "triage" | "analysis" | "tools";

interface Medication {
  name: string;
  dosage: string;
  frequency: string;
  instructions?: string;
  start_date?: string;
  quantity?: number;
  daily_dosage?: number;
}

interface PatientProfile {
  id: string;
  name: string;
  age: number;
  blood_type: string;
  conditions: string[];
  medications: Medication[];
  allergies: { allergen: string; severity: string }[];
  emergency_contact: { name: string; phone: string; relationship: string };
  createdAt?: number;
  updatedAt?: number;
  ownerId?: string;
}

const EMPTY_PATIENT: PatientProfile = {
  id: "1",
  name: "New Patient",
  age: 0,
  blood_type: "Unknown",
  conditions: [],
  medications: [],
  allergies: [],
  emergency_contact: { name: "", phone: "", relationship: "" }
};

// --- Components ---
const MedicalDisclaimer = () => (
  <div className="bg-blue-50/80 backdrop-blur-sm border-l-4 border-blue-500 p-4 mb-6 rounded-r-xl shadow-sm">
    <div className="flex items-start">
      <Info className="w-5 h-5 text-blue-600 mt-0.5 mr-3 flex-shrink-0" />
      <div>
        <p className="text-xs text-blue-800 font-bold uppercase tracking-wider mb-1">Medical Disclaimer</p>
        <p className="text-sm text-blue-700/90 leading-relaxed">
          MediSense AI is an educational tool and does not provide medical advice. 
          Always consult a qualified healthcare professional for diagnosis or treatment. 
          In case of emergency, call your local emergency services immediately.
        </p>
      </div>
    </div>
  </div>
);

const LoadingOverlay = ({ message }: { message: string }) => (
  <div
    className="fixed inset-0 bg-white/80 backdrop-blur-md z-[100] flex flex-col items-center justify-center"
    role="status"
    aria-live="polite"
    aria-label={`Loading: ${message}`}
  >
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
      className="mb-6 relative"
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-blue-100 rounded-full blur-xl opacity-50"></div>
      <Activity className="w-12 h-12 text-blue-600 relative z-10" />
    </motion.div>
    <p className="text-blue-900 font-semibold text-lg animate-pulse" id="loading-message">{message}</p>
    <span className="sr-only">Please wait while we process your request.</span>
  </div>
);

const Card = ({ children, title, icon: Icon, className = "", action, role = "region" }: any) => (
  <motion.section
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    className={`bg-white rounded-2xl border border-slate-200/60 shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden ${className}`}
    role={role}
    aria-labelledby={title ? `card-title-${title.replace(/\s+/g, '-').toLowerCase()}` : undefined}
    tabIndex={0}
  >
    {title && (
      <header className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="p-2 bg-blue-100/50 rounded-lg" aria-hidden="true">
              <Icon className="w-5 h-5 text-blue-600" />
            </div>
          )}
          <h3
            className="font-semibold text-slate-800"
            id={`card-title-${title.replace(/\s+/g, '-').toLowerCase()}`}
          >
            {title}
          </h3>
        </div>
        {action && <div role="toolbar">{action}</div>}
      </header>
    )}
    <div className="p-5 md:p-6">{children}</div>
  </motion.section>
);

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>("dashboard");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [profiles, setProfiles] = useState<PatientProfile[]>([EMPTY_PATIENT]);
  const [currentProfileId, setCurrentProfileId] = useState<string>("1");
  
  const profile = profiles.find(p => p.id === currentProfileId) || profiles[0];

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        // Ensure user document exists
        try {
          const userRef = doc(db, "users", currentUser.uid);
          const userSnap = await getDoc(userRef);
          if (!userSnap.exists()) {
            await setDoc(userRef, {
              email: currentUser.email || "",
              createdAt: Date.now()
            });
          }
        } catch (error) {
          console.error("Error creating user doc:", error);
        }
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) return;
    
    const profilesRef = collection(db, "users", user.uid, "profiles");
    const unsubscribe = onSnapshot(profilesRef, (snapshot) => {
      const fetchedProfiles: PatientProfile[] = [];
      snapshot.forEach((doc) => {
        fetchedProfiles.push({ id: doc.id, ...doc.data() } as PatientProfile);
      });
      if (fetchedProfiles.length > 0) {
        setProfiles(fetchedProfiles);
        if (!fetchedProfiles.find(p => p.id === currentProfileId)) {
          setCurrentProfileId(fetchedProfiles[0].id);
        }
      } else {
        setProfiles([EMPTY_PATIENT]);
        setCurrentProfileId("1");
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/profiles`);
    });

    return () => unsubscribe();
  }, [user, isAuthReady, currentProfileId]);

  // Responsive Sidebar States
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
  // Feature States
  const [triageResult, setTriageResult] = useState<any>(null);
  const [interactionResult, setInteractionResult] = useState<any>(null);
  const [scheduleResult, setScheduleResult] = useState<any>(null);
  const [doctorPrepResult, setDoctorPrepResult] = useState<any>(null);
  const [translationResult, setTranslationResult] = useState<any>(null);
  const [pillResult, setPillResult] = useState<any>(null);
  const [prescriptionResult, setPrescriptionResult] = useState<any>(null);
  const [labResult, setLabResult] = useState<any>(null);
  const [voiceHistoryResult, setVoiceHistoryResult] = useState<any>(null);
  const [healthTrendsResult, setHealthTrendsResult] = useState<any>(null);
  const [hospitalResult, setHospitalResult] = useState<any>(null);
  const [refillResult, setRefillResult] = useState<any>(null);

  // Camera State
  const webcamRef = useRef<Webcam>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);

  // Speech Recognition State
  const { transcript, listening, resetTranscript, browserSupportsSpeechRecognition } = useSpeechRecognition();

  // --- Handlers ---
  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const updateProfile = async (updatedProfile: PatientProfile) => {
    if (!user) return;
    
    // Optimistic update
    setProfiles(prev => {
      const exists = prev.find(p => p.id === updatedProfile.id);
      if (exists) {
        return prev.map(p => p.id === updatedProfile.id ? updatedProfile : p);
      }
      return [...prev, updatedProfile];
    });
    
    try {
      const profileRef = doc(db, "users", user.uid, "profiles", updatedProfile.id);
      
      const profileData = {
        ...updatedProfile,
        ownerId: user.uid,
        updatedAt: Date.now(),
        createdAt: updatedProfile.createdAt || Date.now()
      };
      
      await setDoc(profileRef, profileData, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/profiles/${updatedProfile.id}`);
    }
  };

  const capturePhoto = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) {
      setCapturedImage(imageSrc);
      setShowCamera(false);
    }
  }, [webcamRef]);

  // API Callers
  const callApi = async (endpoint: string, payload: any, setter: any) => {
    setIsAnalyzing(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      setter(data);
    } catch (err) {
      console.error(err);
      alert("An error occurred during analysis.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // --- UI Components ---
  const SidebarItem = ({ id, icon: Icon, label }: { id: Tab, icon: any, label: string }) => (
    <button
      onClick={() => handleTabChange(id)}
      aria-current={activeTab === id ? "page" : undefined}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 group ${
        activeTab === id 
          ? "bg-blue-600 text-white shadow-md shadow-blue-200" 
          : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
      }`}
    >
      <Icon className={`w-5 h-5 transition-transform duration-200 ${activeTab === id ? "scale-110" : "group-hover:scale-110"}`} />
      <span className={`font-medium text-sm whitespace-nowrap transition-opacity duration-200 ${!sidebarOpen && 'md:hidden'}`}>
        {label}
      </span>
    </button>
  );

  if (!isAuthReady) {
    return <LoadingOverlay message="Initializing MediSense AI..." />;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center"
        >
          <div className="bg-gradient-to-br from-blue-600 to-indigo-600 p-4 rounded-2xl shadow-lg inline-block mb-6">
            <HeartPulse className="w-12 h-12 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-slate-800 mb-2">MediSense AI</h1>
          <p className="text-slate-600 mb-8">Your intelligent family health companion.</p>
          
          <button 
            onClick={signIn}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-colors flex items-center justify-center gap-3"
          >
            <User className="w-5 h-5" />
            Sign in with Google
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex font-sans text-slate-900 overflow-hidden">
      {isAnalyzing && <LoadingOverlay message="MediSense AI is processing..." />}

      {/* Mobile Header */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-16 bg-white border-b border-slate-200 z-40 flex items-center justify-between px-4 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="bg-gradient-to-br from-blue-600 to-indigo-600 p-1.5 rounded-lg shadow-sm">
            <HeartPulse className="w-6 h-6 text-white" />
          </div>
          <h1 className="font-bold text-lg tracking-tight text-slate-800">MediSense AI</h1>
        </div>
        <button 
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open mobile menu"
          className="p-2 -mr-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <Menu className="w-6 h-6" />
        </button>
      </div>

      {/* Mobile Menu Backdrop */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 md:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside 
        role="navigation"
        aria-label="Main Navigation"
        className={`
        fixed md:static inset-y-0 left-0 z-50
        bg-white border-r border-slate-200 flex flex-col shadow-2xl md:shadow-none
        transition-all duration-300 ease-in-out
        ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        ${sidebarOpen ? "w-72" : "w-20"}
      `}>
        <div className="h-16 md:h-20 p-4 md:p-6 flex items-center justify-between border-b border-slate-100">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="bg-gradient-to-br from-blue-600 to-indigo-600 p-2 rounded-xl shadow-sm flex-shrink-0">
              <HeartPulse className="w-6 h-6 text-white" />
            </div>
            <h1 className={`font-bold text-xl tracking-tight text-slate-800 whitespace-nowrap transition-opacity duration-300 ${!sidebarOpen && 'md:opacity-0 md:w-0'}`}>
              MediSense
            </h1>
          </div>
          <button 
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close mobile menu"
            className="md:hidden p-2 text-slate-400 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 py-6 px-3 space-y-1.5 overflow-y-auto custom-scrollbar">
          <SidebarItem id="dashboard" icon={Users} label="Family Dashboard" />
          <SidebarItem id="medications" icon={Activity} label="Medications" />
          <SidebarItem id="emergency" icon={AlertCircle} label="Emergency SOS" />
          <SidebarItem id="triage" icon={Stethoscope} label="Symptom Triage" />
          <SidebarItem id="analysis" icon={FileText} label="Analysis & Prep" />
          <SidebarItem id="tools" icon={Globe} label="Tools" />
        </div>

        <div className="p-4 border-t border-slate-100 space-y-4 bg-slate-50/50">
          <button 
            onClick={logOut}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 text-red-600 hover:bg-red-50 hover:text-red-700`}
          >
            <LogOut className="w-5 h-5" />
            <span className={`font-medium text-sm whitespace-nowrap transition-opacity duration-200 ${!sidebarOpen && 'md:hidden'}`}>
              Sign Out
            </span>
          </button>
          <button 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            className="hidden md:flex w-full items-center justify-center p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors"
          >
            {sidebarOpen ? <ChevronRight className="w-5 h-5 rotate-180 transition-transform" /> : <ChevronRight className="w-5 h-5 transition-transform" />}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto h-screen w-full relative">
        <div className="p-4 pt-20 md:p-8 lg:p-10 max-w-6xl mx-auto pb-24">
          <MedicalDisclaimer />

          <AnimatePresence mode="wait">
            {/* DASHBOARD TAB */}
            {activeTab === "dashboard" && (
              <motion.div key="dashboard" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-2 md:mb-6">
                  <div>
                    <h2 className="text-2xl md:text-3xl font-bold text-slate-800 tracking-tight">Family Health Dashboard</h2>
                    <p className="text-slate-500 text-sm mt-1">Manage profiles for you and your loved ones.</p>
                  </div>
                  <button 
                    onClick={() => {
                      const newId = Date.now().toString();
                      const newProfile = { ...EMPTY_PATIENT, id: newId, name: `Family Member ${profiles.length + 1}` };
                      setCurrentProfileId(newId);
                      updateProfile(newProfile);
                    }}
                    className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl font-semibold hover:bg-blue-700 transition-colors shadow-sm text-sm"
                  >
                    <Plus className="w-4 h-4" /> Add Member
                  </button>
                </div>

                <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar">
                  {profiles.map(p => (
                    <button 
                      key={p.id}
                      onClick={() => setCurrentProfileId(p.id)}
                      className={`flex-shrink-0 px-6 py-3 rounded-2xl border-2 transition-all ${
                        currentProfileId === p.id ? "border-blue-600 bg-blue-50 text-blue-700 font-bold" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                      }`}
                    >
                      {p.name || "Unnamed"}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <Card title="Personal Info" icon={User} className="lg:col-span-1">
                    <div className="space-y-4">
                      <div>
                        <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Full Name</label>
                        <input 
                          type="text" 
                          value={profile.name} 
                          onChange={(e) => updateProfile({ ...profile, name: e.target.value })}
                          className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Age</label>
                          <input 
                            type="number" 
                            value={profile.age || ''} 
                            onChange={(e) => updateProfile({ ...profile, age: parseInt(e.target.value) || 0 })}
                            className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Blood Type</label>
                          <input 
                            type="text" 
                            value={profile.blood_type} 
                            onChange={(e) => updateProfile({ ...profile, blood_type: e.target.value })}
                            className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder="e.g., O+"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Conditions (comma separated)</label>
                        <input 
                          type="text" 
                          value={profile.conditions.join(", ")} 
                          onChange={(e) => updateProfile({ ...profile, conditions: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })}
                          className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </div>
                  </Card>

                  <Card title="Emergency Contact" icon={PhoneCall} className="lg:col-span-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Name</label>
                        <input 
                          type="text" 
                          value={profile.emergency_contact.name} 
                          onChange={(e) => updateProfile({ ...profile, emergency_contact: { ...profile.emergency_contact, name: e.target.value } })}
                          className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Phone</label>
                        <input 
                          type="text" 
                          value={profile.emergency_contact.phone} 
                          onChange={(e) => updateProfile({ ...profile, emergency_contact: { ...profile.emergency_contact, phone: e.target.value } })}
                          className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Relationship</label>
                        <input 
                          type="text" 
                          value={profile.emergency_contact.relationship} 
                          onChange={(e) => updateProfile({ ...profile, emergency_contact: { ...profile.emergency_contact, relationship: e.target.value } })}
                          className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}

            {/* MEDICATIONS TAB */}
            {activeTab === "medications" && (
              <motion.div key="medications" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                <div>
                  <h2 className="text-2xl md:text-3xl font-bold text-slate-800 tracking-tight">Medications Hub</h2>
                  <p className="text-slate-500 text-sm mt-1">Manage prescriptions, check interactions, and schedule doses.</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Smart Prescription Reader */}
                  <Card title="Smart Prescription Reader" icon={Upload}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Upload a photo of a handwritten prescription to extract medication details automatically.</p>
                      <div className="flex gap-2">
                        <button onClick={() => setShowCamera(true)} className="flex-1 bg-blue-50 text-blue-700 py-2 rounded-xl font-semibold hover:bg-blue-100 transition-colors flex items-center justify-center gap-2">
                          <Camera className="w-4 h-4" /> Take Photo
                        </button>
                        <label className="flex-1 bg-slate-100 text-slate-700 py-2 rounded-xl font-semibold hover:bg-slate-200 transition-colors flex items-center justify-center gap-2 cursor-pointer">
                          <Upload className="w-4 h-4" /> Upload File
                          <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => setCapturedImage(reader.result as string);
                              reader.readAsDataURL(file);
                            }
                          }} />
                        </label>
                      </div>
                      
                      {showCamera && (
                        <div className="relative rounded-xl overflow-hidden bg-black">
                          <Webcam audio={false} ref={webcamRef} screenshotFormat="image/jpeg" className="w-full" />
                          <button onClick={capturePhoto} className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-white text-black px-4 py-2 rounded-full font-bold">Capture</button>
                        </div>
                      )}

                      {capturedImage && (
                        <div className="space-y-4">
                          <img src={capturedImage} alt="Captured" className="w-full h-48 object-cover rounded-xl border border-slate-200" />
                          <button 
                            onClick={() => callApi("/api/ai/analyze-prescription", { image: capturedImage.split(",")[1] }, setPrescriptionResult)}
                            className="w-full bg-blue-600 text-white py-2 rounded-xl font-bold hover:bg-blue-700 transition-colors"
                          >
                            Analyze Prescription
                          </button>
                        </div>
                      )}

                      {prescriptionResult && (
                        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl">
                          <h4 className="font-bold text-emerald-800 mb-2">Extracted Data</h4>
                          <pre className="text-xs text-emerald-700 whitespace-pre-wrap">{JSON.stringify(prescriptionResult, null, 2)}</pre>
                          <button 
                            onClick={() => {
                              if(prescriptionResult.medications) {
                                updateProfile({ ...profile, medications: [...profile.medications, ...prescriptionResult.medications] });
                                setPrescriptionResult(null);
                                setCapturedImage(null);
                                alert("Added to profile!");
                              }
                            }}
                            className="mt-3 w-full bg-emerald-600 text-white py-2 rounded-xl font-bold hover:bg-emerald-700 transition-colors"
                          >
                            Add to Profile
                          </button>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Pill Identifier */}
                  <Card title="Pill Identifier" icon={HelpCircle}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Upload a photo of an unknown pill to identify it.</p>
                      <label className="w-full bg-slate-100 text-slate-700 py-2 rounded-xl font-semibold hover:bg-slate-200 transition-colors flex items-center justify-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" /> Upload Pill Photo
                        <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              callApi("/api/ai/identify-pill", { image: (reader.result as string).split(",")[1] }, setPillResult);
                            };
                            reader.readAsDataURL(file);
                          }
                        }} />
                      </label>

                      {pillResult && (
                        <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
                          <h4 className="font-bold text-blue-800 mb-2">Identification Result</h4>
                          <p className="text-sm text-blue-700"><strong>Name:</strong> {pillResult.name}</p>
                          <p className="text-sm text-blue-700"><strong>Confidence:</strong> {pillResult.confidence}</p>
                          <p className="text-sm text-blue-700 mt-2">{pillResult.details}</p>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Drug Interactions */}
                  <Card title="Drug Interactions" icon={ShieldAlert}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Check for conflicts between current medications.</p>
                      <button 
                        onClick={() => callApi("/api/ai/interactions", { medications: profile.medications.map(m => m.name) }, setInteractionResult)}
                        className="w-full bg-slate-900 text-white py-2 rounded-xl font-bold hover:bg-slate-800 transition-colors"
                      >
                        Check Interactions
                      </button>

                      {interactionResult && (
                        <div className={`p-4 rounded-xl border ${interactionResult.overall_risk === 'HIGH' ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                          <h4 className={`font-bold ${interactionResult.overall_risk === 'HIGH' ? 'text-red-800' : 'text-emerald-800'}`}>
                            Risk: {interactionResult.overall_risk}
                          </h4>
                          <ul className="mt-2 space-y-2">
                            {interactionResult.interactions?.map((int: any, i: number) => (
                              <li key={i} className="text-sm">
                                <strong>{int.drug_1} + {int.drug_2}</strong>: {int.risk}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Smart Schedule */}
                  <Card title="Smart Schedule" icon={Calendar}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Generate an optimized daily schedule for your medications.</p>
                      <button 
                        onClick={() => callApi("/api/ai/generate-schedule", { medications: profile.medications }, setScheduleResult)}
                        className="w-full bg-blue-600 text-white py-2 rounded-xl font-bold hover:bg-blue-700 transition-colors"
                      >
                        Generate Schedule
                      </button>

                      {scheduleResult && (
                        <div className="space-y-3 mt-4">
                          {scheduleResult.schedule?.map((slot: any, i: number) => (
                            <div key={i} className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                              <h5 className="font-bold text-slate-800 text-sm">{slot.time_of_day} ({slot.time})</h5>
                              <ul className="mt-1">
                                {slot.medications.map((m: any, j: number) => (
                                  <li key={j} className="text-xs text-slate-600">• {m.name}: {m.instructions}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Medication Refill Predictor */}
                  <Card title="Refill Predictor" icon={Activity}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Predict when you need to refill your current medications.</p>
                      <button 
                        onClick={() => callApi("/api/ai/refill-predictor", { medications: profile.medications }, setRefillResult)}
                        className="w-full bg-blue-600 text-white py-2 rounded-xl font-bold hover:bg-blue-700 transition-colors"
                      >
                        Predict Refills
                      </button>

                      {refillResult && (
                        <div className="space-y-3 mt-4">
                          {refillResult.refills?.map((refill: any, i: number) => (
                            <div key={i} className={`p-3 rounded-xl border ${refill.urgency === 'HIGH' ? 'bg-red-50 border-red-200' : refill.urgency === 'MEDIUM' ? 'bg-orange-50 border-orange-200' : 'bg-emerald-50 border-emerald-200'}`}>
                              <h5 className="font-bold text-slate-800 text-sm">{refill.medication}</h5>
                              <p className="text-xs text-slate-600 mt-1">Estimated Date: {refill.estimated_refill_date}</p>
                              <p className={`text-xs font-bold mt-1 ${refill.urgency === 'HIGH' ? 'text-red-600' : refill.urgency === 'MEDIUM' ? 'text-orange-600' : 'text-emerald-600'}`}>
                                {refill.days_remaining} days remaining
                              </p>
                            </div>
                          ))}
                          <p className="text-xs text-slate-500 italic">{refillResult.summary}</p>
                        </div>
                      )}
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}

            {/* EMERGENCY TAB */}
            {activeTab === "emergency" && (
              <motion.div key="emergency" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-2xl md:text-3xl font-bold text-slate-800 tracking-tight">Emergency Center</h2>
                    <p className="text-slate-500 text-sm mt-1">Instant access to critical medical data and SOS features.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Emergency SOS Card */}
                  <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-2xl relative overflow-hidden border border-slate-700">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3"></div>
                    <div className="absolute bottom-0 left-0 w-48 h-48 bg-red-500/10 rounded-full blur-3xl translate-y-1/3 -translate-x-1/3"></div>
                    
                    <div className="relative z-10 space-y-8">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2 mb-2">
                            <HeartPulse className="w-5 h-5 text-red-400" />
                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Medical ID</p>
                          </div>
                          <h4 className="text-2xl md:text-3xl font-bold tracking-tight">{profile.name}</h4>
                        </div>
                        <div className="bg-red-500/20 border border-red-500/30 text-red-100 px-4 py-2 rounded-xl text-2xl font-black backdrop-blur-sm shadow-inner">
                          {profile.blood_type}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-6 bg-white/5 p-4 rounded-2xl border border-white/10 backdrop-blur-sm">
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-400 mb-2 tracking-wider">Conditions</p>
                          <ul className="text-sm space-y-1.5">
                            {profile.conditions.map((c, i) => (
                              <li key={i} className="flex items-center gap-2 text-slate-200">
                                <div className="w-1.5 h-1.5 bg-blue-400 rounded-full" /> {c}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-400 mb-2 tracking-wider">Allergies</p>
                          <ul className="text-sm space-y-1.5">
                            {profile.allergies.map((a, i) => (
                              <li key={i} className="text-red-300 font-medium flex items-center gap-1.5">
                                <AlertCircle className="w-3.5 h-3.5" /> {a.allergen}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="pt-2">
                        <p className="text-[10px] font-bold uppercase text-slate-400 mb-2 tracking-wider">Emergency Contact</p>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white/5 p-3 rounded-xl border border-white/10 gap-2 sm:gap-0">
                          <span className="text-sm font-medium text-slate-200">{profile.emergency_contact.name} <span className="text-slate-400 text-xs">({profile.emergency_contact.relationship})</span></span>
                          <span className="text-sm font-bold text-blue-300 flex items-center gap-1.5">
                            <Smartphone className="w-4 h-4" /> {profile.emergency_contact.phone}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <Card title="Quick Scan Access" icon={QrCode} className="flex flex-col items-center justify-center text-center">
                      <div className="p-4 bg-white rounded-3xl shadow-sm border border-slate-200 mb-4">
                        <QRCodeSVG value={`MediSense-SOS:${profile.name}:${profile.blood_type}`} size={140} level="H" includeMargin={true} />
                      </div>
                      <p className="text-sm text-slate-500 max-w-xs leading-relaxed">
                        First responders can scan this code to instantly access your critical medical data.
                      </p>
                    </Card>

                    <Card title="Voice-Activated SOS" icon={Mic} className="border-red-200 bg-red-50/50">
                      <div className="text-center space-y-4">
                        <p className="text-sm text-red-700">Say <strong>"EMERGENCY"</strong> or <strong>"HELP"</strong> to activate SOS.</p>
                        <button 
                          onClick={() => {
                            if (listening) {
                              SpeechRecognition.stopListening();
                            } else {
                              SpeechRecognition.startListening({ continuous: true });
                            }
                          }}
                          className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto shadow-lg transition-all ${listening ? 'bg-red-600 text-white animate-pulse' : 'bg-white text-red-600 border-2 border-red-200 hover:bg-red-50'}`}
                        >
                          <Mic className="w-8 h-8" />
                        </button>
                        {transcript.toLowerCase().includes("emergency") || transcript.toLowerCase().includes("help") ? (
                          <div className="bg-red-600 text-white p-4 rounded-xl animate-bounce">
                            <h4 className="font-bold text-lg">🚨 SOS ACTIVATED 🚨</h4>
                            <p className="text-sm">Calling 911 and notifying {profile.emergency_contact.name}...</p>
                          </div>
                        ) : null}
                      </div>
                    </Card>

                    <Card title="Nearest Hospital Finder" icon={MapPin}>
                      <div className="space-y-4">
                        <p className="text-sm text-slate-600">Find emergency care facilities near your location.</p>
                        <input 
                          type="text" 
                          placeholder="Enter your location (e.g., San Francisco, CA)"
                          className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                          id="hospital-location"
                        />
                        <button 
                          onClick={() => {
                            const loc = (document.getElementById('hospital-location') as HTMLInputElement)?.value;
                            if(loc) callApi("/api/ai/nearest-hospital", { location: loc }, setHospitalResult);
                          }}
                          className="w-full bg-slate-900 text-white py-2 rounded-xl font-bold hover:bg-slate-800 transition-colors"
                        >
                          Find Hospitals
                        </button>

                        {hospitalResult && (
                          <div className="space-y-3 mt-4">
                            {hospitalResult.facilities?.map((fac: any, i: number) => (
                              <div key={i} className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                                <h5 className="font-bold text-slate-800 text-sm">{fac.name}</h5>
                                <p className="text-xs text-slate-600 mt-1">{fac.address}</p>
                                <p className="text-xs text-slate-600">{fac.distance} away</p>
                                <p className="text-xs font-bold text-blue-600 mt-1">{fac.phone}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </Card>
                  </div>
                </div>
              </motion.div>
            )}

            {/* TRIAGE TAB */}
            {activeTab === "triage" && (
              <motion.div key="triage" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                <div>
                  <h2 className="text-2xl md:text-3xl font-bold text-slate-800 tracking-tight">Symptom Triage</h2>
                  <p className="text-slate-500 text-sm mt-1">Describe how you're feeling for an AI-powered urgency assessment.</p>
                </div>

                <Card title="Describe Your Symptoms" icon={Stethoscope}>
                  <textarea 
                    placeholder="e.g., I have a sharp pain in my lower back that started 2 hours ago..."
                    className="w-full h-32 md:h-40 p-4 rounded-xl border border-slate-200 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all resize-none text-slate-700"
                    id="symptom-input"
                  />
                  <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <button 
                      onClick={() => {
                        const input = document.getElementById('symptom-input') as HTMLTextAreaElement;
                        if(input) callApi("/api/ai/triage", { symptoms: input.value, history: profile }, setTriageResult);
                      }}
                      className="w-full sm:w-auto bg-blue-600 text-white px-6 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 shadow-md transition-all active:scale-95"
                    >
                      Analyze Symptoms <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </Card>

                {triageResult && (
                  <Card title="AI Triage Analysis" icon={Activity} className="border-blue-200 bg-gradient-to-b from-blue-50/50 to-white">
                    <div className="space-y-6">
                      <div className={`p-5 rounded-2xl flex items-center gap-4 border ${
                        triageResult.urgency === 'EMERGENCY' ? 'bg-red-50 border-red-200 text-red-700' : 
                        triageResult.urgency === 'URGENT' ? 'bg-orange-50 border-orange-200 text-orange-700' :
                        'bg-emerald-50 border-emerald-200 text-emerald-700'
                      }`}>
                        <div className={`p-3 rounded-xl bg-white/60 shadow-sm ${
                          triageResult.urgency === 'EMERGENCY' ? 'text-red-600' : 
                          triageResult.urgency === 'URGENT' ? 'text-orange-600' : 'text-emerald-600'
                        }`}>
                          <AlertCircle className="w-8 h-8" />
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest opacity-80 mb-0.5">Urgency Level</p>
                          <p className="text-2xl font-black tracking-tight">{triageResult.urgency}</p>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                          <h4 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                              <Info className="w-3.5 h-3.5" />
                            </div>
                            Recommended Action
                          </h4>
                          <p className="text-slate-600 text-sm leading-relaxed">
                            {triageResult.recommended_action || triageResult.immediate_actions?.join(" ")}
                          </p>
                        </div>
                        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                          <h4 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-red-100 flex items-center justify-center text-red-600">
                              <ShieldAlert className="w-3.5 h-3.5" />
                            </div>
                            Red Flags
                          </h4>
                          <ul className="space-y-2">
                            {triageResult.red_flags?.map((flag: string, i: number) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-slate-600">
                                <span className="text-red-500 mt-0.5">•</span>
                                <span>{flag}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </Card>
                )}
              </motion.div>
            )}

            {/* ANALYSIS TAB */}
            {activeTab === "analysis" && (
              <motion.div key="analysis" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                <div>
                  <h2 className="text-2xl md:text-3xl font-bold text-slate-800 tracking-tight">Analysis & Prep</h2>
                  <p className="text-slate-500 text-sm mt-1">Translate lab reports, analyze trends, and prepare for doctor visits.</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Lab Report Translator */}
                  <Card title="Lab Report Translator" icon={FileText}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Upload a lab report to get a plain-English explanation.</p>
                      <label className="w-full bg-slate-100 text-slate-700 py-2 rounded-xl font-semibold hover:bg-slate-200 transition-colors flex items-center justify-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" /> Upload Lab Report
                        <input type="file" className="hidden" accept="image/*,application/pdf" onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              callApi("/api/ai/analyze-lab-report", { document: (reader.result as string).split(",")[1] }, setLabResult);
                            };
                            reader.readAsDataURL(file);
                          }
                        }} />
                      </label>

                      {labResult && (
                        <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl space-y-3">
                          <h4 className="font-bold text-blue-800">Results (Plain English)</h4>
                          {labResult.results?.map((res: any, i: number) => (
                            <div key={i} className="bg-white p-3 rounded-lg shadow-sm">
                              <p className="font-bold text-sm">{res.test_name}: {res.value}</p>
                              <p className={`text-xs font-bold ${res.status === 'HIGH' || res.status === 'LOW' ? 'text-red-600' : 'text-emerald-600'}`}>{res.status}</p>
                              <p className="text-xs text-slate-600 mt-1">{res.explanation}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Doctor Visit Prep */}
                  <Card title="Doctor Visit Prep" icon={Stethoscope}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Generate questions and a summary for your next appointment.</p>
                      <input 
                        type="text" 
                        placeholder="Reason for visit (e.g., Annual checkup, back pain)"
                        className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        id="visit-reason"
                      />
                      <button 
                        onClick={() => {
                          const reason = (document.getElementById('visit-reason') as HTMLInputElement)?.value;
                          if(reason) callApi("/api/ai/doctor-prep", { profile, reason }, setDoctorPrepResult);
                        }}
                        className="w-full bg-blue-600 text-white py-2 rounded-xl font-bold hover:bg-blue-700 transition-colors"
                      >
                        Prepare for Visit
                      </button>

                      {doctorPrepResult && (
                        <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl">
                          <h4 className="font-bold text-slate-800 mb-2">Questions to Ask:</h4>
                          <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
                            {doctorPrepResult.questions_to_ask?.map((q: string, i: number) => <li key={i}>{q}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Health Trend Analyzer */}
                  <Card title="Health Trend Analyzer" className="lg:col-span-2" icon={TrendingUp}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Analyze your health metrics over time to identify trends.</p>
                      <textarea 
                        id="health-data-input"
                        placeholder="Enter your health data over time (e.g., Blood pressure readings: 120/80 on Monday, 125/85 on Tuesday...)"
                        className="w-full h-24 p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none resize-none text-sm"
                      />
                      <button 
                        onClick={() => {
                          const data = (document.getElementById('health-data-input') as HTMLTextAreaElement)?.value;
                          if(data) callApi("/api/ai/health-trends", { data }, setHealthTrendsResult);
                        }}
                        className="w-full bg-slate-900 text-white py-2 rounded-xl font-bold hover:bg-slate-800 transition-colors"
                      >
                        Analyze Trends
                      </button>

                      {healthTrendsResult && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                          <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
                            <h4 className="font-bold text-blue-800 mb-2">Trends Identified</h4>
                            <ul className="space-y-2">
                              {healthTrendsResult.trends?.map((trend: any, i: number) => (
                                <li key={i} className="text-sm">
                                  <strong>{trend.metric}:</strong> <span className={`${trend.trend === 'IMPROVING' ? 'text-emerald-600' : trend.trend === 'WORSENING' ? 'text-red-600' : 'text-slate-600'}`}>{trend.trend}</span>
                                  <p className="text-xs text-slate-600">{trend.details}</p>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="bg-orange-50 border border-orange-200 p-4 rounded-xl">
                            <h4 className="font-bold text-orange-800 mb-2">Recommendations & Alerts</h4>
                            <ul className="list-disc pl-5 text-sm text-orange-700 space-y-1 mb-3">
                              {healthTrendsResult.alerts?.map((alert: string, i: number) => <li key={i}>{alert}</li>)}
                            </ul>
                            <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                              {healthTrendsResult.recommendations?.map((rec: string, i: number) => <li key={i}>{rec}</li>)}
                            </ul>
                          </div>
                        </div>
                      )}
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}

            {/* TOOLS TAB */}
            {activeTab === "tools" && (
              <motion.div key="tools" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                <div>
                  <h2 className="text-2xl md:text-3xl font-bold text-slate-800 tracking-tight">Medical Tools</h2>
                  <p className="text-slate-500 text-sm mt-1">Voice history recording and multi-language translation.</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Voice Medical History */}
                  <Card title="Voice Medical History" icon={Mic}>
                    <div className="space-y-4 text-center">
                      <p className="text-sm text-slate-600">Speak your medical history to automatically update your profile.</p>
                      <button 
                        onClick={() => {
                          if (listening) {
                            SpeechRecognition.stopListening();
                            callApi("/api/ai/process-voice-history", { text: transcript }, setVoiceHistoryResult);
                          } else {
                            resetTranscript();
                            SpeechRecognition.startListening({ continuous: true });
                          }
                        }}
                        className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-md transition-all ${listening ? 'bg-red-500 text-white animate-pulse' : 'bg-blue-100 text-blue-600 hover:bg-blue-200'}`}
                      >
                        <Mic className="w-6 h-6" />
                      </button>
                      <p className="text-xs text-slate-500 italic min-h-[20px]">{transcript}</p>

                      {voiceHistoryResult && (
                        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl text-left">
                          <h4 className="font-bold text-emerald-800 mb-2">Extracted Data</h4>
                          <pre className="text-xs text-emerald-700 whitespace-pre-wrap">{JSON.stringify(voiceHistoryResult, null, 2)}</pre>
                          <button 
                            onClick={() => {
                              updateProfile({ 
                                ...profile, 
                                conditions: [...profile.conditions, ...(voiceHistoryResult.conditions || [])],
                                medications: [...profile.medications, ...(voiceHistoryResult.medications || [])],
                                allergies: [...profile.allergies, ...(voiceHistoryResult.allergies || [])]
                              });
                              setVoiceHistoryResult(null);
                              alert("Profile updated!");
                            }}
                            className="mt-3 w-full bg-emerald-600 text-white py-2 rounded-xl font-bold hover:bg-emerald-700 transition-colors"
                          >
                            Update Profile
                          </button>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Multi-Language Interpreter */}
                  <Card title="Medical Interpreter" icon={Globe}>
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">Translate medical text into another language.</p>
                      <textarea 
                        id="translate-text"
                        placeholder="Enter medical text to translate..."
                        className="w-full h-24 p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none resize-none text-sm"
                      />
                      <select id="translate-lang" className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm">
                        <option value="Spanish">Spanish</option>
                        <option value="French">French</option>
                        <option value="Mandarin">Mandarin</option>
                        <option value="Hindi">Hindi</option>
                        <option value="Arabic">Arabic</option>
                      </select>
                      <button 
                        onClick={() => {
                          const text = (document.getElementById('translate-text') as HTMLTextAreaElement)?.value;
                          const lang = (document.getElementById('translate-lang') as HTMLSelectElement)?.value;
                          if(text && lang) callApi("/api/ai/translate", { text, target_language: lang }, setTranslationResult);
                        }}
                        className="w-full bg-slate-900 text-white py-2 rounded-xl font-bold hover:bg-slate-800 transition-colors"
                      >
                        Translate
                      </button>

                      {translationResult && (
                        <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
                          <p className="text-xs font-bold text-blue-400 uppercase tracking-wider mb-1">{translationResult.language}</p>
                          <p className="text-sm text-blue-900 font-medium">{translationResult.translated_text}</p>
                        </div>
                      )}
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
