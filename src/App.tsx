/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI } from "@google/genai";
import { 
  Mic, 
  MicOff, 
  ShieldCheck, 
  ShieldAlert, 
  Brain, 
  Volume2, 
  Settings, 
  User, 
  Power,
  Waves,
  MessageSquare,
  History,
  Lock,
  Unlock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// --- Types ---
type AssistantState = 'IDLE' | 'LISTENING_WAKE' | 'VERIFYING' | 'LISTENING_COMMAND' | 'THINKING' | 'SPEAKING' | 'ERROR';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

// --- Constants ---
const WAKE_WORD = "aria";
const GEMINI_MODEL = "gemini-3-flash-preview";

export default function App() {
  const [state, setState] = useState<AssistantState>('IDLE');
  const [isAuth, setIsAuth] = useState<boolean>(false);
  const [isEnrolled, setIsEnrolled] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [lastResponse, setLastResponse] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  
  const recognitionRef = useRef<any>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const aiRef = useRef<GoogleGenAI | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // --- Initialization ---
  useEffect(() => {
    // Check for Speech Recognition API
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Speech Recognition API not supported in this browser.");
      setState('ERROR');
      return;
    }

    recognitionRef.current = new SpeechRecognition();
    recognitionRef.current.continuous = true;
    recognitionRef.current.interimResults = true;
    recognitionRef.current.lang = 'en-US';

    synthRef.current = window.speechSynthesis;

    // Check for saved voice profile (mock enrollment for now)
    const savedProfile = localStorage.getItem('aria_voice_profile');
    if (savedProfile) {
      setIsEnrolled(true);
    }

    return () => {
      if (recognitionRef.current) recognitionRef.current.stop();
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, []);

  // --- AI Logic ---
  const processCommand = async (command: string) => {
    setState('THINKING');
    try {
      if (!aiRef.current) {
        aiRef.current = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      }

      const response = await aiRef.current.models.generateContent({
        model: GEMINI_MODEL,
        contents: command,
        config: {
          systemInstruction: "You are Aria, a highly advanced AI assistant. Your responses should be concise, professional, and helpful. You are currently operating in a voice-first environment, so keep your answers suitable for speech. If the user asks about your status, you are fully operational and secure.",
        }
      });

      const text = response.text || "I'm sorry, I couldn't process that.";
      setLastResponse(text);
      setMessages(prev => [...prev, 
        { role: 'user', content: command, timestamp: Date.now() },
        { role: 'assistant', content: text, timestamp: Date.now() }
      ]);
      
      speak(text);
    } catch (err) {
      console.error("AI Error:", err);
      setError("Failed to reach the brain.");
      setState('ERROR');
    }
  };

  const speak = (text: string) => {
    if (!synthRef.current) return;
    
    // Cancel any ongoing speech
    synthRef.current.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => setState('SPEAKING');
    utterance.onend = () => {
      setState('LISTENING_WAKE');
      startListening();
    };
    utterance.onerror = () => {
      setState('LISTENING_WAKE');
      startListening();
    };

    synthRef.current.speak(utterance);
  };

  // --- Voice Recognition Control ---
  const startListening = useCallback(() => {
    if (!recognitionRef.current) return;
    
    try {
      recognitionRef.current.start();
    } catch (e) {
      // Already started
    }

    recognitionRef.current.onresult = (event: any) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      const currentTranscript = (finalTranscript || interimTranscript).toLowerCase();
      setTranscript(currentTranscript);

      if (state === 'LISTENING_WAKE') {
        if (currentTranscript.includes(WAKE_WORD)) {
          recognitionRef.current.stop();
          verifySpeaker();
        }
      } else if (state === 'LISTENING_COMMAND' && finalTranscript) {
        recognitionRef.current.stop();
        processCommand(finalTranscript);
      }
    };

    recognitionRef.current.onerror = (event: any) => {
      console.error("Recognition error:", event.error);
      if (event.error !== 'no-speech') {
        // setError(`Recognition error: ${event.error}`);
      }
    };
  }, [state]);

  const verifySpeaker = () => {
    setState('VERIFYING');
    // Mock speaker verification logic
    // In a real app, we'd compare audio features
    setTimeout(() => {
      if (isEnrolled) {
        setIsAuth(true);
        setState('LISTENING_COMMAND');
        // Play a subtle success sound or visual feedback
        setTimeout(() => startListening(), 500);
      } else {
        setError("No voice profile found. Please enroll first.");
        setState('ERROR');
      }
    }, 1500);
  };

  const togglePower = () => {
    if (state === 'IDLE' || state === 'ERROR') {
      setState('LISTENING_WAKE');
      startListening();
      initAudioVisualizer();
    } else {
      setState('IDLE');
      if (recognitionRef.current) recognitionRef.current.stop();
      if (synthRef.current) synthRef.current.cancel();
    }
  };

  const enrollVoice = () => {
    setState('VERIFYING');
    setTimeout(() => {
      localStorage.setItem('aria_voice_profile', 'enrolled');
      setIsEnrolled(true);
      setState('LISTENING_WAKE');
      startListening();
    }, 2000);
  };

  // --- Visualizer ---
  const initAudioVisualizer = () => {
    if (audioContextRef.current) return;

    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(stream => {
        const audioContext = new AudioContext();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        audioContextRef.current = audioContext;
        analyserRef.current = analyser;
        dataArrayRef.current = dataArray;

        const draw = () => {
          animationFrameRef.current = requestAnimationFrame(draw);
          analyser.getByteFrequencyData(dataArray);
          // Force re-render for visualizer if needed, but we'll use a ref for the canvas
        };
        draw();
      })
      .catch(err => console.error("Mic access denied:", err));
  };

  // --- UI Components ---
  const StatusBadge = ({ label, icon: Icon, color }: { label: string, icon: any, color: string }) => (
    <div className={`flex items-center gap-2 px-3 py-1 rounded-full bg-${color}/10 border border-${color}/20 text-${color} text-xs font-medium uppercase tracking-wider`}>
      <Icon size={14} />
      {label}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 relative">
      {/* Background Atmosphere */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-aria-primary/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-aria-secondary/10 rounded-full blur-[120px]" />
      </div>

      {/* Main Interface */}
      <main className="w-full max-w-4xl z-10 flex flex-col gap-8">
        
        {/* Header / Status Bar */}
        <header className="flex items-center justify-between glass-panel px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-aria-primary/20 flex items-center justify-center border border-aria-primary/30">
              <Brain className="text-aria-primary" size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">ARIA <span className="text-aria-primary font-light">CORE</span></h1>
              <p className="text-[10px] text-white/40 uppercase tracking-[0.2em] font-mono">Quantum Neural Assistant</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <StatusBadge 
              label={state === 'IDLE' ? 'Offline' : 'Online'} 
              icon={Power} 
              color={state === 'IDLE' ? 'white/40' : 'aria-primary'} 
            />
            <StatusBadge 
              label={isAuth ? 'Verified' : 'Unverified'} 
              icon={isAuth ? ShieldCheck : ShieldAlert} 
              color={isAuth ? 'emerald-400' : 'amber-400'} 
            />
          </div>
        </header>

        {/* Central Interaction Area */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Left Panel: Stats & Info */}
          <section className="lg:col-span-1 flex flex-col gap-6">
            <div className="glass-panel p-6 flex flex-col gap-4">
              <h3 className="text-xs font-mono text-white/40 uppercase tracking-widest flex items-center gap-2">
                <Settings size={14} /> System Diagnostics
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-white/60">Neural Sync</span>
                  <span className="text-sm font-mono text-aria-primary">98.4%</span>
                </div>
                <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
                  <motion.div 
                    className="h-full bg-aria-primary" 
                    initial={{ width: 0 }}
                    animate={{ width: '98.4%' }}
                  />
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-white/60">Voice Latency</span>
                  <span className="text-sm font-mono text-aria-primary">12ms</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-white/60">Encryption</span>
                  <span className="text-sm font-mono text-emerald-400">AES-256</span>
                </div>
              </div>
            </div>

            <div className="glass-panel p-6 flex flex-col gap-4">
              <h3 className="text-xs font-mono text-white/40 uppercase tracking-widest flex items-center gap-2">
                <User size={14} /> Voice Profile
              </h3>
              {isEnrolled ? (
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-emerald-400/10 border border-emerald-400/20 flex items-center justify-center">
                    <Unlock className="text-emerald-400" size={20} />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Profile Active</p>
                    <p className="text-xs text-white/40">muhammeddaniyal45</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-amber-400/10 border border-amber-400/20 flex items-center justify-center">
                      <Lock className="text-amber-400" size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-medium">No Profile</p>
                      <p className="text-xs text-white/40">Enrollment Required</p>
                    </div>
                  </div>
                  <button 
                    onClick={enrollVoice}
                    className="w-full py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs font-medium transition-colors"
                  >
                    Start Enrollment
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Middle Panel: Core Interaction */}
          <section className="lg:col-span-2 flex flex-col gap-6">
            <div className="glass-panel p-8 flex flex-col items-center justify-center min-h-[400px] relative overflow-hidden">
              
              {/* Visualizer Background */}
              <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none">
                <AnimatePresence>
                  {(state === 'LISTENING_WAKE' || state === 'LISTENING_COMMAND' || state === 'SPEAKING') && (
                    <motion.div 
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 1.2, opacity: 0 }}
                      className="relative"
                    >
                      <div className="w-64 h-64 rounded-full border-2 border-aria-primary pulse-ring absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                      <div className="w-64 h-64 rounded-full border-2 border-aria-primary pulse-ring absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 [animation-delay:0.5s]" />
                      <div className="w-64 h-64 rounded-full border-2 border-aria-primary pulse-ring absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 [animation-delay:1s]" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Central Button */}
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={togglePower}
                className={`relative z-10 w-32 h-32 rounded-full flex items-center justify-center transition-all duration-500 ${
                  state === 'IDLE' ? 'bg-white/5 border-white/10' : 
                  state === 'ERROR' ? 'bg-red-500/20 border-red-500/40' :
                  'bg-aria-primary/20 border-aria-primary/40 shadow-[0_0_50px_rgba(0,242,255,0.2)]'
                } border-2`}
              >
                {state === 'IDLE' ? <Power size={48} className="text-white/40" /> :
                 state === 'THINKING' ? <Brain size={48} className="text-aria-primary animate-pulse" /> :
                 state === 'VERIFYING' ? <ShieldCheck size={48} className="text-aria-primary animate-bounce" /> :
                 state === 'SPEAKING' ? <Volume2 size={48} className="text-aria-primary animate-pulse" /> :
                 <Mic size={48} className={state === 'LISTENING_COMMAND' ? "text-aria-primary" : "text-white/60"} />}
              </motion.button>

              {/* Status Text */}
              <div className="mt-8 text-center z-10">
                <h2 className="text-2xl font-bold glow-text">
                  {state === 'IDLE' ? 'System Standby' :
                   state === 'LISTENING_WAKE' ? 'Listening for "Aria"' :
                   state === 'VERIFYING' ? 'Authenticating Speaker...' :
                   state === 'LISTENING_COMMAND' ? 'Listening for Command...' :
                   state === 'THINKING' ? 'Processing Neural Data...' :
                   state === 'SPEAKING' ? 'Aria is Speaking' :
                   'System Error'}
                </h2>
                <p className="text-sm text-white/40 mt-2 font-mono h-6">
                  {transcript || (state === 'LISTENING_WAKE' ? 'Say "Aria" to begin' : '')}
                </p>
              </div>

              {/* Error Message */}
              <AnimatePresence>
                {error && (
                  <motion.div 
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 20, opacity: 0 }}
                    className="absolute bottom-6 left-6 right-6 p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center justify-between"
                  >
                    <p className="text-xs text-red-400">{error}</p>
                    <button onClick={() => setError(null)} className="text-red-400 hover:text-red-300">
                      <Power size={14} className="rotate-45" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Response Area */}
            <div className="glass-panel p-6 flex flex-col gap-4 min-h-[150px]">
              <h3 className="text-xs font-mono text-white/40 uppercase tracking-widest flex items-center gap-2">
                <MessageSquare size={14} /> Neural Output
              </h3>
              <div className="flex-1 overflow-y-auto max-h-[200px] space-y-4 pr-2">
                {messages.length === 0 ? (
                  <p className="text-sm text-white/20 italic">No recent interactions</p>
                ) : (
                  messages.map((msg, i) => (
                    <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[80%] p-3 rounded-2xl text-sm ${
                        msg.role === 'user' ? 'bg-white/5 text-white/60' : 'bg-aria-primary/10 text-aria-primary border border-aria-primary/20'
                      }`}>
                        {msg.content}
                      </div>
                      <span className="text-[10px] text-white/20 mt-1 uppercase font-mono">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Footer Info */}
        <footer className="flex items-center justify-between px-6 py-4 text-[10px] text-white/20 font-mono uppercase tracking-[0.3em]">
          <div>Aria OS v4.2.0-Stable</div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1"><Waves size={10} /> Signal: Strong</span>
            <span className="flex items-center gap-1"><History size={10} /> Uptime: 142h</span>
          </div>
        </footer>

      </main>
    </div>
  );
}
