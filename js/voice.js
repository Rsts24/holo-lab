// JESTER voice assistant: browser speech recognition in, speech synthesis out.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export class Voice {
  constructor(onText) {
    this.onText = onText;
    this.supported = !!SR;
    this.listening = false;
    this.rec = null;
  }
  start() {
    if (!SR) return false;
    if (!this.rec) {
      const r = new SR();
      r.lang = navigator.language || 'en-GB';
      r.continuous = true;
      r.interimResults = false;
      r.onresult = e => {
        for (let i = e.resultIndex; i < e.results.length; i++)
          if (e.results[i].isFinal) this.onText(e.results[i][0].transcript.trim());
      };
      r.onend = () => { if (this.listening) try { r.start(); } catch {} };
      r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.listening = false; this.onError?.(e.error); } };
      this.rec = r;
    }
    this.listening = true;
    try { this.rec.start(); } catch {}
    return true;
  }
  stop() {
    this.listening = false;
    try { this.rec?.stop(); } catch {}
  }
  speak(text) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05; u.pitch = 0.9;
    const v = speechSynthesis.getVoices().find(v => /en-GB/i.test(v.lang) && /male|daniel|george|arthur/i.test(v.name))
      || speechSynthesis.getVoices().find(v => /^en/i.test(v.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
}
