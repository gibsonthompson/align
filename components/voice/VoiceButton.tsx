'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Mic, Send, Square, Volume2, VolumeX, X, AlertTriangle } from 'lucide-react';
import { CAPABILITIES } from '@/components/voice/capabilities';

// Talk to Clyde inside Align. Tap the mic, speak, tap again: Clyde acts on
// Align (schedule, goals, habits, measures, reviews, groceries, SESH reads)
// and answers out loud. Typing works too. The panel also lists everything he
// can do; tapping an example puts it in the box.

type Action = { tool: string; label: string; subject: string | null; ok: boolean; error?: string; writes: boolean };
type Entry = { id: number; role: 'user' | 'assistant'; content: string; actions?: Action[]; error?: boolean };
type Phase = 'idle' | 'listening' | 'hearing' | 'thinking';

const SPEAK_KEY = 'align.voice.speak';
let nextId = 1;

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  const gb = voices.filter((v) => v.lang?.toLowerCase().startsWith('en-gb'));
  const preferred = ['Daniel', 'Arthur', 'Oliver', 'Google UK English Male', 'Malcolm'];
  for (const name of preferred) {
    const v = gb.find((x) => x.name.includes(name));
    if (v) return v;
  }
  return gb[0] ?? voices.find((v) => v.lang?.toLowerCase().startsWith('en')) ?? null;
}

