export interface AudioPlayResult {
  played: boolean;
  blockedByAutoplay: boolean;
}

interface ActiveNode {
  osc: OscillatorNode;
  gain: GainNode;
}

let sharedAudioContext: AudioContext | null = null;
let activeAlarmIntervalId: number | null = null;
let activeAlarmReminderIds = new Set<string>();
const activeNodes = new Set<ActiveNode>();
const recentlyPlayedNotificationAt = new Map<string, number>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

export function isAudioUnlocked(): boolean {
  const ctx = getAudioContext();
  return Boolean(ctx && ctx.state === 'running');
}

export async function unlockAudioContext(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

function scheduleToneSequence(
  ctx: AudioContext,
  notes: Array<{
    freq: number;
    start: number;
    duration: number;
    gainPeak: number;
    type?: OscillatorType;
  }>
): void {
  const now = ctx.currentTime;

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.type ?? 'sine';
    osc.frequency.setValueAtTime(note.freq, now + note.start);

    gain.gain.setValueAtTime(0.0001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(
      note.gainPeak,
      now + note.start + 0.02
    );
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      now + note.start + note.duration
    );

    osc.connect(gain);
    gain.connect(ctx.destination);

    const handle: ActiveNode = { osc, gain };
    activeNodes.add(handle);

    osc.onended = () => {
      activeNodes.delete(handle);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // already disconnected
      }
    };

    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.03);
  }
}

function stopActiveNodes(): void {
  for (const handle of activeNodes) {
    try {
      handle.gain.gain.cancelScheduledValues(0);
      handle.gain.gain.setValueAtTime(0.0001, 0);
      handle.osc.stop();
      handle.osc.disconnect();
      handle.gain.disconnect();
    } catch {
      // ignore nodes already stopped
    }
  }
  activeNodes.clear();
}

export function stopAllReminderAudio(): void {
  if (activeAlarmIntervalId !== null && typeof window !== 'undefined') {
    window.clearInterval(activeAlarmIntervalId);
    activeAlarmIntervalId = null;
  }
  activeAlarmReminderIds.clear();
  stopActiveNodes();
}

export function stopAlarmForReminder(reminderId: string): void {
  activeAlarmReminderIds.delete(reminderId);
  if (activeAlarmReminderIds.size === 0) {
    stopAllReminderAudio();
  }
}

export function isRepeatingAlarmPlaying(): boolean {
  return activeAlarmIntervalId !== null;
}

/**
 * Plays a short, pleasant two-note notification chime once.
 * Deduplicates rapid duplicate triggers for the same reminder ID.
 */
export async function playNotificationSound(
  reminderId?: string
): Promise<AudioPlayResult> {
  if (reminderId) {
    const lastPlayed = recentlyPlayedNotificationAt.get(reminderId);
    if (lastPlayed && Date.now() - lastPlayed < 5000) {
      return { played: false, blockedByAutoplay: false };
    }
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return { played: false, blockedByAutoplay: false };

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // ignore resume error; check state below
      }
    }

    if (ctx.state !== 'running') {
      return { played: false, blockedByAutoplay: true };
    }

    if (reminderId) {
      recentlyPlayedNotificationAt.set(reminderId, Date.now());
    }

    // Pleasant soft bell chime (G5 -> B5 -> D6)
    scheduleToneSequence(ctx, [
      { freq: 783.99, start: 0.0, duration: 0.18, gainPeak: 0.14, type: 'sine' },
      { freq: 987.77, start: 0.14, duration: 0.22, gainPeak: 0.15, type: 'sine' },
      { freq: 1174.66, start: 0.28, duration: 0.42, gainPeak: 0.12, type: 'sine' },
    ]);

    return { played: true, blockedByAutoplay: false };
  } catch {
    return { played: false, blockedByAutoplay: false };
  }
}

/**
 * Plays a distinct repeating alarm pattern and continues at intervals
 * until stopAllReminderAudio() or stopAlarmForReminder() is called.
 */
export async function startRepeatingAlarmSound(
  reminderId: string
): Promise<AudioPlayResult> {
  if (activeAlarmReminderIds.has(reminderId) && activeAlarmIntervalId !== null) {
    return { played: true, blockedByAutoplay: false };
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return { played: false, blockedByAutoplay: false };

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // ignore
      }
    }

    if (ctx.state !== 'running') {
      return { played: false, blockedByAutoplay: true };
    }

    activeAlarmReminderIds.add(reminderId);

    const playAlarmBurst = () => {
      const currentCtx = getAudioContext();
      if (!currentCtx || currentCtx.state !== 'running') return;
      // Clear, distinct 4-pulse alarm cadence
      scheduleToneSequence(currentCtx, [
        { freq: 880.0, start: 0.0, duration: 0.16, gainPeak: 0.2, type: 'triangle' },
        { freq: 1046.5, start: 0.2, duration: 0.16, gainPeak: 0.2, type: 'triangle' },
        { freq: 880.0, start: 0.4, duration: 0.16, gainPeak: 0.2, type: 'triangle' },
        { freq: 1046.5, start: 0.6, duration: 0.28, gainPeak: 0.22, type: 'triangle' },
      ]);
    };

    // Only create one shared interval timer so overlapping alarms never duplicate loops
    if (activeAlarmIntervalId === null && typeof window !== 'undefined') {
      playAlarmBurst();
      activeAlarmIntervalId = window.setInterval(() => {
        if (activeAlarmReminderIds.size === 0) {
          stopAllReminderAudio();
          return;
        }
        playAlarmBurst();
      }, 2000);
    }

    return { played: true, blockedByAutoplay: false };
  } catch {
    return { played: false, blockedByAutoplay: false };
  }
}

/**
 * Preview helper for user-initiated sound selection buttons.
 */
export async function previewSoundMode(
  mode: 'notification' | 'alarm'
): Promise<AudioPlayResult> {
  stopAllReminderAudio();
  const unlocked = await unlockAudioContext();
  if (!unlocked) {
    return { played: false, blockedByAutoplay: true };
  }
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') {
    return { played: false, blockedByAutoplay: true };
  }

  if (mode === 'notification') {
    return playNotificationSound();
  }

  // Play a single burst for preview without leaving an infinite loop running
  scheduleToneSequence(ctx, [
    { freq: 880.0, start: 0.0, duration: 0.16, gainPeak: 0.2, type: 'triangle' },
    { freq: 1046.5, start: 0.2, duration: 0.16, gainPeak: 0.2, type: 'triangle' },
    { freq: 880.0, start: 0.4, duration: 0.16, gainPeak: 0.2, type: 'triangle' },
    { freq: 1046.5, start: 0.6, duration: 0.28, gainPeak: 0.22, type: 'triangle' },
  ]);
  return { played: true, blockedByAutoplay: false };
}