export default function VoiceButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'talk' | 'can'>('talk');
  const [phase, setPhase] = useState<Phase>('idle');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [speak, setSpeak] = useState(true);
  const [secs, setSecs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const tickRef = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const v = localStorage.getItem(SPEAK_KEY);
      if (v !== null) setSpeak(v === '1');
    } catch {}
    // Voices load late in some browsers; asking once wakes the list up.
    try {
      window.speechSynthesis?.getVoices();
    } catch {}
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [entries, phase]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const say = useCallback(
    (text: string) => {
      if (!speak || typeof window === 'undefined' || !window.speechSynthesis) return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const v = pickVoice();
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        } else u.lang = 'en-GB';
        u.rate = 1.02;
        window.speechSynthesis.speak(u);
      } catch {}
    },
    [speak],
  );

  // Phones only let a page talk after a tap; a silent line during the tap unlocks it.
  const unlockSpeech = () => {
    try {
      if (!speak || !window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch {}
  };

  const send = useCallback(
    async (text: string) => {
      const said = text.trim();
      if (!said) return;
      const history = entries.filter((e) => !e.error).map((e) => ({ role: e.role, content: e.content }));
      setEntries((list) => [...list, { id: nextId++, role: 'user', content: said }]);
      setDraft('');
      setPhase('thinking');
      try {
        const res = await fetch('/api/voice/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: said, history }),
        });
        const j = (await res.json().catch(() => ({}))) as { reply?: string; actions?: Action[]; error?: string };
        if (!res.ok || !j.reply) {
          const msg = j.error || 'Something went wrong. Try again.';
          setEntries((list) => [...list, { id: nextId++, role: 'assistant', content: msg, error: true }]);
          return;
        }
        setEntries((list) => [...list, { id: nextId++, role: 'assistant', content: j.reply!, actions: j.actions ?? [] }]);
        say(j.reply);
        if ((j.actions ?? []).some((a) => a.ok && a.writes)) router.refresh();
      } catch {
        setEntries((list) => [...list, { id: nextId++, role: 'assistant', content: 'Could not reach Align. Check the connection and try again.', error: true }]);
      } finally {
        setPhase('idle');
      }
    },
    [entries, router, say],
  );

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = null;
  };

  const startListening = async () => {
    setNotice(null);
    unlockSpeech();
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice('This browser cannot record. Type instead, or open Align in Safari or Chrome.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setNotice('Align needs microphone access. Allow it in your browser settings, then tap the mic again.');
      return;
    }
    streamRef.current = stream;
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) chunksRef.current.push(e.data);
    };
    rec.onstop = async () => {
      stopTracks();
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || type || 'audio/webm' });
      chunksRef.current = [];
      if (blob.size < 1200) {
        setPhase('idle');
        setNotice('That was too short to hear. Tap, speak, then tap again.');
        return;
      }
      setPhase('hearing');
      try {
        const form = new FormData();
        form.append('audio', blob, 'speech');
        const res = await fetch('/api/voice/transcribe', { method: 'POST', body: form });
        const j = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
        if (!res.ok || !j.text) {
          setPhase('idle');
          setNotice(j.error || 'Could not hear that. Try again.');
          return;
        }
        await send(j.text);
      } catch {
        setPhase('idle');
        setNotice('Could not reach Align. Check the connection and try again.');
      }
    };
    recRef.current = rec;
    rec.start();
    setSecs(0);
    tickRef.current = window.setInterval(() => setSecs((s) => s + 1), 1000);
    setPhase('listening');
  };

  const stopListening = () => {
    const rec = recRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
    recRef.current = null;
  };

  // Closing the panel stops any recording and any speech.
  useEffect(() => {
    if (open) return;
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.onstop = null;
      recRef.current.stop();
      recRef.current = null;
    }
    stopTracks();
    setPhase((p) => (p === 'listening' ? 'idle' : p));
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  }, [open]);

  const onMic = () => {
    if (phase === 'listening') stopListening();
    else if (phase === 'idle') void startListening();
  };

  const toggleSpeak = () => {
    setSpeak((s) => {
      const next = !s;
      try {
        localStorage.setItem(SPEAK_KEY, next ? '1' : '0');
        if (!next) window.speechSynthesis?.cancel();
      } catch {}
      return next;
    });
  };

  const pickExample = (text: string) => {
    setTab('talk');
    setDraft(text);
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  const status =
    phase === 'listening'
      ? `Listening ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}. Tap to send.`
      : phase === 'hearing'
        ? 'Hearing you…'
        : phase === 'thinking'
          ? 'Clyde is on it…'
          : 'Tap the mic and talk, or type below.';

  const panel = open ? (
    <>
      <div className="vp-backdrop" onClick={() => setOpen(false)} aria-hidden />
      <section className="vp" role="dialog" aria-modal="true" aria-label="Talk To Clyde">
        <header className="vp-head">
          <div className="vp-title">
            <span className="vp-dot" aria-hidden />
            <h2>Talk To Clyde</h2>
          </div>
          <div className="vp-head-actions">
            <button type="button" className="vp-speak" data-on={speak} onClick={toggleSpeak} aria-label={speak ? 'Voice Replies On' : 'Voice Replies Off'}>
              {speak ? <Volume2 size={15} strokeWidth={2.4} /> : <VolumeX size={15} strokeWidth={2.4} />}
              {speak ? 'Voice Replies On' : 'Voice Replies Off'}
            </button>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
              <X size={19} strokeWidth={2.6} />
            </button>
          </div>
        </header>

        <div className="vp-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'talk'} data-on={tab === 'talk'} onClick={() => setTab('talk')}>
            Conversation
          </button>
          <button type="button" role="tab" aria-selected={tab === 'can'} data-on={tab === 'can'} onClick={() => setTab('can')}>
            What Clyde Can Do
          </button>
        </div>

        {tab === 'talk' ? (
          <>
            <div className="vp-list" ref={listRef}>
              {entries.length === 0 && (
                <div className="vp-empty">
                  <p>Schedule, start goals, check in on habits, log progress, and more. Try one:</p>
                  <div className="vp-starters">
                    {[
                      'Put the gym on tomorrow at 6:30 for two hours',
                      'New goal under health: run a half marathon by October',
                      'I did my run today',
                      'What does Thursday look like?',
                    ].map((s) => (
                      <button key={s} type="button" className="vp-chip" onClick={() => pickExample(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="vp-link" onClick={() => setTab('can')}>
                    See Everything Clyde Can Do
                  </button>
                </div>
              )}
              {entries.map((e) => (
                <div key={e.id} className={`vp-msg ${e.role}${e.error ? ' error' : ''}`}>
                  {e.error && <AlertTriangle size={14} strokeWidth={2.4} />}
                  <p>{e.content}</p>
                  {e.actions && e.actions.length > 0 && (
                    <div className="vp-actions">
                      {e.actions
                        .filter((a) => a.writes || !a.ok)
                        .map((a, i) => (
                          <span key={i} className={`vp-act${a.ok ? '' : ' bad'}`} title={a.error}>
                            {a.ok ? <Check size={12} strokeWidth={3} /> : <AlertTriangle size={12} strokeWidth={2.6} />}
                            {a.label}
                            {a.subject ? `: ${a.subject}` : ''}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              ))}
              {(phase === 'hearing' || phase === 'thinking') && (
                <div className="vp-msg assistant pending">
                  <Loader2 size={14} className="spin" />
                  <p>{phase === 'hearing' ? 'Hearing you…' : 'Working on it…'}</p>
                </div>
              )}
            </div>

            {notice && <div className="vp-notice">{notice}</div>}

            <div className="vp-controls">
              <button
                type="button"
                className="vp-mic"
                data-phase={phase}
                onClick={onMic}
                disabled={phase === 'hearing' || phase === 'thinking'}
                aria-label={phase === 'listening' ? 'Stop And Send' : 'Start Talking'}
              >
                {phase === 'listening' ? <Square size={22} strokeWidth={2.6} /> : phase === 'idle' ? <Mic size={24} strokeWidth={2.4} /> : <Loader2 size={22} className="spin" />}
              </button>
              <span className="vp-status">{status}</span>
            </div>

            <form
              className="vp-type"
              onSubmit={(e) => {
                e.preventDefault();
                if (phase === 'idle') void send(draft);
              }}
            >
              <textarea
                ref={inputRef}
                value={draft}
                rows={1}
                placeholder="Or type to Clyde…"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (phase === 'idle') void send(draft);
                  }
                }}
              />
              <button type="submit" className="btn primary" disabled={!draft.trim() || phase !== 'idle'} aria-label="Send">
                <Send size={15} strokeWidth={2.6} />
              </button>
            </form>
          </>
        ) : (
          <div className="vp-can">
            <p className="vp-can-lead">Say it however you like. Tap any example to put it in the box.</p>
            <div className="vp-groups">
              {CAPABILITIES.map((g) => (
                <div key={g.key} className={`vp-group${g.wide ? ' wide' : ''}`} style={{ '--g': g.color } as React.CSSProperties}>
                  <div className="vp-group-head">
                    <span className="vp-group-dot" aria-hidden />
                    <h3>{g.title}</h3>
                  </div>
                  <p className="vp-group-blurb">{g.blurb}</p>
                  <ul>
                    {g.items.map((it) => (
                      <li key={it.what}>
                        <span className="vp-what">{it.what}</span>
                        {g.key === 'phone' ? (
                          <span className="vp-say static">{it.say}</span>
                        ) : (
                          <button type="button" className="vp-say" onClick={() => pickExample(it.say)}>
                            “{it.say}”
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </>
  ) : null;

  return (
    <>
      <button
        type="button"
        className="voice-fab"
        onClick={() => {
          unlockSpeech();
          setOpen(true);
        }}
        aria-label="Talk To Clyde"
        title="Talk To Clyde"
      >
        <Mic size={22} strokeWidth={2.4} />
      </button>
      {typeof document !== 'undefined' && panel ? createPortal(panel, document.body) : null}
    </>
  );
}
